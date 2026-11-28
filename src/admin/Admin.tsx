import { useCallback, useEffect, useRef, useState } from "react";
import { ETICHETTE_STATO, MODELLI, STATI_ORDINE, STATI_RICHIESTA, SITO, formatEuro, prezzoTesto } from "../../shared/config.ts";
import type { OrdineAdmin, RichiestaAdmin, RispostaElenco } from "../../shared/admin.ts";

type Tipo = "ordini" | "richieste";
const PER_PAGINA = 50;

const nomeModello = (id: string) => MODELLI.find((m) => m.id === id)?.nome ?? id;
const quando = (iso: string) => new Date(iso).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" });
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

async function chiama<T>(url: string, init?: RequestInit): Promise<{ stato: number; dati: T | null }> {
  const r = await fetch(url, { ...init, headers: { ...(init?.headers ?? {}) } });
  return { stato: r.status, dati: (await r.json().catch(() => null)) as T | null };
}

function SelettoreStato({ valore, stati, onCambia, occupato }: { valore: string; stati: readonly string[]; onCambia: (s: string) => void; occupato: boolean }) {
  return (
    <select className={`ad-stato ad-stato-${valore}`} value={valore} disabled={occupato} onChange={(e) => onCambia(e.target.value)} aria-label="Stato">
      {stati.map((s) => (
        <option key={s} value={s}>{ETICHETTE_STATO[s] ?? s}</option>
      ))}
    </select>
  );
}

function Avvisi({ notificaOk, clienteOk }: { notificaOk: boolean; clienteOk: boolean }) {
  if (notificaOk && clienteOk) return null;
  return (
    <div className="ad-avvisi">
      {!notificaOk && <span className="ad-avviso ad-avviso-rosso">Email di notifica a noi NON partita</span>}
      {!clienteOk && <span className="ad-avviso ad-avviso-giallo">Conferma al cliente non partita</span>}
    </div>
  );
}

function Dato({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="ad-dato">
      <dt>{k}</dt>
      <dd>{v || "—"}</dd>
    </div>
  );
}

function CardOrdine({ o, aperto, evidenzia, onApri, onStato, occupato }: { o: OrdineAdmin; aperto: boolean; evidenzia: boolean; onApri: () => void; onStato: (s: string) => void; occupato: boolean }) {
  return (
    <li className={`ad-card${evidenzia ? " ad-evidenzia" : ""}`} id={`o-${o.codice}`} data-codice={o.codice}>
      <div className="ad-testa">
        <div>
          <strong className="ad-codice">{o.codice}</strong>
          <span className="ad-quando">{quando(o.creatoIl)}</span>
        </div>
        <SelettoreStato valore={o.stato} stati={STATI_ORDINE} onCambia={onStato} occupato={occupato} />
      </div>
      <div className="ad-corpo">
        <div>
          <div className="ad-titolo">{o.ragioneSociale}</div>
          <div className="ad-sotto"><a href={`mailto:${o.email}`}>{o.email}</a> · <a href={`tel:${o.telefono.replace(/\s/g, "")}`}>{o.telefono}</a></div>
        </div>
        <div className="ad-ordine">
          <div>{o.quantita} × {nomeModello(o.modello)}</div>
          <div className="ad-totale">{prezzoTesto(o.totaleCent)}</div>
        </div>
      </div>
      <Avvisi notificaOk={o.emailNotificaOk} clienteOk={o.emailClienteOk} />
      <div className="ad-azioni">
        <a className="ad-btn ad-btn-pieno" href={`/api/admin/file?tipo=ordine&codice=${encodeURIComponent(o.codice)}`}>Scarica logo ({o.logoNome}, {kb(o.logoDimensione)})</a>
        <button type="button" className="ad-btn" aria-expanded={aperto} onClick={onApri}>{aperto ? "Nascondi dettagli" : "Dettagli"}</button>
      </div>
      {aperto && (
        <dl className="ad-dettagli">
          <Dato k="Prezzo al pezzo" v={formatEuro(o.prezzoUnitarioCent)} />
          <Dato k="Spedizione" v={o.spedizioneCent > 0 ? formatEuro(o.spedizioneCent) : "inclusa"} />
          <Dato k="Colori" v={o.colori} />
          <Dato k="Partita IVA" v={o.partitaIva} />
          <Dato k="SDI / PEC" v={o.sdiPec} />
          <Dato k="Indirizzo di spedizione" v={<span className="ad-multi">{o.indirizzo}</span>} />
          <Dato k="Note" v={<span className="ad-multi">{o.note}</span>} />
        </dl>
      )}
    </li>
  );
}

