// 🍺 Vývoj jednotlivých piv v čase — a piv mezi sebou.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „po pivech, taky mi tam dej grafy, ať můžu sledovat
// vývoj jednotlivých piv celý rok, týdny atd. i mezi sebou".
//
// Hektolitry po měsících (12) nebo týdnech (12) pro každé pivo zvlášť.
// Pravidla jako na záložce Po pivech (lib/statistika.ts):
//  • sudy a lahve se NESČÍTAJÍ (lahve se plní ze stočených sudů) — volající
//    dá buď zápisy KEG, nebo lahví;
//  • opravy z inventury (záporné řádky) se odečítají, ale období nikdy pod nulu;
//  • období před prvním zápisem nemá data — `null`, ne nula: před prvním
//    zápisem vůbec i před prvním zápisem daného piva (pivo, které se začalo
//    stáčet v listopadu, by jinak „rostlo" z nul). Nula mezi sezónami je nula.
// Barva patří pivu (pořadí piv v katalogu), ne pořadí v grafu — vybrat nebo
// odebrat pivo nesmí přebarvit ostatní.
import { pondeliTydne, posunDnu, posunMesicu, type Obal, type VyrobniRadek } from './statistika';

export type PohledVyvoje = 'mesice' | 'tydny';
export type ObdobiVyvoje = { klic: string; popis: string; bezi: boolean; maData: boolean };
export type VyvojPiv = {
  obdobi: ObdobiVyvoje[];
  /** beer_id → litry po obdobích (null = období bez dat). */
  rady: Map<string, (number | null)[]>;
  /** beer_id → litry za celé okno, od největšího. */
  celkem: { id: string; litry: number }[];
};

const MESICE_ZKR = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];

/** Klíče posledních 12 období včetně běžícího. */
export function obdobiVyvoje(pohled: PohledVyvoje, dnes: string, prvniZaznam: string | null): ObdobiVyvoje[] {
  if (pohled === 'mesice') {
    const ted = dnes.slice(0, 7);
    return Array.from({ length: 12 }, (_, i) => {
      const k = posunMesicu(ted, i - 11);
      return {
        klic: k,
        popis: `${MESICE_ZKR[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`,
        bezi: k === ted,
        maData: !!prvniZaznam && k >= prvniZaznam.slice(0, 7),
      };
    });
  }
  const ted = pondeliTydne(dnes);
  return Array.from({ length: 12 }, (_, i) => {
    const k = posunDnu(ted, 7 * (i - 11));
    return {
      klic: k,
      popis: `${Number(k.slice(8, 10))}.${Number(k.slice(5, 7))}.`,
      bezi: k === ted,
      // Týden, který skončil dřív, než vznikl první zápis, data nemá.
      maData: !!prvniZaznam && posunDnu(k, 6) >= prvniZaznam,
    };
  });
}

/** Nejstarší zápis (YYYY-MM-DD), nebo null. */
export function prvniZapis(radky: VyrobniRadek[]): string | null {
  let min: string | null = null;
  for (const r of radky) {
    const d = (r.entry_date ?? '').slice(0, 10);
    if (d && (!min || d < min)) min = d;
  }
  return min;
}

export function vyvojPiv(radky: VyrobniRadek[], obaly: Map<string, Obal>, dnes: string, pohled: PohledVyvoje): VyvojPiv {
  const obdobi = obdobiVyvoje(pohled, dnes, prvniZapis(radky));
  const index = new Map(obdobi.map((o, i) => [o.klic, i]));
  const syrove = new Map<string, number[]>();
  const prvniPiva = new Map<string, string>();
  for (const r of radky) {
    const d = (r.entry_date ?? '').slice(0, 10);
    if (!r.beer_id || !d) continue;
    const p = prvniPiva.get(r.beer_id);
    if (!p || d < p) prvniPiva.set(r.beer_id, d);
    const i = index.get(pohled === 'mesice' ? d.slice(0, 7) : pondeliTydne(d));
    if (i === undefined) continue;
    const litry = Number(r.quantity || 0) * Number((r.package_id ? obaly.get(r.package_id) : undefined)?.volume_l ?? 0);
    const rada = syrove.get(r.beer_id) ?? new Array(obdobi.length).fill(0);
    rada[i] += litry;
    syrove.set(r.beer_id, rada);
  }
  const rady = new Map<string, (number | null)[]>();
  const celkem: { id: string; litry: number }[] = [];
  for (const [id, rada] of syrove) {
    const prvni = prvniPiva.get(id)!;
    const maDataPivo = (o: ObdobiVyvoje) => o.maData && (pohled === 'mesice' ? o.klic >= prvni.slice(0, 7) : posunDnu(o.klic, 6) >= prvni);
    const r = rada.map((l, i) => (maDataPivo(obdobi[i]) ? Math.max(0, l) : null));
    const soucet = r.reduce<number>((s, l) => s + (l ?? 0), 0);
    if (!(soucet > 0)) continue;
    rady.set(id, r);
    celkem.push({ id, litry: soucet });
  }
  celkem.sort((a, b) => b.litry - a.litry || a.id.localeCompare(b.id));
  return { obdobi, rady, celkem };
}

/**
 * Barvy piv: pivo dostane místo v kategorické řadě podle pořadí v katalogu
 * mezi pivy, která mají data — nezávisle na tom, co je zrovna vybrané. Kdyby
 * piv s daty bylo víc než barev, vybraná piva se stejnou barvou se rozestoupí
 * na nejbližší volnou (do `barev` vybraných se vždycky vejdou).
 */
export function barvyPiv(poradiKatalogu: string[], sData: Set<string>, vybrana: string[], barev: number): Map<string, number> {
  const zakladni = new Map<string, number>();
  let n = 0;
  for (const id of poradiKatalogu) if (sData.has(id)) zakladni.set(id, n++ % barev);
  const out = new Map<string, number>();
  const obsazene = new Set<number>();
  for (const id of poradiKatalogu.filter((x) => vybrana.includes(x))) {
    let b = zakladni.get(id) ?? 0;
    for (let k = 0; k < barev && obsazene.has(b); k++) b = (b + 1) % barev;
    out.set(id, b);
    obsazene.add(b);
  }
  return out;
}
