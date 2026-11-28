import type { Env } from "./tipi.ts";
import { CONSEGNA, ETICHETTE_STATO, MODELLI, SITO, formatEuro, prezzoTesto, type Riepilogo } from "../../shared/config.ts";
import type { DatiOrdine, DatiProgetto } from "../../shared/validazione.ts";

const VERDE = "#0f3d2e";
const ROSA = "#ffb3d1";
const CREMA = "#f3f7e9";

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
/** nelle intestazioni (oggetto) niente a-capo: evita l'iniezione di intestazioni */
const unaRiga = (s: string) => s.replace(/[\r\n]+/g, " ");
const aCapo = (s: string) => esc(s).replace(/\n/g, "<br>");

export interface Messaggio {
  to: string[];
  subject: string;
  text: string;
  html: string;
  reply_to?: string;
}

/** Invia con Resend. Ritorna true se Resend ha accettato il messaggio. Non lancia mai: un errore email non deve perdere l'ordine. */
export async function invia(env: Env, m: Messaggio): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || !m.to.length) {
    console.error("email non configurata (RESEND_API_KEY / MAIL_FROM / destinatario)");
    return false;
  }
  try {
    const r = await fetch(env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: m.to, subject: unaRiga(m.subject), text: m.text, html: m.html, reply_to: m.reply_to }),
    });
    if (!r.ok) {
      console.error("resend ha rifiutato l'email", r.status, (await r.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (e) {
    console.error("errore di rete verso resend", String(e));
    return false;
  }
}

function pagina(titolo: string, righe: [string, string][], pie: string): string {
  const tr = righe
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#2f5546;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;vertical-align:top">${v}</td></tr>`)
    .join("");
  return `<!doctype html><html lang="it"><body style="margin:0;background:${CREMA};font-family:Arial,Helvetica,sans-serif;color:${VERDE}">
<div style="max-width:620px;margin:0 auto;padding:24px">
<div style="background:${VERDE};color:${CREMA};border-radius:20px 20px 0 0;padding:20px 24px"><strong style="font-size:18px">${esc(SITO.nome)}</strong><div style="color:${ROSA};font-size:13px">${esc(SITO.poweredBy)}</div></div>
<div style="background:#fff;border-radius:0 0 20px 20px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(titolo)}</h1>
<table style="border-collapse:collapse;font-size:15px;width:100%">${tr}</table>
<p style="font-size:14px;color:#2f5546;margin:20px 0 0">${pie}</p>
</div></div></body></html>`;
}

const nomeModello = (id: string) => MODELLI.find((m) => m.id === id)?.nome ?? id;

export interface OrdineSalvato {
  codice: string;
  dati: DatiOrdine;
  riepilogo: Riepilogo;
  logo: { nome: string; dimensione: number };
  creatoIl: string;
  baseUrl: string;
}

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** email a noi: tutti i dati dell'ordine + link all'area riservata (da lì si scarica il logo) */
export function notificaOrdine(env: Env, o: OrdineSalvato): Messaggio {
  const { dati: d, riepilogo: r } = o;
  const link = `${o.baseUrl}/admin?ordine=${encodeURIComponent(o.codice)}`;
  const righe: [string, string][] = [
    ["Codice", `<strong>${esc(o.codice)}</strong>`],
    ["Modello", esc(nomeModello(d.modello))],
    ["Quantità", `${r.quantita} pezzi a ${esc(formatEuro(r.unitarioCent))}`],
    ["Spedizione", r.spedizioneCent > 0 ? esc(formatEuro(r.spedizioneCent)) : "inclusa"],
    ["Totale", `<strong>${esc(prezzoTesto(r.totaleCent))}</strong>`],
    ["Colori", d.colori ? esc(d.colori) : "—"],
    ["Ragione sociale", esc(d.ragioneSociale)],
    ["Partita IVA", esc(d.partitaIva)],
    ["SDI / PEC", esc(d.sdiPec)],
    ["Indirizzo", aCapo(d.indirizzo)],
    ["Email", `<a href="mailto:${esc(d.email)}">${esc(d.email)}</a>`],
    ["Telefono", esc(d.telefono)],
    ["Note", d.note ? aCapo(d.note) : "—"],
    ["Logo", `${esc(o.logo.nome)} (${kb(o.logo.dimensione)}) — <a href="${esc(link)}">apri nell'area riservata</a>`],
  ];
  const text = [
    `Nuovo ordine ${o.codice}`,
    `Modello: ${nomeModello(d.modello)}`,
    `Quantità: ${r.quantita} pezzi a ${formatEuro(r.unitarioCent)}`,
    `Spedizione: ${r.spedizioneCent > 0 ? formatEuro(r.spedizioneCent) : "inclusa"}`,
    `Totale: ${prezzoTesto(r.totaleCent)}`,
    `Colori: ${d.colori || "—"}`,
    `Ragione sociale: ${d.ragioneSociale}`,
    `Partita IVA: ${d.partitaIva}`,
    `SDI / PEC: ${d.sdiPec}`,
    `Indirizzo: ${d.indirizzo.replace(/\n/g, ", ")}`,
    `Email: ${d.email}`,
    `Telefono: ${d.telefono}`,
    `Note: ${d.note || "—"}`,
    `Logo: ${o.logo.nome} (${kb(o.logo.dimensione)}) — ${link}`,
  ].join("\n");
  return {
    to: [env.NOTIFY_EMAIL],
    reply_to: d.email,
    subject: `Nuovo ordine ${o.codice}: ${r.quantita} × ${nomeModello(d.modello)} — ${prezzoTesto(r.totaleCent)}`,
    text,
    html: pagina(`Nuovo ordine ${o.codice}`, righe, `Rispondi a questa email per scrivere direttamente al cliente.`),
  };
}

/** email al cliente: conferma di ricezione e cosa succede ora */
export function confermaOrdine(env: Env, o: OrdineSalvato): Messaggio {
  const { dati: d, riepilogo: r } = o;
  const righe: [string, string][] = [
    ["Ordine", `<strong>${esc(o.codice)}</strong>`],
    ["Modello", esc(nomeModello(d.modello))],
    ["Quantità", `${r.quantita} pezzi a ${esc(formatEuro(r.unitarioCent))} l'uno`],
    ["Bozza 3D", "gratuita"],
    ["Spedizione", r.spedizioneCent > 0 ? esc(formatEuro(r.spedizioneCent)) : "inclusa"],
    ["Totale", `<strong>${esc(prezzoTesto(r.totaleCent))}</strong>`],
    ["Consegna", esc(CONSEGNA.testo)],
  ];
  const text = [
    `Ordine ricevuto: ti mandiamo la bozza 3D ${CONSEGNA.bozza}.`,
    ``,
    `Ordine ${o.codice}`,
    `${r.quantita} × ${nomeModello(d.modello)} a ${formatEuro(r.unitarioCent)} l'uno`,
    `Spedizione: ${r.spedizioneCent > 0 ? formatEuro(r.spedizioneCent) : "inclusa"}`,
    `Totale: ${prezzoTesto(r.totaleCent)}`,
    `Consegna: ${CONSEGNA.testo}.`,
    ``,
    `La produzione parte solo dopo che hai approvato la bozza.`,
    `Per qualsiasi domanda rispondi a questa email, indicando il codice ordine.`,
    `${SITO.nome}, ${SITO.poweredBy}`,
  ].join("\n");
  return {
    to: [d.email],
    reply_to: env.MAIL_REPLY_TO || env.NOTIFY_EMAIL,
    subject: `Ordine ricevuto ${o.codice} — ${SITO.nome}`,
    text,
    html: pagina(
      `Ordine ricevuto: ti mandiamo la bozza 3D ${CONSEGNA.bozza}.`,
      righe,
      `La produzione parte solo dopo che hai approvato la bozza. Per qualsiasi domanda rispondi a questa email indicando il codice ordine.`,
    ),
  };
}

export interface RichiestaSalvata {
  codice: string;
  dati: DatiProgetto;
  allegati: { nome: string; dimensione: number }[];
  baseUrl: string;
}

export function notificaRichiesta(env: Env, q: RichiestaSalvata): Messaggio {
  const { dati: d } = q;
  const link = `${q.baseUrl}/admin?richiesta=${encodeURIComponent(q.codice)}`;
  const righe: [string, string][] = [
    ["Codice", `<strong>${esc(q.codice)}</strong>`],
    ["Nome", esc(d.nome)],
    ["Azienda", esc(d.azienda)],
    ["Email", `<a href="mailto:${esc(d.email)}">${esc(d.email)}</a>`],
    ["Telefono", esc(d.telefono)],
    ["Quantità indicativa", String(d.quantita)],
    ["Progetto", aCapo(d.descrizione)],
    ["Allegati", q.allegati.length ? q.allegati.map((a) => `${esc(a.nome)} (${kb(a.dimensione)})`).join("<br>") + ` — <a href="${esc(link)}">apri nell'area riservata</a>` : "nessuno"],
  ];
  const text = [
    `Nuova richiesta di progetto ${q.codice}`,
    `Nome: ${d.nome}`,
    `Azienda: ${d.azienda}`,
    `Email: ${d.email}`,
    `Telefono: ${d.telefono}`,
    `Quantità indicativa: ${d.quantita}`,
    `Progetto: ${d.descrizione}`,
    `Allegati: ${q.allegati.length ? q.allegati.map((a) => `${a.nome} (${kb(a.dimensione)})`).join(", ") + " — " + link : "nessuno"}`,
  ].join("\n");
  return {
    to: [env.NOTIFY_EMAIL],
    reply_to: d.email,
    subject: `Nuova richiesta di progetto ${q.codice}: ${d.azienda}`,
    text,
    html: pagina(`Nuova richiesta di progetto ${q.codice}`, righe, `Rispondi a questa email per scrivere direttamente al cliente.`),
  };
}

export function confermaRichiesta(env: Env, q: RichiestaSalvata): Messaggio {
  const text = [
    `Abbiamo ricevuto la tua richiesta (${q.codice}).`,
    ``,
    `Ti rispondiamo il prima possibile per parlare del tuo progetto.`,
    `Per aggiungere dettagli rispondi a questa email indicando il codice.`,
    `${SITO.nome}, ${SITO.poweredBy}`,
  ].join("\n");
  return {
    to: [q.dati.email],
    reply_to: env.MAIL_REPLY_TO || env.NOTIFY_EMAIL,
    subject: `Richiesta ricevuta ${q.codice} — ${SITO.nome}`,
    text,
    html: pagina(
      "Abbiamo ricevuto la tua richiesta",
      [
        ["Codice", `<strong>${esc(q.codice)}</strong>`],
        ["Cosa succede ora", "Ti rispondiamo il prima possibile per parlare del tuo progetto."],
      ],
      `Per aggiungere dettagli rispondi a questa email indicando il codice.`,
    ),
  };
}

export { ETICHETTE_STATO };
