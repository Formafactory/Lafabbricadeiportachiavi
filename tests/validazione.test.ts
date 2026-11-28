import { test } from "node:test";
import assert from "node:assert/strict";
import {
  partitaIvaValida, sdiOPecValido, dividiColori, telefonoValido, emailValida,
  validaOrdine, validaProgetto, erroreFile, nomeFileSicuro, testo,
} from "../shared/validazione.ts";

const bytes = (...n: number[]) => new Uint8Array(n);
const enc = (s: string) => new TextEncoder().encode(s);

test("partita IVA: cifra di controllo", () => {
  assert.equal(partitaIvaValida("12345678903"), "12345678903"); // valida
  assert.equal(partitaIvaValida("IT 12345678903"), "12345678903");
  assert.equal(partitaIvaValida("12345678900"), null); // cifra di controllo errata
  assert.equal(partitaIvaValida("1234567890"), null); // 10 cifre
  assert.equal(partitaIvaValida("00000000000"), null);
  assert.equal(partitaIvaValida("abc"), null);
});

test("SDI o PEC", () => {
  assert.equal(sdiOPecValido("m5uxa5k"), "M5UXA5K");
  assert.equal(sdiOPecValido("0000000"), "0000000");
  assert.equal(sdiOPecValido("Azienda@PEC.it"), "azienda@pec.it");
  assert.equal(sdiOPecValido("123"), null);
  assert.equal(sdiOPecValido("non una pec"), null);
});

test("colori: al massimo 2", () => {
  assert.deepEqual(dividiColori("verde e rosa"), ["verde", "rosa"]);
  assert.deepEqual(dividiColori("verde, rosa"), ["verde", "rosa"]);
  assert.deepEqual(dividiColori("verde scuro"), ["verde scuro"]);
  assert.equal(dividiColori("a, b, c").length, 3);
});

test("email e telefono", () => {
  assert.ok(emailValida("info@azienda.it"));
  assert.ok(!emailValida("info@azienda"));
  assert.ok(!emailValida("a b@c.it"));
  assert.ok(!emailValida("x@y.it\r\nBcc: z@z.it"));
  assert.ok(telefonoValido("+39 081 123 4567"));
  assert.ok(telefonoValido("3331234567"));
  assert.ok(!telefonoValido("12345"));
  assert.ok(!telefonoValido("abc123456"));
});

const ordineOk = {
  modello: "sagoma", quantita: "200", colori: "verde e rosa", ragioneSociale: "Rossi Srl", partitaIva: "12345678903",
  sdiPec: "M5UXA5K", indirizzo: "Via Roma 1, 80100 Napoli NA", email: "Info@Rossi.it", telefono: "081 1234567", note: "", privacy: "on",
};

test("ordine valido: dati normalizzati; il prezzo non è un campo accettato", () => {
  const r = validaOrdine({ ...ordineOk, totale: "1", prezzo: "0,01" });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.dati.email, "info@rossi.it");
    assert.equal(r.dati.quantita, 200);
    assert.ok(!("totale" in r.dati) && !("prezzo" in r.dati));
  }
});

test("ordine non valido: errori per campo", () => {
  const r = validaOrdine({ ...ordineOk, modello: "x", quantita: "150", partitaIva: "1", email: "no", privacy: "", colori: "a, b, c" });
  assert.ok(!r.ok);
  if (!r.ok) for (const c of ["modello", "quantita", "partitaIva", "email", "privacy", "colori"]) assert.ok(r.errori[c], c);
});

test("progetto", () => {
  const ok = validaProgetto({ nome: "Mario", azienda: "Rossi Srl", email: "m@r.it", telefono: "0811234567", descrizione: "Vorrei 2000 portachiavi speciali", quantita: "2000", privacy: "on" });
  assert.ok(ok.ok);
  const ko = validaProgetto({ nome: "", azienda: "", email: "", telefono: "", descrizione: "poco", quantita: "0", privacy: "" });
  assert.ok(!ko.ok);
});

test("file: formato, dimensione e contenuto", () => {
  const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
  assert.equal(erroreFile("logo", "logo.png", 1000, png), null);
  assert.ok(erroreFile("logo", "logo.png", 1000, enc("MZ eseguibile")), "estensione png ma contenuto no");
  assert.ok(erroreFile("logo", "virus.exe", 1000, png));
  assert.ok(erroreFile("logo", "logo.png", 11 * 1024 * 1024, png), "troppo grande");
  assert.ok(erroreFile("logo", "logo.png", 0, png), "vuoto");
  assert.equal(erroreFile("logo", "a.pdf", 10, enc("%PDF-1.7\n")), null);
  assert.equal(erroreFile("logo", "a.ai", 10, enc("%PDF-1.5")), null);
  assert.equal(erroreFile("logo", "a.svg", 10, enc('<?xml version="1.0"?><svg xmlns="x"></svg>')), null);
  assert.ok(erroreFile("logo", "a.svg", 10, enc("<svg><script>alert(1)</script></svg>")), "svg con script");
  assert.ok(erroreFile("logo", "a.stl", 10, enc("solid")), "stl non ammesso come logo");
  assert.equal(erroreFile("allegato", "a.stl", 10, enc("solid x")), null);
});

test("nome file e testo puliti", () => {
  assert.equal(nomeFileSicuro("../../etc/passwd"), "passwd");
  assert.equal(nomeFileSicuro("C:\\x\\Logo mio<1>.png"), "Logo mio_1_.png");
  assert.equal(testo("a\r\n\r\n\r\n\r\nb\u0000"), "a\n\nb");
});
