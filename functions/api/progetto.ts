import type { Env } from "../_lib/tipi.ts";
import { errore, json, stessaOrigine } from "../_lib/risposte.ts";
import { verificaTurnstile } from "../_lib/turnstile.ts";
import { leggiFile, salvaRichiesta, type FileLetto } from "../_lib/salva.ts";
import { LIMITI } from "../../shared/config.ts";
import { riga, validaProgetto } from "../../shared/validazione.ts";

const MAX_CORPO = (LIMITI.allegatiProgettoMax * LIMITI.allegatoMaxMB + 1) * 1024 * 1024;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!stessaOrigine(request)) return errore(403, "Richiesta non consentita.");
  const lun = Number(request.headers.get("content-length") ?? 0);
  if (lun > MAX_CORPO) return errore(413, "Gli allegati sono troppo grandi.", { errori: { allegati: "Gli allegati sono troppo grandi." } });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errore(400, "Richiesta non valida.");
  }
  if (riga(form.get("sito_web"))) return json({ ok: true, codice: "PR-000000" });

  const grezzo: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") grezzo[k] = v;

  const v = validaProgetto(grezzo);
  const errori: Record<string, string> = v.ok ? {} : { ...v.errori };

  // un campo file lasciato vuoto arriva comunque, come file senza nome e senza contenuto: si ignora
  const files = form.getAll("allegati").filter((x): x is File => x instanceof File && (x.size > 0 || x.name !== ""));
  const allegati: FileLetto[] = [];
  if (files.length > LIMITI.allegatiProgettoMax) errori.allegati = `Massimo ${LIMITI.allegatiProgettoMax} file.`;
  else {
    for (const f of files) {
      const l = await leggiFile(f, "allegato");
      if (typeof l === "string") {
        errori.allegati = `${f.name}: ${l}`;
        break;
      }
      allegati.push(l);
    }
  }
  if (Object.keys(errori).length || !v.ok) return errore(422, "Controlla i campi evidenziati.", { errori });

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await verificaTurnstile(riga(grezzo["cf-turnstile-response"]), ip, env)))
    return errore(403, "Verifica anti-spam non superata. Riprova.", { antispam: true });

  try {
    const baseUrl = (env.SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
    const q = await salvaRichiesta(env, v.dati, allegati, baseUrl);
    return json({ ok: true, codice: q.codice, emailCliente: q.emailCliente });
  } catch (e) {
    console.error("salvataggio richiesta fallito", String(e));
    return errore(500, "Non siamo riusciti a registrare la richiesta. Riprova tra poco o scrivici.");
  }
};

export const onRequest: PagesFunction<Env> = async () => errore(405, "Metodo non consentito.");
