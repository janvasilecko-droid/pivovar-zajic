// 📈 Grafy podílu odběratelů: kdo má kolik % z celkového odběru, sudy × lahve, podíl vybraných po měsících.
// ---------------------------------------------------------------------------
// Majitel 14. 12. 2026 po nasazení Podílu z celku: „udělej u odběratelů i grafy, ve kterých bude znázorněno, jaký
// odběratel má kolik % odběru celkem, atd." Data počítá lib/podilGrafy.ts (co se do odběru počítá, je v
// lib/podilOdberatele.ts radkyOdberu). Vzhled drží zavedená pravidla grafů Statistiky: barvy podle motivu (barvyGrafu),
// u každého grafu vedle barvy text (popisky, legenda, tabulka pod grafem), tenké sloupce, žádné dvě osy.
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MAX_SLOUPEC, Nadpis, Prepinac, barvaZMotivu, barvyGrafu, indexyPopisku } from './StatistikaVystav';
import { formatLitru, formatPodilu } from '../lib/podilOdberatele';
import { podilVybranychPoMesicich, zebricekOdberatelu, type RadekZebricku, type VstupGrafu } from '../lib/podilGrafy';
import { nactiJson, ulozJson } from '../lib/uloziste';

const LS_GRAF = 'statistika_podil_graf';

/** Šířka sloupce se jmény odběratelů vlevo (na telefonu 360 px zbude pro sloupce zhruba 200 px). */
const SIRKA_JMEN = 118;
const VYSKA_RADKU = 28;

type Pohled = 'podil' | 'sudyLahve';

const kratce = (s: string, max = 18) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
/** Text do SVG popisku: pevná mezera, ať se „47 %“ nezalomí na dva řádky. */
const bezZalomeni = (t: string) => t.replace(/ /g, String.fromCharCode(160));
const pct = (podil: number) => Math.round(podil * 1000) / 10;

