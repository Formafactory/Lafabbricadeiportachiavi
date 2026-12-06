# La Fabbrica dei Portachiavi

Sito monopagina (italiano) per **La Fabbrica dei Portachiavi, powered by Vir3D**:
portachiavi personalizzati stampati in 3D, ordine minimo 100 pezzi.
Dominio principale: **lafabbricadeiportachiavi.it**. Il dominio `lafabbricaportachiavi.it` (senza "dei") si limita a rimandare al principale con un reindirizzamento permanente (301).

Stesso approccio di bomboniere3dart.it: Vite + React + TypeScript, build statica
con prerender, pubblicata su **Cloudflare Pages** con `_headers` e `_redirects`.
Progetto e repository separati da Vir3D e da Bomboniere 3D Art.

## Struttura

- `src/` pagina (React) · `shared/` listino, configurazione e validazione, usati da pagina e server
- `functions/` backend (Cloudflare Pages Functions): `api/ordine`, `api/progetto`, `api/admin/*` (area riservata)
- `migrations/` schema del database D1 · `scripts/prova-locale.mjs` prova completa in locale

## Comandi

```bash
npm install
npm run dev      # sviluppo locale
npm test         # test su listino e calcolo totali
npm run build    # tsc + vite build + prerender  ->  dist/
npm run preview  # serve dist/ in locale
npm run prova:locale  # prova del backend con database e file simulati (serve prima `npm run build`)
```

## Cloudflare Pages (impostazioni)

| Campo | Valore |
|---|---|
| Framework preset | nessuno |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Variabile `NODE_VERSION` | `22` |
| Branch di produzione | `main` (ogni altro branch ha un'anteprima automatica) |

Il progetto usa npm: non committare `bun.lock`/`bun.lockb` (Cloudflare sceglierebbe bun e la build fallirebbe).

## Dove si cambiano le cose

- **Prezzi, spedizione, consegna, suffisso IVA, contatti, limiti file:** solo `shared/config.ts`.
  I prezzi sono mostrati senza IVA (regime forfettario). Per rimettere "+ IVA" basta valorizzare `IVA.suffisso`.
- **Segnaposto da sostituire** (punto 11 del brief): foto (`FOTO` in `src/App.tsx`), partita IVA e
  contatti (`CONTATTI` in config), colori filamento (campo "Colori"), testi di Privacy e Cookie
  (`privacy.html`, `cookie.html`).
- **Immagine social:** `public/og-image.png` è provvisoria.

## Stato

- [x] Passo 1: pagina statica con listino letto dalla configurazione, selettore quantità, foto, anteprima su Cloudflare Pages.
- [x] Passo 2: moduli, database D1, file R2, email Resend, anti-spam Turnstile. Provato in locale (73 controlli) e con un ordine di prova su Cloudflare. Configurazione: `docs/CONFIGURAZIONE-CLOUDFLARE.md`. Da fare: prova di una richiesta di progetto con allegato.
- [x] Passo 3: area riservata `/admin` protetta da Cloudflare Access (login con codice via email), provata sul sito vero: vedi `docs/AREA-RISERVATA.md`.
- [ ] Passo 4: dominio, DNS, posta.
- [ ] Passo 5: produzione.
