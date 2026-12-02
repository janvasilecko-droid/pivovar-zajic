// 📈 Statistika → Po pivech: vývoj jednotlivých piv v čase a piv mezi sebou.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „po pivech, taky mi tam dej grafy, ať můžu sledovat
// vývoj jednotlivých piv celý rok, týdny atd. i mezi sebou".
//
// Čára = jedno pivo, hektolitry po měsících (12) nebo týdnech (12). Sudy
// a lahve zvlášť (lahve se plní ze sudů — sečíst je by počítalo pivo dvakrát).
// Najednou nejvýš čtyři piva — víc čar se na telefonu slije. U jednoho piva
// je i čára trendu; pod grafem tabulka „roste / klesá" pro všechna piva.
// Výpočet lib/vyvojPiv.ts, trend lib/trendRady.ts (stejný jako ve Výstavu).
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { Nadpis, Prepinac, TrendVeta, barvaZMotivu, barvyGrafu } from './StatistikaVystav';
import { barvyPiv, vyvojPiv, type PohledVyvoje } from '../lib/vyvojPiv';
import { OKNO_TRENDU_MESICE, SLOVA_MESICE, SLOVA_TYDNY, popisTrendu, radaProTrend, trendRady } from '../lib/trendRady';
import type { Obal, Pivo, VyrobniRadek } from '../lib/statistika';

type Props = {
  sudy: VyrobniRadek[];
  lahve: VyrobniRadek[];
  obaly: Obal[];
  /** Piva v pořadí katalogu — podle něj patří pivu barva. */
  piva: Pivo[];
  dnes: string;
};

export const MAX_PIV_V_GRAFU = 4;
const hlText = (v: number) => v.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });

export default function VyvojPiv({ sudy, lahve, obaly, piva, dnes }: Props) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-900', '#0f172a');
  const [pohled, setPohled] = useState<PohledVyvoje>('mesice');
  const [co, setCo] = useState<'sudy' | 'lahve'>('sudy');
  const [vybrana, setVybrana] = useState<string[] | null>(null);

  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const radky = co === 'sudy' ? sudy : lahve;
  const vyvoj = useMemo(() => vyvojPiv(radky, mapaObalu, dnes, pohled), [radky, mapaObalu, dnes, pohled]);
  // Piva s daty za rok — z nich se berou barvy i nabídka, ať přepnutí Měsíce /
  // Týdny piva nepřebarví.
  const zaRok = useMemo(() => vyvojPiv(radky, mapaObalu, dnes, 'mesice'), [radky, mapaObalu, dnes]);
  const sDaty = useMemo(() => new Set(zaRok.celkem.map((c) => c.id)), [zaRok]);
  const nabidka = piva.filter((p) => sDaty.has(p.id));
  // Výchozí: tři piva s největším objemem za rok.
  const zvolena = (vybrana ?? zaRok.celkem.slice(0, 3).map((c) => c.id)).filter((id) => sDaty.has(id));
  const poradi = piva.map((p) => p.id);
  const sloty = barvyPiv(poradi, sDaty, zvolena, barvy.RADA.length);
  const barvaPiva = (id: string) => barvy.RADA[sloty.get(id) ?? 0];
  const nazev = (id: string) => piva.find((p) => p.id === id)?.name ?? id;

  const prepni = (id: string) => {
    const ted = zvolena.includes(id) ? zvolena.filter((x) => x !== id) : [...zvolena, id];
    setVybrana(ted);
  };

  const bezi = vyvoj.obdobi.findIndex((o) => o.bezi);
  const maData = vyvoj.obdobi.map((o) => o.maData);
  const slova = pohled === 'mesice' ? SLOVA_MESICE : SLOVA_TYDNY;
  const trendPiva = (id: string) => {
    const rada = vyvoj.rady.get(id);
    if (!rada) return null;
    // Období bez dat (před prvním zápisem piva) se do trendu nepočítá — není to nula.
    return trendRady(radaProTrend(rada.map((l) => (l ?? 0) / 100), rada.map((l, i) => l !== null && maData[i]), bezi, pohled === 'mesice' ? OKNO_TRENDU_MESICE : undefined));
  };
  const jedine = zvolena.length === 1 ? zvolena[0] : null;
  const trendJedineho = jedine ? trendPiva(jedine) : null;

  const data = vyvoj.obdobi.map((o, i) => {
    const bod: Record<string, string | number | null> = { popis: o.popis };
    for (const id of zvolena) {
      const l = vyvoj.rady.get(id)?.[i];
      bod[id] = o.maData && l !== null && l !== undefined ? l / 100 : null;
    }
    if (trendJedineho) bod.trend = trendJedineho.primka[i];
    return bod;
  });

  // Tabulka všech piv: objem za okno a směr trendu.
  const srovnani = nabidka
    .map((p) => ({ id: p.id, nazev: p.name, litry: vyvoj.celkem.find((c) => c.id === p.id)?.litry ?? 0, trend: trendPiva(p.id) }))
    .sort((a, b) => b.litry - a.litry);

  if (nabidka.length === 0) {
    return (
      <section className="card p-3.5 sm:p-5" data-testid="vyvoj-piv">
        <Nadpis text="Vývoj piv" />
        <p className="text-sm font-semibold text-neutral-500">Za poslední rok tu nejsou žádné zápisy {co === 'sudy' ? 'stáčení KEG' : 'stáčení lahví'}.</p>
        <div className="mt-2"><Prepinac volby={[['sudy', 'Sudy'], ['lahve', 'Lahve']] as const} vybrano={co} onZmena={(c) => { setCo(c); setVybrana(null); }} /></div>
      </section>
    );
  }

  return (
    <section className="card p-3.5 sm:p-5" data-testid="vyvoj-piv">
      <Nadpis
        text="Vývoj piv"
        popis={`Hektolitry ${co === 'sudy' ? 'stočené do sudů' : 'stočené do lahví a PET'} po ${pohled === 'mesice' ? 'měsících (posledních 12)' : 'týdnech (posledních 12)'} — vyber až ${MAX_PIV_V_GRAFU} piva a porovnej je.`}
      />
      <div className="flex flex-wrap gap-2">
        <Prepinac volby={[['mesice', 'Měsíce'], ['tydny', 'Týdny']] as const} vybrano={pohled} onZmena={setPohled} />
        <Prepinac volby={[['sudy', 'Sudy'], ['lahve', 'Lahve']] as const} vybrano={co} onZmena={(c) => { setCo(c); setVybrana(null); }} />
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Piva v grafu" data-testid="vyvoj-piv-volba">
        {nabidka.map((p) => {
          const zap = zvolena.includes(p.id);
          const plno = !zap && zvolena.length >= MAX_PIV_V_GRAFU;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => prepni(p.id)}
              aria-pressed={zap}
              disabled={plno}
              title={plno ? `Najednou nejvýš ${MAX_PIV_V_GRAFU} piva — nejdřív jedno odeber` : undefined}
              className={`${zap ? 'btn-primary' : 'btn-ghost'} !rounded-xl !py-2 !px-3 text-xs font-black`}
            >
              {zap && <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaPiva(p.id) }} aria-hidden="true" />}
              {p.name}
            </button>
          );
        })}
      </div>

      {zvolena.length === 0 ? (
        <p className="mt-3 text-sm font-semibold text-neutral-500">Vyber aspoň jedno pivo.</p>
      ) : (
        <>
          {jedine && <div className="mt-3"><TrendVeta trend={trendJedineho} slova={slova} /></div>}
          <div className="h-[220px] sm:h-[260px] -ml-3 mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
                <XAxis dataKey="popis" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip
                  {...barvy.stylTooltipu}
                  formatter={(v: unknown, n: unknown) => [v === null || v === undefined ? 'bez dat' : `${hlText(Number(v))} hl`, n === 'trend' ? 'Trend' : nazev(String(n))]}
                  labelFormatter={(l: unknown) => (pohled === 'mesice' ? String(l) : `Týden od ${l}`)}
                />
                {zvolena.map((id) => (
                  <Line
                    key={id}
                    type="monotone"
                    dataKey={id}
                    name={id}
                    stroke={barvaPiva(id)}
                    strokeWidth={2}
                    dot={{ r: 4, strokeWidth: 0, fill: barvaPiva(id) }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
                {trendJedineho && (
                  <Line type="linear" dataKey="trend" name="trend" stroke={INK} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-udaj font-semibold text-neutral-500 mt-1">
            Barva u piva v tlačítku je jeho čára. Poslední bod je {pohled === 'mesice' ? 'měsíc' : 'týden'}, který ještě běží — do trendu se nepočítá.
            {trendJedineho ? ' Čárkovaná čára je trend.' : ''}
          </p>
        </>
      )}

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm" data-testid="vyvoj-piv-srovnani">
          <caption className="text-left text-xs font-black uppercase tracking-wider text-neutral-500 pb-1">
            Všechna piva — {pohled === 'mesice' ? 'posledních 12 měsíců' : 'posledních 12 týdnů'}
          </caption>
          <thead>
            <tr className="border-b border-neutral-200 text-udaj font-black uppercase tracking-wider text-neutral-500">
              <th scope="col" className="text-left py-1.5">Pivo</th>
              <th scope="col" className="text-right py-1.5">hl</th>
              <th scope="col" className="text-right py-1.5">Trend</th>
            </tr>
          </thead>
          <tbody>
            {srovnani.map((r) => {
              const smer = r.trend?.smer;
              const Ikona = smer === 'roste' ? TrendingUp : smer === 'klesa' ? TrendingDown : Minus;
              const barva = smer === 'roste' ? 'text-emerald-700' : smer === 'klesa' ? 'text-rose-700' : 'text-neutral-600';
              return (
                <tr key={r.id} className="border-b border-neutral-100 last:border-0" data-smer={smer ?? 'neurcen'}>
                  <th scope="row" className="py-1.5 text-left font-bold text-neutral-900">{r.nazev}</th>
                  <td className="py-1.5 text-right tabular-nums font-black text-neutral-900">{hlText(r.litry / 100)}</td>
                  <td className={`py-1.5 text-right text-xs font-black ${barva}`}>
                    <span className="inline-flex items-center gap-1">
                      <Ikona className="w-4 h-4" aria-hidden="true" />
                      {r.trend ? popisTrendu(r.trend, slova).slovo : 'málo dat'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
