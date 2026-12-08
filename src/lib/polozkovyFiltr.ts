// 🔎 Filtr jedním klepnutím: pivo, obal, odběratel — Rozvoz i Objednávky.
// ---------------------------------------------------------------------------
// Majitel 8. 12. 2026 (u Rozvozu objednávek): „já si musím jednoduše filtrovat jednotlivý pivo,
// odběratele — kliknu na 12sv 30 a uvidím všechny objednávky, kde jsou 12sv 30 l … to samý
// v objednávkách, musím filtrovat jednotlivý obaly nebo piva."
//
// Rozvoz uměl jen hledání textem (a to nehledalo obal, i když pole to slibovalo) a Objednávky
// měly chipy piv a obalů schované za tlačítkem „Filtry" a vždy všechna piva z katalogu.
//
// Pravidla (jedno místo, ať se obrazovky zase nerozejdou):
//   • PIVO a OBAL se posuzují na JEDNÉ položce zároveň: „12° Světlá" + „30 l" = objednávky, které
//     mají 12° Světlou v 30l sudu na stejném řádku, ne 12° na jednom řádku a 30l jiného piva
//     na druhém (stejné pravidlo jako dosud v Objednávkách).
//   • ODBĚRATEL je filtr celé objednávky.
//   • Objednávka vyhoví, když vyhoví aspoň jedna její položka; ukazují se jen vyhovující řádky.
//   • Nabídka (chipy) se skládá jen z toho, co v právě viditelných objednávkách OPRAVDU je, s počtem
//     kusů. U každé skupiny se počítá s ostatními dvěma (vybereš pivo → v obalech zbydou jen ty,
//     ve kterých ho někdo objednal), ale ne se sebou samou, ať jde výběr jedním klepnutím změnit.
//   • Identita piva a obalu je stejná jako v nakládce (`klicNakladky` v coNalozit.ts): id, bez id
//     malá písmena z názvu — řádek „Co naložit" a chip tedy znamenají totéž.

export type FiltrPolozek = { pivo: string | null; obal: string | null; odberatel: string | null };

export const BEZ_FILTRU: FiltrPolozek = { pivo: null, obal: null, odberatel: null };

/** Položka objednávky, jak ji čte Rozvoz i Objednávky. */
export type PolozkaFiltru = {
  beer_id?: string | null;
  beer_name?: string | null;
  package_id?: string | null;
  package_label?: string | null;
  quantity: number | string;
};

export type ObjednavkaFiltru = { id: string; place_id?: string | null; place_name?: string | null };
export type PivoKatalog = { id: string; name: string; beer_color?: string | null; sort_order?: number | null };
export type ObalKatalog = { id: string; label: string; sort_order?: number | null };
export type OdberatelKatalog = { id: string; name: string };

/** Je zapnutý kterýkoli z filtrů? */
export const maFiltr = (f: FiltrPolozek): boolean => !!(f.pivo || f.obal || f.odberatel);
/** Je zapnutý filtr, který se posuzuje po položkách (pivo, obal)? */
export const maPolozkovyFiltr = (f: FiltrPolozek): boolean => !!(f.pivo || f.obal);

const malymi = (s: string | null | undefined): string => (s ?? '').trim().toLowerCase();

/** Identita piva na položce: id, jinak malá písmena z názvu (jako `klicNakladky`). */
export function klicPiva(p: PolozkaFiltru): string {
  return p.beer_id ?? `n:${(p.beer_name ?? '?').trim().toLowerCase()}`;
}

/** Identita obalu na položce: id, jinak malá písmena z popisku (jako `klicNakladky`). */
export function klicObalu(p: PolozkaFiltru, obaly: ObalKatalog[]): string {
  if (p.package_id) return p.package_id;
  const popisek = p.package_label ?? obaly.find((o) => o.id === p.package_id)?.label ?? 'Neurčeno';
  return `l:${popisek.trim().toLowerCase()}`;
}

/** Identita odběratele: id místa, jinak malá písmena z jména. */
export function klicOdberatele(o: ObjednavkaFiltru): string {
  return o.place_id ?? `n:${malymi(o.place_name)}`;
}

/** Vyhoví jedna položka filtru piva a obalu (odběratel se na položce neposuzuje)? */
export function vyhovujePolozka(p: PolozkaFiltru, f: FiltrPolozek, obaly: ObalKatalog[]): boolean {
  if (f.pivo && klicPiva(p) !== f.pivo) return false;
  if (f.obal && klicObalu(p, obaly) !== f.obal) return false;
  return true;
}

