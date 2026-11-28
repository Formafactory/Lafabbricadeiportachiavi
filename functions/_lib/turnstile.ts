import type { Env } from "./tipi.ts";

const URL_VERIFICA = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Verifica con Cloudflare il token anti-spam. Senza segreto configurato: SEMPRE rifiutato (mai "aperto per sbaglio"). */
export async function verificaTurnstile(token: string, ip: string | null, env: Env): Promise<boolean> {
  if (!env.TURNSTILE_SECRET || !token || token.length > 2048) return false;
  const corpo = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) corpo.set("remoteip", ip);
  try {
    const r = await fetch(env.TURNSTILE_VERIFY_URL || URL_VERIFICA, { method: "POST", body: corpo });
    if (!r.ok) return false;
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    return false;
  }
}
