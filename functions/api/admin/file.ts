import type { Env } from "../../_lib/tipi.ts";
import { errore } from "../../_lib/risposte.ts";
import { nomeFileSicuro } from "../../../shared/validazione.ts";

const CODICE = /^(FP|PR)-[A-Z2-9]{6}$/;

/**
 * Scarica il logo di un ordine (?tipo=ordine&codice=FP-…) o un allegato di una richiesta
 * (?tipo=allegato&codice=PR-…&id=N). La chiave del file si legge SEMPRE dal database, mai dalla richiesta:
 * nessun percorso arriva dal browser. Il file è sempre servito come "da scaricare", mai da aprire nel browser.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const u = new URL(request.url);
  const tipo = u.searchParams.get("tipo");
  const codice = u.searchParams.get("codice") ?? "";
  if (!CODICE.test(codice)) return errore(404, "File non trovato.");

  let riga: { chiave: string; nome: string; tipo: string } | null = null;
  if (tipo === "ordine" && codice.startsWith("FP")) {
    riga = await env.DB.prepare("SELECT logo_chiave AS chiave, logo_nome AS nome, logo_tipo AS tipo FROM ordini WHERE codice = ?").bind(codice).first();
  } else if (tipo === "allegato" && codice.startsWith("PR")) {
    const id = parseInt(u.searchParams.get("id") ?? "", 10);
    if (!Number.isInteger(id) || id < 1) return errore(404, "File non trovato.");
    riga = await env.DB.prepare(
      "SELECT a.chiave AS chiave, a.nome AS nome, a.tipo AS tipo FROM allegati a JOIN richieste r ON r.id = a.richiesta_id WHERE r.codice = ? AND a.id = ?",
    )
      .bind(codice, id)
      .first();
  }
  if (!riga) return errore(404, "File non trovato.");

  const oggetto = await env.FILES.get(riga.chiave);
  if (!oggetto) return errore(404, "File non trovato nello spazio file.");

  const nome = nomeFileSicuro(riga.nome);
  const ascii = nome.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return new Response(oggetto.body, {
    headers: {
      // gli SVG sono testo con possibili script: si scaricano come file generico
      "content-type": riga.tipo === "image/svg+xml" || !riga.tipo ? "application/octet-stream" : riga.tipo,
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "content-length": String(oggetto.size),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, no-store",
    },
  });
};
