// 📊 Podíl vybraných odběratelů na výstavu a na odběru všech odběratelů.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026: „udělej mi statistiku … ať si můžu vyjet Radka nebo ostatní odběratele, ať vidím kolik výstavu,
// lahví, sudů atd. měli. Oproti ostatním nebo z celkového výstavu, například loni se stočilo 100 l do lahví, Radek z toho
// 10 l, i jednotlivý obaly i sudy" a „ať si mohu naklikat víc odběratelů". Tohle je jen výpočet; vzhled je
// components/PodilOdberatelu.tsx.
//
// Dvě „celky", ke kterým se podíl měří (majitel: „oproti ostatním NEBO z celkového výstavu"):
//  • 'vystav'     — z celého výstavu. Výstav je stočené do SUDŮ (Stáčení KEG + Řezání), lahve jsou jeho část (lahvuje se
//                   z už stočených sudů — lib/statistika.ts podilSudyLahve), proto Celkem = výstav a Lahve nejsou k Sudům
//                   navíc. Odběr se bere z objednávek (den závozu), výstav ze zápisů stáčení.
//  • 'odberatele' — z odběru všech odběratelů, tedy ze VŠECH objednávek za stejné období — i z těch ze starých tabulek,
//                   jejichž jméno ještě není přiřazené (jsou „ostatní"). Sudy a lahve se tu sčítají (jde o dodané pivo).
// Pravidla jako zbytek statistiky: rozhoduje den závozu (bez závozu den objednávky), storno se nepočítá, limonády tu
// nejsou (volající je nedává), období je včetně obou krajů.
import { posunMesicu, type Obal, type VyrobniRadek } from './statistika';
import { denObjednavky, jmenoObjednavky, type ObjednavkaOdberatele, type PolozkaOdberatele } from './statistikaOdberatele';

export type SrovnaniPodilu = 'vystav' | 'odberatele';
export type DimenzePodilu = 'obaly' | 'piva';

// ── Období ────────────────────────────────────────────────────────────────────

export type MoznostObdobi = { id: string; popis: string; od: string; do: string };

const jeDen = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

/** „1. 1. 2026" */
export function popisDatumu(iso: string): string {
  return `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}`;
}

/** „1. 1. – 14. 12. 2026"; přes víc let „4. 11. 2024 – 14. 12. 2026". */
export function popisRozsahuDat(od: string, doKdy: string): string {
  if (od.slice(0, 4) !== doKdy.slice(0, 4)) return `${popisDatumu(od)} – ${popisDatumu(doKdy)}`;
  return `${Number(od.slice(8, 10))}. ${Number(od.slice(5, 7))}. – ${popisDatumu(doKdy)}`;
}

/**
 * Období k výběru: každý rok, ve kterém něco je (letos do dneška, ostatní celé), posledních 12 měsíců a celé období.
 * Letošek i „12 měsíců" končí dneškem — objednávky na později by se jinak počítaly proti výstavu, který ještě nebyl.
 */
export function moznostiObdobi(dnes: string, prvniDen: string | null): MoznostObdobi[] {
  const rok = Number(dnes.slice(0, 4));
  const prvniRok = prvniDen && jeDen(prvniDen) ? Math.min(Number(prvniDen.slice(0, 4)), rok) : rok;
  const out: MoznostObdobi[] = [];
  for (let r = rok; r >= prvniRok; r--) {
    out.push({
      id: `rok:${r}`,
      popis: r === rok ? `Letos (${r})` : r === rok - 1 ? `Loni (${r})` : `Rok ${r}`,
      od: `${r}-01-01`,
      do: r === rok ? dnes : `${r}-12-31`,
    });
  }
  out.push({ id: '12m', popis: 'Posledních 12 měsíců', od: `${posunMesicu(dnes.slice(0, 7), -11)}-01`, do: dnes });
  out.push({ id: 'vse', popis: 'Celé období', od: prvniDen && jeDen(prvniDen) ? prvniDen : `${rok}-01-01`, do: dnes });
  return out;
}

