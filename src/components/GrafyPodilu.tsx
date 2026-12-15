// 📈 Grafy podílu odběratelů: kdo má kolik % z celkového odběru, sudy × lahve, podíl vybraných po měsících.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026 po nasazení Podílu z celku: „udělej u odběratelů i grafy, ve kterých bude znázorněno, jaký
// odběratel má kolik % odběru celkem, atd." Data počítá lib/podilGrafy.ts (co se do odběru počítá, je v
// lib/podilOdberatele.ts radkyOdberu). Vzhled drží zavedená pravidla grafů Statistiky: barvy podle motivu (barvyGrafu),
// u každého grafu vedle barvy text (popisky, legenda, tabulka pod grafem), tenké sloupce, žádné dvě osy.
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MAX_SLOUPEC, Nadpis, Prepinac, barvaZMotivu, barvyGrafu } from './StatistikaVystav';
import { formatLitru, formatPodilu } from '../lib/podilOdberatele';
import { podilVybranychPoMesicich, zebricekOdberatelu, type RadekZebricku, type VstupGrafu } from '../lib/podilGrafy';
import { indexyPopiskuBezPrekryvu } from '../lib/popiskyMesicu';
import { nactiJson, ulozJson } from '../lib/uloziste';
import { zalomJmeno } from '../lib/sirkaTextu';

const LS_GRAF = 'statistika_podil_graf';

/** Šířka sloupce se jmény odběratelů vlevo (na telefonu 360 px zbude pro sloupce zhruba 200 px). */
const SIRKA_JMEN = 118;
/**
 * Písmo jmen u osy a nejširší řádek jména. Osa je široká SIRKA_JMEN; text končí 2 px (tickMargin) + 4 px (odsazení v popisku)
 * před sloupci, zbývá 112 px; 4 px rezerva proti zaokrouhlení. Změřeno v prohlížeči se skutečným písmem 14. 12. 2026: dřív
 * čárky (tickSize 6) ubíraly dalších 6 px, a řádek, který se podle odhadu vešel, přečníval o 1 px přes levý okraj plátna.
 */
const PISMO_JMEN = 11;
const MAX_SIRKA_JMENA = SIRKA_JMEN - 2 - 4 - 4;
/** Místo vpravo za sloupcem na popisek „<1 % lahve“ / „1,4 % lahve“ (změřeno: ~66 px text + odsazení; menší okraj popisek uřízne). */
const SIRKA_POPISKU_LAHVE = 78;
const VYSKA_RADKU = 28;
/**
 * Graf po měsících: okraj vpravo a šířka osy Y (z nich a z šířky plátna se spočte odstup sloupců, podle kterého se popisky
 * hodnot nepřekrývají — `lib/popiskyMesicu.ts`) a písmo popisků nad sloupci.
 */
const OKRAJ_MESICE_VPRAVO = 8;
const SIRKA_OSY_MESICE = 50;
const PISMO_POPISKU_MESICE = 10;

type Pohled = 'podil' | 'sudyLahve';

/** Výška řádku, který se má dát prstem klepnout (shrnutí „Čísla ke grafu“ ve všech hustotách zobrazení, ty mění jen rem). */
const SHRNUTI_TABULKY = 'cursor-pointer select-none px-3 min-h-[44px] leading-[44px] text-xs font-black text-neutral-700';
/** Text do SVG popisku: pevná mezera, ať se „47 %“ nezalomí na dva řádky. */
const bezZalomeni = (t: string) => t.replace(/ /g, String.fromCharCode(160));
/** Procenta se tu NEzaokrouhlují: zaokrouhluje je jedině `formatPodilu`, takže popisek i bublina ukážou totéž číslo jako tabulky. */
const pct = (podil: number) => podil * 100;
/** „1 odběratel“, „2 odběratelé“, „5 odběratelů“. */
export const odberatelu = (n: number) => `${n} ${n === 1 ? 'odběratel' : n >= 2 && n <= 4 ? 'odběratelé' : 'odběratelů'}`;

/**
 * Jméno odběratele u osy: zalomené na nejvýš dva řádky podle skutečné šířky písma (lib/sirkaTextu.ts), co se nevejde, končí „…“;
 * celé jméno je v bublině a v tabulce pod grafem. Vybraní tučně.
 */
