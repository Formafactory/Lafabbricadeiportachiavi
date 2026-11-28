#!/usr/bin/env node
/**
 * Prova completa del backend in locale, senza toccare nulla di reale.
 *
 *   npm run build && npm run prova:locale   (la build normale basta: la chiave pubblica arriva da /api/config)
 *
 * Avvia: (1) un server finto che fa le veci di Resend e di Turnstile,
 *        (2) l'ambiente locale di Cloudflare Pages (wrangler pages dev) con database D1 e spazio file R2 simulati.
 * Poi manda ordini e richieste VERI al codice delle funzioni e controlla: record nel database, file nello spazio file,
 * email in uscita, rifiuto dei dati sbagliati. Esce con codice 1 se anche un solo controllo fallisce.
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, readdirSync, rmSync, mkdirSync, existsSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { createRequire } from "node:module";

const PORTA = 8788;
const PORTA_FINTA = 8790;
const BASE = `http://127.0.0.1:${PORTA}`;
const STATO = ".wrangler/state";
const DB_ID = "00000000-0000-4000-8000-000000000001";
const CFG = "tests/locale/wrangler.jsonc";
const ENV_WRANGLER = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };

/* ------------------------- server finto: Resend + Turnstile ------------------------- */
const emailInviate = [];
const finto = createServer((req, res) => {
  let corpo = "";
  req.on("data", (c) => (corpo += c));
  req.on("end", () => {
    if (req.url === "/emails") {
      if (req.headers.authorization !== "Bearer re_test") return res.writeHead(401).end("{}");
      const m = JSON.parse(corpo);
      emailInviate.push(m);
      if (m.to.includes("fail@example.test")) return res.writeHead(500).end('{"errore":"simulato"}');
      return res.writeHead(200, { "content-type": "application/json" }).end('{"id":"finto"}');
    }
    if (req.url === "/turnstile") {
      const p = new URLSearchParams(corpo);
      const ok = p.get("secret") === "segreto-test" && p.get("response") === "token-valido";
      return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ success: ok }));
    }
    res.writeHead(404).end();
  });
});

/* ------------------------- mini-framework di controllo ------------------------- */
let passati = 0;
const falliti = [];
function verifica(nome, condizione, dettaglio = "") {
  if (condizione) passati++;
  else falliti.push(`${nome}${dettaglio ? ` — ${dettaglio}` : ""}`);
  console.log(`${condizione ? "  OK " : "  KO "} ${nome}${!condizione && dettaglio ? `  [${dettaglio}]` : ""}`);
}
const sezione = (t) => console.log(`\n${t}`);

/* ------------------------- accesso al database simulato ------------------------- */
function apriDb() {
  const dir = join(STATO, "v3/d1/miniflare-D1DatabaseObject");
  const f = readdirSync(dir).find((n) => n.endsWith(".sqlite") && n !== "metadata.sqlite");
  return new DatabaseSync(join(dir, f), { readOnly: true });
}
const sql = (q, ...p) => {
  const db = apriDb();
  try {
    return db.prepare(q).all(...p);
  } finally {
    db.close();
  }
};
const conta = (t) => sql(`SELECT COUNT(*) AS c FROM ${t}`)[0].c;

function leggiR2(chiave) {
  const out = join("tests/locale/out", "r2-" + Math.random().toString(36).slice(2));
  const r = spawnSync("npx", ["wrangler", "r2", "object", "get", `fabbrica-file/${chiave}`, "--local", "--persist-to", STATO, "--config", CFG, "--file", out], {
    env: ENV_WRANGLER,
    encoding: "utf8",
  });
  if (r.status !== 0 || !existsSync(out)) return null;
  return readFileSync(out);
}

/* ------------------------- dati di prova ------------------------- */
// PNG 1x1 valido
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.7\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const pngGrande = (mb) => Buffer.concat([PNG, Buffer.alloc(mb * 1024 * 1024)]);

