// 🛒 Statistika → Prodejna: kolik, kdy a co se fasovalo do prodejny.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „taky udělej detailní statistiku prodejny, kolik, kdy,
// co se fasovalo… měla by být taky do června stejně jako všechny a od
// července už by vše mělo být v aplikaci".
//
// Zdroj jsou zápisy Fasování → Prodejna (tabulka fasovani_private): den,
// pivo, obal, kusy. Litry = kusy × objem obalu z katalogu. Starší data
// (do června) z tabulky na Disku zatím nejsou — přibudou zvlášť; tady se
// nic nedopočítává ani nehádá. Měsíce a týdny před prvním zápisem nemají
// data (null v grafu), ne nulu.

import type { Obal } from './statistika';

export type ZapisProdejny = {
  entry_date: string | null;
  beer_id: string | null;
  package_id: string | null;
  quantity: number | string | null;
  /** Nepovinné: jméno piva a obalu, jak je zápis má (když chybí v katalogu). */
  beer_name?: string | null;
  package_label?: string | null;
};

export type ObdobiProdejny = {
  klic: string;
  /** Popisek osy: „lis 26" / „30.11.". */
  popis: string;
  litry: number;
  kusu: number;
  /** Ve kolika různých dnech se fasovalo. */
  dnu: number;
  bezi: boolean;
  /** Od prvního zápisu (dřív data nejsou — ne nula). */
  maData: boolean;
  /** Pivo s nejvíc litry v období, nebo null. */
  nejPivo: string | null;
};

export type ObalProdejny = { id: string; nazev: string; objemL: number; kusu: number; litry: number };
export type PivoProdejny = { id: string; nazev: string; litry: number; kusu: number };
export type DenTydneProdejny = { den: number; nazev: string; zkratka: string; dnu: number; litry: number };

export type PrehledProdejny = {
  prvni: string | null;
  /** Poslední zápis do dneška včetně. */
  posledni: string | null;
  mesice: ObdobiProdejny[];
  tydny: ObdobiProdejny[];
  litry12: number;
  kusu12: number;
  dnu12: number;
  /** Průměr litrů na týden z ukončených týdnů s daty (z 12 týdnů), nebo null. */
  prumerTydneL: number | null;
  /** Průměrná mezera mezi dny fasování v okně (dny), nebo null (méně než dva dny). */
  kazdychDni: number | null;
  nejvic: { klic: string; litry: number } | null;
  nejmin: { klic: string; litry: number } | null;
  /** Ukončené měsíce s daty, kdy se nefasovalo nic. */
  mesicuBez: number;
  /** Dny v týdnu v okně (po → ne): kolik dní se fasovalo a kolik litrů. */
  dnyTydne: DenTydneProdejny[];
  obaly: ObalProdejny[];
  piva: PivoProdejny[];
  /** Pivo × obal: kusy za 12 měsíců. Sloupce = obaly v pořadí `obaly`. */
  matice: { id: string; nazev: string; kusy: number[]; kusu: number; litry: number }[];
  roky: { rok: string; litry: number; kusu: number }[];
};

const MESICE_ZKR = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const DNY_ZKR = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];

const cislo = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

