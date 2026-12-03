// 🏠 Odběratelé ze starých tabulek (Výdej objednávek do 30. 6. 2026) →
// odběratelé v appce.
// ---------------------------------------------------------------------------
// Majitel 3. 12. 2026 (k odběratelům z tabulek): „Tak to udělej" a „co ty
// neznámý nebo nejasný položky". V tabulce je jméno odběratele psané rukou —
// zkratky, překlepy, víc odběratelů na řádku („DaD", „eadek", „maelsice",
// „Radek + žižkov"). Pravidla:
//  • Jistě (bez ptaní) jen stejné jméno jako v katalogu appky nebo naučená
//    zkratka odběratele (place_aliases — potvrdil je majitel dřív).
//  • Všechno ostatní je jen NÁVRH, který potvrdí správce (okno „Odběratelé
//    z tabulek"). Nic se nehádá: když jméno ukazuje na víc odběratelů
//    („Radek + žižkov"), návrh není — ukážou se kandidáti.
//  • Co správce rozhodne, platí (i proti „jistě"): odběratel z katalogu,
//    vlastní jméno (bývalý odběratel, který v appce není), nebo „bez
//    odběratele" (v tabulce je pivo, akce, nesmysl).
//  • Nepřiřazené jméno se do žebříčku odběratelů nepočítá (jen do celku).
import { normPlaceName } from '../../supabase/functions/_shared/place-match';

export const normJmena = normPlaceName;

export type MistoKatalogu = { id: string; name: string };
export type ZkratkaOdberatele = { wrong_name: string | null; correct_name: string | null; place_id?: string | null };

export type Duvod = 'stejne_jmeno' | 'naucena_zkratka' | 'preklep' | 'slovo' | 'zacatek' | 'pismena' | 'kmen';
export const POPIS_DUVODU: Record<Duvod, string> = {
  stejne_jmeno: 'stejné jméno',
  naucena_zkratka: 'naučená zkratka',
  preklep: 'překlep',
  slovo: 'stejné slovo',
  zacatek: 'začátek jména',
  pismena: 'zkratka z písmen',
  kmen: 'podobný začátek',
};

/** Síla shody: celé jméno s překlepem 5, stejné slovo 4, slovo s překlepem 3, zkratka z písmen 3, začátek 2, kmen 1. */
export type Kandidat = { place: MistoKatalogu; duvod: Duvod; sila: number; pokryti: number; slovo: string };
export type Navrh =
  | { druh: 'jiste'; place: MistoKatalogu; duvod: 'stejne_jmeno' | 'naucena_zkratka' }
  | { druh: 'navrh'; place: MistoKatalogu; duvod: Duvod }
  | { druh: 'vice'; kandidati: Kandidat[] }
  | { druh: 'nic' };