const ordineBase = () => ({
  modello: "sagoma", quantita: "200", colori: "verde e rosa", ragioneSociale: "Rossi Srl", partitaIva: "12345678903",
  sdiPec: "M5UXA5K", indirizzo: "Via Roma 1, 80100 Napoli NA", email: "cliente@example.test", telefono: "081 1234567",
  note: "Consegna al piano terra", privacy: "on", "cf-turnstile-response": "token-valido",
});
function formOrdine(campi = {}, logo = { nome: "logo.png", dati: PNG }) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...ordineBase(), ...campi })) if (v !== null) fd.set(k, v);
  if (logo) fd.set("logo", new Blob([logo.dati]), logo.nome);
  return fd;
}
const progettoBase = () => ({
  nome: "Mario Rossi", azienda: "Rossi Srl", email: "mario@example.test", telefono: "3331234567",
  descrizione: "Vorrei 2000 portachiavi a forma di logo con due colori", quantita: "2000", privacy: "on", "cf-turnstile-response": "token-valido",
});
function formProgetto(campi = {}, allegati = []) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...progettoBase(), ...campi })) if (v !== null) fd.set(k, v);
  for (const a of allegati) fd.append("allegati", new Blob([a.dati]), a.nome);
  return fd;
}
async function post(percorso, fd, intestazioni = { Origin: BASE }) {
  const r = await fetch(BASE + percorso, { method: "POST", body: fd, headers: intestazioni });
  const testo = await r.text();
  let j = null;
  try {
    j = JSON.parse(testo);
  } catch {}
  return { status: r.status, j, testo };
}

/* ------------------------- avvio ------------------------- */
rmSync(STATO, { recursive: true, force: true });
rmSync("tests/locale/out", { recursive: true, force: true });
mkdirSync("tests/locale/out", { recursive: true });

await new Promise((ok) => finto.listen(PORTA_FINTA, "127.0.0.1", ok));
const mig = spawnSync("npx", ["wrangler", "d1", "migrations", "apply", "fabbrica", "--local", "--config", CFG, "--persist-to", STATO], { env: ENV_WRANGLER, encoding: "utf8" });
if (mig.status !== 0) {
  console.error("Migrazione fallita:\n" + mig.stdout + mig.stderr);
  process.exit(2);
}

const wr = spawn(
  "npx",
  [
    "wrangler", "pages", "dev", "dist", "--port", String(PORTA), "--ip", "127.0.0.1",
    "--d1", `DB=${DB_ID}`, "--r2", "FILES=fabbrica-file", "--persist-to", STATO,
    "-b", "TURNSTILE_SECRET=segreto-test", "-b", "TURNSTILE_SITE_KEY=chiave-pubblica-prova", "-b", "RESEND_API_KEY=re_test", "-b", "NOTIFY_EMAIL=titolare@example.test",
    "-b", "MAIL_FROM=La Fabbrica <ordini@example.test>",
    "-b", `RESEND_API_URL=http://127.0.0.1:${PORTA_FINTA}/emails`, "-b", `TURNSTILE_VERIFY_URL=http://127.0.0.1:${PORTA_FINTA}/turnstile`,
  ],
  { env: ENV_WRANGLER, stdio: ["ignore", "pipe", "pipe"] },
);
let logWr = "";
wr.stdout.on("data", (d) => (logWr += d));
wr.stderr.on("data", (d) => (logWr += d));
const chiudi = () => {
  wr.kill("SIGTERM");
  finto.close();
};
process.on("exit", () => wr.kill("SIGKILL"));

