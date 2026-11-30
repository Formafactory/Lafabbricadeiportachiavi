import type { Env } from "../_lib/tipi.ts";
import { json } from "../_lib/risposte.ts";
import { configDa, tokenDa, verificaTokenDettagliata } from "../_lib/access.ts";

/**
 * TEMPORANEO: spiega perché l'area riservata rifiuta un accesso. Non mostra mai segreti né dati del token:
 * solo "impostato / mancante", la forma dei valori e un codice del motivo. Si toglie appena l'area funziona.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const team = (env.ACCESS_TEAM_DOMAIN ?? "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase();
  const aud = (env.ACCESS_AUD ?? "").trim();
  const emails = (env.ADMIN_EMAILS ?? "").split(/[,;\s]+/).filter(Boolean);
  const cfg = configDa(env);
  const token = tokenDa(request);
  const esito = !cfg ? { ok: false, motivo: "configurazione-incompleta" } : !token ? { ok: false, motivo: "nessun-token-ricevuto" } : await verificaTokenDettagliata(token, cfg);
  return json({
    configurazione: {
      ACCESS_TEAM_DOMAIN: team ? { impostato: true, formatoCorretto: /^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team), valore: team } : { impostato: false },
      ACCESS_AUD: aud ? { impostato: true, lunghezza: aud.length, soloEsadecimale: /^[0-9a-f]+$/i.test(aud) } : { impostato: false },
      ADMIN_EMAILS: { impostato: emails.length > 0, quante: emails.length },
    },
    richiesta: {
      intestazioneAccess: !!request.headers.get("cf-access-jwt-assertion"),
      cookieAccess: /CF_Authorization=/.test(request.headers.get("cookie") ?? ""),
    },
    esito: esito.ok ? { ok: true } : { ok: false, motivo: esito.motivo, emailNelToken: (esito as { email?: string }).email ?? null },
  });
};