/** Jméno odběratele u osy: zkrácené, celé je v bublině a v tabulce pod grafem; vybraní tučně. */
function popisekJmena(nazvy: Map<string, { nazev: string; vybran: boolean }>, ink: string, inkVybrany: string) {
  return function Popisek(props: any) {
    const { x, y, payload } = props;
    const r = nazvy.get(String(payload?.value));
    if (!r) return null;
    return (
      <text x={Number(x) - 4} y={Number(y)} dy={4} textAnchor="end" fontSize={11} fontWeight={r.vybran ? 900 : 700} fill={r.vybran ? inkVybrany : ink}>
        {kratce(r.nazev)}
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
    if (!radek || !klice.has(String(radek.klic)) || !(Number(radek.pct) > 0)) return undefined;
    return bezZalomeni(formatPodilu(Number(radek.pct) / 100));
  };
}

function popisekMesice(ink: string) {
  return function Popisek(props: any) {
    const { x, y, width, value } = props;
    if (typeof value !== 'string' || value === '') return null;
    return (
      <text x={Number(x) + Number(width) / 2} y={Number(y) - 5} textAnchor="middle" fontSize={10} fontWeight={800} fill={ink}>
        {value}
      </text>
    );
  };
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

/** Čísla ke grafu žebříčku — totéž co sloupce, k přečtení bez míření prstem. */
function TabulkaZebricku({ radky, celekL }: { radky: RadekZebricku[]; celekL: number }) {
  return (
    <details className="mt-2 rounded-xl border border-neutral-200" data-testid="graf-zebricek-tabulka">
      <summary className="cursor-pointer select-none px-3 py-3 text-xs font-black text-neutral-700">Čísla ke grafu</summary>
      <div className="px-3 pb-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
              <th scope="col" className="text-left py-2">Odběratel</th>
              <th scope="col" className="text-right py-2 pl-2">Odběr</th>
              <th scope="col" className="text-right py-2 pl-2">Podíl</th>
              <th scope="col" className="text-right py-2 pl-2">Sudy</th>
              <th scope="col" className="text-right py-2 pl-2">Lahve</th>
            </tr>
          </thead>
          <tbody>
            {radky.map((r) => (
              <tr key={r.klic} className="border-b border-neutral-100 last:border-0" data-testid={`graf-zebricek-radek-${r.klic}`}>
                <th scope="row" className={`text-left py-2 pr-1 ${r.vybran ? 'font-black text-neutral-900' : 'font-bold text-neutral-700'}`}>{r.nazev}{r.vybran ? ' ●' : ''}</th>
                <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 font-black text-neutral-900">{formatLitru(r.litry)}</td>
                <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 font-bold text-neutral-700">{formatPodilu(r.podil)}</td>
                <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 text-neutral-600">{formatPodilu(r.litry > 0 ? r.sudyL / r.litry : null)}</td>
                <td className="text-right tabular-nums whitespace-nowrap py-2 pl-2 text-neutral-600">{formatPodilu(r.litry > 0 ? r.lahveL / r.litry : null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="py-2 text-udaj font-semibold text-neutral-500">Celkem {formatLitru(celekL)}. Sudy a lahve jsou podíl z odběru toho odběratele.</p>
      </div>
    </details>
  );
}

export default function GrafyPodilu({ vstup, dnes }: {
  vstup: VstupGrafu;
  /** Dnešek podle pivovaru — běžící měsíc se v grafu po měsících kreslí světleji. */
  dnes: string;
}) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-900', '#0f172a');
  const [pohled, setPohled] = useState<Pohled>(() => (nactiJson<string>(LS_GRAF, 'podil') === 'sudyLahve' ? 'sudyLahve' : 'podil'));

  const zebricek = useMemo(() => zebricekOdberatelu(vstup), [vstup]);
  const mesice = useMemo(() => podilVybranychPoMesicich(vstup), [vstup]);
  const vybrani = vstup.vybrani;

  const nazvy = useMemo(() => new Map(zebricek.radky.map((r) => [r.klic, { nazev: r.nazev, vybran: r.vybran }])), [zebricek]);
  const data = useMemo(() => zebricek.radky.map((r) => {
    const sudy = r.litry > 0 ? (r.sudyL / r.litry) * 100 : 0;
    return { klic: r.klic, nazev: r.nazev, druh: r.druh, vybran: r.vybran, litry: r.litry, podil: r.podil, pct: pct(r.podil), sudyPct: Math.round(sudy * 10) / 10, lahvePct: r.litry > 0 ? Math.round((100 - sudy) * 10) / 10 : 0 };
  }), [zebricek]);

  const BARVA_VYBRANI = barvy.RADA[0];
  const BARVA_ODBERATEL = barvy.BARVA_LONI;
  const BARVA_ZBYTEK = barvaZMotivu('--bd-neutral-300', '#cbd5e1');
  const barvaRadku = (d: { vybran: boolean; druh: string }) => (d.vybran ? BARVA_VYBRANI : d.druh === 'odberatel' ? BARVA_ODBERATEL : BARVA_ZBYTEK);
  const vyska = data.length * VYSKA_RADKU + 12;

  const mesicniData = useMemo(() => mesice.mesice.map((m) => ({
    popis: m.popis, klic: m.klic, pct: m.podil === null ? null : pct(m.podil), vybraniL: m.vybraniL, celekL: m.celekL, bezi: m.klic === dnes.slice(0, 7), maData: m.podil !== null,
  })), [mesice, dnes]);
  const prumerPct = mesice.podilObdobi === null ? null : pct(mesice.podilObdobi);
  const klicePopisku = useMemo(() => {
    const hodnoty = mesicniData.map((m) => m.pct ?? 0);
    const indexy = indexyPopisku(hodnoty, mesicniData.map((m) => m.maData), mesicniData.findIndex((m) => m.bezi));
    return new Set([...indexy].map((i) => mesicniData[i]?.klic).filter((k): k is string => !!k));
  }, [mesicniData]);
  // Podíl vybraných nemůže přesáhnout 100 % — osa se za sto neprotahuje.
  const osa = useMemo(() => osaProcent(Math.max(0, ...mesicniData.map((m) => m.pct ?? 0), prumerPct ?? 0) * 1.1), [mesicniData, prumerPct]);

  if (zebricek.radky.length === 0) return null;

  return (
    <div className="space-y-4" data-testid="grafy-podilu">
      <section className="card p-3.5 sm:p-5" data-testid="graf-zebricek">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Nadpis
            text="Kdo kolik odebírá"
            popis={`Celkem ${formatLitru(zebricek.celekL)} · ${zebricek.pocetOdberatelu} odběratelů. Odběr všech objednávek za zvolené období, sudy i lahve dohromady.`}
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
              {vybrani.length > 0 && <Barva barva={BARVA_VYBRANI} text="Vybraní" />}
              <Barva barva={BARVA_ODBERATEL} text="Ostatní odběratelé" />
              {data.some((d) => d.druh !== 'odberatel') && <Barva barva={BARVA_ZBYTEK} text="Zbytek a nepřiřazená jména" okraj />}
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
              <BarChart data={data} layout="vertical" margin={{ top: 2, right: 54, bottom: 2, left: 0 }} barCategoryGap="20%">
                <XAxis type="number" hide domain={[0, (max: number) => Math.max(5, max)]} />
                <YAxis type="category" dataKey="klic" width={SIRKA_JMEN} interval={0} axisLine={false} tickLine={false} tick={popisekJmena(nazvy, barvy.INK_TLUMENA, INK)} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  cursor={{ fill: 'transparent' }}
                  labelFormatter={(k: unknown) => nazvy.get(String(k))?.nazev ?? String(k)}
                  formatter={(v: unknown, _n: unknown, polozka: any) => [`${formatPodilu(Number(v) / 100)} · ${formatLitru(Number(polozka?.payload?.litry ?? 0))}`, 'Podíl z odběru']}
                />
                <Bar dataKey="pct" maxBarSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  {data.map((d) => <Cell key={d.klic} fill={barvaRadku(d)} />)}
                  <LabelList dataKey="pct" position="right" formatter={(v: unknown) => bezZalomeni(formatPodilu(Number(v) / 100))} style={{ fontSize: 11, fontWeight: 800, fill: INK }} />
                </Bar>
              </BarChart>
            ) : (
              <BarChart data={data} layout="vertical" margin={{ top: 2, right: 66, bottom: 2, left: 0 }} barCategoryGap="20%">
                <XAxis type="number" hide domain={[0, 100]} />
                <YAxis type="category" dataKey="klic" width={SIRKA_JMEN} interval={0} axisLine={false} tickLine={false} tick={popisekJmena(nazvy, barvy.INK_TLUMENA, INK)} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  cursor={{ fill: 'transparent' }}
                  labelFormatter={(k: unknown) => nazvy.get(String(k))?.nazev ?? String(k)}
                  formatter={(v: unknown, n: unknown) => [formatPodilu(Number(v) / 100), String(n)]}
                />
                <Bar dataKey="sudyPct" name="Sudy" stackId="sl" fill={barvy.RADA[0]} stroke={barvaZMotivu('--bg-white', '#ffffff')} strokeWidth={2} maxBarSize={18} isAnimationActive={false} />
                <Bar dataKey="lahvePct" name="Lahve" stackId="sl" fill={barvy.RADA[1]} stroke={barvaZMotivu('--bg-white', '#ffffff')} strokeWidth={2} maxBarSize={18} isAnimationActive={false}>
                  <LabelList
                    dataKey="lahvePct"
                    position="right"
                    formatter={(v: unknown) => bezZalomeni(Number(v) <= 0 ? 'jen sudy' : Number(v) >= 100 ? 'jen lahve' : `${formatPodilu(Number(v) / 100)} lahve`)}
                    style={{ fontSize: 11, fontWeight: 800, fill: INK }}
                  />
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

      {vybrani.length > 0 && mesice.podilObdobi !== null && (
        <section className="card p-3.5 sm:p-5" data-testid="graf-mesice">
          <Nadpis
            text="Podíl vybraných po měsících"
            popis={`Kolik % z odběru všech odběratelů v měsíci šlo vybraným. Čárkovaně průměr za období: ${formatPodilu(mesice.podilObdobi)}.`}
          />
          <div className="h-[200px] sm:h-[240px] -ml-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mesicniData} margin={{ top: 16, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
                <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
                <XAxis dataKey="popis" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={50} domain={[0, osa.horni]} ticks={osa.ticks} tickFormatter={(v: number) => bezZalomeni(`${v} %`)} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  formatter={(v: unknown, _n: unknown, polozka: any) => [
                    v === null || v === undefined ? 'bez odběru' : `${formatPodilu(Number(v) / 100)} · ${formatLitru(Number(polozka?.payload?.vybraniL ?? 0))} z ${formatLitru(Number(polozka?.payload?.celekL ?? 0))}`,
                    'Podíl vybraných',
                  ]}
                />
                {prumerPct !== null && <ReferenceLine y={prumerPct} stroke={INK} strokeWidth={1.5} strokeDasharray="6 4" />}
                <Bar dataKey="pct" name="Podíl vybraných" fill={BARVA_VYBRANI} radius={[4, 4, 0, 0]} maxBarSize={MAX_SLOUPEC} isAnimationActive={false}>
                  {mesicniData.map((m) => <Cell key={m.klic} fillOpacity={m.bezi ? 0.45 : 1} />)}
                  <LabelList valueAccessor={textPopisku(klicePopisku)} content={popisekMesice(INK)} />
                </Bar>
                <Legend wrapperStyle={{ display: 'none' }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-udaj font-semibold text-neutral-500 mt-1">Světlejší sloupec je měsíc, který ještě běží. Měsíc, ve kterém nikdo nic neodebral, sloupec nemá.</p>
          <details className="mt-2 rounded-xl border border-neutral-200" data-testid="graf-mesice-tabulka">
            <summary className="cursor-pointer select-none px-3 py-3 text-xs font-black text-neutral-700">Čísla po měsících</summary>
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