let pronto = false;
for (let i = 0; i < 60 && !pronto; i++) {
  try {
    pronto = (await fetch(BASE + "/")).ok;
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (!pronto) {
  console.error("L'ambiente locale non è partito:\n" + logWr.slice(-2000));
  chiudi();
  process.exit(2);
}

try {
  /* ============ 1. ordine valido ============ */
  sezione("1. Ordine valido: 200 pezzi, sagoma logo");
  let n0 = conta("ordini");
  let r = await post("/api/ordine", formOrdine());
  verifica("risposta 200 con codice ordine", r.status === 200 && r.j?.ok && /^FP-[A-HJ-NP-Z2-9]{6}$/.test(r.j.codice ?? ""), r.testo);
  const cod1 = r.j?.codice;
  let o = sql("SELECT * FROM ordini WHERE codice = ?", cod1)[0];
  verifica("record salvato nel database", conta("ordini") === n0 + 1 && !!o);
  verifica("totale ricalcolato dal server: 200 × 1,60 € = 320 €, spedizione inclusa", o?.totale_cent === 32000 && o?.spedizione_cent === 0 && o?.prezzo_unitario_cent === 160, JSON.stringify({ t: o?.totale_cent, s: o?.spedizione_cent }));
  verifica("dati cliente salvati e normalizzati", o?.ragione_sociale === "Rossi Srl" && o?.partita_iva === "12345678903" && o?.sdi_pec === "M5UXA5K" && o?.email === "cliente@example.test" && o?.stato === "nuovo");
  verifica("consenso privacy registrato con data", !!o?.privacy_il && o.privacy_il.startsWith("20"));
  const file = o ? leggiR2(o.logo_chiave) : null;
  verifica("logo caricato nello spazio file (R2) con contenuto identico", !!file && Buffer.compare(file, PNG) === 0, `chiave ${o?.logo_chiave}`);
  verifica("chiave del logo non indovinabile (UUID)", /^ordini\/[0-9a-f-]{36}\/logo\.png$/.test(o?.logo_chiave ?? ""));
  const mail1 = emailInviate.filter((m) => (m.subject ?? "").includes(cod1));
  const aNoi = mail1.find((m) => m.to.includes("titolare@example.test"));
  const alCliente = mail1.find((m) => m.to.includes("cliente@example.test"));
  verifica("email di notifica a noi inviata, con link al logo", !!aNoi && aNoi.text.includes("/admin?ordine=" + cod1) && aNoi.reply_to === "cliente@example.test");
  verifica("email di conferma al cliente inviata, con il testo richiesto", !!alCliente && alCliente.text.includes("Ordine ricevuto: ti mandiamo la bozza 3D entro un giorno lavorativo."));
  verifica("importi nelle email corretti (320 €, nessun 'IVA')", !!aNoi && !!alCliente && aNoi.subject.includes("320") && alCliente.text.includes("320") && !/IVA\b/.test(alCliente.text.replace("Partita IVA", "")));
  verifica("esito email registrato nel database", o?.email_notifica_ok === 1 && o?.email_cliente_ok === 1);
  verifica("la risposta dice che la conferma è partita", r.j?.emailCliente === true);

  /* ============ 2. totali ============ */
  sezione("2. Totali dal listino ufficiale (calcolati dal server)");
  for (const [modello, q, atteso, sped] of [
    ["sagoma", "100", 19600, 600],
    ["nfc", "100", 28600, 600],
    ["rotante", "500", 95000, 0],
    ["clicker", "200", 50000, 0],
    ["nfc", "500", 110000, 0],
  ]) {
    r = await post("/api/ordine", formOrdine({ modello, quantita: q }));
    const riga = sql("SELECT totale_cent, spedizione_cent FROM ordini WHERE codice = ?", r.j?.codice ?? "")[0];
    verifica(`${modello} × ${q}: totale ${atteso / 100} € (spedizione ${sped / 100} €)`, riga?.totale_cent === atteso && riga?.spedizione_cent === sped, JSON.stringify(riga));
  }

  /* ============ 3. manomissione ============ */
  sezione("3. Prezzi mandati dal browser: ignorati");
  r = await post("/api/ordine", formOrdine({ totale: "1", totale_cent: "1", prezzo: "0.01", prezzo_unitario_cent: "1", spedizione_cent: "0", merce_cent: "1" , quantita: "100"}));
  o = sql("SELECT * FROM ordini WHERE codice = ?", r.j?.codice ?? "")[0];
  verifica("totale salvato = 196 € nonostante il browser dicesse 0,01 €", o?.totale_cent === 19600 && o?.prezzo_unitario_cent === 190, JSON.stringify({ t: o?.totale_cent }));

  /* ============ 4. rifiuti ============ */
  sezione("4. Dati sbagliati: rifiutati con errore per campo, niente salvato");
  const casi = [
    ["senza logo", () => formOrdine({}, null), "logo"],
    ["logo finto (file di testo chiamato .png)", () => formOrdine({}, { nome: "logo.png", dati: Buffer.from("non sono un'immagine") }), "logo"],
    ["logo con formato non ammesso (.exe)", () => formOrdine({}, { nome: "logo.exe", dati: PNG }), "logo"],
    ["logo oltre 10 MB", () => formOrdine({}, { nome: "logo.png", dati: pngGrande(10) }), "logo"],
    ["partita IVA non valida", () => formOrdine({ partitaIva: "12345678900" }), "partitaIva"],
    ["quantità fuori listino (150)", () => formOrdine({ quantita: "150" }), "quantita"],
    ["quantità oltre 500 (1000)", () => formOrdine({ quantita: "1000" }), "quantita"],
    ["modello inesistente", () => formOrdine({ modello: "gigante" }), "modello"],
    ["email non valida", () => formOrdine({ email: "non-una-email" }), "email"],
    ["più di 2 colori", () => formOrdine({ colori: "rosso, verde, blu" }), "colori"],
    ["senza consenso privacy", () => formOrdine({ privacy: null }), "privacy"],
    ["SDI/PEC non valido", () => formOrdine({ sdiPec: "12" }), "sdiPec"],
  ];
  for (const [nome, fabbrica, campo] of casi) {
    n0 = conta("ordini");
    r = await post("/api/ordine", fabbrica());
    verifica(`${nome}: 422 con errore su "${campo}", nulla salvato`, r.status === 422 && !!r.j?.errori?.[campo] && conta("ordini") === n0, `status ${r.status} ${r.testo.slice(0, 120)}`);
  }

  sezione("5. Anti-spam, origine, trappola, metodo");
  n0 = conta("ordini");
  r = await post("/api/ordine", formOrdine({ "cf-turnstile-response": "token-falso" }));
  verifica("token anti-spam falso: 403, nulla salvato", r.status === 403 && conta("ordini") === n0);
  r = await post("/api/ordine", formOrdine({ "cf-turnstile-response": null }));
  verifica("token anti-spam assente: 403", r.status === 403 && conta("ordini") === n0);
  r = await post("/api/ordine", formOrdine(), {});
  verifica("richiesta senza Origin (non da browser): 403", r.status === 403 && conta("ordini") === n0);
  r = await post("/api/ordine", formOrdine(), { Origin: "https://sito-cattivo.example" });
  verifica("richiesta da un altro sito: 403", r.status === 403 && conta("ordini") === n0);
  r = await post("/api/ordine", formOrdine({ sito_web: "http://spam.example" }));
  verifica("campo trappola compilato (bot): finta riuscita, nulla salvato", r.status === 200 && r.j?.codice === "FP-000000" && conta("ordini") === n0);
  const g = await fetch(BASE + "/api/ordine");
  verifica("GET sull'endpoint: 405", g.status === 405);
  r = await post("/api/ordine", formOrdine({}, { nome: "logo.png", dati: pngGrande(12) }));
  verifica("corpo oltre il limite (12 MB): 413 senza leggere il file", r.status === 413 && conta("ordini") === n0, `status ${r.status}`);

  sezione("5b. Configurazione pubblica");
  const cfg = await fetch(BASE + "/api/config");
  const cfgTesto = await cfg.text();
  verifica("GET /api/config restituisce la chiave pubblica di Turnstile", cfg.status === 200 && JSON.parse(cfgTesto).turnstileSiteKey === "chiave-pubblica-prova", cfgTesto);
  verifica("/api/config non espone segreti", !cfgTesto.includes("segreto-test") && !cfgTesto.includes("re_test"));

  /* ============ 6. attacchi sui testi ============ */
  sezione("6. Testi ostili");
  n0 = conta("ordini");
  r = await post("/api/ordine", formOrdine({ ragioneSociale: "<script>alert(1)</script> Srl", note: '<img src=x onerror=alert(1)> "virgolette"', indirizzo: "Via x'); DROP TABLE ordini;-- 12, Napoli" }));
  verifica("ordine con HTML e SQL nei campi: accettato come testo", r.status === 200);
  verifica("la tabella ordini esiste ancora (query parametrizzate)", conta("ordini") === n0 + 1);
  const ostile = emailInviate.filter((m) => (m.subject ?? "").includes(r.j?.codice ?? "??"));
  const htmlNoi = ostile.find((m) => m.to.includes("titolare@example.test"))?.html ?? "";
  verifica("nell'email l'HTML del cliente è neutralizzato (&lt;script&gt;), mai eseguibile", htmlNoi.includes("&lt;script&gt;") && !htmlNoi.includes("<script>") && !htmlNoi.includes("<img src=x"));

  /* ============ 7. email in errore ============ */
  sezione("7. Resend non accetta l'email del cliente");
  r = await post("/api/ordine", formOrdine({ email: "fail@example.test" }));
  o = sql("SELECT * FROM ordini WHERE codice = ?", r.j?.codice ?? "")[0];
  verifica("l'ordine si salva comunque (200)", r.status === 200 && !!o);
  verifica("il database segna: notifica a noi OK, conferma al cliente NON inviata", o?.email_notifica_ok === 1 && o?.email_cliente_ok === 0);
  verifica("la risposta lo dice (emailCliente: false)", r.j?.emailCliente === false);

  /* ============ 8. richiesta di progetto ============ */
  sezione("8. Richiesta di progetto");
  n0 = conta("richieste");
  r = await post("/api/progetto", formProgetto({}, [{ nome: "bozza.pdf", dati: PDF }, { nome: "logo.png", dati: PNG }]));
  verifica("richiesta con 2 allegati: 200 con codice", r.status === 200 && /^PR-[A-HJ-NP-Z2-9]{6}$/.test(r.j?.codice ?? ""), r.testo);
  const rich = sql("SELECT * FROM richieste WHERE codice = ?", r.j?.codice ?? "")[0];
  verifica("record salvato", conta("richieste") === n0 + 1 && rich?.azienda === "Rossi Srl" && rich?.quantita === 2000 && rich?.stato === "nuovo");
  const alle = rich ? sql("SELECT * FROM allegati WHERE richiesta_id = ? ORDER BY id", rich.id) : [];
  verifica("2 allegati registrati", alle.length === 2 && alle[0].nome === "bozza.pdf");
  const a0 = alle[0] ? leggiR2(alle[0].chiave) : null;
  const a1 = alle[1] ? leggiR2(alle[1].chiave) : null;
  verifica("allegati presenti nello spazio file con contenuto identico", !!a0 && !!a1 && Buffer.compare(a0, PDF) === 0 && Buffer.compare(a1, PNG) === 0);
  const mP = emailInviate.filter((m) => (m.subject ?? "").includes(r.j?.codice ?? "??"));
  verifica("email a noi e conferma al cliente inviate", mP.length === 2 && mP.some((m) => m.to.includes("titolare@example.test") && m.text.includes("bozza.pdf")) && mP.some((m) => m.to.includes("mario@example.test")));

  n0 = conta("richieste");
  r = await post("/api/progetto", formProgetto());
  verifica("richiesta senza allegati: accettata", r.status === 200 && conta("richieste") === n0 + 1);
  n0 = conta("richieste");
  r = await post("/api/progetto", formProgetto({}, [1, 2, 3, 4].map((i) => ({ nome: `f${i}.png`, dati: PNG }))));
  verifica("4 allegati (massimo 3): 422, nulla salvato", r.status === 422 && !!r.j?.errori?.allegati && conta("richieste") === n0);
  r = await post("/api/progetto", formProgetto({}, [{ nome: "virus.exe", dati: PNG }]));
  verifica("allegato .exe: 422", r.status === 422 && !!r.j?.errori?.allegati && conta("richieste") === n0);
  r = await post("/api/progetto", formProgetto({ descrizione: "corto" }));
  verifica("descrizione troppo corta: 422", r.status === 422 && !!r.j?.errori?.descrizione);
  r = await post("/api/progetto", formProgetto({ "cf-turnstile-response": "falso" }));
  verifica("anti-spam falso: 403", r.status === 403 && conta("richieste") === n0);
  r = await post("/api/progetto", formProgetto(), {});
  verifica("senza Origin: 403", r.status === 403);


/* ============ 9. pagina vera, nel browser ============ */
  async function provaPagina() {
  sezione("9. La pagina nel browser (moduli compilati e inviati davvero)");
  let pw = null;
  try {
    const radice = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
    pw = createRequire(join(radice, "x.js"))("playwright");
  } catch {}
  if (!pw) return console.log("  (Playwright non installato: parte del browser saltata)");
  const browser = await pw.chromium.launch();
  const consoleErr = [];
  for (const [nome, vp, scala] of [["desktop", { width: 1280, height: 900 }, 1], ["mobile", { width: 390, height: 844 }, 2]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: scala, isMobile: nome === "mobile", hasTouch: nome === "mobile" });
    // Turnstile finto: consegna subito un token che il server finto accetta (il vero widget non è raggiungibile da qui)
    await ctx.route("**/challenges.cloudflare.com/turnstile/v0/api.js*", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "window.turnstile={render(el,o){window.__cb=o.callback;setTimeout(()=>o.callback('token-valido'),30);return 'w1'},reset(){setTimeout(()=>window.__cb('token-valido'),30)},remove(){}};",
      }),
    );
    const page = await ctx.newPage();
    // il 422 è la risposta voluta al passo "Partita IVA sbagliata": il browser lo annota in console, non è un errore
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !m.text().includes("status of 422")) consoleErr.push(`${nome}: ${m.text().slice(0, 160)}`); });
    page.on("pageerror", (e) => consoleErr.push(`${nome}: pageerror ${e.message}`));
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.waitForSelector(".ts-box", { timeout: 8000 }).catch(() => {});
    verifica(`[${nome}] widget anti-spam presente nel modulo (chiave letta dal server)`, (await page.locator(".ts-box").count()) >= 1, "la pagina non ha ricevuto la chiave da /api/config");

    // --- ordine con un errore, poi corretto
    await page.locator(".tier-pill").nth(0).click(); // 100 pezzi
    await page.locator(".card").nth(2).click(); // Clicker
    await page.waitForTimeout(500);
    await page.fill("#o-colori", "verde e rosa");
    await page.fill("#o-rs", `Prova ${nome} Srl`);
    await page.fill("#o-piva", "12345678900"); // sbagliata
    await page.fill("#o-sdi", "M5UXA5K");
    await page.fill("#o-mail", `ui-${nome}@example.test`);
    await page.fill("#o-tel", "081 1234567");
    await page.fill("#o-ind", "Via Roma 1, 80100 Napoli NA");
    await page.setInputFiles("#o-logo", { name: "logo.png", mimeType: "image/png", buffer: PNG });
    await page.check("form.form input[name=privacy]");
    await page.waitForFunction(() => document.querySelector("form.form button[type=submit]") && !document.querySelector("form.form button[type=submit]").disabled);
    n0 = conta("ordini");
    await page.click("form.form button[type=submit]");
    await page.getByText("Partita IVA non valida").waitFor({ timeout: 8000 });
    verifica(`[${nome}] errore mostrato sotto il campo e nulla salvato`, conta("ordini") === n0);
    await page.screenshot({ path: `tests/locale/out/ui-${nome}-errore.png` });

    await page.fill("#o-piva", "12345678903");
    await page.waitForTimeout(400); // nuovo token anti-spam
    await page.click("form.form button[type=submit]");
    await page.getByText("Ordine ricevuto: ti mandiamo la bozza 3D entro un giorno lavorativo.").waitFor({ timeout: 10000 });
    const riga = sql("SELECT * FROM ordini WHERE email = ?", `ui-${nome}@example.test`)[0];
    verifica(`[${nome}] ordine inviato dalla pagina: messaggio di conferma e record nel database`, !!riga && conta("ordini") === n0 + 1);
    verifica(`[${nome}] clicker × 100 = 286 € (calcolato dal server)`, riga?.modello === "clicker" && riga?.quantita === 100 && riga?.totale_cent === 28600, JSON.stringify(riga && { m: riga.modello, q: riga.quantita, t: riga.totale_cent }));
    verifica(`[${nome}] il codice ordine è mostrato al cliente`, await page.getByText(riga?.codice ?? "??", { exact: false }).first().isVisible());
    verifica(`[${nome}] email di conferma al cliente partita`, emailInviate.some((m) => m.to.includes(`ui-${nome}@example.test`)));
    await page.screenshot({ path: `tests/locale/out/ui-${nome}-ok.png` });

    // --- richiesta progetto dalla finestra
    await page.locator(".hero-oltre button").click();
    await page.waitForSelector("dialog.dlg[open] .ts-box");
    await page.fill("#p-nome", "Mario Rossi");
    await page.fill("#p-az", `Azienda ${nome}`);
    await page.fill("#p-mail", `prog-${nome}@example.test`);
    await page.fill("#p-tel", "3331234567");
    await page.fill("#p-desc", "Vorrei 2000 portachiavi con due loghi diversi");
    await page.fill("#p-qta", "2000");
    await page.setInputFiles("#p-all", [{ name: "bozza.pdf", mimeType: "application/pdf", buffer: PDF }]);
    await page.check("dialog.dlg input[name=privacy]");
    await page.waitForTimeout(400);
    const r0 = conta("richieste");
    await page.click("dialog.dlg button[type=submit]");
    await page.getByText("Richiesta ricevuta: ti rispondiamo il prima possibile.").waitFor({ timeout: 10000 });
    verifica(`[${nome}] richiesta progetto inviata dalla pagina e salvata con l'allegato`, conta("richieste") === r0 + 1 && sql("SELECT COUNT(*) AS c FROM allegati")[0].c >= 1);
    await page.screenshot({ path: `tests/locale/out/ui-${nome}-progetto.png` });
    await ctx.close();
  }
  verifica("nessun errore né avviso in console (CSP inclusa, escluso il 422 provocato apposta)", consoleErr.length === 0, consoleErr.join(" | "));
  await browser.close();
}
await provaPagina();


  /* ============ 10. integrità finale ============ */
  sezione("10. Integrità");
  const orfani = sql("SELECT COUNT(*) AS c FROM ordini WHERE logo_chiave = '' OR logo_chiave IS NULL")[0].c;
  verifica("nessun ordine senza logo", orfani === 0);
  const codici = sql("SELECT codice FROM ordini UNION ALL SELECT codice FROM richieste").map((x) => x.codice);
  verifica("codici tutti diversi", new Set(codici).size === codici.length);
  console.log(`\nOrdini nel database di prova: ${conta("ordini")}, richieste: ${conta("richieste")}, email inviate (finte): ${emailInviate.length}`);
} catch (e) {
  falliti.push("ERRORE INATTESO: " + (e?.stack ?? e));
  console.error(e);
}

chiudi();
console.log(`\n=== RISULTATO: ${passati} controlli superati, ${falliti.length} falliti ===`);
if (falliti.length) {
  console.log(falliti.map((f) => " - " + f).join("\n"));
  console.log("\nUltime righe del log delle funzioni:\n" + logWr.slice(-1500));
  process.exit(1);
}
process.exit(0);