/** Vzdálenost s prohozenými sousedními písmeny za 1 („maeno" × „maneo" = 1). */
export function osa(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

/** Kolik překlepů snese slovo dané délky: krátká slova žádný („mila" ≠ „mira"). */
const tolerance = (delka: number) => (delka >= 8 ? 2 : delka >= 5 ? 1 : 0);
/** Překlep mezi dvěma slovy: tolerance podle delšího, ale kratší musí mít aspoň 4 písmena. */
const jePreklep = (a: string, b: string) => Math.min(a.length, b.length) >= 4 && osa(a, b) <= tolerance(Math.max(a.length, b.length));
const spolecnyZacatek = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

type Pripraveny = { place: MistoKatalogu; norm: string; slova: string[]; pismena: string | null; kompakt: string };
const pripravene = new WeakMap<MistoKatalogu[], Pripraveny[]>();
function priprav(katalog: MistoKatalogu[]): Pripraveny[] {
  const hotovo = pripravene.get(katalog);
  if (hotovo) return hotovo;
  const out = katalog
    .map((place) => {
      const norm = normJmena(place.name);
      const vsechna = norm ? norm.split(' ') : [];
      return {
        place, norm, slova: vsechna.filter((w) => w.length >= 3),
        pismena: vsechna.length >= 2 ? vsechna.map((w) => w[0]).join('') : null,
        kompakt: vsechna.join(''),
      };
    })
    .filter((p) => p.norm);
  pripravene.set(katalog, out);
  return out;
}

/** Jak dobře sedí slovo z tabulky na slovo z katalogu (0 = vůbec). */
function shodaSlov(sw: string, pw: string): { sila: number; duvod: Duvod } | null {
  if (sw === pw) return { sila: 4, duvod: 'slovo' };
  if (jePreklep(sw, pw)) return { sila: 3, duvod: 'preklep' };
  if (sw.length >= 4 && pw.startsWith(sw)) return { sila: 2, duvod: 'zacatek' };
  // Slovo z katalogu je začátkem delšího zápisu („brandenburger" × „Brandenburg").
  if (pw.length >= 5 && sw.startsWith(pw)) return { sila: 2, duvod: 'zacatek' };
  if (sw.length >= 5 && pw.length >= 5 && spolecnyZacatek(sw, pw) >= 4) return { sila: 1, duvod: 'kmen' };
  return null;
}

/**
 * Návrh odběratele z katalogu pro jméno z tabulky. „jiste" jen stejné jméno
 * nebo naučená zkratka; jinak návrh (k potvrzení), víc kandidátů, nebo nic.
 */
export function navrhOdberatele(jmeno: string | null | undefined, katalog: MistoKatalogu[], zkratky: ZkratkaOdberatele[] = []): Navrh {
  const n = normJmena(jmeno);
  if (!n) return { druh: 'nic' };
  const kat = priprav(katalog);

  // Naučená zkratka má přednost (jako u WhatsAppu): „sklad" → Radek, ne starý odběratel „Sklad".
  for (const z of zkratky) {
    if (normJmena(z.wrong_name) !== n) continue;
    const p = (z.place_id && kat.find((x) => x.place.id === z.place_id)) || kat.find((x) => x.norm === normJmena(z.correct_name));
    if (p) return { druh: 'jiste', place: p.place, duvod: 'naucena_zkratka' };
  }
  const stejne = kat.filter((p) => p.norm === n);
  if (stejne.length === 1) return { druh: 'jiste', place: stejne[0].place, duvod: 'stejne_jmeno' };

  const slova = n.split(' ').filter((w) => w.length >= 3);
  const kompakt = n.replace(/ /g, '');
  const kandidati: Kandidat[] = [];
  for (const p of kat) {
    let nejlepsi: Kandidat | null = null;
    const zvaz = (duvod: Duvod, sila: number, slovo: string, pokryti: number) => {
      if (!nejlepsi || sila > nejlepsi.sila || (sila === nejlepsi.sila && pokryti > nejlepsi.pokryti)) {
        nejlepsi = { place: p.place, duvod, sila, pokryti, slovo };
      }
    };
    // Celé jméno s překlepem („eadek" → „Radek", „maelsice" → „Malešice").
    if (jePreklep(n, p.norm)) zvaz('preklep', 5, n, 1);
    // Slova slepená bez mezery („beerspot" → „Craft beer spot", „7stupnu" → „7 stupnu Karlin").
    if (kompakt.length >= 6 && p.kompakt.length > kompakt.length && p.kompakt.includes(kompakt)) zvaz('slovo', 3, n, kompakt.length / p.kompakt.length);
    // Zkratka z prvních písmen slov („DaD" → „Duck and Dog", „CBS" → „Craft beer spot").
    if (p.pismena && /^[a-z]{2,5}$/.test(kompakt)
      && (p.pismena === kompakt || (kompakt.length >= 3 && Math.abs(p.pismena.length - kompakt.length) <= 1 && osa(p.pismena, kompakt) <= 1))) {
      zvaz('pismena', 3, n, 1);
    }
    // Slova („lokálka" → „Lokálka Říčany", „radek winter" → „Radek").
    const shody: { sila: number; duvod: Duvod; slovo: string }[] = [];
    for (const pw of p.slova) {
      let best: { sila: number; duvod: Duvod; slovo: string } | null = null;
      for (const sw of slova) {
        const s = shodaSlov(sw, pw);
        if (s && (!best || s.sila > best.sila)) best = { ...s, slovo: sw };
      }
      if (best) shody.push(best);
    }
    if (shody.length > 0) {
      const pokryti = shody.length / p.slova.length;
      const top = shody.reduce((a, b) => (b.sila > a.sila ? b : a));
      // Víc shodných slov téhož odběratele („Duck nad Dog") je silnější než jedno.
      zvaz(top.duvod, Math.min(5, top.sila + (shody.length >= 2 && top.sila >= 3 ? 1 : 0)), top.slovo, pokryti);
    }
    if (nejlepsi) kandidati.push(nejlepsi);
  }
  if (kandidati.length === 0) return { druh: 'nic' };
  kandidati.sort((a, b) => b.sila - a.sila || b.pokryti - a.pokryti || a.place.name.localeCompare(b.place.name, 'cs'));
  const [prvni, druhy] = kandidati;
  if (!druhy) return { druh: 'navrh', place: prvni.place, duvod: prvni.duvod };
  // Stejně silný druhý kandidát = nejasné („lukas" → dva Lukášové).
  // Silný druhý přes JINÉ slovo = v tabulce jsou dva odběratelé („Radek + žižkov").
  const nejasne = druhy.sila === prvni.sila || (druhy.sila >= 3 && druhy.slovo !== prvni.slovo);
  if (nejasne) return { druh: 'vice', kandidati: kandidati.filter((k) => k.sila >= Math.min(prvni.sila, 3) || k.sila === prvni.sila).slice(0, 4) };
  return { druh: 'navrh', place: prvni.place, duvod: prvni.duvod };
}

export type SkupinaJmena = {
  /** Normalizované jméno ('' = řádky bez odběratele). */
  jmenoNorm: string;
  /** Nejčastější zápis v tabulce. */
  jmeno: string;
  radku: number;
  litry: number;
  od: string | null;
  do: string | null;
};

/** Jména odběratelů z archivu objednávek (bez limonád), seřazená podle litrů. */
export function skupinyJmen(radky: { odberatel_text: string | null; litry?: number | string | null; den?: string | null; limonada?: boolean | null }[]): SkupinaJmena[] {
  const m = new Map<string, SkupinaJmena & { zapisy: Map<string, number> }>();
  for (const r of radky) {
    if (r.limonada) continue;
    const k = normJmena(r.odberatel_text);
    const s = m.get(k) ?? { jmenoNorm: k, jmeno: '', radku: 0, litry: 0, od: null, do: null, zapisy: new Map<string, number>() };
    s.radku += 1;
    const l = Number(r.litry);
    if (Number.isFinite(l)) s.litry += l;
    const den = String(r.den ?? '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(den)) {
      if (!s.od || den < s.od) s.od = den;
      if (!s.do || den > s.do) s.do = den;
    }
    const zapis = String(r.odberatel_text ?? '').trim();
    if (zapis) s.zapisy.set(zapis, (s.zapisy.get(zapis) ?? 0) + 1);
    m.set(k, s);
  }
  return [...m.values()]
    .map(({ zapisy, ...s }) => ({ ...s, litry: Math.round(s.litry * 100) / 100, jmeno: [...zapisy.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'cs'))[0]?.[0] ?? '' }))
    .sort((a, b) => b.litry - a.litry || a.jmenoNorm.localeCompare(b.jmenoNorm, 'cs'));
}