function CardRichiesta({ r, aperto, evidenzia, onApri, onStato, occupato }: { r: RichiestaAdmin; aperto: boolean; evidenzia: boolean; onApri: () => void; onStato: (s: string) => void; occupato: boolean }) {
  return (
    <li className={`ad-card${evidenzia ? " ad-evidenzia" : ""}`} id={`o-${r.codice}`} data-codice={r.codice}>
      <div className="ad-testa">
        <div>
          <strong className="ad-codice">{r.codice}</strong>
          <span className="ad-quando">{quando(r.creatoIl)}</span>
        </div>
        <SelettoreStato valore={r.stato} stati={STATI_RICHIESTA} onCambia={onStato} occupato={occupato} />
      </div>
      <div className="ad-corpo">
        <div>
          <div className="ad-titolo">{r.azienda}</div>
          <div className="ad-sotto">{r.nome} · <a href={`mailto:${r.email}`}>{r.email}</a> · <a href={`tel:${r.telefono.replace(/\s/g, "")}`}>{r.telefono}</a></div>
        </div>
        <div className="ad-ordine">
          <div>Quantità indicativa</div>
          <div className="ad-totale">{r.quantita.toLocaleString("it-IT")}</div>
        </div>
      </div>
      <p className={`ad-descr${aperto ? "" : " ad-descr-corta"}`}>{r.descrizione}</p>
      <Avvisi notificaOk={r.emailNotificaOk} clienteOk={r.emailClienteOk} />
      <div className="ad-azioni">
        {r.allegati.map((a) => (
          <a key={a.id} className="ad-btn ad-btn-pieno" href={`/api/admin/file?tipo=allegato&codice=${encodeURIComponent(r.codice)}&id=${a.id}`}>Scarica {a.nome} ({kb(a.dimensione)})</a>
        ))}
        {r.allegati.length === 0 && <span className="ad-sotto">Nessun allegato</span>}
        <button type="button" className="ad-btn" aria-expanded={aperto} onClick={onApri}>{aperto ? "Riduci" : "Leggi tutto"}</button>
      </div>
    </li>
  );
}