export const vychoziObdobi = (dnes: string) => `rok:${dnes.slice(0, 4)}`;

/** Období podle uloženého id; neznámé (třeba rok, který už není v datech) = letošek. */
export function najdiObdobi(id: string | null | undefined, moznosti: MoznostObdobi[], dnes: string): MoznostObdobi {
  return moznosti.find((m) => m.id === id) ?? moznosti.find((m) => m.id === vychoziObdobi(dnes)) ?? moznosti[0];
}

/** První den, ze kterého jsou nějaká data (objednávky nebo zápisy stáčení); null = žádná. */
export function prvniDenDat(
  objednavky: Pick<ObjednavkaOdberatele, 'delivery_date' | 'order_date' | 'status'>[],
  ...radky: Pick<VyrobniRadek, 'entry_date'>[][]
): string | null {
  let min: string | null = null;
  const zvaz = (d: string) => { if (jeDen(d) && (min === null || d < min)) min = d; };
  for (const o of objednavky) if (o.status !== 'storno') zvaz(denObjednavky(o));
  for (const sada of radky) for (const r of sada) zvaz((r.entry_date ?? '').slice(0, 10));
  return min;
}

// ── Číslo → text ──────────────────────────────────────────────────────────────

/** „1 234 l" (celé litry; pod deset litrů na desetiny: „0,3 l", „3,3 l"). */
export function formatLitru(l: number): string {
  const v = Math.abs(l) < 10 && l !== 0 ? Math.round(l * 10) / 10 : Math.round(l);
  // Pevná mezera před „l“: číslo a jednotka se na úzkém telefonu nesmí rozdělit na dva řádky.
  return `${v.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}\u00a0l`;
}

/** „12 %", „2,4 %", „<1 %"; null (není z čeho počítat) = „—". */
export function formatPodilu(podil: number | null): string {
  if (podil === null || !Number.isFinite(podil)) return '—';
  const p = podil * 100;
  if (p === 0) return '0 %';
  if (p < 1) return '<1 %';
  if (p < 10) return `${(Math.round(p * 10) / 10).toLocaleString('cs-CZ')} %`;
  return `${Math.round(p).toLocaleString('cs-CZ')} %`;
}

// ── Výpočet ───────────────────────────────────────────────────────────────────

export type RadekPodilu = {
  klic: string;
  nazev: string;
  /** Souhrnný řádek (Celkem, Sudy, Lahve) — ostatní jsou jeden obal nebo jedno pivo. */
  soucet: boolean;
  /** Sudy / lahve u řádků obalů (jednotlivý obal a skupina); null u Celkem a u piv. */
  skupina: 'sudy' | 'lahve' | null;
  odberatelL: number;
  /** Kusy; null tam, kde by součet různých věcí nic neřekl (Celkem, piva). */
  odberatelKs: number | null;
  celekL: number;
  celekKs: number | null;
  /** Odběratel ÷ celek; null, když je celek nula. */
  podil: number | null;
};

export type OdberatelVPodilu = { nazev: string; litry: number; podil: number | null };

export type PodilOdberatelu = {
  obaly: RadekPodilu[];
  piva: RadekPodilu[];
  /** Vybraní odběratelé každý zvlášť, od největšího odběru. */
  poOdberatelich: OdberatelVPodilu[];
  odberatelL: number;
  celekL: number;
  podil: number | null;
  /** Aspoň jeden vybraný něco v období odebral. */
  maOdber: boolean;
  /** V období je nějaký celek, ke kterému se dá měřit. */
  maCelek: boolean;
};

