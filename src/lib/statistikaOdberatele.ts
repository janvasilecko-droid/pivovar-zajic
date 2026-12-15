// 🏠 Statistika jednoho odběratele.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „přidej do statistiky statistiky odběratelů, ať se můžu
// v grafu kouknout na měsíční odběry daného odběratele, roční atd… ať vidím,
// kdy bere nejvíc, kdy nejmíň, jestli odbyt klesá, stoupá, ať vidím, kolik
// v HL a jednotlivých sudech objednává".
//
// Stejná pravidla jako žebříček odběratelů ve Výstavu (lib/statistika.ts
// podleOdberatelu): rozhoduje DEN ZÁVOZU (bez závozu den objednávky),
// zrušené objednávky (storno) se nepočítají, odběratel = jméno na objednávce.
// Limonády sem volající nedává (jako do Výstavu) — hektolitry jsou pivo.
//
// Měsíc nebo týden před první objednávkou odběratele data nemá (ne nulu) —
// do trendu, „nejméně" ani do grafu jako nula nepatří. Období, které ještě
// běží, se do trendu ani do „nejvíc / nejmíň" nepočítá.
import { pondeliTydne, posunDnu, posunMesicu, type Obal } from './statistika';

export type ObjednavkaOdberatele = {
  id: string;
  place_name: string | null;
  delivery_date: string | null;
  order_date: string | null;
  status: string | null;
};
export type PolozkaOdberatele = {
  order_id: string;
  beer_id?: string | null;
  beer_name?: string | null;
  package_id: string | null;
  quantity: number | string | null;
};

export const NEUVEDENY = 'Neuvedený odběratel';
const MESICE_ZKR = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const MESICE_CELE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
const DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const DNY_ZKR = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];

/** Jméno odběratele na objednávce (prázdné = „Neuvedený odběratel“). */
export const jmenoObjednavky = (o: Pick<ObjednavkaOdberatele, 'place_name'>) => (o.place_name ?? '').trim() || NEUVEDENY;
/** Den, který se počítá: den závozu, bez závozu den objednávky. */
export const denObjednavky = (o: Pick<ObjednavkaOdberatele, 'delivery_date' | 'order_date'>) => (o.delivery_date || o.order_date || '').slice(0, 10);
const cislo = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const objemObalu = (o: Obal | undefined) => cislo(o?.volume_l);

/** „listopad 2026" */
export function popisMesice(klic: string): string {
  return `${MESICE_CELE[Number(klic.slice(5, 7)) - 1] ?? klic} ${klic.slice(0, 4)}`;
}
const MESICE_2P = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
/** „od července 2026" — 2. pád. */
export function odMesice(klic: string): string {
  return `od ${MESICE_2P[Number(klic.slice(5, 7)) - 1] ?? klic} ${klic.slice(0, 4)}`;
}

/**
 * Litry jednoho odběratele po dnech — pro porovnání let (lib/porovnaniLet.ts).
 * Stejná pravidla jako zbytek statistiky: den závozu (bez závozu den
 * objednávky), storno se nepočítá, odběratel = jméno na objednávce.
 */
export function litryOdberatelePoDnech(
  nazev: string,
  orders: ObjednavkaOdberatele[],
  polozky: PolozkaOdberatele[],
  obaly: Map<string, Obal>,
): Map<string, number> {
  const dny = new Map<string, string>();
  for (const o of orders) {
    if (o.status === 'storno' || jmenoObjednavky(o) !== nazev) continue;
    const den = denObjednavky(o);
    if (/^\d{4}-\d{2}-\d{2}$/.test(den)) dny.set(o.id, den);
  }
  const out = new Map<string, number>();
  for (const it of polozky) {
    const den = dny.get(it.order_id);
    if (!den) continue;
    out.set(den, (out.get(den) ?? 0) + cislo(it.quantity) * objemObalu(it.package_id ? obaly.get(it.package_id) : undefined));
  }
  return out;
}

/** Odkdy jsou objednávky vůbec zapsané (první den bez storna, všichni odběratelé) — pokrytí pro porovnání let. */
export function prvniDenObjednavek(orders: ObjednavkaOdberatele[]): string | null {
  let min: string | null = null;
  for (const o of orders) {
    if (o.status === 'storno') continue;
    const den = denObjednavky(o);
    if (/^\d{4}-\d{2}-\d{2}$/.test(den) && (min === null || den < min)) min = den;
  }
  return min;
}

