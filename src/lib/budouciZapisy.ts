// 📅 Zápisy, které se už staly, ale mají den po dnešku — Sklad je do toho dne nepočítá.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026: „zadal sem stáčení na minulý týden, ale furt mi Sklad ukazuje stejný data" — šest záznamů
// stáčení KEG (63 sudů) mělo den 16. 12. (středa tohoto týdne) místo 9. 12. Sklad počítá jen do dneška (`Stock.tsx`),
// takže je neukázal, a nikde nebylo vidět proč. Tenhle pruh je v obrazovce Sklad: řekne, co se nepočítá, k jakému dni
// a kam jít den opravit. Majitel na nabídku odpověděl „Ano".
//
// Počítá se jen to, co se STALO: stočení, fasování, odpis, přefuk. Závoz a akce mají budoucí den právem (objednávka
// na čtvrtek), dorovnání inventury leží na posledním dni měsíce, inventura je reset stavu — ty se sem nepočítají.
import type { Movement, MovementKind } from './stockLedger';
import { kratkyPopisDne, popisDne } from './denZapisu';
import { platnyDen } from './zapisPoDnech';

export type DruhZapisu = 'keg' | 'lahve' | 'fasovani' | 'odpis' | 'prefuk';

/** Druh pohybu → druh zápisu. Co tu chybí (závoz, akce, inventura, dorovnání, sud na lahve, přefuk DO), se nepočítá. */
const DRUH: Partial<Record<MovementKind, DruhZapisu>> = {
  kegovani: 'keg',
  staceni: 'lahve',
  fasovani: 'fasovani',
  prodejna: 'fasovani',
  odpis: 'odpis',
  prefuk_z: 'prefuk', // přefuk má dva pohyby (ze sudu a do sudu) — počítá se jeden
};

/** Pořadí v pruhu. */
export const DRUHY_ZAPISU: DruhZapisu[] = ['keg', 'lahve', 'fasovani', 'odpis', 'prefuk'];

export const POPISEK_DRUHU: Record<DruhZapisu, string> = {
  keg: 'Stáčení KEG',
  lahve: 'Stáčení lahví',
  fasovani: 'Fasování',
  odpis: 'Odpis',
  prefuk: 'Přefuk',
};

/** Kam jít den opravit: stránka a záložka (Přehled, kde se záznam otevře a změní se v něm datum). */
export const KAM_OPRAVIT: Record<DruhZapisu, { stranka: 'kegging' | 'bottling' | 'prodejna'; zalozka?: string }> = {
  keg: { stranka: 'kegging', zalozka: 'prehled' },
  lahve: { stranka: 'bottling', zalozka: 'prehled' },
  fasovani: { stranka: 'prodejna' },
  odpis: { stranka: 'prodejna' },
  prefuk: { stranka: 'kegging', zalozka: 'prefuk' },
};

export type PolozkaDne = { druh: DruhZapisu; kusu: number };
export type DenBudoucichZapisu = {
  /** YYYY-MM-DD */
  den: string;
  /** „st 16. 12. (za 2 dny)" */
  text: string;
  polozky: PolozkaDne[];
};

/**
 * Zápisy s dnem po dnešku, po dnech vzestupně. Kusy se sčítají v absolutní hodnotě (vrácení na sklad je záporný řádek —
 * v součtu by jinak zmizelo). Neplatné datum a neplatné „dnes" se přeskočí; nic se nehádá.
 */
export function budouciZapisy(pohyby: Movement[], dnes: string): DenBudoucichZapisu[] {
  const dnesek = platnyDen(dnes);
  if (!dnesek) return [];
  const poDnech = new Map<string, Map<DruhZapisu, number>>();
  for (const m of pohyby) {
    const druh = DRUH[m.kind];
    if (!druh) continue;
    const den = platnyDen(m.date);
    if (!den || den <= dnesek) continue;
    const kusu = Math.abs(Number(m.qty));
    if (!Number.isFinite(kusu) || kusu === 0) continue;
    const dne = poDnech.get(den) ?? new Map<DruhZapisu, number>();
    dne.set(druh, (dne.get(druh) ?? 0) + kusu);
    poDnech.set(den, dne);
  }
  return [...poDnech.keys()].sort().map((den) => {
    const dne = poDnech.get(den) as Map<DruhZapisu, number>;
    const kdy = popisDne(den, dnesek)?.kdy;
    const kratce = kratkyPopisDne(den, dnesek) ?? den;
    return {
      den,
      text: kdy ? `${kratce} (${kdy})` : kratce,
      polozky: DRUHY_ZAPISU.filter((d) => dne.has(d)).map((d) => ({ druh: d, kusu: Math.round((dne.get(d) as number) * 100) / 100 })),
    };
  });
}

/** Druhy zápisů, které se v pruhu vyskytují — pro tlačítka „Opravit" (každá stránka jednou). */
export function mistaKOprave(dny: DenBudoucichZapisu[]): { stranka: 'kegging' | 'bottling' | 'prodejna'; zalozka?: string; popisek: string }[] {
  const videno = new Set<string>();
  const out: { stranka: 'kegging' | 'bottling' | 'prodejna'; zalozka?: string; popisek: string }[] = [];
  for (const druh of DRUHY_ZAPISU) {
    if (!dny.some((d) => d.polozky.some((p) => p.druh === druh))) continue;
    const kam = KAM_OPRAVIT[druh];
    const klic = `${kam.stranka}|${kam.zalozka ?? ''}`;
    if (videno.has(klic)) continue;
    videno.add(klic);
    out.push({ ...kam, popisek: POPISEK_DRUHU[druh] });
  }
  return out;
}
