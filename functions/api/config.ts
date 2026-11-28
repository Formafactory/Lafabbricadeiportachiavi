import type { Env } from "../_lib/tipi.ts";
import { json } from "../_lib/risposte.ts";

/**
 * Configurazione pubblica per la pagina. Oggi: la chiave PUBBLICA di Turnstile (site key).
 * Si legge a ogni apertura, così non dipende dalla build e si cambia senza rifare il sito.
 * Non espone mai segreti.
 */
export const onRequestGet: PagesFunction<Env> = async ({ env }) =>
  json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY || env.VITE_TURNSTILE_SITE_KEY || null });
