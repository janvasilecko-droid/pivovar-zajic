// 📅 Porovnání let — graf po měsících (čára = jeden rok) a tabulka po letech.
// ---------------------------------------------------------------------------
// Majitel 3. 12. 2026: „U všeho udělej, ať si můžu porovnávat s loňskými
// roky." Jedna komponenta pro všechny záložky Statistiky (Výstav, Po pivech,
// Odběratelé, Prodejna) — ať porovnání vypadá a počítá všude stejně.
// Výpočet lib/porovnaniLet.ts: měsíce bez dat jsou mezera (ne nula), letošek
// se srovnává se stejným obdobím loni, rok bez celého ledna se v % nesrovnává.
//
// Barva patří roku podle toho, jak je daleko od letoška: letos = první barva
// ověřené řady (jako sloupce „letos" ve Výstavu), loni druhá, předloni třetí…
// Sousední barvy řady jsou ověřené i pro barvoslepé (lib/barvyGrafu.ts) a vedle
// barvy je vždy i text (legenda, tabulka).
import { useMemo, useState, type ReactNode } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MESICE_ZKR, Nadpis, Trend, barvaZMotivu, barvyGrafu } from './StatistikaVystav';
import { popisDatumu, popisDneVRoce, porovnaniLet, type SouctyPoDnech } from '../lib/porovnaniLet';

/** Najednou nejvýš čtyři roky — víc čar se na telefonu slije. */
export const MAX_LET_V_GRAFU = 4;

type Props = {
  nadpis: string;
  popis?: string;
  poDnech: SouctyPoDnech;
  /** Odkdy zdroj vůbec má zápisy (celý zdroj, ne jen vybrané pivo / odběratel). */
  pokrytiOd: string | null;
  dnes: string;
  /** Hodnoty jsou litry (ukáže hl), nebo kusy. */
  jednotka?: 'hl' | 'ks';
  /** Sloupec navíc v tabulce (např. počet objednávek za rok). */
  navic?: { nazev: string; hodnota: (rok: number) => string };
  /** Přepínače nad grafem (Sudy / Lahve…). */
  children?: ReactNode;
  /** Věta pod tabulkou — odkud data jsou. */
  poznamka?: ReactNode;
  testId?: string;
};

const cislo = (v: number, jednotka: 'hl' | 'ks') => {
  const x = jednotka === 'hl' ? v / 100 : v;
  return x.toLocaleString('cs-CZ', { maximumFractionDigits: jednotka === 'hl' && Math.abs(x) < 100 ? 1 : 0 });
};

