/// <reference types="@cloudflare/workers-types" />

/** Collegamenti (bindings), segreti e variabili del progetto Cloudflare Pages. */
export interface Env {
  /** binding D1 — Settings > Bindings > D1 database, nome variabile: DB */
  DB: D1Database;
  /** binding R2 — Settings > Bindings > R2 bucket, nome variabile: FILES */
  FILES: R2Bucket;

  /** segreti (Settings > Variables and Secrets, tipo "Secret") */
  TURNSTILE_SECRET: string;
  RESEND_API_KEY: string;

  /** variabili normali */
  NOTIFY_EMAIL: string; // a chi arriva la notifica di ogni ordine/richiesta
  MAIL_FROM: string; // es. "La Fabbrica dei Portachiavi <ordini@lafabbricadeiportachiavi.it>"
  MAIL_REPLY_TO?: string; // a chi risponde il cliente (default: NOTIFY_EMAIL)
  SITE_URL?: string; // es. https://lafabbricadeiportachiavi.it (default: origine della richiesta)

  /** chiave PUBBLICA di Turnstile (vale anche il vecchio nome VITE_TURNSTILE_SITE_KEY) */
  TURNSTILE_SITE_KEY?: string;
  VITE_TURNSTILE_SITE_KEY?: string;

  /** Area riservata: dominio del team Cloudflare Access (es. "miosito.cloudflareaccess.com") */
  ACCESS_TEAM_DOMAIN?: string;
  /** "Application Audience (AUD) Tag" dell'applicazione Access che protegge /admin */
  ACCESS_AUD?: string;
  /** email autorizzate, separate da virgola (oltre ad Access, il codice controlla anche questa lista) */
  ADMIN_EMAILS?: string;

  /** solo per le prove in locale: puntano a server finti al posto di Resend e Turnstile */
  RESEND_API_URL?: string;
  TURNSTILE_VERIFY_URL?: string;
  ACCESS_CERTS_URL?: string;
}

export type Contesto = EventContext<Env, string, Record<string, unknown>>;
