// 📈 Data pro grafy podílu odběratelů: žebříček „kdo má kolik % z celkového odběru" a podíl vybraných po měsících.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026 po nasazení Podílu z celku: „udělej u odběratelů i grafy, ve kterých bude znázorněno, jaký odběratel
// má kolik % odběru celkem, atd." Tohle je jen výpočet (components/GrafyPodilu.tsx kreslí). Co se do odběru počítá, říká
// jediná funkce `radkyOdberu` (lib/podilOdberatele.ts) — den závozu, bez storna, bez limonád, období včetně obou krajů.
// „Celkový odběr" je odběr VŠECH objednávek v období, i těch ze starých tabulek se jmény, která ještě nejsou přiřazená
// (jsou v žebříčku jako jedna řádka „Nepřiřazená jména"). Sudy a lahve se tu sčítají (jde o dodané pivo).
import type { Obal } from './statistika';
import { zkratkaMesice, type ObjednavkaOdberatele, type PolozkaOdberatele } from './statistikaOdberatele';
import { radkyOdberu } from './podilOdberatele';

/** Kolik největších odběratelů žebříček ukáže (vybraní navíc, i když jsou menší). */
export const POCET_V_ZEBRICKU = 10;
export type DruhRadkuZebricku = 'odberatel' | 'ostatni' | 'neprirazeno';

export type RadekZebricku = {
  klic: string;
  nazev: string;
  druh: DruhRadkuZebricku;
  litry: number;
  sudyL: number;
  lahveL: number;
  /** Podíl z celkového odběru (0–1). */
  podil: number;
  /** Je mezi vybranými odběrateli (zvýrazní se v grafu). */
  vybran: boolean;
  /** Jen u řádky „Ostatní“: kolik odběratelů je v ní sloučeno. */
  pocet?: number;
};

export type Zebricek = {
  radky: RadekZebricku[];
  /** Celkový odběr všech objednávek v období. */
  celekL: number;
  /** Kolik odběratelů (přiřazených jmen) v období něco odebralo. */
  pocetOdberatelu: number;
};

export type VstupGrafu = {
  /** Objednávky přiřazených odběratelů (skupiny závozu sloučené). */
  objednavky: ObjednavkaOdberatele[];
  polozky: PolozkaOdberatele[];
  /** Všechny objednávky (i nepřiřazená jména). Bez nich se celek bere z `objednavky`. */
  vsechnyObjednavky?: ObjednavkaOdberatele[];
  vsechnyPolozky?: PolozkaOdberatele[];
  obaly: Map<string, Obal>;
  od: string;
  do: string;
  vybrani: string[];
};

type Souhrn = { l: number; sudyL: number; lahveL: number };
const pridej = (m: Map<string, Souhrn>, klic: string, l: number, druh: 'sudy' | 'lahve') => {
  const s = m.get(klic) ?? { l: 0, sudyL: 0, lahveL: 0 };
  s.l += l;
  if (druh === 'sudy') s.sudyL += l; else s.lahveL += l;
  m.set(klic, s);
};

/**
 * Žebříček odběratelů v období: největších deset a vybraní (ať je zvýrazněný vidět vždycky), zbytek přiřazených jako
 * jedna řádka „Ostatní", nepřiřazená jména ze starých tabulek jako druhá. Součet všech řádků = celkový odběr.
 */