export default function Admin() {
  const iniziale = new URLSearchParams(window.location.search);
  const codiceLink = iniziale.get("ordine") ?? iniziale.get("richiesta") ?? "";
  const [tipo, setTipo] = useState<Tipo>(iniziale.get("richiesta") ? "richieste" : "ordini");
  const [stato, setStato] = useState("");
  const [cerca, setCerca] = useState(codiceLink);
  const [qEffettiva, setQEffettiva] = useState(codiceLink);
  const [righe, setRighe] = useState<(OrdineAdmin | RichiestaAdmin)[]>([]);
  const [totale, setTotale] = useState(0);
  const [conteggi, setConteggi] = useState<Record<string, number>>({});
  const [utente, setUtente] = useState("");
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState("");
  const [negato, setNegato] = useState(false);
  const [aperti, setAperti] = useState<Set<string>>(new Set(codiceLink ? [codiceLink] : []));
  const [occupato, setOccupato] = useState("");
  const versione = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setQEffettiva(cerca.trim()), 300);
    return () => clearTimeout(t);
  }, [cerca]);

  const carica = useCallback(
    async (offset: number) => {
      const mia = ++versione.current; // ignora risposte di richieste superate
      setCaricamento(true);
      setErrore("");
      const p = new URLSearchParams({ tipo, limite: String(PER_PAGINA), offset: String(offset) });
      if (stato) p.set("stato", stato);
      if (qEffettiva) p.set("q", qEffettiva);
      try {
        const { stato: st, dati } = await chiama<RispostaElenco<OrdineAdmin | RichiestaAdmin>>(`/api/admin/elenco?${p}`);
        if (mia !== versione.current) return;
        if (st === 403) return setNegato(true);
        if (st !== 200 || !dati) return setErrore("Non riesco a caricare i dati. Riprova.");
        setUtente(dati.utente);
        setTotale(dati.totale);
        setConteggi(dati.conteggi);
        setRighe((prima) => (offset === 0 ? dati.righe : [...prima, ...dati.righe]));
      } catch {
        if (mia === versione.current) setErrore("Connessione assente. Riprova.");
      } finally {
        if (mia === versione.current) setCaricamento(false);
      }
    },
    [tipo, stato, qEffettiva],
  );

  useEffect(() => {
    void carica(0);
  }, [carica]);

  // dal link nell'email: porta la scheda in vista
  useEffect(() => {
    if (!codiceLink || caricamento) return;
    document.getElementById(`o-${codiceLink}`)?.scrollIntoView({ block: "center" });
  }, [codiceLink, caricamento]);

  const cambiaStato = async (codice: string, nuovo: string) => {
    setOccupato(codice);
    setErrore("");
    try {
      const { stato: st } = await chiama(`/api/admin/stato`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tipo: tipo === "ordini" ? "ordine" : "richiesta", codice, stato: nuovo }),
      });
      if (st === 403) return setNegato(true);
      if (st !== 200) return setErrore("Non sono riuscito a cambiare lo stato. Riprova.");
      void carica(0); // ricarica: aggiorna anche i conteggi e rispetta il filtro per stato
    } catch {
      setErrore("Connessione assente. Lo stato non è stato cambiato.");
    } finally {
      setOccupato("");
    }
  };

  const alterna = (codice: string) =>
    setAperti((s) => {
      const n = new Set(s);
      if (n.has(codice)) n.delete(codice);
      else n.add(codice);
      return n;
    });

  if (negato)
    return (
      <main className="ad-wrap">
        <h1 className="ad-h1">Accesso non consentito</h1>
        <p>Questa area è riservata. Se dovresti poterla vedere, esci da Cloudflare Access e rientra con l'email autorizzata.</p>
        <p><a href="/">Torna al sito</a></p>
      </main>
    );

  const stati = tipo === "ordini" ? STATI_ORDINE : STATI_RICHIESTA;
  const totaleTutti = Object.values(conteggi).reduce((a, b) => a + b, 0);

  return (
    <div>
      <header className="ad-top">
        <div className="ad-wrap ad-top-in">
          <div>
            <h1 className="ad-marca">{SITO.nome}</h1>
            <div className="ad-marca-sub">Area riservata</div>
          </div>
          <div className="ad-utente">
            {utente && <span>{utente}</span>}
            <a href="/">Vai al sito</a>
          </div>
        </div>
      </header>
      <main className="ad-wrap">
        <div className="ad-schede" role="tablist" aria-label="Sezione">
          {(["ordini", "richieste"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tipo === t}
              className="ad-scheda"
              onClick={() => {
                setTipo(t);
                setStato("");
                setCerca(""); // la ricerca vale per la scheda in cui è stata scritta
                setQEffettiva("");
                setRighe([]);
              }}
            >
              {t === "ordini" ? "Ordini" : "Richieste di progetto"}
            </button>
          ))}
        </div>

        <div className="ad-filtri">
          <label className="ad-campo">
            <span>Cerca</span>
            <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Codice, azienda, email, telefono" maxLength={60} />
          </label>
          <label className="ad-campo">
            <span>Stato</span>
            <select value={stato} onChange={(e) => setStato(e.target.value)}>
              <option value="">Tutti ({totaleTutti})</option>
              {stati.map((s) => (
                <option key={s} value={s}>{ETICHETTE_STATO[s]} ({conteggi[s] ?? 0})</option>
              ))}
            </select>
          </label>
          <button type="button" className="ad-btn" onClick={() => void carica(0)}>Aggiorna</button>
        </div>

        {errore && <p className="ad-errore" role="alert">{errore}</p>}
        <p className="ad-conta" aria-live="polite">{caricamento && righe.length === 0 ? "Caricamento…" : `${totale} ${tipo === "ordini" ? "ordini" : "richieste"}`}</p>

        <ul className="ad-lista">
          {righe.map((r) =>
            tipo === "ordini" ? (
              <CardOrdine key={r.codice} o={r as OrdineAdmin} aperto={aperti.has(r.codice)} evidenzia={r.codice === codiceLink} onApri={() => alterna(r.codice)} onStato={(s) => void cambiaStato(r.codice, s)} occupato={occupato === r.codice} />
            ) : (
              <CardRichiesta key={r.codice} r={r as RichiestaAdmin} aperto={aperti.has(r.codice)} evidenzia={r.codice === codiceLink} onApri={() => alterna(r.codice)} onStato={(s) => void cambiaStato(r.codice, s)} occupato={occupato === r.codice} />
            ),
          )}
        </ul>
        {!caricamento && righe.length === 0 && !errore && <p className="ad-vuoto">{qEffettiva || stato ? "Nessun risultato con questi filtri." : tipo === "ordini" ? "Nessun ordine ancora." : "Nessuna richiesta ancora."}</p>}
        {righe.length < totale && (
          <button type="button" className="ad-btn ad-btn-pieno ad-altri" disabled={caricamento} onClick={() => void carica(righe.length)}>
            {caricamento ? "Caricamento…" : `Carica altri (${totale - righe.length})`}
          </button>
        )}
      </main>
    </div>
  );
}