/** Položky, které filtr piva a obalu pustí. Bez položkového filtru vrací tentýž seznam (ne kopii). */
export function polozkyFiltru<T extends PolozkaFiltru>(polozky: T[], f: FiltrPolozek, obaly: ObalKatalog[]): T[] {
  if (!maPolozkovyFiltr(f)) return polozky;
  return polozky.filter((p) => vyhovujePolozka(p, f, obaly));
}

/** Vyhoví celá objednávka — odběratel a aspoň jedna položka (jsou-li zapnuté pivo či obal)? */
export function vyhovujeObjednavka(o: ObjednavkaFiltru, polozky: PolozkaFiltru[], f: FiltrPolozek, obaly: ObalKatalog[]): boolean {
  if (f.odberatel && klicOdberatele(o) !== f.odberatel) return false;
  if (maPolozkovyFiltr(f) && !polozky.some((p) => vyhovujePolozka(p, f, obaly))) return false;
  return true;
}

export type ChipFiltru = {
  klic: string;
  nazev: string;
  /** Kusů v nabídce (součet množství vyhovujících položek). */
  kusu: number;
  /** V kolika objednávkách. */
  objednavek: number;
  /** Barva piva (jen u piv). */
  barva?: string | null;
};

export type ChipyFiltru = { piva: ChipFiltru[]; obaly: ChipFiltru[]; odberatele: ChipFiltru[] };

type Souhrn = { nazev: string; barva?: string | null; kusu: number; objednavky: Set<string> };

function pricti(mapa: Map<string, Souhrn>, klic: string, nazev: string, barva: string | null | undefined, kusu: number, objednavka: string) {
  const s = mapa.get(klic) ?? { nazev, barva, kusu: 0, objednavky: new Set<string>() };
  s.kusu += kusu;
  s.objednavky.add(objednavka);
  mapa.set(klic, s);
}

/** Podle pořadí v katalogu (sort_order, jinak pořadí v poli), ostatní za ním podle názvu. */
function poradiKatalogu<T extends { id: string; sort_order?: number | null }>(katalog: T[]): Map<string, number> {
  const serazene = katalog
    .map((k, i) => ({ id: k.id, s: k.sort_order ?? Number.MAX_SAFE_INTEGER, i }))
    .sort((a, b) => a.s - b.s || a.i - b.i);
  return new Map(serazene.map((k, i) => [k.id, i]));
}

function serad(mapa: Map<string, Souhrn>, poradi: Map<string, number> | null): ChipFiltru[] {
  const chipy = [...mapa.entries()].map(([klic, s]) => ({
    klic, nazev: s.nazev, barva: s.barva ?? null, kusu: s.kusu, objednavek: s.objednavky.size,
  }));
  return chipy.sort((a, b) => {
    if (poradi) {
      const x = poradi.get(a.klic);
      const y = poradi.get(b.klic);
      if (x !== undefined && y !== undefined) return x - y;
      if (x !== undefined) return -1;
      if (y !== undefined) return 1;
    }
    return a.nazev.localeCompare(b.nazev, 'cs');
  });
}

/**
 * Nabídka chipů pro právě viditelné objednávky.
 *
 * @param objednavky  objednávky po VŠECH ostatních filtrech (den, týden, hledání…) — bez piva, obalu a odběratele
 * @param polozky     položky objednávky po filtrech, které se posuzují po položkách (např. Sudy / Lahve), ale bez piva a obalu
 * @param f           vybraný filtr
 * @param jmeno       jméno odběratele objednávky (jinak `place_name`)
 *
 * Vybraný chip zůstane v nabídce i s nulou, ať jde zrušit, i když ho ostatní filtry vyřadily.
 */
