import { useRef, useState } from "react";
import {
  CONSEGNA, CONTATTI, LIMITI, MODELLI, OLTRE_MASSIMO, QUANTITA, SITO,
  calcolaRiepilogo, prezzoTesto, formatEuro, prezzoDa,
  type ModelloId, type Quantita,
} from "../shared/config.ts";
import { Illustrazione } from "./illustrations.tsx";
import { Turnstile, inviaModulo, useChiaveTurnstile, type TurnstileHandle } from "./invio.tsx";
import fotoClicker from "./assets/portachiavi-clicker.webp";
import fotoNfc from "./assets/portachiavi-nfc.webp";
import fotoMazzo from "./assets/portachiavi-mazzo-chiavi.webp";

const FRECCIA = (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14" />
    <path d="M13 6l6 6-6 6" />
  </svg>
);

// Le foto sono 900x600 (3:2). Una voce senza `src` resta un segnaposto tratteggiato.
const FOTO: { testo: string; src?: string; alt?: string }[] = [
  { testo: "[FOTO: portachiavi con logo, in mano]", src: fotoClicker, alt: "Portachiavi clicker rosa e verde con il logo La Fabbrica dei Portachiavi sul tasto" },
  { testo: "[FOTO: tanti portachiavi appena stampati]", src: fotoNfc, alt: "Portachiavi tondo con chip NFC, verde e rosa, davanti a uno smartphone" },
  { testo: "[FOTO: portachiavi attaccato a un mazzo di chiavi]", src: fotoMazzo, alt: "Portachiavi rosa con il logo attaccato a un mazzo di chiavi con telecomando dell'auto" },
];

const PASSI = [
  { t: "Carichi il logo e ordini", d: "PDF, PNG o vettoriale: va bene tutto. Scegli quantità e colori." },
  { t: "Approvi la bozza 3D", d: `Arriva ${CONSEGNA.bozza}. Senza il tuo ok non parte nulla.` },
  { t: "Ricevi i portachiavi", d: `In ${CONSEGNA.giorniLavorativi} giorni lavorativi. Il modello resta in archivio: il riordino riparte subito.` },
];

const PUNTI = [
  { t: "Qualsiasi forma", d: "Il portachiavi segue il contorno esatto del tuo logo, anche con dettagli e rilievi." },
  { t: "Pronti in pochi giorni", d: `Senza stampo si parte il giorno in cui approvi la bozza: consegna in ${CONSEGNA.giorniLavorativi} giorni lavorativi.` },
  { t: "Due colori nel pezzo", d: "Il logo è stampato in rilievo con un colore diverso dalla base, non dipinto né adesivo: non si consuma." },
  { t: "Leggero e resistente", d: "In PLA, una plastica ottenuta da fonti vegetali: pochi grammi in tasca, robusto nell'uso di tutti i giorni." },
];

const vaiAOrdine = () => document.getElementById("ordina")?.scrollIntoView({ behavior: "smooth" });

function estensione(nome: string) {
  const i = nome.lastIndexOf(".");
  return i < 0 ? "" : nome.slice(i + 1).toLowerCase();
}

/** Controllo lato browser di un file (il server rifà gli stessi controlli e decide). */
function erroreFileBrowser(f: File | undefined, obbligatorio: boolean): string {
  if (!f) return obbligatorio ? "Carica il logo." : "";
  if (!LIMITI.logoEstensioni.includes(estensione(f.name)))
    return `Formato non accettato. Usa: ${LIMITI.logoEstensioni.filter((e) => e !== "jpeg").join(", ").toUpperCase()}.`;
  if (f.size > LIMITI.logoMaxMB * 1024 * 1024) return `Il file supera ${LIMITI.logoMaxMB} MB.`;
  return "";
}

type Esito = { codice: string; emailCliente: boolean } | null;

/** un campo del modulo con il suo messaggio d'errore */
function Campo({ id, etichetta, errore, aiuto, children }: { id: string; etichetta: string; errore?: string; aiuto?: string; children: React.ReactNode }) {
  return (
    <div className="campo">
      <label htmlFor={id}>{etichetta}</label>
      {children}
      {aiuto && <span className="aiuto">{aiuto}</span>}
      {errore && <span className="errore" role="alert">{errore}</span>}
    </div>
  );
}

/** campo nascosto: i bot lo compilano, le persone no (il server scarta questi invii) */
const Trappola = () => (
  <div className="trappola" aria-hidden="true">
    <label>Non compilare questo campo<input type="text" name="sito_web" tabIndex={-1} autoComplete="off" /></label>
  </div>
);