export function zebricekOdberatelu(p: VstupGrafu): Zebricek {
  const vybrani = new Set(p.vybrani);
  const moje = radkyOdberu(p.objednavky, p.polozky, p.obaly, p.od, p.do);
  const vsichni = radkyOdberu(p.vsechnyObjednavky ?? p.objednavky, p.vsechnyPolozky ?? p.polozky, p.obaly, p.od, p.do);
  const poJmenech = new Map<string, Souhrn>();
  for (const r of moje) pridej(poJmenech, r.jmeno, r.l, r.druh);
  const celek: Souhrn = { l: 0, sudyL: 0, lahveL: 0 };
  for (const r of vsichni) { celek.l += r.l; if (r.druh === 'sudy') celek.sudyL += r.l; else celek.lahveL += r.l; }

  const odberatele = [...poJmenech.entries()]
    .map(([nazev, s]) => ({ nazev, ...s }))
    .sort((a, b) => b.l - a.l || a.nazev.localeCompare(b.nazev, 'cs'));
  const nejvetsi = odberatele.slice(0, POCET_V_ZEBRICKU);
  // Vybraní se ukážou VŠICHNI (i menší než desátý) — zvýrazněné sloupce pak sedí s kartou Podíl z celku a s grafem po měsících.
  const zVybranych = odberatele.slice(POCET_V_ZEBRICKU).filter((o) => vybrani.has(o.nazev));
  const ukazani = [...nejvetsi, ...zVybranych];
  const ukazaniJmena = new Set(ukazani.map((o) => o.nazev));
  const zbytek = odberatele.filter((o) => !ukazaniJmena.has(o.nazev));

  const podil = (l: number) => (celek.l > 0 ? l / celek.l : 0);
  const radky: RadekZebricku[] = ukazani.map((o) => ({
    klic: o.nazev, nazev: o.nazev, druh: 'odberatel', litry: o.l, sudyL: o.sudyL, lahveL: o.lahveL, podil: podil(o.l), vybran: vybrani.has(o.nazev),
  }));
  if (zbytek.length > 0) {
    const s = zbytek.reduce<Souhrn>((a, o) => ({ l: a.l + o.l, sudyL: a.sudyL + o.sudyL, lahveL: a.lahveL + o.lahveL }), { l: 0, sudyL: 0, lahveL: 0 });
    radky.push({ klic: 'ostatni', nazev: `Ostatní odběratelé (${zbytek.length})`, druh: 'ostatni', litry: s.l, sudyL: s.sudyL, lahveL: s.lahveL, podil: podil(s.l), vybran: false, pocet: zbytek.length });
  }
  const prirazene = odberatele.reduce<Souhrn>((a, o) => ({ l: a.l + o.l, sudyL: a.sudyL + o.sudyL, lahveL: a.lahveL + o.lahveL }), { l: 0, sudyL: 0, lahveL: 0 });
  const neprirazene: Souhrn = { l: Math.max(0, celek.l - prirazene.l), sudyL: Math.max(0, celek.sudyL - prirazene.sudyL), lahveL: Math.max(0, celek.lahveL - prirazene.lahveL) };
  // Drobné zaokrouhlení v desetinách litru za nepřiřazené jméno nepočítáme.
  if (neprirazene.l > 0.5) {
    radky.push({ klic: 'neprirazeno', nazev: 'Nepřiřazená jména', druh: 'neprirazeno', litry: neprirazene.l, sudyL: neprirazene.sudyL, lahveL: neprirazene.lahveL, podil: podil(neprirazene.l), vybran: false });
  }
  return { radky, celekL: celek.l, pocetOdberatelu: odberatele.length };
}

export type MesicPodilu = {
  klic: string;
  /** „bře 25" */
  popis: string;
  vybraniL: number;
  celekL: number;
  /** Podíl vybraných na odběru všech v měsíci (0–1); null = v měsíci nikdo nic neodebral. */
  podil: number | null;
};

export type PodilPoMesicich = {
  mesice: MesicPodilu[];
  /** Podíl vybraných za celé období; null = v období nikdo nic neodebral. */
  podilObdobi: number | null;
};

/** Měsíce od měsíce `od` po měsíc `doKdy` včetně (YYYY-MM). */
function mesiceMezi(od: string, doKdy: string): string[] {
  const out: string[] = [];
  let r = Number(od.slice(0, 4));
  let m = Number(od.slice(5, 7));
  const konecR = Number(doKdy.slice(0, 4));
  const konecM = Number(doKdy.slice(5, 7));
  while (r < konecR || (r === konecR && m <= konecM)) {
    out.push(`${r}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) { m = 1; r += 1; }
  }
  return out;
}

/** Podíl vybraných odběratelů na odběru všech odběratelů po měsících období (první a poslední měsíc mohou být jen část). */
export function podilVybranychPoMesicich(p: VstupGrafu): PodilPoMesicich {
  const vybrani = new Set(p.vybrani);
  const moje = radkyOdberu(p.objednavky, p.polozky, p.obaly, p.od, p.do);
  const vsichni = radkyOdberu(p.vsechnyObjednavky ?? p.objednavky, p.vsechnyPolozky ?? p.polozky, p.obaly, p.od, p.do);
  const vybraniPoMesicich = new Map<string, number>();
  for (const r of moje) if (vybrani.has(r.jmeno)) vybraniPoMesicich.set(r.den.slice(0, 7), (vybraniPoMesicich.get(r.den.slice(0, 7)) ?? 0) + r.l);
  const celekPoMesicich = new Map<string, number>();
  for (const r of vsichni) celekPoMesicich.set(r.den.slice(0, 7), (celekPoMesicich.get(r.den.slice(0, 7)) ?? 0) + r.l);
  const mesice = mesiceMezi(p.od.slice(0, 7), p.do.slice(0, 7)).map((klic) => {
    const vybraniL = vybraniPoMesicich.get(klic) ?? 0;
    const celekL = celekPoMesicich.get(klic) ?? 0;
    return { klic, popis: zkratkaMesice(klic), vybraniL, celekL, podil: celekL > 0 ? vybraniL / celekL : null };
  });
  const vybraniL = mesice.reduce((s, m) => s + m.vybraniL, 0);
  const celekL = mesice.reduce((s, m) => s + m.celekL, 0);
  return { mesice, podilObdobi: celekL > 0 ? vybraniL / celekL : null };
}