export function sestavChipy(args: {
  objednavky: ObjednavkaFiltru[];
  polozky: (objednavkaId: string) => PolozkaFiltru[];
  f: FiltrPolozek;
  piva: PivoKatalog[];
  obaly: ObalKatalog[];
  odberatele?: OdberatelKatalog[];
  jmeno?: (o: ObjednavkaFiltru) => string;
}): ChipyFiltru {
  const { objednavky, polozky, f, piva, obaly, odberatele = [], jmeno } = args;
  const mapaPiv = new Map<string, Souhrn>();
  const mapaObalu = new Map<string, Souhrn>();
  const mapaOdberatelu = new Map<string, Souhrn>();

  const nazevPiva = (p: PolozkaFiltru) => piva.find((b) => b.id === p.beer_id)?.name ?? p.beer_name?.trim() ?? '?';
  const barvaPiva = (p: PolozkaFiltru) => piva.find((b) => b.id === p.beer_id)?.beer_color ?? null;
  const nazevObalu = (p: PolozkaFiltru) => (p.package_id ? obaly.find((o) => o.id === p.package_id)?.label : null)?.trim()
    ?? p.package_label?.trim() ?? 'Neurčeno';
  const nazevOdberatele = (o: ObjednavkaFiltru) => (jmeno ? jmeno(o) : (o.place_name ?? '')).trim()
    || odberatele.find((x) => x.id === o.place_id)?.name || 'Neznámý odběratel';

  // Jména všeho, co v objednávkách je (i když to teď ostatní filtry vyřadí) — pro vybraný chip s nulou.
  const znamaPiva = new Map<string, { nazev: string; barva: string | null }>();
  const znameObaly = new Map<string, string>();
  const zname = new Map<string, string>();

  for (const o of objednavky) {
    const kOdberateli = klicOdberatele(o);
    zname.set(kOdberateli, nazevOdberatele(o));
    const mojePolozky = polozky(o.id);
    const odberatelVyhovuje = !f.odberatel || kOdberateli === f.odberatel;
    for (const p of mojePolozky) {
      const kusu = Number(p.quantity) || 0;
      const kp = klicPiva(p);
      const ko = klicObalu(p, obaly);
      znamaPiva.set(kp, { nazev: nazevPiva(p), barva: barvaPiva(p) });
      znameObaly.set(ko, nazevObalu(p));
      const pivoVyhovuje = !f.pivo || kp === f.pivo;
      const obalVyhovuje = !f.obal || ko === f.obal;
      // Každá skupina se počítá s ostatními dvěma, ne sama se sebou.
      if (odberatelVyhovuje && obalVyhovuje) pricti(mapaPiv, kp, nazevPiva(p), barvaPiva(p), kusu, o.id);
      if (odberatelVyhovuje && pivoVyhovuje) pricti(mapaObalu, ko, nazevObalu(p), null, kusu, o.id);
      if (pivoVyhovuje && obalVyhovuje) pricti(mapaOdberatelu, kOdberateli, nazevOdberatele(o), null, kusu, o.id);
    }
  }

  // Vybraný chip, který ostatní filtry vyřadily, zůstane viditelný s nulou.
  if (f.pivo && !mapaPiv.has(f.pivo)) {
    const b = znamaPiva.get(f.pivo) ?? { nazev: piva.find((x) => x.id === f.pivo)?.name ?? f.pivo.replace(/^n:/, ''), barva: piva.find((x) => x.id === f.pivo)?.beer_color ?? null };
    mapaPiv.set(f.pivo, { ...b, kusu: 0, objednavky: new Set() });
  }
  if (f.obal && !mapaObalu.has(f.obal)) {
    const nazev = znameObaly.get(f.obal) ?? obaly.find((x) => x.id === f.obal)?.label.trim() ?? f.obal.replace(/^l:/, '');
    mapaObalu.set(f.obal, { nazev, kusu: 0, objednavky: new Set() });
  }
  if (f.odberatel && !mapaOdberatelu.has(f.odberatel)) {
    const nazev = zname.get(f.odberatel) ?? odberatele.find((x) => x.id === f.odberatel)?.name ?? f.odberatel.replace(/^n:/, '');
    mapaOdberatelu.set(f.odberatel, { nazev, kusu: 0, objednavky: new Set() });
  }

  return {
    piva: serad(mapaPiv, poradiKatalogu(piva)),
    obaly: serad(mapaObalu, poradiKatalogu(obaly)),
    odberatele: serad(mapaOdberatelu, null),
  };
}

/** Popis zapnutého filtru pro hlášku nad seznamem: „12° Světlá · 30l · Lokálka". */
export function popisFiltru(f: FiltrPolozek, chipy: ChipyFiltru): string {
  const dily: string[] = [];
  if (f.pivo) dily.push(chipy.piva.find((c) => c.klic === f.pivo)?.nazev ?? '?');
  if (f.obal) dily.push(chipy.obaly.find((c) => c.klic === f.obal)?.nazev ?? '?');
  if (f.odberatel) dily.push(chipy.odberatele.find((c) => c.klic === f.odberatel)?.nazev ?? '?');
  return dily.join(' · ');
}

/** „1 objednávka", „2–4 objednávky", jinak „objednávek" (i 22 objednávky, 12 objednávek). */
function slovoObjednavka(n: number): string {
  if (n === 1) return 'objednávka';
  const posledni = n % 10;
  const dvePosledni = n % 100;
  return posledni >= 2 && posledni <= 4 && !(dvePosledni >= 12 && dvePosledni <= 14) ? 'objednávky' : 'objednávek';
}

/** Věta nad seznamem, když je něco vybráno: „12° Světlá · 30l — 3 objednávky, 8 ks". */
export function souhrnFiltru(popis: string, objednavek: number, kusu: number): string {
  return `${popis} — ${objednavek} ${slovoObjednavka(objednavek)}, ${kusu} ks`;
}
