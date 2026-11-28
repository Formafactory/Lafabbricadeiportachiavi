import type { Env } from "../../_lib/tipi.ts";
import { errore, json } from "../../_lib/risposte.ts";
import { STATI_ORDINE, STATI_RICHIESTA } from "../../../shared/config.ts";

const CODICE = /^(FP|PR)-[A-Z2-9]{6}$/;

/** Cambia lo stato di un ordine o di una richiesta: { tipo: "ordine"|"richiesta", codice, stato } */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let b: { tipo?: unknown; codice?: unknown; stato?: unknown };
  try {
    b = await request.json();
  } catch {
    return errore(400, "Richiesta non valida.");
  }
  const tipo = b.tipo === "richiesta" ? "richiesta" : b.tipo === "ordine" ? "ordine" : null;
  const codice = typeof b.codice === "string" ? b.codice : "";
  const stato = typeof b.stato === "string" ? b.stato : "";
  if (!tipo || !CODICE.test(codice) || codice.startsWith(tipo === "ordine" ? "PR" : "FP")) return errore(422, "Dati non validi.");
  const ammessi: readonly string[] = tipo === "ordine" ? STATI_ORDINE : STATI_RICHIESTA;
  if (!ammessi.includes(stato)) return errore(422, "Stato non valido.");
  const r = await env.DB.prepare(`UPDATE ${tipo === "ordine" ? "ordini" : "richieste"} SET stato = ? WHERE codice = ?`).bind(stato, codice).run();
  if (!r.meta.changes) return errore(404, "Non trovato.");
  return json({ ok: true, codice, stato });
};
