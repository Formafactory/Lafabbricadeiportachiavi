import type { Env } from "../../_lib/tipi.ts";
import { autorizza } from "../../_lib/access.ts";
import { errore, stessaOrigine } from "../../_lib/risposte.ts";

/**
 * Davanti a TUTTE le funzioni /api/admin: accesso valido obbligatorio.
 * Le richieste che modificano dati devono inoltre arrivare dalla stessa origine come JSON
 * (un altro sito non può farle partire usando il login già attivo nel browser: difesa CSRF).
 */
export const onRequest: PagesFunction<Env> = async (ctx) => {
  const a = await autorizza(ctx.request, ctx.env);
  if (!a) return errore(403, "Accesso non consentito.");
  if (ctx.request.method !== "GET" && ctx.request.method !== "HEAD") {
    if (!stessaOrigine(ctx.request)) return errore(403, "Richiesta non consentita.");
    if (!(ctx.request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return errore(415, "Formato non supportato.");
  }
  ctx.data.admin = a.email;
  return ctx.next();
};