export default function App() {
  const [qta, setQta] = useState<Quantita>(200);
  const [modelloId, setModelloId] = useState<ModelloId>("sagoma");
  const [erroreAllegati, setErroreAllegati] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const chiaveTs = useChiaveTurnstile();

  // modulo ordine
  const [erroriO, setErroriO] = useState<Record<string, string>>({});
  const [avvisoO, setAvvisoO] = useState("");
  const [invioO, setInvioO] = useState(false);
  const [okO, setOkO] = useState<Esito>(null);
  const [tokenO, setTokenO] = useState("");
  const tsO = useRef<TurnstileHandle>(null);

  // modulo progetto
  const [aperto, setAperto] = useState(false);
  const [erroriP, setErroriP] = useState<Record<string, string>>({});
  const [avvisoP, setAvvisoP] = useState("");
  const [invioP, setInvioP] = useState(false);
  const [okP, setOkP] = useState<Esito>(null);
  const [tokenP, setTokenP] = useState("");
  const tsP = useRef<TurnstileHandle>(null);

  const sagoma = MODELLI[0];
  const hero = calcolaRiepilogo(sagoma.id, qta);
  const r = calcolaRiepilogo(modelloId, qta);

  const apriProgetto = () => {
    setAperto(true);
    dialogRef.current?.showModal();
  };

  const invioOrdine = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setAvvisoO("");
    if (!chiaveTs) return setAvvisoO("Invio non disponibile: verifica anti-spam non configurata.");
    if (!tokenO) return setAvvisoO("Attendi la verifica anti-spam e riprova.");
    setInvioO(true);
    const res = await inviaModulo("/api/ordine", form, { quantita: String(qta) }, tokenO);
    setInvioO(false);
    tsO.current?.reset(); // il token vale una volta sola
    if (res.ok) {
      setErroriO({});
      form.reset();
      setOkO({ codice: res.codice, emailCliente: res.emailCliente });
      document.getElementById("ordina")?.scrollIntoView({ behavior: "smooth" });
    } else {
      setErroriO(res.errori);
      setAvvisoO(res.errore);
    }
  };

  const invioProgetto = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setAvvisoP("");
    if (!chiaveTs) return setAvvisoP("Invio non disponibile: verifica anti-spam non configurata.");
    if (!tokenP) return setAvvisoP("Attendi la verifica anti-spam e riprova.");
    setInvioP(true);
    const res = await inviaModulo("/api/progetto", form, {}, tokenP);
    setInvioP(false);
    tsP.current?.reset();
    if (res.ok) {
      setErroriP({});
      form.reset();
      setOkP({ codice: res.codice, emailCliente: res.emailCliente });
    } else {
      setErroriP(res.errori);
      setAvvisoP(res.errore);
    }
  };

  const chiudiProgetto = () => dialogRef.current?.close();

  return (
    <div>
      <header className="top-bar">
        <div className="wrap top">
          <div className="logo">
            <span className="logo-mark" aria-hidden="true" />
            <div className="logo-testo">
              <span className="logo-nome">{SITO.nome}</span>
              <span className="logo-sub">{SITO.poweredBy}</span>
            </div>
          </div>
          <a className="btn" href="#ordina">Ordina ora</a>
        </div>
      </header>

      <main>
        <div className="hero">
        <section className="wrap hero-corpo">
          <span className="pill">Stampati in 3D in Italia · da {QUANTITA[0]} pezzi</span>
          <h1>Il tuo logo diventa un portachiavi.</h1>
          <p className="hero-lead">
            Con la sagoma del tuo marchio, consegnato in {CONSEGNA.giorniLavorativi} giorni lavorativi. Prima di produrre ti mandiamo la bozza 3D, gratis.
          </p>

          <span className="hero-chiedi">Quanti te ne servono? Tocca una quantità.</span>
          <div className="tiers">
            {QUANTITA.map((q) => {
              const x = calcolaRiepilogo(sagoma.id, q);
              return (
                <button key={q} type="button" className="tier-hero" aria-pressed={q === qta} onClick={() => setQta(q)}>
                  <span className="t-riga">{q} pezzi · {formatEuro(x.unitarioCent)} l'uno</span>
                  <span className="t-tot">{formatEuro(x.merceCent)}</span>
                  <span className="t-sped">
                    {x.spedizioneCent > 0 ? `+ ${formatEuro(x.spedizioneCent)} di spedizione` : "spedizione inclusa"}
                  </span>
                </button>
              );
            })}
          </div>
          <a className="btn btn-rosa" href="#ordina">
            <span>Ordina {hero.quantita} portachiavi a {prezzoTesto(hero.merceCent)}</span>
            {FRECCIA}
          </a>
          <span className="hero-nota">Anello incluso · bozza 3D gratuita</span>
          <div className="hero-oltre">
            <strong>{OLTRE_MASSIMO}</strong>
            <button type="button" className="btn btn-bordo-rosa" onClick={apriProgetto}>Chiedi un preventivo dedicato</button>
          </div>
        </section>
        </div>


      <section className="wrap foto" aria-label="Foto dei portachiavi">
        {FOTO.map((f) =>
          f.src ? (
            <div key={f.testo} className="foto-box con-foto">
              <img src={f.src} alt={f.alt ?? ""} width={900} height={600} loading="lazy" decoding="async" />
            </div>
          ) : (
            <div key={f.testo} className="foto-box">{f.testo}</div>
          ),
        )}
      </section>

      <section className="wrap sezione">
        <h2 className="titolo">Come lavora la fabbrica</h2>
        <div className="passi">
          {PASSI.map((p, i) => (
            <div key={p.t} className="passo">
              <span className="passo-n">{i + 1}</span>
              <strong>{p.t}</strong>
              <span className="t">{p.d}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ paddingBottom: 56 }}>
        <div className="perche">
          <div>
            <h2>Perché stampati in 3D</h2>
            <p>Usiamo la stampa 3D a filamento (FDM): la macchina costruisce il portachiavi strato dopo strato, partendo direttamente dal file del tuo logo. Niente stampi, niente attrezzature da preparare.</p>
          </div>
          <div className="punti">
            {PUNTI.map((p) => (
              <div key={p.t} className="punto">
                <strong>{p.t}</strong>
                <span>{p.d}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap sezione" style={{ paddingTop: 0, paddingBottom: 64 }}>
        <h2 className="titolo">Quattro modelli, un solo logo: il tuo</h2>
        <div className="modelli">
          {MODELLI.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className="card"
              data-primo={i === 0}
              aria-pressed={m.id === modelloId}
              onClick={() => { setModelloId(m.id); vaiAOrdine(); }}
            >
              <span className="card-img"><Illustrazione id={m.id} /></span>
              <strong>{m.nome}</strong>
              <span className="d">{m.descrizione}</span>
              <span className="prezzo">da {prezzoTesto(prezzoDa(m))}</span>
            </button>
          ))}
        </div>
      </section>

      <section id="progetto" className="wrap" style={{ paddingBottom: 64 }}>
        <div className="progetto">
          <div className="progetto-testo">
            <h2>Non hai trovato quello che cercavi?</h2>
            <p>Raccontaci il tuo progetto e lo realizzeremo insieme.</p>
          </div>
          <button type="button" className="btn btn-scuro" onClick={apriProgetto}>Raccontaci il tuo progetto {FRECCIA}</button>
        </div>
      </section>

      <section id="ordina" className="ordina">
        <div className="wrap ordina-griglia">
          {okO ? (
            <div className="form esito-ok" role="status">
              <h2>Ordine ricevuto</h2>
              <p className="esito-testo">Ordine ricevuto: ti mandiamo la bozza 3D {CONSEGNA.bozza}.</p>
              <p>
                Il tuo codice ordine è <strong>{okO.codice}</strong>.{" "}
                {okO.emailCliente ? "Ti abbiamo mandato una conferma via email." : "Teniamo noi la conferma: ti scriviamo appena la bozza è pronta."}
              </p>
              <p>La produzione parte solo dopo che hai approvato la bozza. Consegna in {CONSEGNA.testo}.</p>
              <button type="button" className="btn btn-scuro" onClick={() => setOkO(null)}>Fai un altro ordine</button>
            </div>
          ) : (
          <form className="form" onSubmit={invioOrdine} aria-busy={invioO}>
            <h2>Metti in produzione i tuoi portachiavi</h2>
            <Trappola />

            <Campo id="o-modello" etichetta="Modello" errore={erroriO.modello}>
              <select id="o-modello" name="modello" value={modelloId} onChange={(e) => setModelloId(e.target.value as ModelloId)}>
                {MODELLI.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </Campo>

            <Campo id="o-logo" etichetta="Il tuo logo" errore={erroriO.logo} aiuto={`PDF, PNG, JPG, SVG o AI · massimo ${LIMITI.logoMaxMB} MB`}>
              <input
                id="o-logo" name="logo" type="file" required aria-invalid={!!erroriO.logo}
                accept={LIMITI.logoEstensioni.map((x) => "." + x).join(",")}
                onChange={(e) => setErroriO((v) => ({ ...v, logo: erroreFileBrowser(e.target.files?.[0], true) }))}
              />
            </Campo>

            <Campo id="o-colori" etichetta={`Colori (fino a ${LIMITI.coloriMax})`} errore={erroriO.colori}>
              <input id="o-colori" name="colori" type="text" placeholder="Es.: verde e rosa" aria-invalid={!!erroriO.colori} />
            </Campo>

            <div className="griglia2">
              <Campo id="o-rs" etichetta="Ragione sociale" errore={erroriO.ragioneSociale}><input id="o-rs" name="ragioneSociale" type="text" required autoComplete="organization" aria-invalid={!!erroriO.ragioneSociale} /></Campo>
              <Campo id="o-piva" etichetta="Partita IVA" errore={erroriO.partitaIva}><input id="o-piva" name="partitaIva" type="text" required inputMode="numeric" aria-invalid={!!erroriO.partitaIva} /></Campo>
              <Campo id="o-sdi" etichetta="Codice SDI o PEC" errore={erroriO.sdiPec}><input id="o-sdi" name="sdiPec" type="text" required aria-invalid={!!erroriO.sdiPec} /></Campo>
              <Campo id="o-mail" etichetta="Email" errore={erroriO.email}><input id="o-mail" name="email" type="email" required autoComplete="email" aria-invalid={!!erroriO.email} /></Campo>
              <Campo id="o-tel" etichetta="Telefono" errore={erroriO.telefono}><input id="o-tel" name="telefono" type="tel" required autoComplete="tel" aria-invalid={!!erroriO.telefono} /></Campo>
            </div>

            <Campo id="o-ind" etichetta="Indirizzo di spedizione" errore={erroriO.indirizzo}>
              <textarea id="o-ind" name="indirizzo" required autoComplete="street-address" aria-invalid={!!erroriO.indirizzo} />
            </Campo>
            <Campo id="o-note" etichetta="Note" errore={erroriO.note}>
              <textarea id="o-note" name="note" aria-invalid={!!erroriO.note} />
            </Campo>

            <label className="consenso">
              <input type="checkbox" name="privacy" required />
              <span>Ho letto l'<a href="/privacy" target="_blank" rel="noopener">informativa privacy</a> e acconsento al trattamento dei dati per gestire l'ordine.</span>
            </label>
            {erroriO.privacy && <span className="errore" role="alert">{erroriO.privacy}</span>}

            {chiaveTs && <Turnstile ref={tsO} siteKey={chiaveTs} onToken={setTokenO} onErrore={() => setAvvisoO("Verifica anti-spam non disponibile. Ricarica la pagina.")} />}
            <button type="submit" className="btn btn-scuro" disabled={invioO}>{invioO ? "Invio in corso…" : "Invia l'ordine"}</button>
            {avvisoO && <p className="esito" role="alert">{avvisoO}</p>}
          </form>
          )}

          <aside className="riepilogo" aria-label="Riepilogo ordine">
            <span className="tit">Il tuo ordine</span>
            <div className="pills">
              {QUANTITA.map((q) => (
                <button key={q} type="button" className="tier-pill" aria-pressed={q === qta} onClick={() => setQta(q)}>{q}</button>
              ))}
            </div>
            <div className="riga"><span>{r.quantita} portachiavi {r.modello.nomeRiepilogo}</span><span>{formatEuro(r.unitarioCent)} l'uno</span></div>
            <div className="riga"><span>Bozza 3D</span><span>gratuita</span></div>
            <div className="riga"><span>Spedizione</span><span>{r.spedizioneCent > 0 ? formatEuro(r.spedizioneCent) : "inclusa"}</span></div>
            <div className="totale"><span className="l">Totale</span><span className="v">{prezzoTesto(r.totaleCent)}</span></div>
            <span className="nota">La produzione parte solo dopo che hai approvato la bozza. Consegna in {CONSEGNA.testo}.</span>
          </aside>
        </div>
      </section>
      </main>

      <dialog ref={dialogRef} className="dlg" aria-labelledby="p-titolo" onClose={() => { setAperto(false); setOkP(null); setAvvisoP(""); setErroriP({}); }}>
        {okP ? (
          <div className="dlg-corpo esito-ok" role="status">
            <div className="dlg-testa">
              <h2 id="p-titolo">Richiesta ricevuta</h2>
              <button type="button" className="dlg-chiudi" onClick={chiudiProgetto}>Chiudi</button>
            </div>
            <p className="esito-testo">Richiesta ricevuta: ti rispondiamo il prima possibile.</p>
            <p>
              Il codice della tua richiesta è <strong>{okP.codice}</strong>.{" "}
              {okP.emailCliente ? "Ti abbiamo mandato una conferma via email." : ""}
            </p>
          </div>
        ) : (
        <form className="dlg-corpo" onSubmit={invioProgetto} aria-busy={invioP}>
          <div className="dlg-testa">
            <h2 id="p-titolo">Raccontaci il tuo progetto</h2>
            <button type="button" className="dlg-chiudi" onClick={chiudiProgetto}>Chiudi</button>
          </div>
          <Trappola />
          <Campo id="p-nome" etichetta="Nome" errore={erroriP.nome}><input id="p-nome" name="nome" type="text" required autoComplete="name" aria-invalid={!!erroriP.nome} /></Campo>
          <Campo id="p-az" etichetta="Azienda" errore={erroriP.azienda}><input id="p-az" name="azienda" type="text" required autoComplete="organization" aria-invalid={!!erroriP.azienda} /></Campo>
          <div className="griglia2">
            <Campo id="p-mail" etichetta="Email" errore={erroriP.email}><input id="p-mail" name="email" type="email" required autoComplete="email" aria-invalid={!!erroriP.email} /></Campo>
            <Campo id="p-tel" etichetta="Telefono" errore={erroriP.telefono}><input id="p-tel" name="telefono" type="tel" required autoComplete="tel" aria-invalid={!!erroriP.telefono} /></Campo>
          </div>
          <Campo id="p-desc" etichetta="Descrizione del progetto" errore={erroriP.descrizione}><textarea id="p-desc" name="descrizione" required aria-invalid={!!erroriP.descrizione} /></Campo>
          <Campo id="p-qta" etichetta="Quantità indicativa" errore={erroriP.quantita}><input id="p-qta" name="quantita" type="number" min="1" inputMode="numeric" required aria-invalid={!!erroriP.quantita} /></Campo>
          <Campo
            id="p-all" etichetta="Allegati (facoltativi)"
            aiuto={`Fino a ${LIMITI.allegatiProgettoMax} file, ${LIMITI.allegatoMaxMB} MB ciascuno · ${LIMITI.allegatiEstensioni.filter((x) => x !== "jpeg").join(", ").toUpperCase()}`}
            errore={erroriP.allegati || erroreAllegati}
          >
            <input
              id="p-all" name="allegati" type="file" multiple
              accept={LIMITI.allegatiEstensioni.map((x) => "." + x).join(",")}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > LIMITI.allegatiProgettoMax) return setErroreAllegati(`Massimo ${LIMITI.allegatiProgettoMax} file.`);
                const grande = files.find((f) => f.size > LIMITI.allegatoMaxMB * 1024 * 1024);
                setErroreAllegati(grande ? `"${grande.name}" supera ${LIMITI.allegatoMaxMB} MB.` : "");
              }}
            />
          </Campo>
          <label className="consenso">
            <input type="checkbox" name="privacy" required />
            <span>Ho letto l'<a href="/privacy" target="_blank" rel="noopener">informativa privacy</a> e acconsento al trattamento dei dati per rispondere alla richiesta.</span>
          </label>
          {erroriP.privacy && <span className="errore" role="alert">{erroriP.privacy}</span>}
          {aperto && chiaveTs && <Turnstile ref={tsP} siteKey={chiaveTs} onToken={setTokenP} onErrore={() => setAvvisoP("Verifica anti-spam non disponibile. Ricarica la pagina.")} />}
          <button type="submit" className="btn btn-scuro" disabled={invioP}>{invioP ? "Invio in corso…" : "Invia la richiesta"}</button>
          {avvisoP && <p className="esito" role="alert">{avvisoP}</p>}
        </form>
        )}
      </dialog>

      <footer>
        <div className="wrap foot">
          <span>{SITO.nome} è un progetto Vir3D · {CONTATTI.citta} · P.IVA {CONTATTI.partitaIva}</span>
          <span><a href={`mailto:${CONTATTI.email}`}>{CONTATTI.email}</a>{CONTATTI.telefono ? <> · <a href={`tel:${CONTATTI.telefono.replace(/\s/g, "")}`}>{CONTATTI.telefono}</a></> : null}</span>
          <span className="foot-link"><a href="/privacy">Privacy</a><a href="/cookie">Cookie</a></span>
        </div>
      </footer>
    </div>
  );
}