/** Výčet pro větu: „úterý", „úterý a pátek", „úterý, pátek a neděle". */
export function vycet(slova: string[]): string {
  if (slova.length <= 1) return slova.join('');
  return `${slova.slice(0, -1).join(', ')} a ${slova[slova.length - 1]}`;
}

/** „lis 26" — popisek osy. */
export function zkratkaMesice(klic: string): string {
  return `${MESICE_ZKR[Number(klic.slice(5, 7)) - 1] ?? klic} ${klic.slice(2, 4)}`;
}

export type OdberatelVeVyberu = { nazev: string; litry: number; objednavek: number };

/**
 * Odběratelé do výběru: kdo za posledních 12 měsíců (včetně celého běžícího)
 * něco bral, od největšího odběru. Kdo bral jen dřív, je na konci s nulou —
 * i ten má historii, na kterou se jde podívat.
 */
export function odberateleKVyberu(
  orders: ObjednavkaOdberatele[],
  polozky: PolozkaOdberatele[],
  obaly: Map<string, Obal>,
  dnes: string,
): OdberatelVeVyberu[] {
  const odMesice = posunMesicu(dnes.slice(0, 7), -11);
  const doMesice = dnes.slice(0, 7);
  const jmeno = new Map<string, string>();
  const nedavna = new Set<string>();
  const vsichni = new Map<string, OdberatelVeVyberu>();
  for (const o of orders) {
    if (o.status === 'storno') continue;
    const den = denObjednavky(o);
    if (!den) continue;
    const n = jmenoObjednavky(o);
    jmeno.set(o.id, n);
    if (den.slice(0, 7) >= odMesice && den.slice(0, 7) <= doMesice) nedavna.add(o.id);
    if (!vsichni.has(n)) vsichni.set(n, { nazev: n, litry: 0, objednavek: 0 });
  }
  const objednavkyJmena = new Map<string, Set<string>>();
  for (const p of polozky) {
    if (!nedavna.has(p.order_id)) continue;
    const n = jmeno.get(p.order_id)!;
    vsichni.get(n)!.litry += cislo(p.quantity) * objemObalu(p.package_id ? obaly.get(p.package_id) : undefined);
    const s = objednavkyJmena.get(n) ?? new Set<string>();
    s.add(p.order_id);
    objednavkyJmena.set(n, s);
  }
  return [...vsichni.values()]
    .map((z) => ({ ...z, objednavek: objednavkyJmena.get(z.nazev)?.size ?? 0 }))
    .sort((a, b) => b.litry - a.litry || a.nazev.localeCompare(b.nazev, 'cs'));
}

/** Hledání ve výběru bez diakritiky a bez ohledu na velikost písmen. */
export function hledejOdberatele<T extends { nazev: string }>(seznam: T[], dotaz: string): T[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const q = norm(dotaz);
  if (!q) return seznam;
  return seznam.filter((o) => norm(o.nazev).includes(q));
}

export type ObdobiOdberatele = {
  klic: string;
  /** Popisek osy: „lis 26" / „30.11.". */
  popis: string;
  litry: number;
  objednavek: number;
  /** Období, ve kterém jsme — ještě běží. */
  bezi: boolean;
  /** Od první objednávky odběratele (dřív data nejsou — ne nula). */
  maData: boolean;
};

export type RadekObalu = { id: string; nazev: string; objemL: number; kusu: number; litry: number };
export type RadekPiva = { id: string; nazev: string; litry: number; kusu: number };
export type DenZavozu = { den: number; nazev: string; zkratka: string; objednavek: number };

