/**
 * Validazione dei moduli — UNICA implementazione, usata dal server (che decide)
 * e dalla pagina (solo per mostrare gli errori prima dell'invio).
 * Nessuna dipendenza: funziona in browser, in Cloudflare Workers e in Node.
 */
import { LIMITI, QUANTITA, quantitaValida, trovaModello, type ModelloId, type Quantita } from "./config.ts";

export type Errori = Record<string, string>;

/* ------------------------------ testo ------------------------------ */

/** una riga: spazi multipli e a-capo diventano uno spazio */
export function riga(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
}

/** più righe: normalizza gli a-capo, toglie i caratteri di controllo, al massimo una riga vuota di seguito */
export function testo(v: unknown): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .split("\n")
    .map((r) => r.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const EMAIL = /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:]{2,}$/;
export const emailValida = (e: string) => e.length <= 254 && EMAIL.test(e);

/** telefono italiano o estero: cifre, +, spazi, trattini, punti, parentesi; almeno 6 cifre */
export function telefonoValido(t: string): boolean {
  if (t.length < 6 || t.length > 25) return false;
  if (!/^\+?[0-9 ()./-]+$/.test(t)) return false;
  return (t.match(/[0-9]/g) ?? []).length >= 6;
}

/** Partita IVA italiana: 11 cifre (prefisso IT ammesso) con cifra di controllo. Ritorna le sole cifre o null. */
export function partitaIvaValida(v: string): string | null {
  const s = v.replace(/[\s.-]/g, "").toUpperCase().replace(/^IT/, "");
  if (!/^[0-9]{11}$/.test(s) || /^0+$/.test(s)) return null;
  let somma = 0;
  for (let i = 0; i < 10; i++) {
    let c = Number(s[i]);
    if (i % 2 === 1) {
      c *= 2;
      if (c > 9) c -= 9;
    }
    somma += c;
  }
  return (10 - (somma % 10)) % 10 === Number(s[10]) ? s : null;
}

/** Codice destinatario SDI (7 caratteri) oppure PEC. Ritorna il valore normalizzato o null. */
export function sdiOPecValido(v: string): string | null {
  const s = v.trim();
  if (/^[A-Za-z0-9]{7}$/.test(s)) return s.toUpperCase();
  const pec = s.toLowerCase();
  return emailValida(pec) ? pec : null;
}

/** "verde e rosa" / "verde, rosa" -> ["verde","rosa"]; vuoto -> [] */
export function dividiColori(v: string): string[] {
  return v
    .split(/[,;/+&]|\s+e\s+/i)
    .map((c) => c.trim())
    .filter(Boolean);
}

/* ------------------------------ moduli ------------------------------ */

export interface DatiOrdine {
  modello: ModelloId;
  quantita: Quantita;
  colori: string;
  ragioneSociale: string;
  partitaIva: string;
  sdiPec: string;
  indirizzo: string;
  email: string;
  telefono: string;
  note: string;
}

export interface DatiProgetto {
  nome: string;
  azienda: string;
  email: string;
  telefono: string;
  descrizione: string;
  quantita: number;
}

type Grezzo = Record<string, unknown>;
const lunghezza = (s: string, min: number, max: number, nome: string, e: Errori, campo: string) => {
  if (s.length < min) e[campo] = min <= 1 ? `${nome} obbligatorio.` : `${nome}: almeno ${min} caratteri.`;
  else if (s.length > max) e[campo] = `${nome}: al massimo ${max} caratteri.`;
};

export function validaOrdine(g: Grezzo): { ok: true; dati: DatiOrdine } | { ok: false; errori: Errori } {
  const e: Errori = {};
  const modello = riga(g.modello);
  if (!trovaModello(modello)) e.modello = "Scegli un modello.";
  const q = Number(riga(g.quantita));
  if (!Number.isInteger(q) || !quantitaValida(q)) e.quantita = `Scegli una quantità: ${QUANTITA.join(", ")}.`;

  const colori = riga(g.colori);
  if (colori) {
    const lista = dividiColori(colori);
    if (lista.length > LIMITI.coloriMax) e.colori = `Indica al massimo ${LIMITI.coloriMax} colori.`;
    else if (lista.some((c) => c.length > 30) || colori.length > 80) e.colori = "Descrizione dei colori troppo lunga.";
  }

  const ragioneSociale = riga(g.ragioneSociale);
  lunghezza(ragioneSociale, 2, 150, "Ragione sociale", e, "ragioneSociale");

  const piva = partitaIvaValida(riga(g.partitaIva));
  if (!piva) e.partitaIva = "Partita IVA non valida (11 cifre).";

  const sdi = sdiOPecValido(riga(g.sdiPec));
  if (!sdi) e.sdiPec = "Inserisci il codice SDI (7 caratteri) oppure la PEC.";

  const indirizzo = testo(g.indirizzo);
  lunghezza(indirizzo, 10, 400, "Indirizzo di spedizione", e, "indirizzo");

  const email = riga(g.email).toLowerCase();
  if (!emailValida(email)) e.email = "Email non valida.";
  const telefono = riga(g.telefono);
  if (!telefonoValido(telefono)) e.telefono = "Telefono non valido.";

  const note = testo(g.note);
  if (note.length > 1000) e.note = "Note: al massimo 1000 caratteri.";

  if (riga(g.privacy) !== "on" && riga(g.privacy) !== "true") e.privacy = "Per procedere serve il consenso alla privacy.";

  if (Object.keys(e).length) return { ok: false, errori: e };
  return {
    ok: true,
    dati: {
      modello: modello as ModelloId,
      quantita: q as Quantita,
      colori,
      ragioneSociale,
      partitaIva: piva!,
      sdiPec: sdi!,
      indirizzo,
      email,
      telefono,
      note,
    },
  };
}

