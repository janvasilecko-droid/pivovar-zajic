// 📋 Přehled stáčení KEG jako tabulka po dnech — jen počítání.
// ---------------------------------------------------------------------------
// Zadání 17. 10. 2026: „udělej takhle i přehled stáčení KEG" (po přehledu
// stáčení lahví, lib/prehledStaceniTabulka.ts): den je pás se součtem, řádek je
// pivo, sloupce jsou velikosti sudů (50 · 30 · 20 · 15 · 10 l) a pod řádkem je
// kolik litrů se stočilo a jaká byla výtrata, když je znám objem z tanku.
// Vykreslení je v components/PrehledStaceniKeg.tsx.
import { SLOUPCE_SUDY } from './prehledVydeje';
import { skutecnaVytrataProcenta } from './bottlingYield';
import type { DavkaStaceni, DenStaceni, ZaznamStaceni } from './prehledStaceni';
import { jeDoSuduOdberatele, odberatelZeZnacky } from './sudyOdberatele';

/** Záznam stáčení KEG: společná pole přehledu + objem odebraný z tanku. */
export type ZaznamKeg = ZaznamStaceni & {
  source_volume_l?: number | string | null;
  note?: string | null;
};

/** Sloupce, které se ukazují vždycky (padesátky a třicítky se stáčejí nejčastěji). */
export const ZAKLADNI_SLOUPCE_KEG = [50, 30];

/**
 * Velikosti sudů ve sloupcích: základní + ty, ve kterých něco je, od největšího.
 * Velikost, kterou nezná katalog sloupců (např. 5 l), dostane vlastní sloupec,
 * ať se kusy neschovají.
 */
export function sloupceKeg<R extends ZaznamStaceni>(dny: DenStaceni<R>[]): number[] {
  const objemy = new Set<number>(ZAKLADNI_SLOUPCE_KEG);
  for (const den of dny) {
    for (const davka of den.davky) {
      for (const p of davka.polozky) if (p.objemL > 0 && (Number(p.zaznam.quantity) || 0) > 0) objemy.add(p.objemL);
    }
  }
  const znama = SLOUPCE_SUDY.filter((l) => objemy.has(l));
  const jina = [...objemy].filter((l) => !SLOUPCE_SUDY.includes(l)).sort((a, b) => b - a);
  return [...znama, ...jina].sort((a, b) => b - a);
}

/** Záznam, u kterého je vidět poznámka — podle ní se pozná stáčení do sudů odběratele. */
type SPoznamkou = ZaznamStaceni & { note?: string | null };

/**
 * Kusy záznamů rozdělené na sudy PIVOVARU a sudy ODBĚRATELE (značka v poznámce, lib/sudyOdberatele.ts).
 * Majitel 27. a 29. 11. 2026: sudy odběratele (Duck and Dog) se do počtu stočených sudů nepočítají —
 * počítá se jen objem. Litry proto zůstávají společné, dělí se jen kusy.
 */
export function kusyZaznamu<R extends SPoznamkou>(zaznamy: R[]): { ks: number; odberatele: number } {
  let ks = 0;
  let odberatele = 0;
  for (const z of zaznamy) {
    const n = Number(z.quantity) || 0;
    if (jeDoSuduOdberatele(z.note)) odberatele += n; else ks += n;
  }
  return { ks, odberatele };
}

/**
 * Kusy dávky v jednom sloupci a záznamy, ze kterých se skládají. `ks` jsou sudy pivovaru,
 * `odberatele` kusy stočené do sudů odběratele (do počtu sudů se nepočítají, jen do litrů).
 */
export function bunkaDavky<R extends SPoznamkou>(davka: DavkaStaceni<R>, objemL: number): { ks: number; odberatele: number; zaznamy: R[] } {
  const zaznamy = davka.polozky.filter((p) => p.objemL === objemL).map((p) => p.zaznam);
  return { ...kusyZaznamu(zaznamy), zaznamy };
}

/** Kusy celé dávky (pivo v jednom dni): sudy pivovaru a sudy odběratele. */
export function kusyDavky<R extends SPoznamkou>(davka: DavkaStaceni<R>): { ks: number; odberatele: number } {
  return kusyZaznamu(davka.polozky.map((p) => p.zaznam));
}