function posunMesicu(klic: string, o: number): string {
  const [r, m] = klic.split('-').map(Number);
  const d = new Date(Date.UTC(r, m - 1 + o, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function posunDnu(iso: string, o: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + o);
  return d.toISOString().slice(0, 10);
}
function pondeliTydne(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return posunDnu(iso, -((d.getUTCDay() + 6) % 7));
}
const zkratkaMesice = (k: string) => `${MESICE_ZKR[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`;

/** Objem obalu: z katalogu, jinak z popisku zápisu („1.5l", „Lahve 0,33l"); jinak 0. */
export function objemObaluProdejny(obal: Obal | undefined, popisek?: string | null): number {
  const z = cislo(obal?.volume_l);
  if (z > 0) return z;
  const m = String(popisek ?? '').match(/(\d+(?:[.,]\d+)?)\s*l\b/i);
  return m ? Number(m[1].replace(',', '.')) : 0;
}

/** Litry vyfasované do prodejny po dnech — pro porovnání let (lib/porovnaniLet.ts). Stejný objem jako zbytek přehledu. */
export function litryProdejnyPoDnech(zapisy: ZapisProdejny[], obaly: Map<string, Obal>): Map<string, number> {
  const out = new Map<string, number>();
  for (const z of zapisy) {
    const den = String(z.entry_date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(den)) continue;
    const litry = cislo(z.quantity) * objemObaluProdejny(z.package_id ? obaly.get(z.package_id) : undefined, z.package_label);
    out.set(den, (out.get(den) ?? 0) + litry);
  }
  return out;
}

/** Statistika prodejny k datu `dnes` (YYYY-MM-DD). Okno = 12 měsíců včetně běžícího. */
export function prehledProdejny(p: {
  zapisy: ZapisProdejny[];
  obaly: Map<string, Obal>;
  piva: Map<string, string>;
  dnes: string;
}): PrehledProdejny {
  const { obaly, piva, dnes } = p;
  const tentoMesic = dnes.slice(0, 7);
  const tentoTyden = pondeliTydne(dnes);
  const mesiceKlice = Array.from({ length: 12 }, (_, i) => posunMesicu(tentoMesic, i - 11));
  const tydnyKlice = Array.from({ length: 12 }, (_, i) => posunDnu(tentoTyden, 7 * (i - 11)));
  const vOkne = (den: string) => den.slice(0, 7) >= mesiceKlice[0] && den.slice(0, 7) <= tentoMesic;

  type Zapis = { den: string; pivoId: string; pivo: string; obalId: string; obal: string; objemL: number; kusu: number; litry: number };
  const zapisy: Zapis[] = [];
  for (const z of p.zapisy) {
    const den = String(z.entry_date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(den)) continue;
    const obal = z.package_id ? obaly.get(z.package_id) : undefined;
    const objemL = objemObaluProdejny(obal, z.package_label);
    const kusu = cislo(z.quantity);
    zapisy.push({
      den,
      pivoId: z.beer_id || `jmeno:${(z.beer_name ?? '').trim()}`,
      pivo: (z.beer_id && piva.get(z.beer_id)) || (z.beer_name ?? '').trim() || '— bez piva —',
      obalId: z.package_id || `popis:${(z.package_label ?? '').trim()}`,
      obal: obal?.label?.trim() || (z.package_label ?? '').trim() || 'Neznámý obal',
      objemL,
      kusu,
      litry: kusu * objemL,
    });
  }

  const vsechnyDny = [...new Set(zapisy.map((z) => z.den))].sort();
  const prvni = vsechnyDny[0] ?? null;
  const doDneska = vsechnyDny.filter((d) => d <= dnes);
  const posledni = doDneska.length ? doDneska[doDneska.length - 1] : null;
  const dnyVOkne = doDneska.filter(vOkne);
  const kazdychDni = dnyVOkne.length >= 2
    ? Math.round((Date.parse(`${dnyVOkne[dnyVOkne.length - 1]}T00:00:00Z`) - Date.parse(`${dnyVOkne[0]}T00:00:00Z`)) / 86400000 / (dnyVOkne.length - 1))
    : null;

  // Součty po obdobích.
  type Soucet = { litry: number; kusu: number; dny: Set<string>; piva: Map<string, { nazev: string; litry: number }> };
  const novy = (): Soucet => ({ litry: 0, kusu: 0, dny: new Set(), piva: new Map() });
  const mesicS = new Map<string, Soucet>();
  const tydenS = new Map<string, Soucet>();
  const rokS = new Map<string, { litry: number; kusu: number }>();
  const pridej = (m: Map<string, Soucet>, k: string, z: Zapis) => {
    const s = m.get(k) ?? novy();
    s.litry += z.litry;
    s.kusu += z.kusu;
    s.dny.add(z.den);
    const pv = s.piva.get(z.pivoId) ?? { nazev: z.pivo, litry: 0 };
    pv.litry += z.litry;
    s.piva.set(z.pivoId, pv);
    m.set(k, s);
  };

  const obalyMapa = new Map<string, ObalProdejny>();
  const pivaMapa = new Map<string, PivoProdejny>();
  const maticeMapa = new Map<string, Map<string, number>>();
  const dnyTydne = DNY.map((n, i) => ({ den: i, nazev: n, zkratka: DNY_ZKR[i], dnu: 0, litry: 0 }));
  const dnyTydneVidene = new Set<string>();

  for (const z of zapisy) {
    pridej(mesicS, z.den.slice(0, 7), z);
    pridej(tydenS, pondeliTydne(z.den), z);
    const r = rokS.get(z.den.slice(0, 4)) ?? { litry: 0, kusu: 0 };
    r.litry += z.litry;
    r.kusu += z.kusu;
    rokS.set(z.den.slice(0, 4), r);
    if (!vOkne(z.den)) continue;
    const o = obalyMapa.get(z.obalId) ?? { id: z.obalId, nazev: z.obal, objemL: z.objemL, kusu: 0, litry: 0 };
    o.kusu += z.kusu;
    o.litry += z.litry;
    obalyMapa.set(z.obalId, o);
    const pv = pivaMapa.get(z.pivoId) ?? { id: z.pivoId, nazev: z.pivo, litry: 0, kusu: 0 };
    pv.litry += z.litry;
    pv.kusu += z.kusu;
    pivaMapa.set(z.pivoId, pv);
    const radek = maticeMapa.get(z.pivoId) ?? new Map<string, number>();
    radek.set(z.obalId, (radek.get(z.obalId) ?? 0) + z.kusu);
    maticeMapa.set(z.pivoId, radek);
    const dt = dnyTydne[new Date(`${z.den}T00:00:00Z`).getUTCDay()];
    dt.litry += z.litry;
    if (!dnyTydneVidene.has(z.den)) {
      dnyTydneVidene.add(z.den);
      dt.dnu += 1;
    }
  }

  const nejPivo = (s: Soucet | undefined) => {
    if (!s) return null;
    let best: { nazev: string; litry: number } | null = null;
    for (const v of s.piva.values()) if (v.litry > 0 && (!best || v.litry > best.litry)) best = v;
    return best ? best.nazev : null;
  };
  const prvniMesic = prvni ? prvni.slice(0, 7) : null;
  const prvniTyden = prvni ? pondeliTydne(prvni) : null;
  const obdobi = (k: string, s: Soucet | undefined, popis: string, bezi: boolean, maData: boolean): ObdobiProdejny => ({
    klic: k, popis, litry: s?.litry ?? 0, kusu: s?.kusu ?? 0, dnu: s?.dny.size ?? 0, bezi, maData, nejPivo: nejPivo(s),
  });
  const mesice = mesiceKlice.map((k) => obdobi(k, mesicS.get(k), zkratkaMesice(k), k === tentoMesic, prvniMesic !== null && k >= prvniMesic));
  const tydny = tydnyKlice.map((k) => obdobi(k, tydenS.get(k), `${Number(k.slice(8, 10))}.${Number(k.slice(5, 7))}.`, k === tentoTyden, prvniTyden !== null && k >= prvniTyden));

  const ukoncene = mesice.filter((m) => m.maData && !m.bezi);
  const sFasovanim = ukoncene.filter((m) => m.litry > 0);
  let nejvic: PrehledProdejny['nejvic'] = null;
  let nejmin: PrehledProdejny['nejmin'] = null;
  for (const m of sFasovanim) {
    if (!nejvic || m.litry > nejvic.litry) nejvic = { klic: m.klic, litry: m.litry };
    if (!nejmin || m.litry < nejmin.litry) nejmin = { klic: m.klic, litry: m.litry };
  }
  if (sFasovanim.length < 2) nejmin = null;

  const ukonceneTydny = tydny.filter((t) => t.maData && !t.bezi);
  const prumerTydneL = ukonceneTydny.length > 0 ? ukonceneTydny.reduce((s, t) => s + t.litry, 0) / ukonceneTydny.length : null;

  const obalySerazene = [...obalyMapa.values()].filter((o) => o.kusu !== 0)
    .sort((a, b) => b.kusu - a.kusu || b.litry - a.litry || a.nazev.localeCompare(b.nazev, 'cs'));
  const pivaSerazena = [...pivaMapa.values()].filter((v) => v.kusu !== 0)
    .sort((a, b) => b.litry - a.litry || b.kusu - a.kusu || a.nazev.localeCompare(b.nazev, 'cs'));
  const matice = pivaSerazena.map((v) => {
    const radek = maticeMapa.get(v.id) ?? new Map<string, number>();
    return { id: v.id, nazev: v.nazev, kusy: obalySerazene.map((o) => radek.get(o.id) ?? 0), kusu: v.kusu, litry: v.litry };
  });

  return {
    prvni,
    posledni,
    mesice,
    tydny,
    litry12: mesice.reduce((s, m) => s + m.litry, 0),
    kusu12: mesice.reduce((s, m) => s + m.kusu, 0),
    dnu12: new Set(zapisy.filter((z) => vOkne(z.den)).map((z) => z.den)).size,
    prumerTydneL,
    kazdychDni,
    nejvic,
    nejmin,
    mesicuBez: ukoncene.length - sFasovanim.length,
    dnyTydne: [...dnyTydne.slice(1), dnyTydne[0]],
    obaly: obalySerazene,
    piva: pivaSerazena,
    matice,
    roky: [...rokS.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([rok, s]) => ({ rok, litry: s.litry, kusu: s.kusu })),
  };
}
