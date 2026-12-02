// 🧮 Počítání přímo v číselném poli (inventura, úprava skladu).
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „Udělej v inventuře možnost sčítat, násobit… teď mám
// u 12 sv 1 l 58 a na druhým místě 17x12 plus 2… ať nemusím zvlášť na
// kalkulačku" a „primárně ať můžu zadávat číslo, ale pokud bude pivo na
// 2 místech, zmáčknu plus a přičte se to k prvnímu číslu… i násobení nebo
// dělení, např. 12x7, 100/3".
//
// Do pole jde napsat obyčejné číslo (jako dřív) nebo výpočet:
// „58+17×12+2" = 264, „12x7" = 84, „100/3" = 33,33. Počítá se postaru —
// násobení a dělení dřív než sčítání — a jdou i závorky.
//
// ⚠️ Žádné eval ani Function: text z pole se rozloží na čísla a znaménka
// a spočítá se tady. Nic jiného než + − × ÷ ( ) a čísla neprojde.

export type VysledekVypoctu =
  /** Prázdné pole. */
  | { stav: 'prazdne' }
  /** Obyčejné číslo bez znamének — chová se přesně jako dřív. */
  | { stav: 'cislo'; hodnota: number }
  /** Celý výpočet; `hodnota` je výsledek. */
  | { stav: 'vypocet'; hodnota: number }
  /** Rozepsaný výpočet („58+", „58+17×"): `hodnota` je to, co je zatím celé. */
  | { stav: 'nedopsane'; hodnota: number }
  /** Nejde spočítat („5//3", dělení nulou…). */
  | { stav: 'chyba'; duvod: string };

/** Na kolik desetinných míst se výsledek zaokrouhlí (100/3 → 33,33). */
export const DESETINNA_MISTA = 2;

/**
 * Sjednotí zápis: desetinná čárka → tečka, × x X * → *, ÷ : / → /,
 * − – — → -. Mezery pryč. Co není číslo, znaménko ani závorka, zůstane —
 * a výpočet pak skončí chybou (radši než aby se tiše zahodilo).
 */
export function sjednotZapis(text: string): string {
  return String(text)
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/[×xX*]/g, '*')
    .replace(/[÷:/]/g, '/')
    .replace(/[−–—]/g, '-');
}

const JE_ZNAMENKO = /[+\-*/]/;

/** Obsahuje text nějaké znaménko výpočtu (kromě mínusu na úplném začátku)? */
export function jeVypocet(text: string): boolean {
  const s = sjednotZapis(text);
  return /[+*/()]/.test(s) || s.slice(1).indexOf('-') >= 0;
}

type Token = { druh: 'cislo'; hodnota: number } | { druh: 'znak'; znak: string };

function rozloz(s: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if ((c >= '0' && c <= '9') || c === '.') {
      let j = i;
      let tecek = 0;
      while (j < s.length && ((s[j] >= '0' && s[j] <= '9') || s[j] === '.')) {
        if (s[j] === '.') tecek++;
        j++;
      }
      const kus = s.slice(i, j);
      if (tecek > 1 || kus === '.') return null;
      out.push({ druh: 'cislo', hodnota: Number(kus) });
      i = j;
      continue;
    }
    if (JE_ZNAMENKO.test(c) || c === '(' || c === ')') {
      out.push({ druh: 'znak', znak: c });
      i++;
      continue;
    }
    return null;
  }
  return out;
}

/** Rekurzivní sestup: výraz = člen (± člen)*, člen = činitel (×÷ činitel)*. */
function spocitejTokeny(t: Token[]): number | null {
  let p = 0;
  const znak = (z: string) => {
    const x = t[p];
    return x !== undefined && x.druh === 'znak' && x.znak === z;
  };
  function cinitel(): number | null {
    if (znak('-')) { p++; const v = cinitel(); return v === null ? null : -v; }
    if (znak('+')) { p++; return cinitel(); }
    if (znak('(')) {
      p++;
      const v = vyraz();
      if (v === null || !znak(')')) return null;
      p++;
      return v;
    }
    const x = t[p];
    if (x === undefined || x.druh !== 'cislo') return null;
    p++;
    return x.hodnota;
  }
  function clen(): number | null {
    let v = cinitel();
    while (v !== null && (znak('*') || znak('/'))) {
      const op = (t[p] as { znak: string }).znak;
      p++;
      const d = cinitel();
      if (d === null) return null;
      if (op === '/') {
        if (d === 0) return null;
        v /= d;
      } else {
        v *= d;
      }
    }
    return v;
  }
  function vyraz(): number | null {
    let v = clen();
    while (v !== null && (znak('+') || znak('-'))) {
      const op = (t[p] as { znak: string }).znak;
      p++;
      const d = clen();
      if (d === null) return null;
      v = op === '+' ? v + d : v - d;
    }
    return v;
  }
  const v = vyraz();
  if (v === null || p !== t.length || !Number.isFinite(v)) return null;
  return v;
}