/** Kusy celého dne: sudy pivovaru a sudy odběratele. */
export function kusyDne<R extends SPoznamkou>(den: DenStaceni<R>): { ks: number; odberatele: number } {
  return kusyZaznamu(den.davky.flatMap((d) => d.polozky.map((p) => p.zaznam)));
}

/**
 * Co z dávky šlo do sudů odběratele, po velikostech od největší: „15× 30 L, 3× 50 L“ a čí sudy to byly.
 * `null`, když v dávce nic takového není.
 */
export function sudyOdberateleDavky<R extends SPoznamkou>(davka: DavkaStaceni<R>): { text: string; odberatele: string[] } | null {
  const poObjemu = new Map<number, number>();
  const jmena: string[] = [];
  for (const p of davka.polozky) {
    if (!jeDoSuduOdberatele(p.zaznam.note)) continue;
    poObjemu.set(p.objemL, (poObjemu.get(p.objemL) ?? 0) + (Number(p.zaznam.quantity) || 0));
    const jmeno = odberatelZeZnacky(p.zaznam.note);
    if (jmeno && !jmena.includes(jmeno)) jmena.push(jmeno);
  }
  if (poObjemu.size === 0) return null;
  const cislo = (n: number) => n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
  const text = [...poObjemu.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([l, ks]) => (l > 0 ? `${ks}× ${cislo(l)} L` : `${ks}× obal mimo katalog`))
    .join(', ');
  return { text, odberatele: jmena };
}

/** Záznamy dávky s obalem mimo všechny sloupce (obal chybí v katalogu: objem 0). */
export function zaznamyBezSloupce<R extends ZaznamStaceni>(davka: DavkaStaceni<R>, sloupce: number[]): R[] {
  return davka.polozky.filter((p) => !sloupce.includes(p.objemL)).map((p) => p.zaznam);
}

/**
 * Litry odebrané z tanku a výtrata dávky. Výtrata jen tehdy, když MÁ objem
 * z tanku každý záznam dávky — stáčení bez tanku nebo jen část zdrojů by
 * vyšlo jako vymyšlená záporná výtrata.
 */
export function zdrojAVytrata<R extends ZaznamKeg>(davka: DavkaStaceni<R>): { zdrojL: number; vytrata: number | null } {
  const stocene = davka.polozky.filter((p) => (Number(p.zaznam.quantity) || 0) > 0);
  // Řez ze dvou tanků: řádek nese jen podíl tanku A, druhý podíl odešel jinudy —
  // výtrata by vyšla −100 %. U řezu se výtrata neukazuje (19. 10. 2026).
  if (stocene.some((p) => /^\s*Řez:/.test(p.zaznam.note ?? ''))) return { zdrojL: 0, vytrata: null };
  const zdroje = stocene.map((p) => Number(p.zaznam.source_volume_l) || 0);
  if (stocene.length === 0 || zdroje.some((z) => !(z > 0))) return { zdrojL: 0, vytrata: null };
  const zdrojL = zdroje.reduce((a, b) => a + b, 0);
  const litry = stocene.reduce((s, p) => s + p.litry, 0);
  return { zdrojL, vytrata: skutecnaVytrataProcenta(litry, zdrojL) };
}

/** Součty dne po sloupcích (stejné pořadí jako `sloupce`) — jen sudy pivovaru. */
export function souctyDne<R extends SPoznamkou>(den: DenStaceni<R>, sloupce: number[]): number[] {
  return sloupce.map((l) => den.davky.reduce((s, d) => s + bunkaDavky(d, l).ks, 0));
}

/** Součty dne po sloupcích — kusy stočené do sudů odběratele (ukazují se vedle, do sudů se nepočítají). */
export function souctyDneOdberatele<R extends SPoznamkou>(den: DenStaceni<R>, sloupce: number[]): number[] {
  return sloupce.map((l) => den.davky.reduce((s, d) => s + bunkaDavky(d, l).odberatele, 0));
}
