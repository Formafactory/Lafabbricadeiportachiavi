import type { Env } from "../_lib/tipi.ts";
import { json } from "../_lib/risposte.ts";

/**
 * TEMPORANEO: dice quali collegamenti e variabili il server vede,
 * senza mai mostrarne i valori (solo presente/assente). SI TOGLIE appena la configurazione è verificata.
 */
export const onRequestGet: PagesFunction<Env> = async ({ env }) =>
  json({
    collegamenti: { DB: !!env.DB, FILES: !!env.FILES },
    variabili: {
      TURNSTILE_SECRET: !!env.TURNSTILE_SECRET,
      RESEND_API_KEY: !!env.RESEND_API_KEY,
      NOTIFY_EMAIL: !!env.NOTIFY_EMAIL,
      MAIL_FROM: !!env.MAIL_FROM,
      TURNSTILE_SITE_KEY: !!env.TURNSTILE_SITE_KEY,
      VITE_TURNSTILE_SITE_KEY: !!env.VITE_TURNSTILE_SITE_KEY,
    },
    formatoRESEND: (env.RESEND_API_KEY ?? "").startsWith("re_"),
    formatoMAIL_FROM: /<[^<>@\s]+@[^<>\s]+>$/.test(env.MAIL_FROM ?? ""),
  });