export type PrehledOdberatele = {
  nazev: string;
  /** První objednávka (den závozu, jinak objednávky) ze všech dat. */
  prvni: string | null;
  /** Poslední objednávka do dneška včetně (naposledy bral). */
  posledni: string | null;
  /** Nejbližší objednávka po dnešku (příští závoz), nebo null. */
  pristi: string | null;
  /** Jak často bere: průměr dnů mezi objednávkami v okně (do dneška); null = méně než dvě. */
  prumerneKazdychDni: number | null;
  /** Posledních 12 měsíců včetně běžícího. */
  mesice: ObdobiOdberatele[];
  /** Posledních 12 týdnů včetně běžícího. */
  tydny: ObdobiOdberatele[];
  /** Součty po rocích (ze všech dat), od nejnovějšího. */
  roky: { rok: string; litry: number; objednavek: number }[];
  /** Za 12 měsíců (okno grafu, i objednávky na později v tomto měsíci). */
  litry12: number;
  objednavek12: number;
  /** Nejvíc z ukončených měsíců okna (s odběrem); null = žádný takový. */
  nejvic: { klic: string; litry: number } | null;
  /** Nejmíň z ukončených měsíců, kdy něco bral; null = takové měsíce nejsou aspoň dva. */
  nejmin: { klic: string; litry: number } | null;
  /** Ukončené měsíce okna od první objednávky, kdy nebral nic. */
  mesicuBezOdberu: number;
  /** Dny závozu v okně (objednávky bez dne závozu se nepočítají), po → ne. */
  dnyZavozu: DenZavozu[];
  bezDneZavozu: number;
  /** V okně po obalech a po pivech, od největšího objemu. */
  obaly: RadekObalu[];
  piva: RadekPiva[];
};

