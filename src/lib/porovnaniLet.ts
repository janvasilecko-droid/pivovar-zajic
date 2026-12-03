// 📅 Porovnání let — stejné měsíce a stejné období v různých letech.
// ---------------------------------------------------------------------------
// Majitel 3. 12. 2026: „Po pivech, ať si můžu porovnávat jednotlivý piva
// v letech, jak letos oproti loňsku atd." a „U všeho udělej, ať si můžu
// porovnávat s loňskými roky." (K tomu: „Nevím výstav 2024 rok. Jen 25 26" —
// Výstav uměl jen letošek proti loňsku.)
//
// Vstup je jedna řada součtů po dnech (litry nebo kusy): výstav, jedno pivo,
// jeden odběratel, prodejna… a POKRYTÍ — odkdy zdroj vůbec má zápisy
// (tabulky z Disku začínají 4. 11. 2024). Pravidla, aby se nic nehádalo:
//  • Měsíc před začátkem pokrytí není nula, je „bez dat" (null) — v grafu
//    mezera. U jednoho piva nebo odběratele se pokrytí bere ze CELÉHO zdroje:
//    pivo, které se začalo vařit v květnu 2025, má v lednu 2025 opravdu nulu.
//  • Letošek se s loňskem srovnává ve stejném období (1. 1. až dnešní den
//    v roce), ne s celým loňským rokem.
//  • Změna v % jen tam, kde je předchozí rok pokrytý od 1. ledna — rok 2024
//    má jen listopad a prosinec, s rokem 2025 se proto v % nesrovnává.
import { litryRadku, type Obal, type VyrobniRadek } from './statistika';

/** Součty po dnech: 'YYYY-MM-DD' → litry (nebo kusy). */
export type SouctyPoDnech = Map<string, number>;

export type RokVPorovnani = {
  rok: number;
  /** Součet za celý rok — u letoška všechno, co v něm je zapsané (i objednávky na později). */
  celkem: number;
  /** Od 1. 1. do stejného dne v roce jako dnes (včetně). */
  doDne: number;
  /** První den pokrytí, když rok není pokrytý od 1. ledna (jinak null). */
  pokrytOd: string | null;
  /** doDne proti doDne předchozího roku v %; null = srovnat nejde (předchozí rok chybí, není celý, nebo je nula). */
  zmena: number | null;
  /** Dvanáct měsíců; null = bez dat (před začátkem zápisů nebo měsíc, který ještě nepřišel). */
  mesice: (number | null)[];
};

const DATUM = /^\d{4}-\d{2}-\d{2}$/;

/** Součty po dnech z řádků stáčení / fasování (litry = kusy × objem obalu, stejně jako zbytek Statistiky). */
export function litryPoDnech(
  radky: VyrobniRadek[],
  obaly: Map<string, Obal>,
  filtr?: (r: VyrobniRadek) => boolean,
): SouctyPoDnech {
  const out: SouctyPoDnech = new Map();
  for (const r of radky) {
    const den = String(r.entry_date ?? '').slice(0, 10);
    if (!DATUM.test(den) || (filtr && !filtr(r))) continue;
    out.set(den, (out.get(den) ?? 0) + litryRadku(r, obaly));
  }
  return out;
}

/** První den, ze kterého zdroj má zápis (pokrytí); null = žádné zápisy. */
export function prvniDen(radky: { entry_date?: string | null }[]): string | null {
  let min: string | null = null;
  for (const r of radky) {
    const den = String(r.entry_date ?? '').slice(0, 10);
    if (DATUM.test(den) && (min === null || den < min)) min = den;
  }
  return min;
}

/**
 * Roky od začátku pokrytí do letoška, nejstarší první. Bez pokrytí (žádná
 * data) prázdné pole.
 */
export function porovnaniLet(poDnech: SouctyPoDnech, pokrytiOd: string | null, dnes: string): RokVPorovnani[] {
  if (!pokrytiOd || !DATUM.test(pokrytiOd) || !DATUM.test(dnes) || pokrytiOd > dnes) return [];
  const prvniRok = Number(pokrytiOd.slice(0, 4));
  const letos = Number(dnes.slice(0, 4));
  const denVRoce = dnes.slice(5);
  const mesicPokryti = pokrytiOd.slice(0, 7);
  const tentoMesic = dnes.slice(0, 7);

  const roky: RokVPorovnani[] = [];
  const podleRoku = new Map<number, RokVPorovnani>();
  for (let rok = prvniRok; rok <= letos; rok++) {
    const r: RokVPorovnani = {
      rok,
      celkem: 0,
      doDne: 0,
      pokrytOd: pokrytiOd > `${rok}-01-01` ? pokrytiOd : null,
      zmena: null,
      mesice: Array.from({ length: 12 }, (_, i) => {
        const klic = `${rok}-${String(i + 1).padStart(2, '0')}`;
        return klic < mesicPokryti || klic > tentoMesic ? null : 0;
      }),
    };
    roky.push(r);
    podleRoku.set(rok, r);
  }

  for (const [den, hodnota] of poDnech) {
    if (!DATUM.test(den) || !Number.isFinite(hodnota)) continue;
    const r = podleRoku.get(Number(den.slice(0, 4)));
    if (!r) continue;
    r.celkem += hodnota;
    if (den.slice(5) <= denVRoce) r.doDne += hodnota;
    const m = Number(den.slice(5, 7)) - 1;
    const stary = r.mesice[m];
    // Zápis do měsíce „bez dat" (objednávka na některý další měsíc) graf nemění — patří jen do celku
    // roku. Objednávka na později v BĚŽÍCÍM měsíci do něj patří (jako graf odběratele).
    if (stary !== null) r.mesice[m] = stary + hodnota;
  }

  for (let i = 1; i < roky.length; i++) {
    const loni = roky[i - 1];
    if (loni.pokrytOd === null && loni.doDne > 0) roky[i].zmena = ((roky[i].doDne - loni.doDne) / loni.doDne) * 100;
  }
  return roky;
}

/** „3. 12." — dnešní den v roce pro popisek sloupce „do stejného dne". */
export function popisDneVRoce(dnes: string): string {
  return `${Number(dnes.slice(8, 10))}. ${Number(dnes.slice(5, 7))}.`;
}

/** „4. 11. 2024" */
export function popisDatumu(iso: string): string {
  return `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}`;
}