type Soucet = { l: number; ks: number };
const cislo = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const pridej = (m: Map<string, Soucet>, klic: string, l: number, ks: number) => {
  const s = m.get(klic) ?? { l: 0, ks: 0 };
  s.l += l;
  s.ks += ks;
  m.set(klic, s);
};
const souctyL = (m: Map<string, Soucet>) => [...m.values()].reduce((s, v) => s + v.l, 0);
const podilZ = (cast: number, celek: number): number | null => (celek > 0 ? cast / celek : null);

export type VstupPodilu = {
  /** Vybraní odběratelé — jména, jak jsou ve výběru (po sloučení skupin závozu). */
  nazvy: string[];
  srovnani: SrovnaniPodilu;
  /** Období včetně obou krajů (YYYY-MM-DD). */
  od: string;
  do: string;
  obaly: Map<string, Obal>;
  /** Id piva → název. */
  piva: Map<string, string>;
  /** Objednávky, ze kterých se berou vybraní (jen přiřazená jména). */
  objednavky: ObjednavkaOdberatele[];
  polozky: PolozkaOdberatele[];
  /** Všechny objednávky za celek odběratelů (i nepřiřazená jména ze starých tabulek). Bez nich se bere `objednavky`. */
  vsechnyObjednavky?: ObjednavkaOdberatele[];
  vsechnyPolozky?: PolozkaOdberatele[];
  /** Zápisy stáčení pro celek výstavu: sudy (výstav) a lahve (přestočeno ze sudů). */
  sudy: VyrobniRadek[];
  lahve: VyrobniRadek[];
};

type Zaznamy = {
  /** Obal → součet; pivo → součet. */
  obalyMapa: Map<string, Soucet>;
  pivaMapa: Map<string, Soucet>;
};

/** Jedna položka objednávky v období: kdo, kdy, v čem (sud / lahev), kolik. */
export type RadekOdberu = {
  jmeno: string;
  den: string;
  obalId: string;
  druh: 'sudy' | 'lahve';
  /** Id piva, nebo `jmeno:<název>` u položky bez id. */
  pivo: string;
  l: number;
  ks: number;
};

/**
 * Položky objednávek v období — JEDINÉ místo, kde se rozhoduje, co se do odběru počítá (den závozu, bez storna, jen
 * obal se známým objemem a nenulové množství); počítá z něj tabulka podílu i grafy (lib/podilGrafy.ts).
 * Jiný druh než sud (lahev, PET) je „lahve“ — jako ve Výstavu („Lahve a PET“).
 */
export function radkyOdberu(
  objednavky: ObjednavkaOdberatele[],
  polozky: PolozkaOdberatele[],
  obaly: Map<string, Obal>,
  od: string,
  doKdy: string,
): RadekOdberu[] {
  const objednavka = new Map<string, { jmeno: string; den: string }>();
  for (const o of objednavky) {
    if (o.status === 'storno') continue;
    const den = denObjednavky(o);
    if (!jeDen(den) || den < od || den > doKdy) continue;
    objednavka.set(o.id, { jmeno: jmenoObjednavky(o), den });
  }
  const out: RadekOdberu[] = [];
  for (const it of polozky) {
    const o = objednavka.get(it.order_id);
    if (o === undefined || !it.package_id) continue;
    const obal = obaly.get(it.package_id);
    const objem = cislo(obal?.volume_l);
    const ks = cislo(it.quantity);
    if (!obal || objem <= 0 || ks === 0) continue;
    out.push({
      jmeno: o.jmeno, den: o.den, obalId: it.package_id, druh: obal.kind === 'keg' ? 'sudy' : 'lahve',
      pivo: it.beer_id ?? `jmeno:${(it.beer_name ?? '').trim()}`, l: ks * objem, ks,
    });
  }
  return out;
}

