/**
 * Verifica dell'accesso all'area riservata.
 *
 * Cloudflare Access sta DAVANTI al sito e, dopo il login, aggiunge a ogni richiesta l'intestazione
 * `Cf-Access-Jwt-Assertion`: un token firmato da Cloudflare. Qui NON ci si fida dell'intestazione:
 * si controlla la firma con le chiavi pubbliche del team, l'emittente, l'applicazione (aud), la scadenza
 * e che l'email sia nell'elenco autorizzato. Se manca anche solo una cosa, o la configurazione è
 * incompleta, la risposta è "no": l'area è chiusa per impostazione predefinita.
 */
import type { Env } from "./tipi.ts";

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
}
export interface ConfigAccess {
  teamDomain: string;
  aud: string;
  emails: string[];
  certsUrl?: string;
}
export type OttieniChiavi = (cfg: ConfigAccess, ricarica: boolean) => Promise<Jwk[]>;

/** Ritorna la configurazione, oppure null se manca qualcosa (allora tutto resta chiuso). */
export function configDa(env: Pick<Env, "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD" | "ADMIN_EMAILS" | "ACCESS_CERTS_URL">): ConfigAccess | null {
  const teamDomain = (env.ACCESS_TEAM_DOMAIN ?? "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase();
  const aud = (env.ACCESS_AUD ?? "").trim();
  const emails = (env.ADMIN_EMAILS ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!teamDomain || !aud || emails.length === 0) return null;
  return { teamDomain, aud, emails, certsUrl: env.ACCESS_CERTS_URL?.trim() || undefined };
}

const dalBase64Url = (s: string): Uint8Array => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const jsonDa = (s: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(dalBase64Url(s)));

let cache: { url: string; chiavi: Jwk[]; scade: number } | null = null;
const DURATA_CACHE_MS = 10 * 60 * 1000;

const chiaviDiCloudflare: OttieniChiavi = async (cfg, ricarica) => {
  const url = cfg.certsUrl ?? `https://${cfg.teamDomain}/cdn-cgi/access/certs`;
  if (!ricarica && cache && cache.url === url && cache.scade > Date.now()) return cache.chiavi;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`chiavi Access non raggiungibili (${r.status})`);
  const j = (await r.json()) as { keys?: Jwk[] };
  const chiavi = (j.keys ?? []).filter((k) => k.kty === "RSA" && k.kid && k.n && k.e);
  cache = { url, chiavi, scade: Date.now() + DURATA_CACHE_MS };
  return chiavi;
};

export type EsitoToken = { ok: true; email: string } | { ok: false; motivo: string; email?: string };

/**
 * Controlla un token e, se lo rifiuta, dice PERCHÉ (solo come codice, mai i dati del token).
 * `ottieni` e `adesso` si possono sostituire nei test.
 */
export async function verificaTokenDettagliata(
  token: string,
  cfg: ConfigAccess,
  ottieni: OttieniChiavi = chiaviDiCloudflare,
  adesso: number = Date.now(),
): Promise<EsitoToken> {
  try {
    const parti = token.split(".");
    if (parti.length !== 3 || parti.some((p) => !p) || token.length > 8192) return { ok: false, motivo: "formato" };
    const [h, p, f] = parti;
    const intestazione = jsonDa(h);
    // Solo RS256: rifiuta "none" e gli attacchi in cui si cambia algoritmo (es. HS256 con la chiave pubblica)
    if (intestazione.alg !== "RS256" || typeof intestazione.kid !== "string") return { ok: false, motivo: "algoritmo" };

    let jwk = (await ottieni(cfg, false)).find((k) => k.kid === intestazione.kid);
    if (!jwk) jwk = (await ottieni(cfg, true)).find((k) => k.kid === intestazione.kid); // le chiavi ruotano
    if (!jwk) return { ok: false, motivo: "chiave-sconosciuta" };

    const chiave = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const firmaValida = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", chiave, dalBase64Url(f), new TextEncoder().encode(`${h}.${p}`));
    if (!firmaValida) return { ok: false, motivo: "firma" };

    // da qui la firma è valida: il token l'ha davvero emesso Cloudflare Access del team indicato
    const c = jsonDa(p);
    const emailToken = typeof c.email === "string" ? c.email.trim().toLowerCase() : undefined;
    if (c.iss !== `https://${cfg.teamDomain}`) return { ok: false, motivo: "emittente", email: emailToken };
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!aud.includes(cfg.aud)) return { ok: false, motivo: "applicazione-aud", email: emailToken };
    if (typeof c.exp !== "number" || c.exp * 1000 < adesso - 30_000) return { ok: false, motivo: "scaduto", email: emailToken };
    if (typeof c.nbf === "number" && c.nbf * 1000 > adesso + 30_000) return { ok: false, motivo: "non-ancora-valido", email: emailToken };
    if (!emailToken) return { ok: false, motivo: "senza-email" }; // i "service token" non hanno email: non ammessi
    if (!cfg.emails.includes(emailToken)) return { ok: false, motivo: "email-non-autorizzata", email: emailToken };
    return { ok: true, email: emailToken };
  } catch {
    return { ok: false, motivo: "errore" };
  }
}

/** Controlla un token. Ritorna l'email dell'utente oppure null. */
export async function verificaToken(token: string, cfg: ConfigAccess, ottieni: OttieniChiavi = chiaviDiCloudflare, adesso: number = Date.now()): Promise<{ email: string } | null> {
  const r = await verificaTokenDettagliata(token, cfg, ottieni, adesso);
  return r.ok ? { email: r.email } : null;
}

/** Il token di Access: dall'intestazione che Access aggiunge, altrimenti dal cookie CF_Authorization (stesso token firmato). */
export function tokenDa(request: Request): string | null {
  const h = request.headers.get("cf-access-jwt-assertion");
  if (h) return h;
  const m = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(request.headers.get("cookie") ?? "");
  return m ? m[1] : null;
}

/** Controlla la richiesta in arrivo. null = non autorizzata. */
export async function autorizza(request: Request, env: Env): Promise<{ email: string } | null> {
  const cfg = configDa(env);
  if (!cfg) return null;
  const token = tokenDa(request);
  if (!token) return null;
  return verificaToken(token, cfg);
}
