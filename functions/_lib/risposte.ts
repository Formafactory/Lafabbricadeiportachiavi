const BASE = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: BASE });
export const errore = (status: number, messaggio: string, extra: Record<string, unknown> = {}) =>
  json({ ok: false, errore: messaggio, ...extra }, status);

/**
 * Difesa da invii da altri siti (CSRF): il browser manda l'intestazione Origin nei POST;
 * accettiamo solo la stessa origine del sito.
 */
export function stessaOrigine(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  return origin === new URL(request.url).origin;
}