function popisekJmena(nazvy: Map<string, { nazev: string; radky: string[]; vybran: boolean }>, ink: string, inkVybrany: string) {
  return function Popisek(props: any) {
    const { x, y, payload } = props;
    const r = nazvy.get(String(payload?.value));
    if (!r) return null;
    const vpravo = Number(x) - 4;
    const dvaRadky = r.radky.length > 1;
    return (
      <text x={vpravo} y={Number(y)} dy={dvaRadky ? -2 : 4} textAnchor="end" fontSize={PISMO_JMEN} fontWeight={r.vybran ? 900 : 700} fill={r.vybran ? inkVybrany : ink}>
        {dvaRadky ? r.radky.map((t, i) => <tspan key={i} x={vpravo} dy={i === 0 ? 0 : 12}>{t}</tspan>) : r.radky[0]}
      </text>
    );
  };
}

/**
 * Text nad vybranými sloupci (nejvyšší, poslední ukončený, běžící). Recharts nekreslí sloupec, který je nulový nebo bez
 * hodnoty, a pořadí ostatních se v seznamu popisků posune — sloupec proto poznáme podle MĚSÍCE v řádku dat, ne podle
 * pořadí. Řádek dat (`payload`) dostane jen `valueAccessor`, kreslící funkce `content` ho nedostane, takže text se
 * připraví tady a kreslící funkce ho jen vypíše.
 */
function textPopisku(klice: Set<string>) {
  return (entry: any): string | undefined => {
    const radek = entry?.payload;
    if (!radek || !klice.has(String(radek.klic))) return undefined;
    return textMesice(Number(radek.pct));
  };
}

/** Popisek nad sloupcem měsíce: podíl, nebo nic (měsíc bez odběru sloupec nemá, takže ani popisek). */
function textMesice(pctMesice: number | null | undefined): string | undefined {
  return pctMesice !== null && pctMesice !== undefined && pctMesice > 0 ? bezZalomeni(formatPodilu(pctMesice / 100)) : undefined;
}

function popisekMesice(ink: string, podklad: string) {
  return function Popisek(props: any) {
    const { x, y, width, value } = props;
    if (typeof value !== 'string' || value === '') return null;
    // Obrys v barvě karty (paintOrder = nejdřív obrys): čárkovaná čára průměru probíhá u sloupců kolem průměru přes text.
    return (
      <text x={Number(x) + Number(width) / 2} y={Number(y) - 5} textAnchor="middle" fontSize={PISMO_POPISKU_MESICE} fontWeight={800} fill={ink} stroke={podklad} strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
        {value}
      </text>
    );
  };
}

/**
 * Text za sloupcem v pohledu Sudy × lahve. Recharts nekreslí sloupec s nulovou délkou (ani jeho popisek), takže popisek nese
 * ta řada, která u řádku NENÍ nulová: odběratel jen se sudy → „jen sudy“ na řadě Sudy, ostatní → podíl lahví na řadě Lahve.
 */
export function popisekSudyLahve(radek: { lahvePct?: number } | undefined, rada: 'sudy' | 'lahve'): string | undefined {
  const lahve = Number(radek?.lahvePct);
  if (!Number.isFinite(lahve)) return undefined;
  if (rada === 'sudy') return lahve <= 0 ? bezZalomeni('jen sudy') : undefined;
  return bezZalomeni(lahve >= 100 ? 'jen lahve' : `${formatPodilu(lahve / 100)} lahve`);
}

/** Osa v procentech: rovné kroky (5, 10, 20, 25, 50) a strop nejvýš 100 %. */
function osaProcent(max: number): { horni: number; ticks: number[] } {
  const krok = [5, 10, 20, 25, 50].find((k) => k * 4 >= max) ?? 50;
  const horni = Math.min(100, Math.max(krok * 2, Math.ceil(max / krok) * krok));
  const ticks: number[] = [];
  for (let t = 0; t <= horni; t += krok) ticks.push(t);
  return { horni, ticks };
}

function Barva({ barva, text, okraj = false }: { barva: string; text: string; okraj?: boolean }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={`w-3 h-3 rounded-sm shrink-0 ${okraj ? 'border border-neutral-400' : ''}`} style={{ backgroundColor: barva }} aria-hidden="true" />
      {text}
    </li>
  );
}

/**
 * Čísla ke grafu žebříčku — totéž co sloupce, k přečtení bez míření prstem. Tři sloupce (odběratel, odběr, podíl): rozdělení na
 * sudy a lahve je pod jménem, ne ve vlastních sloupcích — pět sloupců se na telefonu 360 px do karty nevešlo (revize 14. 12. 2026:
 * tabulka byla širší než karta a měla vlastní vodorovný posuvník, přesně to, co majitel na telefonu nechtěl).
 */
