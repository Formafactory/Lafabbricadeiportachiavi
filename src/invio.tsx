import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

/** Chiave pubblica di Turnstile incorporata nella build (facoltativa: se manca la chiede al server). */
const CHIAVE_BUILD = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

/** La chiave pubblica di Turnstile: dalla build se c'è, altrimenti da /api/config. Non è un segreto. */
export function useChiaveTurnstile(): string | undefined {
  const [chiave, setChiave] = useState<string | undefined>(CHIAVE_BUILD || undefined);
  useEffect(() => {
    if (chiave) return;
    let vivo = true;
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { turnstileSiteKey?: string | null } | null) => {
        if (vivo && j?.turnstileSiteKey) setChiave(j.turnstileSiteKey);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [chiave]);
  return chiave;
}

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id?: string): void;
  remove(id?: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPronto: Promise<void> | null = null;
function caricaScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptPronto ??= new Promise<void>((ok, ko) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => {
      scriptPronto = null;
      ko(new Error("Turnstile non raggiungibile"));
    };
    document.head.appendChild(s);
  });
  return scriptPronto;
}

export interface TurnstileHandle {
  reset(): void;
}

/** Casella anti-spam di Cloudflare. Il token si legge con `onToken` e va rigenerato dopo ogni invio (reset). */
export const Turnstile = forwardRef<TurnstileHandle, { siteKey: string; onToken: (t: string) => void; onErrore?: () => void }>(function Turnstile(
  { siteKey, onToken, onErrore },
  ref,
) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  useImperativeHandle(ref, () => ({
    reset() {
      onToken("");
      if (id.current && window.turnstile) window.turnstile.reset(id.current);
    },
  }));
  useEffect(() => {
    if (!box.current) return;
    let vivo = true;
    caricaScript()
      .then(() => {
        if (!vivo || !box.current || !window.turnstile) return;
        id.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          language: "it",
          callback: (t: string) => onToken(t),
          "expired-callback": () => onToken(""),
          "error-callback": () => {
            onToken("");
            onErrore?.();
          },
        });
      })
      .catch(() => onErrore?.());
    return () => {
      vivo = false;
      if (id.current && window.turnstile) window.turnstile.remove(id.current);
      id.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);
  return <div ref={box} className="ts-box" />;
});

export type Risposta =
  | { ok: true; codice: string; emailCliente: boolean }
  | { ok: false; errore: string; errori: Record<string, string> };

/** Invia il modulo (con i file) al server. Non lancia mai: ritorna sempre una risposta leggibile. */
export async function inviaModulo(url: string, form: HTMLFormElement, extra: Record<string, string>, token: string): Promise<Risposta> {
  const fd = new FormData(form);
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  fd.set("cf-turnstile-response", token);
  try {
    const r = await fetch(url, { method: "POST", body: fd });
    const j = (await r.json().catch(() => null)) as
      | { ok?: boolean; codice?: string; emailCliente?: boolean; errore?: string; errori?: Record<string, string> }
      | null;
    if (r.ok && j?.ok && j.codice) return { ok: true, codice: j.codice, emailCliente: j.emailCliente === true };
    return {
      ok: false,
      errore: j?.errore ?? (r.status === 413 ? "Il file è troppo grande." : "Qualcosa non ha funzionato. Riprova tra poco."),
      errori: j?.errori ?? {},
    };
  } catch {
    return { ok: false, errore: "Connessione assente o instabile. Riprova.", errori: {} };
  }
}
