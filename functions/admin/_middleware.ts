import type { Env } from "../_lib/tipi.ts";
import { autorizza } from "../_lib/access.ts";

/** Davanti alla pagina /admin: senza accesso valido non si serve nemmeno la pagina. */
export const onRequest: PagesFunction<Env> = async (ctx) => {
  const a = await autorizza(ctx.request, ctx.env);
  if (!a) {
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Accesso non consentito</title><p style="font-family:sans-serif;padding:2rem">Accesso non consentito.</p>',
      { status: 403, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
    );
  }
  const r = await ctx.next();
  const out = new Response(r.body, r);
  out.headers.set("cache-control", "no-store");
  out.headers.set("x-robots-tag", "noindex, nofollow");
  return out;
};
