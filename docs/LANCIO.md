# Lista di controllo del lancio

Il sito oggi è raggiungibile ma **non indicizzabile** (intestazione `X-Robots-Tag: noindex, nofollow` in `public/_headers`).
Al lancio vero si toglie e si verifica che i motori di ricerca possano leggere le pagine.

## Prima di togliere il noindex
- [ ] Testi **Privacy** e **Cookie** riletti dal commercialista (conservazione dei dati, trasferimenti extra-UE).
- [ ] **Dati di prova** cancellati: ordini e richieste in D1, cartelle `ordini/` e `richieste/` in R2.
- [ ] Dominio principale collegato a Pages, `www` e dominio secondario che rimandano al principale (301).
- [ ] Turnstile: hostname del dominio nuovo presenti. Access: destinazioni `admin`, `admin/*`, `api/admin`, `api/admin/*` sul dominio nuovo.
- [x] Variabili Production: `SITE_URL`, `MAIL_FROM`, `NOTIFY_EMAIL`, `MAIL_REPLY_TO` (fatto, build rilanciata).
- [x] `www` rimanda al principale (301): verificato.
- [ ] Un ordine di prova completo sul dominio vero (record in D1, logo in R2, due email, link di `/admin` che apre l'ordine).
- [ ] Foto reali (se diverse da quelle attuali) e colori del filamento.

## Per togliere il noindex
1. In `public/_headers` cancellare la riga `X-Robots-Tag: noindex, nofollow` sotto `/*` (e i due commenti sopra).
2. Pubblicare, poi controllare con `curl -I https://lafabbricadeiportachiavi.it/` che l'intestazione non ci sia più.
3. In Google Search Console aggiungere il dominio e inviare `sitemap.xml`.
