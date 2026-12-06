# Area riservata `/admin` e Cloudflare Access (passo 3)

L'area riservata mostra ordini e richieste di progetto, permette di scaricare logo e allegati e di cambiare lo
stato (ordini: nuovo, bozza inviata, in produzione, spedito; richieste: nuovo, contattato, chiuso).

## Come è protetta (due livelli)

1. **Cloudflare Access** sta davanti a `/admin` e `/api/admin`: chi non ha fatto il login non arriva nemmeno al sito.
2. **Il codice controlla di nuovo** ogni richiesta: firma del token di Access, applicazione, scadenza e che l'email
   sia nell'elenco `ADMIN_EMAILS`. Se la configurazione è incompleta, o il token manca o è falso, la risposta è
   403: **senza configurazione l'area è chiusa per tutti**.

Nessuna password è scritta nel codice. Le richieste che modificano dati devono arrivare dallo stesso sito.
I file si scaricano sempre come "da scaricare" e il percorso del file non arriva mai dal browser.

## Configurazione (una volta sola)

### 1. Zero Trust
1. Dashboard Cloudflare → **Zero Trust** (a volte *Cloudflare One*). La prima volta chiede un nome per il tuo
   team: diventa l'indirizzo `NOME.cloudflareaccess.com`. Scegli il piano **Free** (0 €, fino a 50 utenti).
2. Annota il **dominio del team**: Zero Trust → **Settings → General → Team domain**.

### 2. Applicazione Access
1. Zero Trust → **Access → Applications → Add an application → Self-hosted**.
2. **Application name:** `Fabbrica portachiavi - area riservata`.
3. **Session duration:** 24 ore (o più).
4. **Application domain**, due righe:
   - dominio `lafabbricadeiportachiavi.it`, path `admin`
   - dominio `lafabbricadeiportachiavi.it`, path `api/admin`
   Sull'indirizzo provvisorio `lafabbricadeiportachiavi.pages.dev` Access funziona (provato). Servono quattro destinazioni,
   tutte con un percorso: `admin`, `admin/*`, `api/admin`, `api/admin/*`. **Mai un percorso vuoto**: proteggerebbe tutto il sito
   e i clienti non potrebbero ordinare. Quando il dominio vero sarà su Cloudflare (passo 4) si aggiungono le stesse quattro
   destinazioni anche per `lafabbricadeiportachiavi.it`.
5. **Policy:** *Allow* → regola *Include* → *Emails* → la tua email. Metodo di accesso: *One-time PIN* (ti arriva un codice via email), da abilitare prima in Zero Trust → Settings → Authentication → Login methods. L'email della policy deve coincidere con quella di `ADMIN_EMAILS` e con quella usata per entrare: se il login dice "That account does not have access" è la policy a non ammettere quell'email.
6. Salva. Apri l'applicazione e copia **Application Audience (AUD) Tag**.

### 3. Variabili del progetto Pages (ambiente Production)
| Nome | Tipo | Valore |
|---|---|---|
| `ACCESS_TEAM_DOMAIN` | Testo | `NOME.cloudflareaccess.com`: il dominio del TEAM (Zero Trust → Impostazioni → Generale → *Dominio completo*), non quello del sito. Se è sbagliato Access fa entrare ma il codice rifiuta |
| `ACCESS_AUD` | Testo | l'AUD Tag del passo 2.6 |
| `ADMIN_EMAILS` | Testo | la tua email (più indirizzi separati da virgola) |

Poi serve un nuovo deploy (un commit sul repository).

### 4. Prova
Apri `/admin`: Cloudflare Access chiede l'email e il codice; poi compare l'elenco. Il link nelle email di
notifica (`/admin?ordine=FP-…`) apre direttamente quell'ordine.

## Per chi sviluppa
`npm run prova:locale` simula Access con token firmati e controlla: accessi falsi (firma di altri, scaduto,
applicazione o email sbagliata, token senza firma), elenco, ricerca, filtri, cambio stato, download, difesa
dai tentativi di percorso e dalle richieste da altri siti.