/** Co rozhodl správce u jména z tabulky (tabulka archiv_odberatele). */
export type RozhodnutiOdberatele = {
  jmeno_norm: string;
  jmeno?: string | null;
  place_id: string | null;
  vlastni_jmeno: string | null;
  neuvedeny: boolean;
  nastavil_jmeno?: string | null;
  updated_at?: string | null;
};

export type Vysledek =
  | { stav: 'prirazeno'; nazev: string; placeId: string | null; jak: 'rozhodnuti' | 'jiste' }
  | { stav: 'neuvedeny'; jak: 'rozhodnuti' | 'bez_jmena' }
  | { stav: 'neprirazeno' };

/** Výsledné jméno pro statistiku: rozhodnutí správce má přednost před „jistě". */
export function vysledekOdberatele(jmenoNorm: string, navrh: Navrh, rozhodnuti: RozhodnutiOdberatele | undefined, katalog: MistoKatalogu[]): Vysledek {
  if (rozhodnuti) {
    const vlastni = (rozhodnuti.vlastni_jmeno ?? '').trim();
    if (rozhodnuti.neuvedeny) return { stav: 'neuvedeny', jak: 'rozhodnuti' };
    if (vlastni) return { stav: 'prirazeno', nazev: vlastni, placeId: null, jak: 'rozhodnuti' };
    const p = rozhodnuti.place_id ? katalog.find((x) => x.id === rozhodnuti.place_id) : undefined;
    if (p) return { stav: 'prirazeno', nazev: p.name, placeId: p.id, jak: 'rozhodnuti' };
    // Odběratel z katalogu mezitím smazaný → jako by rozhodnutí nebylo.
  }
  if (!jmenoNorm) return { stav: 'neuvedeny', jak: 'bez_jmena' };
  if (navrh.druh === 'jiste') return { stav: 'prirazeno', nazev: navrh.place.name, placeId: navrh.place.id, jak: 'jiste' };
  return { stav: 'neprirazeno' };
}

/** Pro statistiku: jméno z tabulky → výsledek (návrhy se počítají jednou na jméno). */
export function prirazovacOdberatelu(
  katalog: MistoKatalogu[],
  zkratky: ZkratkaOdberatele[],
  rozhodnuti: RozhodnutiOdberatele[],
): (jmeno: string | null | undefined) => Vysledek {
  const podle = new Map(rozhodnuti.map((r) => [r.jmeno_norm, r]));
  const cache = new Map<string, Vysledek>();
  return (jmeno) => {
    const k = normJmena(jmeno);
    const hotovo = cache.get(k);
    if (hotovo) return hotovo;
    const v = vysledekOdberatele(k, k ? navrhOdberatele(k, katalog, zkratky) : { druh: 'nic' }, podle.get(k), katalog);
    cache.set(k, v);
    return v;
  };
}