export function validaProgetto(g: Grezzo): { ok: true; dati: DatiProgetto } | { ok: false; errori: Errori } {
  const e: Errori = {};
  const nome = riga(g.nome);
  lunghezza(nome, 2, 100, "Nome", e, "nome");
  const azienda = riga(g.azienda);
  lunghezza(azienda, 2, 150, "Azienda", e, "azienda");
  const email = riga(g.email).toLowerCase();
  if (!emailValida(email)) e.email = "Email non valida.";
  const telefono = riga(g.telefono);
  if (!telefonoValido(telefono)) e.telefono = "Telefono non valido.";
  const descrizione = testo(g.descrizione);
  lunghezza(descrizione, 10, 3000, "Descrizione", e, "descrizione");
  const quantita = Number(riga(g.quantita));
  if (!Number.isInteger(quantita) || quantita < 1 || quantita > LIMITI.quantitaProgettoMax)
    e.quantita = "Indica una quantità indicativa (numero intero).";
  if (riga(g.privacy) !== "on" && riga(g.privacy) !== "true") e.privacy = "Per procedere serve il consenso alla privacy.";
  if (Object.keys(e).length) return { ok: false, errori: e };
  return { ok: true, dati: { nome, azienda, email, telefono, descrizione, quantita } };
}

/* ------------------------------ file ------------------------------ */

export function estensione(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i < 0 ? "" : nome.slice(i + 1).toLowerCase();
}

/** nome file pulito per database/email: niente percorsi né caratteri strani, al massimo 120 caratteri */
export function nomeFileSicuro(nome: string): string {
  const base = nome.split(/[\\/]/).pop() ?? "file";
  const pulito = base.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/\s+/g, " ").trim();
  return (pulito || "file").slice(-120);
}

export const TIPO_PER_ESTENSIONE: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  svg: "image/svg+xml",
  ai: "application/postscript",
  stl: "model/stl",
  "3mf": "model/3mf",
};

const ascii = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join("");

/**
 * Controlla un file caricato: estensione ammessa, dimensione, contenuto coerente con l'estensione
 * (le prime righe del file devono corrispondere al formato dichiarato). Ritorna un messaggio o null.
 */
export function erroreFile(tipo: "logo" | "allegato", nome: string, dimensione: number, testa: Uint8Array): string | null {
  const ammesse = tipo === "logo" ? LIMITI.logoEstensioni : LIMITI.allegatiEstensioni;
  const maxMB = tipo === "logo" ? LIMITI.logoMaxMB : LIMITI.allegatoMaxMB;
  const ext = estensione(nome);
  if (!ammesse.includes(ext)) return `Formato non accettato. Usa: ${ammesse.filter((x) => x !== "jpeg").join(", ").toUpperCase()}.`;
  if (dimensione <= 0) return "Il file è vuoto.";
  if (dimensione > maxMB * 1024 * 1024) return `Il file supera ${maxMB} MB.`;
  const t = ascii(testa);
  const inizia = (...p: number[]) => p.every((v, i) => testa[i] === v);
  switch (ext) {
    case "png":
      return inizia(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? null : "Il file non è un PNG valido.";
    case "jpg":
    case "jpeg":
      return inizia(0xff, 0xd8, 0xff) ? null : "Il file non è un JPG valido.";
    case "pdf":
      return t.includes("%PDF-") ? null : "Il file non è un PDF valido.";
    case "ai":
      return t.includes("%PDF-") || t.startsWith("%!PS") ? null : "Il file non è un AI valido.";
    case "svg": {
      if (!/<svg[\s>]/i.test(t)) return "Il file non è un SVG valido.";
      return /<script/i.test(t) ? "L'SVG contiene script e non è accettato." : null;
    }
    case "stl":
      return null; // binario o testuale: nessuna firma affidabile
    case "3mf":
      return inizia(0x50, 0x4b) ? null : "Il file non è un 3MF valido."; // è un archivio zip
    default:
      return "Formato non accettato.";
  }
}
