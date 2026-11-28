/** Forma dei dati scambiati tra le funzioni /api/admin e la pagina /admin. */
export interface OrdineAdmin {
  codice: string;
  creatoIl: string; // ISO UTC
  stato: string;
  modello: string;
  quantita: number;
  prezzoUnitarioCent: number;
  spedizioneCent: number;
  totaleCent: number;
  colori: string;
  ragioneSociale: string;
  partitaIva: string;
  sdiPec: string;
  indirizzo: string;
  email: string;
  telefono: string;
  note: string;
  logoNome: string;
  logoDimensione: number;
  emailNotificaOk: boolean;
  emailClienteOk: boolean;
}

export interface RichiestaAdmin {
  codice: string;
  creatoIl: string;
  stato: string;
  nome: string;
  azienda: string;
  email: string;
  telefono: string;
  descrizione: string;
  quantita: number;
  emailNotificaOk: boolean;
  emailClienteOk: boolean;
  allegati: { id: number; nome: string; dimensione: number }[];
}

export interface RispostaElenco<T> {
  utente: string;
  totale: number; // righe che corrispondono ai filtri
  righe: T[];
  conteggi: Record<string, number>; // per stato, senza filtri
}