/** Součty položek objednávek (litry a kusy po obalech a po pivech) pro objednávky, které projdou `bere`. */
function soucetPolozek(
  objednavky: ObjednavkaOdberatele[],
  polozky: PolozkaOdberatele[],
  obaly: Map<string, Obal>,
  od: string,
  doKdy: string,
  bere: (jmeno: string) => boolean,
): Zaznamy & { poJmenech: Map<string, number> } {
  const obalyMapa = new Map<string, Soucet>();
  const pivaMapa = new Map<string, Soucet>();
  const poJmenech = new Map<string, number>();
  for (const r of radkyOdberu(objednavky, polozky, obaly, od, doKdy)) {
    if (!bere(r.jmeno)) continue;
    pridej(obalyMapa, r.obalId, r.l, r.ks);
    pridej(pivaMapa, r.pivo, r.l, r.ks);
    poJmenech.set(r.jmeno, (poJmenech.get(r.jmeno) ?? 0) + r.l);
  }
  return { obalyMapa, pivaMapa, poJmenech };
}

/** Součty zápisů stáčení po obalech a po pivech. */
function soucetVyroby(radky: VyrobniRadek[], obaly: Map<string, Obal>, od: string, doKdy: string): Zaznamy {
  const obalyMapa = new Map<string, Soucet>();
  const pivaMapa = new Map<string, Soucet>();
  for (const r of radky) {
    const den = (r.entry_date ?? '').slice(0, 10);
    if (!jeDen(den) || den < od || den > doKdy || !r.package_id) continue;
    const obal = obaly.get(r.package_id);
    const objem = cislo(obal?.volume_l);
    const ks = cislo(r.quantity);
    if (!obal || objem <= 0 || ks === 0) continue;
    pridej(obalyMapa, r.package_id, ks * objem, ks);
    pridej(pivaMapa, r.beer_id ?? 'jmeno:', ks * objem, ks);
  }
  return { obalyMapa, pivaMapa };
}

