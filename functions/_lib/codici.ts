// niente 0/O/1/I/L: i codici si leggono e si dettano al telefono senza equivoci
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function nuovoCodice(prefisso: "FP" | "PR"): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return `${prefisso}-${Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join("")}`;
}
