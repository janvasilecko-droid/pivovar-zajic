// 📈 Podíl vybraných odběratelů po měsících: letos × loni (graf pod tabulkou podílu).
// Majitel 14. 12. 2026: „dej tam ať si můžu taky kouknout na graf letos a loni na podíl z výstavu". Výpočet je
// lib/podilLetosLoni.ts (používá totéž pravidlo jako tabulka); „celek" se řídí přepínačem „Podíl z" v tabulce.
// Letos = první barva řady, loni druhá; vedle barvy je vždy text (legenda, tabulka čísel).
import { useMemo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MESICE_ZKR, Nadpis, barvaZMotivu, barvyGrafu } from './StatistikaVystav';
import { formatLitru, formatPodilu } from '../lib/podilOdberatele';
import { podilLetosLoni, type VstupLetosLoni } from '../lib/podilLetosLoni';

export default function PodilLetosLoni({ vstup, vystav }: { vstup: VstupLetosLoni; vystav: boolean }) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-700', '#334155');
  const v = useMemo(() => podilLetosLoni(vstup), [vstup]);
  const rok = v.letos.rok;
  const BARVA_LETOS = barvy.RADA[0];
  const BARVA_LONI = barvy.RADA[1] ?? barvy.BARVA_LONI;
  const celekPopis = vystav ? 'výstavu' : 'všech odběratelů';

  if (!v.maData) {
    return (
      <section className="card p-3.5 sm:p-5" data-testid="podil-letos-loni">
        <Nadpis text={`Podíl z ${celekPopis}: letos a loni`} />
        <p className="text-sm font-semibold text-neutral-500" data-testid="podil-letos-loni-nic">Za letošek ani loňsko není z čeho počítat.</p>
      </section>
    );
  }

  const data = MESICE_ZKR.map((mesic, i) => ({
    mesic,
    [String(rok)]: v.letos.mesice[i].podil === null ? null : v.letos.mesice[i].podil! * 100,
    [String(rok - 1)]: v.loni.mesice[i].podil === null ? null : v.loni.mesice[i].podil! * 100,
  }));
  const radky = [
    { nazev: `Letos (${rok}) do dneška`, o: v.letos.odberatelL, c: v.letos.celekL, p: v.letos.podil },
    { nazev: `Loni (${rok - 1}) do stejného dne`, o: v.loniDoDne.odberatelL, c: v.loniDoDne.celekL, p: v.loniDoDne.podil },
    { nazev: `Loni (${rok - 1}) celý rok`, o: v.loni.odberatelL, c: v.loni.celekL, p: v.loni.podil },
  ];

  return (
    <section className="card p-3.5 sm:p-5" data-testid="podil-letos-loni">
      <Nadpis text={`Podíl z ${celekPopis}: letos a loni`} popis="Po měsících; podíl vybraných odběratelů v daném měsíci." />
      <div className="h-[220px] sm:h-[260px] -ml-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
            <XAxis dataKey="mesic" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={4} />
            <YAxis
              tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={42}
              tickFormatter={(x: number) => `${Number(x).toLocaleString('cs-CZ', { maximumFractionDigits: 0 })} %`}
            />
            <Tooltip
              {...barvy.stylTooltipu}
              separator=": "
              formatter={(x: unknown, n: unknown) => [x === null || x === undefined ? 'bez dat' : formatPodilu(Number(x) / 100), String(n)]}
            />
            <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} formatter={(text: string) => <span style={{ color: INK }}>{text}</span>} />
            <Line type="monotone" dataKey={String(rok - 1)} name={String(rok - 1)} stroke={BARVA_LONI} strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: BARVA_LONI }} activeDot={{ r: 6 }} connectNulls={false} isAnimationActive={false} />
            <Line type="monotone" dataKey={String(rok)} name={String(rok)} stroke={BARVA_LETOS} strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: BARVA_LETOS }} activeDot={{ r: 6 }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm" data-testid="podil-letos-loni-tabulka">
          <thead>
            <tr className="border-b border-neutral-200 text-udaj font-black uppercase tracking-wider text-neutral-500">
              <th scope="col" className="text-left py-1.5">Období</th>
              <th scope="col" className="text-right py-1.5 pl-2">Vybraní</th>
              <th scope="col" className="text-right py-1.5 pl-2">{vystav ? 'Stočeno' : 'Všichni'}</th>
              <th scope="col" className="text-right py-1.5 pl-2">Podíl</th>
            </tr>
          </thead>
          <tbody>
            {radky.map((r) => (
              <tr key={r.nazev} className="border-b border-neutral-100 last:border-0">
                <th scope="row" className="py-1.5 text-left font-bold text-neutral-900">{r.nazev}</th>
                <td className="py-1.5 pl-2 text-right tabular-nums font-semibold text-neutral-700 whitespace-nowrap">{formatLitru(r.o)}</td>
                <td className="py-1.5 pl-2 text-right tabular-nums font-semibold text-neutral-700 whitespace-nowrap">{formatLitru(r.c)}</td>
                <td className="py-1.5 pl-2 text-right tabular-nums font-black text-neutral-900 whitespace-nowrap">{formatPodilu(r.p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-udaj font-semibold text-neutral-500 mt-2" data-testid="podil-letos-loni-poznamka">
        {vystav
          ? 'Celek je výstav (stočené sudy; lahve jsou jeho součást). '
          : 'Celek jsou všechny objednávky (i jména ze starých tabulek, která ještě nejsou přiřazená). '}
        Měsíc bez celku je v grafu mezera, ne nula. Poslední bod letoška je měsíc, který ještě běží.
      </p>
    </section>
  );
}