export default function PorovnaniLet({ nadpis, popis, poDnech, pokrytiOd, dnes, jednotka = 'hl', navic, children, poznamka, testId }: Props) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-700', '#334155');
  const letos = Number(dnes.slice(0, 4));
  const roky = useMemo(() => porovnaniLet(poDnech, pokrytiOd, dnes), [poDnech, pokrytiOd, dnes]);
  const sDaty = roky.map((r) => r.rok);
  // Výchozí: nejnovější tři roky. Vybrané roky, které v datech nejsou (jiné pivo), se přeskočí.
  const [vybrane, setVybrane] = useState<number[] | null>(null);
  const vGrafu = (vybrane ?? sDaty.slice(-3)).filter((r) => sDaty.includes(r)).sort((a, b) => a - b);
  const barvaRoku = (rok: number) => barvy.RADA[Math.min(letos - rok, barvy.RADA.length - 1)] ?? barvy.RADA[0];
  const jedn = jednotka === 'hl' ? 'hl' : 'ks';
  const den = popisDneVRoce(dnes);

  const prepni = (rok: number) => {
    const ted = vGrafu.includes(rok) ? vGrafu.filter((r) => r !== rok) : [...vGrafu, rok];
    setVybrane(ted);
  };

  const data = MESICE_ZKR.map((mesic, i) => {
    const bod: Record<string, string | number | null> = { mesic };
    for (const r of roky) {
      if (!vGrafu.includes(r.rok)) continue;
      const v = r.mesice[i];
      bod[String(r.rok)] = v === null ? null : jednotka === 'hl' ? v / 100 : v;
    }
    return bod;
  });
  const castecny = roky.filter((r) => r.pokrytOd !== null);

  return (
    <section className="card p-3.5 sm:p-5" data-testid={testId}>
      <Nadpis text={nadpis} popis={popis} />
      {children && <div className="mb-3 flex flex-wrap gap-2">{children}</div>}

      {roky.length === 0 ? (
        <p className="text-sm font-semibold text-neutral-500">Zatím tu nejsou žádné zápisy.</p>
      ) : (
        <>
          {roky.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Roky v grafu" data-testid="porovnani-let-roky">
              {[...sDaty].reverse().map((rok) => {
                const zap = vGrafu.includes(rok);
                const plno = !zap && vGrafu.length >= MAX_LET_V_GRAFU;
                return (
                  <button
                    key={rok}
                    type="button"
                    onClick={() => prepni(rok)}
                    aria-pressed={zap}
                    disabled={plno}
                    title={plno ? `Najednou nejvýš ${MAX_LET_V_GRAFU} roky — nejdřív jeden odeber` : undefined}
                    className={`${zap ? 'btn-primary' : 'btn-ghost'} !rounded-xl !py-2 !px-3 text-xs font-black`}
                  >
                    {zap && <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaRoku(rok) }} aria-hidden="true" />}
                    {rok}
                  </button>
                );
              })}
            </div>
          )}

          {vGrafu.length === 0 ? (
            <p className="mt-3 text-sm font-semibold text-neutral-500">Vyber aspoň jeden rok.</p>
          ) : (
            <div className="h-[220px] sm:h-[260px] -ml-3 mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
                  <XAxis dataKey="mesic" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={4} />
                  <YAxis
                    tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={38}
                    tickFormatter={(v: number) => Number(v).toLocaleString('cs-CZ', { maximumFractionDigits: 2 })}
                  />
                  <Tooltip
                    {...barvy.stylTooltipu}
                    separator=": "
                    formatter={(v: unknown, n: unknown) => [v === null || v === undefined ? 'bez dat' : `${Number(v).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} ${jedn}`, String(n)]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} formatter={(text: string) => <span style={{ color: INK }}>{text}</span>} />
                  {vGrafu.map((rok) => (
                    <Line
                      key={rok}
                      type="monotone"
                      dataKey={String(rok)}
                      name={String(rok)}
                      stroke={barvaRoku(rok)}
                      strokeWidth={2}
                      dot={{ r: 4, strokeWidth: 0, fill: barvaRoku(rok) }}
                      activeDot={{ r: 6 }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm" data-testid="porovnani-let-tabulka">
              <thead>
                <tr className="border-b border-neutral-200 text-udaj font-black uppercase tracking-wider text-neutral-500">
                  <th scope="col" className="text-left py-1.5">Rok</th>
                  <th scope="col" className="text-right py-1.5 pl-2">Celkem</th>
                  <th scope="col" className="text-right py-1.5 pl-2">Do {den}</th>
                  <th scope="col" className="text-right py-1.5 pl-2">Proti loňsku</th>
                  {navic && <th scope="col" className="text-right py-1.5 pl-2">{navic.nazev}</th>}
                </tr>
              </thead>
              <tbody>
                {[...roky].reverse().map((r) => (
                  <tr key={r.rok} className="border-b border-neutral-100 last:border-0" data-rok={r.rok}>
                    <th scope="row" className="py-1.5 text-left font-bold text-neutral-900 whitespace-nowrap">
                      {r.rok}
                      {r.rok === letos && <span className="block text-udaj font-semibold text-neutral-500">zatím</span>}
                      {r.pokrytOd && <span className="block text-udaj font-semibold text-neutral-500">od {popisDatumu(r.pokrytOd).replace(/ \d{4}$/, '')}</span>}
                    </th>
                    <td className="py-1.5 pl-2 text-right tabular-nums font-black text-neutral-900 whitespace-nowrap">{cislo(r.celkem, jednotka)} {jedn}</td>
                    <td className="py-1.5 pl-2 text-right tabular-nums font-semibold text-neutral-600 whitespace-nowrap">{cislo(r.doDne, jednotka)} {jedn}</td>
                    <td className="py-1.5 pl-2 text-right whitespace-nowrap">
                      {r.zmena !== null ? <Trend zmena={r.zmena} /> : <span className="text-neutral-400" title="Srovnat nejde — loni chybí nebo není celý rok">–</span>}
                    </td>
                    {navic && <td className="py-1.5 pl-2 text-right tabular-nums font-semibold text-neutral-600">{navic.hodnota(r.rok)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-udaj font-semibold text-neutral-500 mt-2" data-testid="porovnani-let-poznamka">
            „Do {den}" = od 1. ledna do {den} v každém roce, takže se letošek srovnává se stejně dlouhým úsekem loni.
            {castecny.map((r) => ` Rok ${r.rok} je jen od ${popisDatumu(r.pokrytOd as string)} — dřívější zápisy nejsou, proto se s ním v % nesrovnává.`).join('')}
            {vGrafu.includes(letos) ? ' Poslední bod letoška je měsíc, který ještě běží.' : ''}
            {roky.length === 1 ? ' S loňskem půjde srovnat, až budou zápisy aspoň za dva roky.' : ''}
            {poznamka ? <> {poznamka}</> : null}
          </p>
        </>
      )}
    </section>
  );
}