const zaokrouhli = (v: number) => {
  const k = Math.pow(10, DESETINNA_MISTA);
  return Math.round(v * k) / k;
};

/**
 * Spočítá, co je v poli. Obyčejné číslo vrátí jako `cislo`, výpočet jako
 * `vypocet`; rozepsaný výpočet (končí znaménkem nebo otevřenou závorkou)
 * jako `nedopsane` s výsledkem toho, co je zatím celé.
 */
export function spocitejPole(text: string): VysledekVypoctu {
  const s = sjednotZapis(text);
  if (s === '') return { stav: 'prazdne' };
  if (!jeVypocet(s)) {
    const t = rozloz(s.startsWith('-') ? s.slice(1) : s);
    if (!t || t.length !== 1 || t[0].druh !== 'cislo') return { stav: 'chyba', duvod: 'Tohle není číslo.' };
    return { stav: 'cislo', hodnota: s.startsWith('-') ? -t[0].hodnota : t[0].hodnota };
  }
  const t = rozloz(s);
  if (!t) return { stav: 'chyba', duvod: 'Do výpočtu patří jen čísla a + − × ÷ ( ).' };
  const cely = spocitejTokeny(t);
  if (cely !== null) return { stav: 'vypocet', hodnota: zaokrouhli(cely) };
  // Rozepsané: zahodit znaménka a otevřené závorky z konce, doplnit chybějící
  // zavírací — a když to pak jde spočítat, je to jen nedopsané, ne chyba.
  let konec = t.length;
  while (konec > 0) {
    const x = t[konec - 1];
    if (x.druh === 'znak' && (JE_ZNAMENKO.test(x.znak) || x.znak === '(')) konec--;
    else break;
  }
  if (konec === t.length && !maOtevrenou(t)) return { stav: 'chyba', duvod: chybaVypoctu(t) };
  const zbytek = t.slice(0, konec);
  if (zbytek.length === 0) return { stav: 'nedopsane', hodnota: 0 };
  const otevrenych = pocetOtevrenych(zbytek);
  if (otevrenych < 0) return { stav: 'chyba', duvod: 'Závorky nesedí.' };
  for (let i = 0; i < otevrenych; i++) zbytek.push({ druh: 'znak', znak: ')' });
  const castecne = spocitejTokeny(zbytek);
  if (castecne === null) return { stav: 'chyba', duvod: chybaVypoctu(t) };
  return { stav: 'nedopsane', hodnota: zaokrouhli(castecne) };
}

function pocetOtevrenych(t: Token[]): number {
  let n = 0;
  for (const x of t) {
    if (x.druh !== 'znak') continue;
    if (x.znak === '(') n++;
    if (x.znak === ')') { n--; if (n < 0) return -1; }
  }
  return n;
}
const maOtevrenou = (t: Token[]) => pocetOtevrenych(t) > 0;

function chybaVypoctu(t: Token[]): string {
  for (let i = 0; i < t.length - 1; i++) {
    const a = t[i];
    const b = t[i + 1];
    if (a.druh === 'znak' && b.druh === 'cislo' && a.znak === '/' && b.hodnota === 0) return 'Nulou dělit nejde.';
  }
  return 'Tenhle výpočet nejde spočítat.';
}

/** Výsledek do pole a do uložení: „264", „33.33" (tečka jako dřív z normalizujCislo). */
export function cisloDoPole(v: number): string {
  return String(zaokrouhli(v));
}

/** „264" / „33,33" — k ukázání člověku (desetinná čárka, bez mezer v tisících). */
export function cisloKUkazani(v: number): string {
  return String(zaokrouhli(v)).replace('.', ',');
}

/**
 * Přidá znaménko na KONEC pole (tlačítka + − × ÷). Na konec, ne na místo
 * kurzoru: pole se při klepnutí často celé označí a znaménko by pak číslo
 * přepsalo. Když už text znaménkem končí, vymění se (rozmyslel si to).
 * Do prázdného pole se znaménko (kromě mínusu) nepřidá — není k čemu.
 */
export function pridejZnamenko(text: string, znamenko: '+' | '−' | '×' | '÷'): string {
  const s = String(text).replace(/\s+$/, '');
  if (s === '') return znamenko === '−' ? '−' : '';
  const posledni = s[s.length - 1];
  if (/[+\-−–*×x/÷:]/.test(posledni)) return s.slice(0, -1) + znamenko;
  return s + znamenko;
}
