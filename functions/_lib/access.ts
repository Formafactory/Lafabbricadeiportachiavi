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

/**
 * Controlla un token. Ritorna l'email dell'utente oppure null.
 * `ottieni` e `adesso` si possono sostituire nei test.
 */
export async function verificaToken(
  token: string,
  cfg: ConfigAccess,
  ottieni: OttieniChiavi = chiaviDiCloudflare,
  adesso: number = Date.now(),
): Promise<{ email: string } | null> {
  try {
    const parti = token.split(".");
    if (parti.length !== 3 || parti.some((p) => !p) || token.length > 8192) return null;
    const [h, p, f] = parti;
    const intestazione = jsonDa(h);
    // Solo RS256: rifiuta "none" e gli attacchi in cui si cambia algoritmo (es. HS256 con la chiave pubblica)
    if (intestazione.alg !== "RS256" || typeof intestazione.kid !== "string") return null;

    let jwk = (await ottieni(cfg, false)).find((k) => k.kid === intestazione.kid);
    if (!jwk) jwk = (await ottieni(cfg, true)).find((k) => k.kid === intestazione.kid); // le chiavi ruotano
    if (!jwk) return null;

    const chiave = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const firmaValida = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", chiave, dalBase64Url(f), new TextEncoder().encode(`${h}.${p}`));
    if (!firmaValida) return null;

    const c = jsonDa(p);
    if (c.iss !== `https://${cfg.teamDomain}`) return null;
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!aud.includes(cfg.aud)) return null;
    if (typeof c.exp !== "number" || c.exp * 1000 < adesso - 30_000) return null;
    if (typeof c.nbf === "number" && c.nbf * 1000 > adesso + 30_000) return null;
    if (typeof c.email !== "string") return null; // i "service token" non hanno email: non ammessi
    const email = c.email.trim().toLowerCase();
    if (!cfg.emails.includes(email)) return null;
    return { email };
  } catch {
    return null;
  }
}

/** Controlla la richiesta in arrivo. null = non autorizzata. */
export async function autorizza(request: Request, env: Env): Promise<{ email: string } | null> {
  const cfg = configDa(env);
  if (!cfg) return null;
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return null;
  return verificaToken(token, cfg);
}
