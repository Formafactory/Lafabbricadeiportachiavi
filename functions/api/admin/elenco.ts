import type { Env } from "../../_lib/tipi.ts";
import { errore, json } from "../../_lib/risposte.ts";
import { STATI_ORDINE, STATI_RICHIESTA } from "../../../shared/config.ts";
import type { OrdineAdmin, RichiestaAdmin, RispostaElenco } from "../../../shared/admin.ts";

const PER_PAGINA = 50;
const MAX_PER_PAGINA = 100; // D1 accetta al massimo 100 parametri per query

/** `%` e `_` scritti dall'utente valgono come caratteri normali nella ricerca */
const comeTesto = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

export const onRequestGet: PagesFunction<Env> = async ({ request, env, data }) => {
  const url = new URL(request.url);
  const tipo = url.searchParams.get("tipo") === "richieste" ? "richieste" : "ordini";
  const stati: readonly string[] = tipo === "ordini" ? STATI_ORDINE : STATI_RICHIESTA;
  const stato = url.searchParams.get("stato") ?? "";
  if (stato && !stati.includes(stato)) return errore(422, "Stato non valido.");
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  const offset = Math.max(0, Math.min(100_000, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0));
  const limite = Math.max(1, Math.min(MAX_PER_PAGINA, parseInt(url.searchParams.get("limite") ?? String(PER_PAGINA), 10) || PER_PAGINA));

  const colonneRicerca = tipo === "ordini" ? ["codice", "ragione_sociale", "email", "telefono", "partita_iva"] : ["codice", "nome", "azienda", "email", "telefono"];
  const dove: string[] = [];
  const parametri: (string | number)[] = [];
  if (stato) {
    dove.push("stato = ?");
    parametri.push(stato);
  }
  if (q) {
    dove.push("(" + colonneRicerca.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(" OR ") + ")");
    for (let i = 0; i < colonneRicerca.length; i++) parametri.push(comeTesto(q));
  }
  const clausola = dove.length ? `WHERE ${dove.join(" AND ")}` : "";

  const [tot, perStato] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS c FROM ${tipo} ${clausola}`).bind(...parametri).first<{ c: number }>(),
    env.DB.prepare(`SELECT stato, COUNT(*) AS c FROM ${tipo} GROUP BY stato`).all<{ stato: string; c: number }>(),
  ]);
  const conteggi: Record<string, number> = Object.fromEntries(stati.map((s) => [s, 0]));
  for (const r of perStato.results) conteggi[r.stato] = r.c;
  const base = { utente: String(data.admin), totale: tot?.c ?? 0, conteggi };

  if (tipo === "ordini") {
    const { results } = await env.DB.prepare(
      `SELECT codice, creato_il, stato, modello, quantita, prezzo_unitario_cent, spedizione_cent, totale_cent, colori,
              ragione_sociale, partita_iva, sdi_pec, indirizzo, email, telefono, note, logo_nome, logo_dimensione,
              email_notifica_ok, email_cliente_ok
         FROM ordini ${clausola} ORDER BY creato_il DESC, id DESC LIMIT ? OFFSET ?`,
    )
      .bind(...parametri, limite, offset)
      .all<Record<string, string | number>>();
    const righe: OrdineAdmin[] = results.map((r) => ({
      codice: String(r.codice),
      creatoIl: String(r.creato_il),
      stato: String(r.stato),
      modello: String(r.modello),
      quantita: Number(r.quantita),
      prezzoUnitarioCent: Number(r.prezzo_unitario_cent),
      spedizioneCent: Number(r.spedizione_cent),
      totaleCent: Number(r.totale_cent),
      colori: String(r.colori),
      ragioneSociale: String(r.ragione_sociale),
      partitaIva: String(r.partita_iva),
      sdiPec: String(r.sdi_pec),
      indirizzo: String(r.indirizzo),
      email: String(r.email),
      telefono: String(r.telefono),
      note: String(r.note),
      logoNome: String(r.logo_nome),
      logoDimensione: Number(r.logo_dimensione),
      emailNotificaOk: r.email_notifica_ok === 1,
      emailClienteOk: r.email_cliente_ok === 1,
    }));
    return json({ ...base, righe } satisfies RispostaElenco<OrdineAdmin>);
  }

  const { results } = await env.DB.prepare(
    `SELECT id, codice, creato_il, stato, nome, azienda, email, telefono, descrizione, quantita, email_notifica_ok, email_cliente_ok
       FROM richieste ${clausola} ORDER BY creato_il DESC, id DESC LIMIT ? OFFSET ?`,
  )
    .bind(...parametri, limite, offset)
    .all<Record<string, string | number>>();
  const ids = results.map((r) => Number(r.id));
  const allegati = ids.length
    ? (
        await env.DB.prepare(`SELECT id, richiesta_id, nome, dimensione FROM allegati WHERE richiesta_id IN (${ids.map(() => "?").join(",")}) ORDER BY id`)
          .bind(...ids)
          .all<{ id: number; richiesta_id: number; nome: string; dimensione: number }>()
      ).results
    : [];
  const righe: RichiestaAdmin[] = results.map((r) => ({
    codice: String(r.codice),
    creatoIl: String(r.creato_il),
    stato: String(r.stato),
    nome: String(r.nome),
    azienda: String(r.azienda),
    email: String(r.email),
    telefono: String(r.telefono),
    descrizione: String(r.descrizione),
    quantita: Number(r.quantita),
    emailNotificaOk: r.email_notifica_ok === 1,
    emailClienteOk: r.email_cliente_ok === 1,
    allegati: allegati.filter((a) => a.richiesta_id === Number(r.id)).map((a) => ({ id: a.id, nome: a.nome, dimensione: a.dimensione })),
  }));
  return json({ ...base, righe } satisfies RispostaElenco<RichiestaAdmin>);
};
