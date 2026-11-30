import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign, createHmac } from "node:crypto";
import { configDa, verificaToken, verificaTokenDettagliata, tokenDa, type ConfigAccess } from "../functions/_lib/access.ts";

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const coppia = generateKeyPairSync("rsa", { modulusLength: 2048 });
const altra = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwkDi = (k: typeof coppia, kid: string) => ({ ...(k.publicKey.export({ format: "jwk" }) as object), kid, kty: "RSA" }) as { kid: string; kty: string; n: string; e: string };

const cfg: ConfigAccess = { teamDomain: "prova.cloudflareaccess.com", aud: "aud-1", emails: ["titolare@example.test"] };
const ADESSO = 1_800_000_000_000;
const chiavi = async () => [jwkDi(coppia, "k1")];

function firma(claims: Record<string, unknown>, { chiave = coppia, kid = "k1", alg = "RS256" } = {}) {
  const h = b64u(JSON.stringify({ alg, kid, typ: "JWT" }));
  const p = b64u(JSON.stringify(claims));
  const s = createSign("RSA-SHA256");
  s.update(`${h}.${p}`);
  return `${h}.${p}.${s.sign(chiave.privateKey).toString("base64url")}`;
}
const buoni = () => ({ iss: "https://prova.cloudflareaccess.com", aud: ["aud-1"], email: "Titolare@Example.test", exp: ADESSO / 1000 + 600, iat: ADESSO / 1000 });

test("token valido: ammesso (email in minuscolo)", async () => {
  const r = await verificaToken(firma(buoni()), cfg, chiavi, ADESSO);
  assert.deepEqual(r, { email: "titolare@example.test" });
});

test("rifiuti: firma di un'altra chiave, scaduto, aud/iss sbagliati, email non in elenco, senza email", async () => {
  const no = async (t: string) => assert.equal(await verificaToken(t, cfg, chiavi, ADESSO), null);
  await no(firma(buoni(), { chiave: altra })); // firmato da altri
  await no(firma({ ...buoni(), exp: ADESSO / 1000 - 3600 })); // scaduto
  await no(firma({ ...buoni(), aud: ["altra-app"] }));
  await no(firma({ ...buoni(), iss: "https://altro.cloudflareaccess.com" }));
  await no(firma({ ...buoni(), email: "estraneo@example.test" }));
  const { email: _e, ...senzaEmail } = buoni();
  await no(firma(senzaEmail)); // service token
  await no(firma({ ...buoni(), nbf: ADESSO / 1000 + 3600 })); // non ancora valido
  await no(firma({ ...buoni(), exp: undefined }));
});

test("rifiuti: alg 'none', HS256 firmato con la chiave pubblica, kid sconosciuto, token malformati", async () => {
  const no = async (t: string) => assert.equal(await verificaToken(t, cfg, chiavi, ADESSO), null);
  const claims = b64u(JSON.stringify(buoni()));
  await no(`${b64u(JSON.stringify({ alg: "none", kid: "k1" }))}.${claims}.`); // senza firma
  await no(`${b64u(JSON.stringify({ alg: "none", kid: "k1" }))}.${claims}.x`);
  // attacco classico: HS256 con la chiave pubblica come segreto
  const h = b64u(JSON.stringify({ alg: "HS256", kid: "k1" }));
  const pubPem = coppia.publicKey.export({ type: "spki", format: "pem" }) as string;
  const sig = createHmac("sha256", pubPem).update(`${h}.${claims}`).digest("base64url");
  await no(`${h}.${claims}.${sig}`);
  await no(firma(buoni(), { kid: "sconosciuto" }));
  for (const t of ["", "abc", "a.b", "a.b.c", "a..c", "....", "x".repeat(9000)]) await no(t);
});

test("le chiavi ruotate si ricaricano; se Cloudflare non risponde: rifiuto, nessun errore", async () => {
  let chiamate = 0;
  const ruotate = async (_c: ConfigAccess, ricarica: boolean) => {
    chiamate++;
    return ricarica ? [jwkDi(coppia, "k1")] : [];
  };
  assert.ok(await verificaToken(firma(buoni()), cfg, ruotate, ADESSO));
  assert.equal(chiamate, 2);
  const giu = async () => {
    throw new Error("rete assente");
  };
  assert.equal(await verificaToken(firma(buoni()), cfg, giu, ADESSO), null);
});

test("configurazione incompleta: tutto chiuso", () => {
  assert.equal(configDa({}), null);
  assert.equal(configDa({ ACCESS_TEAM_DOMAIN: "t.cloudflareaccess.com", ACCESS_AUD: "x" }), null); // niente email
  assert.equal(configDa({ ACCESS_TEAM_DOMAIN: "t.cloudflareaccess.com", ADMIN_EMAILS: "a@b.it" }), null); // niente aud
  assert.equal(configDa({ ACCESS_AUD: "x", ADMIN_EMAILS: "a@b.it" }), null); // niente team
  const c = configDa({ ACCESS_TEAM_DOMAIN: "https://T.cloudflareaccess.com/", ACCESS_AUD: " x ", ADMIN_EMAILS: "A@b.it, c@d.it;e@f.it" });
  assert.deepEqual(c, { teamDomain: "t.cloudflareaccess.com", aud: "x", emails: ["a@b.it", "c@d.it", "e@f.it"], certsUrl: undefined });
});

test("motivo del rifiuto: codici chiari, e l'email compare solo se la firma è valida", async () => {
  const m = async (t: string, c: ConfigAccess = cfg) => verificaTokenDettagliata(t, c, chiavi, ADESSO);
  assert.deepEqual(await m(firma(buoni())), { ok: true, email: "titolare@example.test" });
  assert.deepEqual(await m(firma({ ...buoni(), email: "altro@example.test" })), { ok: false, motivo: "email-non-autorizzata", email: "altro@example.test" });
  assert.deepEqual(await m(firma({ ...buoni(), aud: ["x"] })), { ok: false, motivo: "applicazione-aud", email: "titolare@example.test" });
  assert.deepEqual(await m(firma({ ...buoni(), iss: "https://altro.cloudflareaccess.com" })), { ok: false, motivo: "emittente", email: "titolare@example.test" });
  assert.equal((await m(firma({ ...buoni(), exp: ADESSO / 1000 - 3600 }))).ok, false);
  assert.deepEqual(await m(firma(buoni(), { chiave: altra })), { ok: false, motivo: "firma" }); // firma falsa: nessuna email rivelata
  assert.deepEqual(await m("a.b.c"), { ok: false, motivo: "errore" });
});

test("il token si legge dall'intestazione oppure dal cookie CF_Authorization", () => {
  const r = (h: Record<string, string>) => new Request("https://x.test/", { headers: h });
  assert.equal(tokenDa(r({ "cf-access-jwt-assertion": "AAA" })), "AAA");
  assert.equal(tokenDa(r({ cookie: "a=1; CF_Authorization=BBB.CCC.DDD; b=2" })), "BBB.CCC.DDD");
  assert.equal(tokenDa(r({ cookie: "CF_Authorization=EEE" })), "EEE");
  assert.equal(tokenDa(r({ cookie: "altro=1" })), null);
  assert.equal(tokenDa(r({})), null);
  assert.equal(tokenDa(r({ "cf-access-jwt-assertion": "AAA", cookie: "CF_Authorization=BBB" })), "AAA"); // l'intestazione ha la precedenza
});
