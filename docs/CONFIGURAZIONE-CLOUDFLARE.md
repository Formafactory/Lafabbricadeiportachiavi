# Configurazione di Cloudflare per gli ordini (passo 2)

Il codice è pronto e provato in locale. Per farlo funzionare online vanno create alcune risorse nel tuo
account Cloudflare e collegate al progetto Pages **lafabbricadeiportachiavi**. Si fa una volta sola.

> Attenzione: dopo aver cambiato collegamenti o variabili, non rilanciare un deploy vecchio (Retry): ricostruirebbe un commit datato. Si fa un nuovo commit sul branch, oppure si rilancia l'ULTIMO deploy dell'elenco.

> Importante: nel progetto di produzione le impostazioni sono quelle dell'ambiente **Production**.
> Se in futuro si lavora su un branch con anteprima, vanno ripetute nell'ambiente **Preview** (che ha impostazioni separate). Dopo ogni modifica a variabili o
> collegamenti serve un nuovo deploy (Deployments → Retry deployment, oppure un nuovo commit).

## 1. Database D1

1. Dashboard → **Storage & Databases → D1 SQL database → Create database**, nome `fabbrica`.
2. Apri il database → **Console**. Incolla tutto il contenuto del file `migrations/0001_iniziale.sql`
   (si trova nel repository) e premi **Execute**.
   Se la console si ferma con un errore, incolla una tabella alla volta (`ordini`, poi `richieste`, poi `allegati`).
3. Controllo: scheda **Tables** → devono comparire `ordini`, `richieste`, `allegati`.

## 2. Spazio file R2 (logo e allegati)

1. Dashboard → **Storage & Databases → R2 object storage → Create bucket**, nome `fabbrica-file`,
   lascia **Public access disattivato** (i file non devono mai essere pubblici).
   R2 chiede un metodo di pagamento per attivarsi; il piano gratuito basta per questi volumi.

## 3. Collegamenti al progetto Pages

Progetto → **Settings → Bindings** (in altre versioni: *Functions → Bindings*), per l'ambiente **Preview**:

| Tipo | Nome variabile (esatto) | Valore |
|---|---|---|
| D1 database | `DB` | `fabbrica` |
| R2 bucket | `FILES` | `fabbrica-file` |

## 4. Anti-spam: Turnstile

1. Dashboard → **Turnstile → Add widget**. Nome: `La Fabbrica dei Portachiavi`.
2. **Hostname**: `lafabbricadeiportachiavi.pages.dev` (i sottodomini di anteprima sono compresi).
   Più avanti si aggiunge `lafabbricadeiportachiavi.it`.
3. Modalità: **Managed**. Crea il widget.
4. Compaiono due chiavi:
   - **Site key** (pubblica): si può comunicare.
   - **Secret key** (segreta): non incollarla in chat né nel codice, va solo nel passo 5.

## 5. Variabili e segreti

Progetto → **Settings → Variables and Secrets**, per l'ambiente **Preview**:

| Nome | Tipo | Valore |
|---|---|---|
| `TURNSTILE_SECRET` | **Secret** | la Secret key del passo 4 |
| `RESEND_API_KEY` | **Secret** | la chiave API di Resend (vedi passo 6) |
| `NOTIFY_EMAIL` | Testo | l'indirizzo a cui vuoi ricevere le notifiche degli ordini |
| `MAIL_FROM` | Testo | per le prove: `La Fabbrica dei Portachiavi <onboarding@resend.dev>` |
| `TURNSTILE_SITE_KEY` | Testo | la Site key del passo 4 (è pubblica; la pagina la legge dal server. Vale anche il vecchio nome `VITE_TURNSTILE_SITE_KEY`) |

`SITE_URL` e `MAIL_REPLY_TO` sono facoltative. Dopo aver salvato, rilancia un deploy.

## 6. Resend (email)

1. Crea l'account su resend.com → **API Keys → Create API key** (permesso *Sending access*).
   Incollala solo come segreto `RESEND_API_KEY`, mai in chat.
2. Finché il dominio non è verificato si può inviare solo da `onboarding@resend.dev` e **solo verso
   l'indirizzo con cui hai creato l'account Resend**. Per la prova, usa quell'email anche come email
   del "cliente" nel modulo d'ordine.
3. Dopo il passo 4 del brief (dominio su Cloudflare) si verifica `lafabbricadeiportachiavi.it` su Resend, si
   aggiungono i record DNS indicati e, in produzione:
   - `MAIL_FROM` = `La Fabbrica dei Portachiavi <info@lafabbricadeiportachiavi.it>`
   - `NOTIFY_EMAIL` = `info@lafabbricadeiportachiavi.it` (arrivano lì le notifiche degli ordini)
   - `MAIL_REPLY_TO` = `info@lafabbricadeiportachiavi.it` (a questo indirizzo risponde il cliente)
   L'indirizzo per entrare in `/admin` (`ADMIN_EMAILS`) resta quello personale autorizzato in Access.

## 7. Prova su Cloudflare

1. Apri l'anteprima del branch (indirizzo `passo-2-backend.lafabbricadeiportachiavi.pages.dev`).
2. Fai un ordine di prova con un logo PNG e, come email cliente, l'indirizzo del tuo account Resend.
3. Devono succedere quattro cose: messaggio di conferma a schermo con il codice ordine; riga nuova nella tabella
   `ordini` (D1 → Console → `SELECT * FROM ordini;`); file in `fabbrica-file` (R2 → bucket → Objects, cartella `ordini/`);
   due email (a `NOTIFY_EMAIL` e al cliente).

## Prove in locale (per chi sviluppa)

```bash
npm run build
npm run prova:locale
```

Simula Cloudflare, D1, R2, Resend e Turnstile: nulla di reale viene toccato. Ultimo esito: 71 controlli, 0 falliti.