export function podilOdberatelu(p: VstupPodilu): PodilOdberatelu {
  const vybrani = new Set(p.nazvy);
  const jeVybrany = (jmeno: string) => vybrani.has(jmeno);
  const ja = soucetPolozek(p.objednavky, p.polozky, p.obaly, p.od, p.do, jeVybrany);
  const vsichni = soucetPolozek(p.vsechnyObjednavky ?? p.objednavky, p.vsechnyPolozky ?? p.polozky, p.obaly, p.od, p.do, () => true);
  const sudyVyroba = soucetVyroby(p.sudy, p.obaly, p.od, p.do);
  const lahveVyroba = soucetVyroby(p.lahve, p.obaly, p.od, p.do);

  const jeVystav = p.srovnani === 'vystav';
  // Celek po obalech: výstav = zápisy stáčení (sudy i lahve), jinak všechny objednávky.
  const celekObaly = new Map<string, Soucet>();
  const celekPiva = new Map<string, Soucet>();
  if (jeVystav) {
    for (const [k, v] of [...sudyVyroba.obalyMapa, ...lahveVyroba.obalyMapa]) pridej(celekObaly, k, v.l, v.ks);
    // Výstav po pivech jsou jen sudy: lahve jsou jejich část (stejný objem by se počítal dvakrát).
    for (const [k, v] of sudyVyroba.pivaMapa) pridej(celekPiva, k, v.l, v.ks);
  } else {
    for (const [k, v] of vsichni.obalyMapa) pridej(celekObaly, k, v.l, v.ks);
    for (const [k, v] of vsichni.pivaMapa) pridej(celekPiva, k, v.l, v.ks);
  }
  const odberatelL = souctyL(ja.obalyMapa);
  const vystavL = souctyL(sudyVyroba.obalyMapa);
  const celekL = jeVystav ? vystavL : souctyL(vsichni.obalyMapa);

  // ── Obaly: Celkem, Sudy (+ velikosti), Lahve (+ velikosti) ──
  const druhObalu = (id: string) => (p.obaly.get(id)?.kind === 'keg' ? 'sudy' : 'lahve') as 'sudy' | 'lahve';
  const objemObalu = (id: string) => cislo(p.obaly.get(id)?.volume_l);
  const nazevObalu = (id: string) => p.obaly.get(id)?.label ?? 'Neznámý obal';
  const idObalu = [...new Set([...ja.obalyMapa.keys(), ...celekObaly.keys()])];
  const radek = (klic: string, nazev: string, soucet: boolean, skupina: RadekPodilu['skupina'], o: Soucet | undefined, c: Soucet | undefined, ks: boolean): RadekPodilu => ({
    klic, nazev, soucet, skupina,
    odberatelL: o?.l ?? 0,
    odberatelKs: ks ? (o?.ks ?? 0) : null,
    celekL: c?.l ?? 0,
    celekKs: ks ? (c?.ks ?? 0) : null,
    podil: podilZ(o?.l ?? 0, c?.l ?? 0),
  });
  const obalyRadky: RadekPodilu[] = [radek('celkem', 'Celkem', true, null, { l: odberatelL, ks: 0 }, { l: celekL, ks: 0 }, false)];
  for (const skupina of ['sudy', 'lahve'] as const) {
    const idSkupiny = idObalu
      .filter((id) => druhObalu(id) === skupina)
      .sort((a, b) => objemObalu(b) - objemObalu(a) || nazevObalu(a).localeCompare(nazevObalu(b), 'cs'));
    const potomci = idSkupiny
      .map((id) => radek(id, nazevObalu(id), false, skupina, ja.obalyMapa.get(id), celekObaly.get(id), true))
      .filter((r) => r.odberatelL > 0 || r.celekL > 0);
    if (potomci.length === 0) continue;
    const sumaMoje = potomci.reduce<Soucet>((s, r) => ({ l: s.l + r.odberatelL, ks: s.ks + (r.odberatelKs ?? 0) }), { l: 0, ks: 0 });
    const sumaCelek = potomci.reduce<Soucet>((s, r) => ({ l: s.l + r.celekL, ks: s.ks + (r.celekKs ?? 0) }), { l: 0, ks: 0 });
    obalyRadky.push(radek(skupina, skupina === 'sudy' ? 'Sudy' : 'Lahve', true, skupina, sumaMoje, sumaCelek, true), ...potomci);
  }

  // ── Piva: Celkem + každé pivo ──
  const nazevPiva = (klic: string) => {
    if (klic.startsWith('jmeno:')) return klic.slice(6) || '— bez piva —';
    return p.piva.get(klic) ?? (klic.startsWith('archiv:') ? klic.slice(7) : 'Neznámé pivo');
  };
  const klicePiv = [...new Set([...ja.pivaMapa.keys(), ...celekPiva.keys()])];
  const pivaRadky: RadekPodilu[] = klicePiv
    .map((k) => radek(k, nazevPiva(k), false, null, ja.pivaMapa.get(k), celekPiva.get(k), false))
    .filter((r) => r.odberatelL > 0 || r.celekL > 0)
    .sort((a, b) => b.celekL - a.celekL || b.odberatelL - a.odberatelL || a.nazev.localeCompare(b.nazev, 'cs'));
  if (pivaRadky.length > 0) pivaRadky.unshift(radek('celkem', 'Celkem', true, null, { l: odberatelL, ks: 0 }, { l: celekL, ks: 0 }, false));

  // ── Vybraní odběratelé každý zvlášť ──
  const poOdberatelich = p.nazvy
    .map((nazev) => ({ nazev, litry: ja.poJmenech.get(nazev) ?? 0, podil: podilZ(ja.poJmenech.get(nazev) ?? 0, celekL) }))
    .sort((a, b) => b.litry - a.litry || a.nazev.localeCompare(b.nazev, 'cs'));

  return {
    obaly: obalyRadky,
    piva: pivaRadky,
    poOdberatelich,
    odberatelL,
    celekL,
    podil: podilZ(odberatelL, celekL),
    maOdber: odberatelL > 0,
    maCelek: celekL > 0,
  };
}