function TabulkaZebricku({ radky, celekL }: { radky: RadekZebricku[]; celekL: number }) {
  return (
    <details className="mt-2 rounded-xl border border-neutral-200" data-testid="graf-zebricek-tabulka">
      <summary className={SHRNUTI_TABULKY}>Čísla ke grafu</summary>
      <div className="px-3 pb-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
              <th scope="col" className="text-left py-2">Odběratel</th>
              <th scope="col" className="text-right py-2 pl-2">Odběr</th>
              <th scope="col" className="text-right py-2 pl-2">Podíl</th>
            </tr>
          </thead>
          <tbody>
            {radky.map((r) => (
              <tr key={r.klic} className="border-b border-neutral-100 last:border-0" data-testid={`graf-zebricek-radek-${r.klic}`}>
                <th scope="row" className={`text-left align-top py-2 pr-1 ${r.vybran ? 'font-black text-neutral-900' : 'font-bold text-neutral-700'}`}>
                  {r.nazev}
                  {r.vybran && (<><span aria-hidden="true"> ●</span><span className="sr-only"> (vybraný)</span></>)}
                  <span className="block text-udaj font-semibold text-neutral-500" data-testid="graf-zebricek-rozdeleni">
                    sudy {formatPodilu(r.litry > 0 ? r.sudyL / r.litry : null)} · lahve {formatPodilu(r.litry > 0 ? r.lahveL / r.litry : null)}
                  </span>
                </th>
                <td className="text-right align-top tabular-nums whitespace-nowrap py-2 pl-2 font-black text-neutral-900">{formatLitru(r.litry)}</td>
                <td className="text-right align-top tabular-nums whitespace-nowrap py-2 pl-2 font-bold text-neutral-700">{formatPodilu(r.podil)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="py-2 text-udaj font-semibold text-neutral-500">Celkem {formatLitru(celekL)}. Sudy a lahve jsou podíl z odběru toho odběratele. ● = vybraný odběratel.</p>
      </div>
    </details>
  );
}

export default function GrafyPodilu({ vstup, dnes, grafLetosLoniZVystavu = false }: {
  vstup: VstupGrafu;
  /** Dnešek podle pivovaru — běžící měsíc se v grafu po měsících kreslí světleji. */
  dnes: string;
  /**
   * Graf „Letos a loni“ výš na stránce se řídí přepínačem „Podíl z“ a teď počítá z výstavu. Tyhle grafy počítají vždy z odběru
   * všech odběratelů, takže čísla po měsících se od něj liší — poznámka pod grafem po měsících to řekne, ať majitele neplete.
   */
  grafLetosLoniZVystavu?: boolean;
}) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-900', '#0f172a');
  const [pohled, setPohled] = useState<Pohled>(() => (nactiJson<string>(LS_GRAF, 'podil') === 'sudyLahve' ? 'sudyLahve' : 'podil'));
  // Šířka plátna grafu po měsících (null, dokud ji prohlížeč nezměří): podle ní se zjistí, jestli se sousední popisky nedotýkají.
  const [sirkaMesicu, setSirkaMesicu] = useState<number | null>(null);

  const zebricek = useMemo(() => zebricekOdberatelu(vstup), [vstup]);
  const mesice = useMemo(() => podilVybranychPoMesicich(vstup), [vstup]);

  // Na ose se „Ostatní odběratelé (48)“ nevejde; ukáže se „Ostatní (48)“, celý název je v bublině a v tabulce.
  const nazvy = useMemo(() => new Map(zebricek.radky.map((r) => [r.klic, {
    nazev: r.nazev,
    radky: zalomJmeno(r.druh === 'ostatni' && r.pocet ? `Ostatní (${r.pocet})` : r.nazev, MAX_SIRKA_JMENA, PISMO_JMEN),
    vybran: r.vybran,
  }])), [zebricek]);
  const data = useMemo(() => zebricek.radky.map((r) => ({
    klic: r.klic, nazev: r.nazev, druh: r.druh, vybran: r.vybran, litry: r.litry, podil: r.podil, pct: pct(r.podil),
    sudyPct: r.litry > 0 ? (r.sudyL / r.litry) * 100 : 0,
    lahvePct: r.litry > 0 ? (r.lahveL / r.litry) * 100 : 0,
  })), [zebricek]);

  const BARVA_VYBRANI = barvy.RADA[0];
  const BARVA_ODBERATEL = barvy.BARVA_LONI;
  const BARVA_ZBYTEK = barvaZMotivu('--bd-neutral-300', '#cbd5e1');
  // Šedé sloupce mají tenký tmavší obrys: samotná výplň má proti kartě 1,5–2,6 : 1, obrys přes 4,5 : 1 (v obou motivech), takže
  // hranice sloupce je vidět i na slunci. Zvýrazněný (modrý) sloupec obrys nepotřebuje.
  const OBRYS_SEDE = barvy.INK_TLUMENA;
  const PODKLAD = barvaZMotivu('--bg-white', '#ffffff');
  const barvaRadku = (d: { vybran: boolean; druh: string }) => (d.vybran ? BARVA_VYBRANI : d.druh === 'odberatel' ? BARVA_ODBERATEL : BARVA_ZBYTEK);
  const vyska = data.length * VYSKA_RADKU + 12;

  const mesicniData = useMemo(() => mesice.mesice.map((m) => ({
    popis: m.popis, klic: m.klic, pct: m.podil === null ? null : pct(m.podil), vybraniL: m.vybraniL, celekL: m.celekL, bezi: m.klic === dnes.slice(0, 7), maData: m.podil !== null,
  })), [mesice, dnes]);
  const prumerPct = mesice.podilObdobi === null ? null : pct(mesice.podilObdobi);
  const klicePopisku = useMemo(() => {
    const hodnoty = mesicniData.map((m) => m.pct ?? 0);
    // Odstup středů sloupců = místo pro sloupce (plátno bez okraje a osy Y) děleno počtem měsíců. Dokud plátno nemá šířku
    // (první vykreslení, testy bez rozměrů), neznámý odstup nic nevynechává.
    const mistoSloupcu = sirkaMesicu === null ? 0 : sirkaMesicu - OKRAJ_MESICE_VPRAVO - SIRKA_OSY_MESICE;
    const odstup = mistoSloupcu > 0 && mesicniData.length > 0 ? mistoSloupcu / mesicniData.length : null;
    const indexy = indexyPopiskuBezPrekryvu(
      hodnoty, mesicniData.map((m) => m.maData), mesicniData.findIndex((m) => m.bezi),
      (i) => textMesice(mesicniData[i]?.pct), odstup, PISMO_POPISKU_MESICE,
    );
    return new Set([...indexy].map((i) => mesicniData[i]?.klic).filter((k): k is string => !!k));
  }, [mesicniData, sirkaMesicu]);
  // Podíl vybraných nemůže přesáhnout 100 % — osa se za sto neprotahuje.
  const osa = useMemo(() => osaProcent(Math.max(0, ...mesicniData.map((m) => m.pct ?? 0), prumerPct ?? 0) * 1.1), [mesicniData, prumerPct]);

  if (zebricek.radky.length === 0) return null;
  const maNeprirazena = zebricek.radky.some((r) => r.druh === 'neprirazeno');
  const nekdoVybranMaOdber = data.some((d) => d.vybran);

  return (
    <div className="space-y-4" data-testid="grafy-podilu">
      <section className="card p-3.5 sm:p-5" data-testid="graf-zebricek">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Nadpis
            text="Kdo kolik odebírá"
            popis={`Celkem ${formatLitru(zebricek.celekL)}${maNeprirazena ? ' (i s nepřiřazenými jmény)' : ''} · ${odberatelu(zebricek.pocetOdberatelu)}. Podíl z odběru všech odběratelů, sudy i lahve dohromady — nezávisle na přepínači „Podíl z“ výše.`}
          />
          <Prepinac
            volby={[['podil', 'Podíl'], ['sudyLahve', 'Sudy × lahve']] as const}
            vybrano={pohled}
            onZmena={(p) => { setPohled(p); ulozJson(LS_GRAF, p); }}
          />
        </div>

        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-udaj font-bold text-neutral-600" data-testid="graf-legenda">
          {pohled === 'podil' ? (
            <>
              {nekdoVybranMaOdber && <Barva barva={BARVA_VYBRANI} text="Vybraní" />}
              {data.some((d) => d.druh === 'odberatel' && !d.vybran) && <Barva barva={BARVA_ODBERATEL} text="Další odběratelé" okraj />}
              {data.some((d) => d.druh !== 'odberatel') && <Barva barva={BARVA_ZBYTEK} text="Ostatní (součet) a nepřiřazená jména" okraj />}
            </>
          ) : (
            <>
              <Barva barva={barvy.RADA[0]} text="Sudy" />
              <Barva barva={barvy.RADA[1]} text="Lahve" />
            </>
          )}
        </ul>

        <div style={{ height: vyska }} className="-ml-1" data-testid="graf-zebricek-platno">
          <ResponsiveContainer width="100%" height="100%">
            {pohled === 'podil' ? (
              <BarChart data={data} layout="vertical" margin={{ top: 2, right: 54, bottom: 2, left: 0 }} barCategoryGap="20%" title="Podíl odběratelů na celkovém odběru" desc="Délka sloupce je podíl odběratele. Všechna čísla jsou v tabulce Čísla ke grafu pod grafem.">
                <XAxis type="number" hide domain={[0, (max: number) => Math.max(5, max)]} />
                <YAxis type="category" dataKey="klic" width={SIRKA_JMEN} interval={0} axisLine={false} tickLine={false} tickSize={0} tick={popisekJmena(nazvy, barvy.INK_TLUMENA, INK)} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  separator=": "
                  cursor={{ fill: 'transparent' }}
                  labelFormatter={(k: unknown) => nazvy.get(String(k))?.nazev ?? String(k)}
                  formatter={(v: unknown, _n: unknown, polozka: any) => [`${formatPodilu(Number(v) / 100)} · ${formatLitru(Number(polozka?.payload?.litry ?? 0))}`, 'Podíl z odběru']}
                />
                <Bar dataKey="pct" maxBarSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  {data.map((d) => <Cell key={d.klic} fill={barvaRadku(d)} stroke={d.vybran ? undefined : OBRYS_SEDE} strokeWidth={d.vybran ? 0 : 1} />)}
                  <LabelList dataKey="pct" position="right" formatter={(v: unknown) => bezZalomeni(formatPodilu(Number(v) / 100))} style={{ fontSize: 11, fontWeight: 800, fill: INK }} />
                </Bar>
              </BarChart>
            ) : (
              <BarChart data={data} layout="vertical" margin={{ top: 2, right: SIRKA_POPISKU_LAHVE, bottom: 2, left: 0 }} barCategoryGap="20%" title="Podíl sudů a lahví u odběratelů" desc="Každý sloupec je odběr jednoho odběratele rozdělený na sudy a lahve. Všechna čísla jsou v tabulce Čísla ke grafu pod grafem.">
                <XAxis type="number" hide domain={[0, 100]} />
                <YAxis type="category" dataKey="klic" width={SIRKA_JMEN} interval={0} axisLine={false} tickLine={false} tickSize={0} tick={popisekJmena(nazvy, barvy.INK_TLUMENA, INK)} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  separator=": "
                  itemSorter={(polozka: any) => (polozka?.name === 'Sudy' ? 0 : 1)}
                  cursor={{ fill: 'transparent' }}
                  labelFormatter={(k: unknown) => nazvy.get(String(k))?.nazev ?? String(k)}
                  formatter={(v: unknown, n: unknown) => [formatPodilu(Number(v) / 100), String(n)]}
                />
                <Bar dataKey="sudyPct" name="Sudy" stackId="sl" fill={barvy.RADA[0]} stroke={PODKLAD} strokeWidth={2} maxBarSize={18} isAnimationActive={false}>
                  <LabelList valueAccessor={(e: any) => popisekSudyLahve(e?.payload, 'sudy')} position="right" style={{ fontSize: 11, fontWeight: 800, fill: INK }} />
                </Bar>
                <Bar dataKey="lahvePct" name="Lahve" stackId="sl" fill={barvy.RADA[1]} stroke={PODKLAD} strokeWidth={2} maxBarSize={18} isAnimationActive={false}>
                  <LabelList valueAccessor={(e: any) => popisekSudyLahve(e?.payload, 'lahve')} position="right" style={{ fontSize: 11, fontWeight: 800, fill: INK }} />
                </Bar>
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
        <p className="text-udaj font-semibold text-neutral-500 mt-1">
          {pohled === 'podil'
            ? 'Délka sloupce je podíl odběratele z celkového odběru. Kdo je zvýrazněný, je vybraný nahoře.'
            : 'Každý sloupec je odběr toho odběratele (100 %), rozdělený na sudy a lahve.'}
        </p>
        <TabulkaZebricku radky={zebricek.radky} celekL={zebricek.celekL} />
      </section>

      {nekdoVybranMaOdber && mesice.podilObdobi !== null && mesice.podilObdobi > 0 && (
        <section className="card p-3.5 sm:p-5" data-testid="graf-mesice">
          <Nadpis
            text="Podíl vybraných po měsících"
            popis={`Kolik % z odběru všech odběratelů v měsíci šlo vybraným. Čárkovaně průměr za období: ${formatPodilu(mesice.podilObdobi)}.`}
          />
          <div className="h-[200px] sm:h-[240px] -ml-3">
            <ResponsiveContainer width="100%" height="100%" onResize={(sirka) => setSirkaMesicu(Math.round(sirka))}>
              <BarChart data={mesicniData} margin={{ top: 16, right: OKRAJ_MESICE_VPRAVO, bottom: 0, left: 0 }} barCategoryGap="22%" title="Podíl vybraných odběratelů po měsících" desc="Podíl vybraných z odběru všech odběratelů v každém měsíci. Čísla jsou v tabulce Čísla po měsících pod grafem.">
                <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
                <XAxis dataKey="popis" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={SIRKA_OSY_MESICE} domain={[0, osa.horni]} ticks={osa.ticks} tickFormatter={(v: number) => bezZalomeni(`${v} %`)} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  separator=": "
                  formatter={(v: unknown, _n: unknown, polozka: any) => [
                    v === null || v === undefined ? 'bez odběru' : `${formatPodilu(Number(v) / 100)} · ${formatLitru(Number(polozka?.payload?.vybraniL ?? 0))} z ${formatLitru(Number(polozka?.payload?.celekL ?? 0))}`,
                    'Podíl vybraných',
                  ]}
                />
                {prumerPct !== null && <ReferenceLine y={prumerPct} stroke={INK} strokeWidth={1.5} strokeDasharray="6 4" />}
                <Bar dataKey="pct" name="Podíl vybraných" fill={BARVA_VYBRANI} radius={[4, 4, 0, 0]} maxBarSize={MAX_SLOUPEC} isAnimationActive={false}>
                  {mesicniData.map((m) => <Cell key={m.klic} fillOpacity={m.bezi ? 0.45 : 1} stroke={m.bezi ? BARVA_VYBRANI : undefined} strokeWidth={m.bezi ? 1.5 : 0} strokeDasharray={m.bezi ? '4 3' : undefined} />)}
                  <LabelList valueAccessor={textPopisku(klicePopisku)} content={popisekMesice(INK, PODKLAD)} />
                </Bar>
                <Legend wrapperStyle={{ display: 'none' }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-udaj font-semibold text-neutral-500 mt-1">Světlejší sloupec s čárkovaným obrysem je měsíc, který ještě běží. Měsíc, ve kterém nikdo nic neodebral, sloupec nemá. Číslo každého měsíce ukáže klepnutí na sloupec nebo tabulka níže.
            {grafLetosLoniZVystavu && ' Základ je odběr všech odběratelů, ne výstav — proto se čísla liší od grafu „Letos a loni“ výš, který počítá z výstavu.'}
          </p>
          <details className="mt-2 rounded-xl border border-neutral-200" data-testid="graf-mesice-tabulka">
            <summary className={SHRNUTI_TABULKY}>Čísla po měsících</summary>
            <div className="px-3 pb-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                    <th scope="col" className="text-left py-2">Měsíc</th>
                    <th scope="col" className="text-right py-2 pl-2">Vybraní</th>
                    <th scope="col" className="text-right py-2 pl-2">Všichni</th>
                    <th scope="col" className="text-right py-2 pl-2">Podíl</th>
                  </tr>
                </thead>
                <tbody>
                  {mesice.mesice.map((m) => (
                    <tr key={m.klic} className="border-b border-neutral-100 last:border-0" data-testid={`graf-mesic-${m.klic}`}>
                      <th scope="row" className="text-left py-2 pr-1 font-bold text-neutral-900">{m.popis}</th>
                      <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 font-black text-neutral-900">{formatLitru(m.vybraniL)}</td>
                      <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 font-bold text-neutral-700">{formatLitru(m.celekL)}</td>
                      <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 font-black text-neutral-900">{formatPodilu(m.podil)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
