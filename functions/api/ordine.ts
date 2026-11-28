import type { Env } from "../_lib/tipi.ts";
import { errore, json, stessaOrigine } from "../_lib/risposte.ts";
import { verificaTurnstile } from "../_lib/turnstile.ts";
import { leggiFile, salvaOrdine, type FileLetto } from "../_lib/salva.ts";
import { LIMITI } from "../../shared/config.ts";
import { riga, validaOrdine } from "../../shared/validazione.ts";

const MAX_CORPO = (LIMITI.logoMaxMB + 1) * 1024 * 1024; // logo + campi di testo

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!stessaOrigine(request)) return errore(403, "Richiesta non consentita.");
  const lun = Number(request.headers.get("content-length") ?? 0);
  if (lun > MAX_CORPO) return errore(413, `Il file supera ${LIMITI.logoMaxMB} MB.`, { errori: { logo: `Il file supera ${LIMITI.logoMaxMB} MB.` } });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errore(400, "Richiesta non valida.");
  }

  // trappola per i bot: questo campo è nascosto, un utente vero lo lascia vuoto. Si finge che sia andata bene.
  if (riga(form.get("sito_web"))) return json({ ok: true, codice: "FP-000000" });

  const grezzo: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") grezzo[k] = v;

  const v = validaOrdine(grezzo);
  const errori: Record<string, string> = v.ok ? {} : { ...v.errori };

  const f = form.get("logo");
  let logo: FileLetto | null = null;
  if (!(f instanceof File) || f.size === 0) errori.logo = "Carica il logo.";
  else {
    const l = await leggiFile(f, "logo");
    if (typeof l === "string") errori.logo = l;
    else logo = l;
  }
  if (Object.keys(errori).length || !v.ok || !logo) return errore(422, "Controlla i campi evidenziati.", { errori });

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await verificaTurnstile(riga(grezzo["cf-turnstile-response"]), ip, env)))
    return errore(403, "Verifica anti-spam non superata. Riprova.", { antispam: true });

  try {
    const baseUrl = (env.SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
    const o = await salvaOrdine(env, v.dati, logo, baseUrl);
    return json({ ok: true, codice: o.codice, emailCliente: o.emailCliente });
  } catch (e) {
    console.error("salvataggio ordine fallito", String(e));
    return errore(500, "Non siamo riusciti a registrare l'ordine. Riprova tra poco o scrivici.");
  }
};

// qualsiasi altro metodo: non ammesso
export const onRequest: PagesFunction<Env> = async () => errore(405, "Metodo non consentito.");