/** Statistika jednoho odběratele k datu `dnes` (YYYY-MM-DD, podle pivovaru). */
export function prehledOdberatele(p: {
  nazev: string;
  orders: ObjednavkaOdberatele[];
  polozky: PolozkaOdberatele[];
  obaly: Map<string, Obal>;
  piva: Map<string, string>;
  dnes: string;
}): PrehledOdberatele {
  const { nazev, obaly, dnes } = p;
  const tentoMesic = dnes.slice(0, 7);
  const tentoTyden = pondeliTydne(dnes);
  const mesiceKlice = Array.from({ length: 12 }, (_, i) => posunMesicu(tentoMesic, i - 11));
  const tydnyKlice = Array.from({ length: 12 }, (_, i) => posunDnu(tentoTyden, 7 * (i - 11)));
  // Okno = 12 měsíců včetně celého běžícího (i objednávky na později v tomto měsíci).
  const vOkne = (den: string) => den.slice(0, 7) >= mesiceKlice[0] && den.slice(0, 7) <= tentoMesic;

  // Objednávky odběratele (bez storna, s dnem).
  const dny = new Map<string, string>();
  const zavozy = new Map<string, string>();
  for (const o of p.orders) {
    if (o.status === 'storno' || jmenoObjednavky(o) !== nazev) continue;
    const den = denObjednavky(o);
    if (!den) continue;
    dny.set(o.id, den);
    zavozy.set(o.id, (o.delivery_date ?? '').slice(0, 10));
  }
  const vsechnyDny = [...new Set(dny.values())].sort();
  const prvni = vsechnyDny[0] ?? null;
  const doDneska = vsechnyDny.filter((d) => d <= dnes);
  const posledni = doDneska.length ? doDneska[doDneska.length - 1] : null;
  const pristi = vsechnyDny.find((d) => d > dnes) ?? null;
  const dnyVOkne = doDneska.filter(vOkne);
  const prumerneKazdychDni = dnyVOkne.length >= 2
    ? Math.round((Date.parse(`${dnyVOkne[dnyVOkne.length - 1]}T00:00:00Z`) - Date.parse(`${dnyVOkne[0]}T00:00:00Z`)) / 86400000 / (dnyVOkne.length - 1))
    : null;

  const mesicLitry = new Map<string, number>();
  const tydenLitry = new Map<string, number>();
  const rokLitry = new Map<string, number>();
  const obalyMapa = new Map<string, RadekObalu>();
  const pivaMapa = new Map<string, RadekPiva>();
  for (const it of p.polozky) {
    const den = dny.get(it.order_id);
    if (!den) continue;
    const obal = it.package_id ? obaly.get(it.package_id) : undefined;
    const kusu = cislo(it.quantity);
    const litry = kusu * objemObalu(obal);
    mesicLitry.set(den.slice(0, 7), (mesicLitry.get(den.slice(0, 7)) ?? 0) + litry);
    tydenLitry.set(pondeliTydne(den), (tydenLitry.get(pondeliTydne(den)) ?? 0) + litry);
    rokLitry.set(den.slice(0, 4), (rokLitry.get(den.slice(0, 4)) ?? 0) + litry);
    if (!vOkne(den)) continue;
    if (it.package_id) {
      const r = obalyMapa.get(it.package_id) ?? { id: it.package_id, nazev: obal?.label ?? 'Neznámý obal', objemL: objemObalu(obal), kusu: 0, litry: 0 };
      r.kusu += kusu;
      r.litry += litry;
      obalyMapa.set(it.package_id, r);
    }
    const pivoId = it.beer_id ?? '';
    const rp = pivaMapa.get(pivoId) ?? { id: pivoId, nazev: (it.beer_id && p.piva.get(it.beer_id)) || (it.beer_name ?? '').trim() || '— bez piva —', litry: 0, kusu: 0 };
    rp.litry += litry;
    rp.kusu += kusu;
    pivaMapa.set(pivoId, rp);
  }

  // Počty objednávek po obdobích (objednávka bez položek se počítá taky).
  const mesicObj = new Map<string, number>();
  const tydenObj = new Map<string, number>();
  const rokObj = new Map<string, number>();
  const dnyZavozu = DNY.map((n, i) => ({ den: i, nazev: n, zkratka: DNY_ZKR[i], objednavek: 0 }));
  let bezDneZavozu = 0;
  for (const [id, den] of dny) {
    mesicObj.set(den.slice(0, 7), (mesicObj.get(den.slice(0, 7)) ?? 0) + 1);
    tydenObj.set(pondeliTydne(den), (tydenObj.get(pondeliTydne(den)) ?? 0) + 1);
    rokObj.set(den.slice(0, 4), (rokObj.get(den.slice(0, 4)) ?? 0) + 1);
    if (!vOkne(den)) continue;
    const zavoz = zavozy.get(id) ?? '';
    if (!zavoz) { bezDneZavozu += 1; continue; }
    dnyZavozu[new Date(`${zavoz}T00:00:00Z`).getUTCDay()].objednavek += 1;
  }

  const prvniMesic = prvni ? prvni.slice(0, 7) : null;
  const prvniTyden = prvni ? pondeliTydne(prvni) : null;
  const mesice: ObdobiOdberatele[] = mesiceKlice.map((k) => ({
    klic: k,
    popis: zkratkaMesice(k),
    litry: mesicLitry.get(k) ?? 0,
    objednavek: mesicObj.get(k) ?? 0,
    bezi: k === tentoMesic,
    maData: prvniMesic !== null && k >= prvniMesic,
  }));
  const tydny: ObdobiOdberatele[] = tydnyKlice.map((k) => ({
    klic: k,
    popis: `${Number(k.slice(8, 10))}.${Number(k.slice(5, 7))}.`,
    litry: tydenLitry.get(k) ?? 0,
    objednavek: tydenObj.get(k) ?? 0,
    bezi: k === tentoTyden,
    maData: prvniTyden !== null && k >= prvniTyden,
  }));

  // „Nejmíň" z měsíců, kdy něco bral — měsíce bez odběru se počítají zvlášť
  // (nula je pravda, ale „nejméně: leden — nic" by nic neřeklo).
  const ukoncene = mesice.filter((m) => m.maData && !m.bezi);
  const sOdberem = ukoncene.filter((m) => m.litry > 0);
  let nejvic: PrehledOdberatele['nejvic'] = null;
  let nejmin: PrehledOdberatele['nejmin'] = null;
  for (const m of sOdberem) {
    if (!nejvic || m.litry > nejvic.litry) nejvic = { klic: m.klic, litry: m.litry };
    if (!nejmin || m.litry < nejmin.litry) nejmin = { klic: m.klic, litry: m.litry };
  }
  if (sOdberem.length < 2) nejmin = null;

  const roky = [...new Set([...rokLitry.keys(), ...rokObj.keys()])]
    .sort((a, b) => b.localeCompare(a))
    .map((rok) => ({ rok, litry: rokLitry.get(rok) ?? 0, objednavek: rokObj.get(rok) ?? 0 }));

  return {
    nazev,
    prvni,
    posledni,
    pristi,
    prumerneKazdychDni,
    mesice,
    tydny,
    roky,
    litry12: mesice.reduce((s, m) => s + m.litry, 0),
    objednavek12: mesice.reduce((s, m) => s + m.objednavek, 0),
    nejvic,
    nejmin,
    mesicuBezOdberu: ukoncene.length - sOdberem.length,
    dnyZavozu: [...dnyZavozu.slice(1), dnyZavozu[0]],
    bezDneZavozu,
    obaly: [...obalyMapa.values()].filter((r) => r.kusu > 0).sort((a, b) => b.litry - a.litry || b.kusu - a.kusu),
    piva: [...pivaMapa.values()].filter((r) => r.kusu > 0).sort((a, b) => b.litry - a.litry || b.kusu - a.kusu),
  };
}
