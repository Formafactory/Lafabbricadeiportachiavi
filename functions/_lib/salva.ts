import type { Env } from "./tipi.ts";
import { nuovoCodice } from "./codici.ts";
import { calcolaRiepilogo } from "../../shared/config.ts";
import {
  TIPO_PER_ESTENSIONE, erroreFile, estensione, nomeFileSicuro,
  type DatiOrdine, type DatiProgetto,
} from "../../shared/validazione.ts";
import {
  confermaOrdine, confermaRichiesta, invia, notificaOrdine, notificaRichiesta,
  type OrdineSalvato, type RichiestaSalvata,
} from "./email.ts";

/** un file letto dal modulo, con il contenuto già in memoria (max 10 MB) */
export interface FileLetto {
  nome: string; // già ripulito
  ext: string;
  tipo: string; // content-type derivato dall'estensione, mai quello dichiarato dal browser
  dimensione: number;
  dati: ArrayBuffer;
}

/** Legge e controlla un file. Ritorna il file oppure il messaggio d'errore. */
export async function leggiFile(f: File, genere: "logo" | "allegato"): Promise<FileLetto | string> {
  const dati = await f.arrayBuffer();
  const testa = new Uint8Array(dati, 0, Math.min(2048, dati.byteLength));
  const err = erroreFile(genere, f.name, dati.byteLength, testa);
  if (err) return err;
  const ext = estensione(f.name);
  return { nome: nomeFileSicuro(f.name), ext, tipo: TIPO_PER_ESTENSIONE[ext] ?? "application/octet-stream", dimensione: dati.byteLength, dati };
}

async function caricaSuR2(env: Env, chiave: string, f: FileLetto) {
  await env.FILES.put(chiave, f.dati, {
    httpMetadata: { contentType: f.tipo, contentDisposition: "attachment" },
    customMetadata: { nomeOriginale: f.nome },
  });
}
const rimuoviDaR2 = (env: Env, chiavi: string[]) => env.FILES.delete(chiavi).catch((e) => console.error("pulizia R2 fallita", String(e)));

const ORA = () => new Date().toISOString();

/** Insert con codice casuale; riprova se per caso il codice esiste già. */
async function conCodice<T>(prefisso: "FP" | "PR", fn: (codice: string) => Promise<T>): Promise<{ codice: string; risultato: T }> {
  let ultimo: unknown;
  for (let i = 0; i < 4; i++) {
    const codice = nuovoCodice(prefisso);
    try {
      return { codice, risultato: await fn(codice) };
    } catch (e) {
      ultimo = e;
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  throw ultimo;
}

export async function salvaOrdine(env: Env, dati: DatiOrdine, logo: FileLetto, baseUrl: string): Promise<OrdineSalvato & { emailCliente: boolean }> {
  // il totale NON arriva mai dal browser: si ricalcola qui dalla configurazione
  const riepilogo = calcolaRiepilogo(dati.modello, dati.quantita);
  const chiave = `ordini/${crypto.randomUUID()}/logo.${logo.ext}`;
  await caricaSuR2(env, chiave, logo);
  const adesso = ORA();
  let codice: string;
  try {
    ({ codice } = await conCodice("FP", (cod) =>
      env.DB.prepare(
        `INSERT INTO ordini (codice, creato_il, modello, quantita, prezzo_unitario_cent, merce_cent, spedizione_cent, totale_cent,
           colori, ragione_sociale, partita_iva, sdi_pec, indirizzo, email, telefono, note,
           logo_chiave, logo_nome, logo_tipo, logo_dimensione, privacy_il)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
        .bind(
          cod, adesso, dati.modello, riepilogo.quantita, riepilogo.unitarioCent, riepilogo.merceCent, riepilogo.spedizioneCent, riepilogo.totaleCent,
          dati.colori, dati.ragioneSociale, dati.partitaIva, dati.sdiPec, dati.indirizzo, dati.email, dati.telefono, dati.note,
          chiave, logo.nome, logo.tipo, logo.dimensione, adesso,
        )
        .run(),
    ));
  } catch (e) {
    await rimuoviDaR2(env, [chiave]); // niente file orfani se il record non si salva
    throw e;
  }
  const salvato: OrdineSalvato = { codice, dati, riepilogo, logo: { nome: logo.nome, dimensione: logo.dimensione }, creatoIl: adesso, baseUrl };
  const [okN, okC] = await Promise.all([invia(env, notificaOrdine(env, salvato)), invia(env, confermaOrdine(env, salvato))]);
  await env.DB.prepare("UPDATE ordini SET email_notifica_ok = ?, email_cliente_ok = ? WHERE codice = ?")
    .bind(okN ? 1 : 0, okC ? 1 : 0, codice)
    .run()
    .catch((e) => console.error("aggiornamento esito email fallito", String(e)));
  return { ...salvato, emailCliente: okC };
}

export async function salvaRichiesta(env: Env, dati: DatiProgetto, allegati: FileLetto[], baseUrl: string): Promise<RichiestaSalvata & { emailCliente: boolean }> {
  const base = crypto.randomUUID();
  const chiavi = allegati.map((f, i) => `richieste/${base}/${i + 1}.${f.ext}`);
  await Promise.all(allegati.map((f, i) => caricaSuR2(env, chiavi[i], f))).catch(async (e) => {
    await rimuoviDaR2(env, chiavi);
    throw e;
  });
  const adesso = ORA();
  let codice: string;
  try {
    ({ codice } = await conCodice("PR", async (cod) => {
      const ins = await env.DB.prepare(
        `INSERT INTO richieste (codice, creato_il, nome, azienda, email, telefono, descrizione, quantita, privacy_il)
         VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`,
      )
        .bind(cod, adesso, dati.nome, dati.azienda, dati.email, dati.telefono, dati.descrizione, dati.quantita, adesso)
        .first<{ id: number }>();
      if (allegati.length && ins) {
        await env.DB.batch(
          allegati.map((f, i) =>
            env.DB.prepare("INSERT INTO allegati (richiesta_id, chiave, nome, tipo, dimensione) VALUES (?,?,?,?,?)").bind(ins.id, chiavi[i], f.nome, f.tipo, f.dimensione),
          ),
        );
      }
    }));
  } catch (e) {
    await rimuoviDaR2(env, chiavi);
    throw e;
  }
  const salvata: RichiestaSalvata = { codice, dati, allegati: allegati.map((f) => ({ nome: f.nome, dimensione: f.dimensione })), baseUrl };
  const [okN, okC] = await Promise.all([invia(env, notificaRichiesta(env, salvata)), invia(env, confermaRichiesta(env, salvata))]);
  await env.DB.prepare("UPDATE richieste SET email_notifica_ok = ?, email_cliente_ok = ? WHERE codice = ?")
    .bind(okN ? 1 : 0, okC ? 1 : 0, codice)
    .run()
    .catch((e) => console.error("aggiornamento esito email fallito", String(e)));
  return { ...salvata, emailCliente: okC };
}
