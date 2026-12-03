// 🛒 Statistika → Prodejna: kolik, kdy a co se fasovalo do prodejny.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „taky udělej detailní statistiku prodejny, kolik, kdy,
// co se fasovalo… měla by být taky do června stejně jako všechny a od
// července už by vše mělo být v aplikaci".
//
// Výpočet je v lib/statistikaProdejny.ts. Grafy a trend vypadají jako ve
// Výstavu a u Odběratelů (sdílené kousky ze StatistikaVystav).
//
// Limonády (Citron, Grep, Kiwi, Višeň…) do čísel nepatří — majitel 2. 11. 2026:
// „…nikdy nepočítej limonády, počítej je zvlášť". Obrazovka je dostane zvlášť
// (`limonady`) a ukáže jen jejich součet za stejných 12 měsíců.
import { useMemo, useState } from 'react';
import {
  Bar, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { EmptyState } from './ui';
import {
  MAX_SLOUPEC, Nadpis, Prepinac, TabulkaObdobi, TrendVeta, barvaZMotivu, barvyGrafu, indexyPopisku, popisekSloupcu,
} from './StatistikaVystav';
import { litryProdejnyPoDnech, objemObaluProdejny, prehledProdejny, type ZapisProdejny } from '../lib/statistikaProdejny';
import { prvniDen } from '../lib/porovnaniLet';
import PorovnaniLet from './PorovnaniLet';
import { odMesice, popisMesice, vycet } from '../lib/statistikaOdberatele';
import { OKNO_TRENDU_MESICE, SLOVA_MESICE, SLOVA_TYDNY, radaProTrend, trendRady } from '../lib/trendRady';
import { popisDne } from '../lib/denZapisu';
import type { Obal } from '../lib/statistika';

type Props = {
  /** Zápisy Fasování → Prodejna (fasovani_private), bez limonád. */
  zapisy: ZapisProdejny[];
  /** Limonády z téže tabulky — jen součet zvlášť, do čísel výš nejdou. */
  limonady?: ZapisProdejny[];
  /** V zápisech jsou i starší data z tabulky na Disku (do 30. 6. 2026, lib/archivStatistiky.ts). */
  sArchivem?: boolean;
  obaly: Obal[];
  piva: { id: string; name: string }[];
  dnes: string;
};

const cz = (n: number, des = 0) => n.toLocaleString('cs-CZ', { maximumFractionDigits: des });
const litry = (l: number) => `${cz(l, 1)} l`;
const kusyText = (n: number) => `${cz(n)} ks`;
/** „pá 27. 11." (rok jen když není letošní). */
const kratkyDen = (iso: string, dnes: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'][d.getUTCDay()]} ${d.getUTCDate()}. ${d.getUTCMonth() + 1}.${iso.slice(0, 4) !== dnes.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ''}`;
};
const slovoDnu = (n: number) => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní');

export default function StatistikaProdejny({ zapisy, limonady = [], obaly, piva, dnes, sArchivem = false }: Props) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-900', '#0f172a');
  const legenda = {
    wrapperStyle: { fontSize: 12, fontWeight: 700 },
    formatter: (text: string) => <span style={{ color: barvaZMotivu('--ink-neutral-700', '#334155') }}>{text}</span>,
  };
  const [pohled, setPohled] = useState<'mesice' | 'tydny'>('mesice');
  const [miera, setMiera] = useState<'litry' | 'kusy'>('litry');

  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  // 📅 Porovnání let (3. 12. 2026): litry po dnech a odkdy jsou zápisy vůbec.
  const poDnechLet = useMemo(() => litryProdejnyPoDnech(zapisy, mapaObalu), [zapisy, mapaObalu]);
  const pokrytiLet = useMemo(() => prvniDen(zapisy), [zapisy]);
  const mapaPiv = useMemo(() => new Map(piva.map((b) => [b.id, b.name])), [piva]);
  const p = useMemo(() => prehledProdejny({ zapisy, obaly: mapaObalu, piva: mapaPiv, dnes }), [zapisy, mapaObalu, mapaPiv, dnes]);
  // Limonády za stejné okno jako čísla výš (12 měsíců včetně běžícího).
  const limonady12 = useMemo(() => {
    const od = p.mesice[0].klic;
    const doMesice = dnes.slice(0, 7);
    let kusu = 0;
    let l = 0;
    for (const z of limonady) {
      const m = String(z.entry_date ?? '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(m) || m < od || m > doMesice) continue;
      const q = Number(z.quantity) || 0;
      kusu += q;
      l += q * objemObaluProdejny(z.package_id ? mapaObalu.get(z.package_id) : undefined, z.package_label);
    }
    return { kusu, litry: l };
  }, [limonady, p.mesice, dnes, mapaObalu]);
  const radekLimonad = limonady12.kusu !== 0 && (
    <p className="text-udaj font-bold text-neutral-600" data-testid="prodejna-limonady">
      Limonády zvlášť (v číslech nejsou): {kusyText(limonady12.kusu)} · {litry(limonady12.litry)} za 12 měsíců
    </p>
  );

  const graf = useMemo(() => {
    const obdobi = pohled === 'mesice' ? p.mesice : p.tydny;
    const bezi = obdobi.findIndex((o) => o.bezi);
    const hodnoty = obdobi.map((o) => (miera === 'litry' ? o.litry : o.kusu));
    const maData = obdobi.map((o) => o.maData);
    const trend = trendRady(radaProTrend(hodnoty, maData, bezi, pohled === 'mesice' ? OKNO_TRENDU_MESICE : undefined));
    return {
      trend,
      popisky: indexyPopisku(hodnoty, maData, bezi),
      radky: obdobi.map((o, i) => ({
        popis: o.popis,
        hodnota: o.maData ? hodnoty[i] : null,
        bezi: o.bezi,
        maData: o.maData,
        trend: trend ? trend.primka[i] : null,
      })),
    };
  }, [p, pohled, miera]);

  if (p.prvni === null) {
    return (
      <div className="space-y-3">
        <EmptyState text="Do prodejny se zatím nic nefasovalo (Fasování → Prodejna)." />
        {radekLimonad}
      </div>
    );
  }

  const jednotka = miera === 'litry' ? 'l' : 'ks';
  const nejvicDnu = Math.max(0, ...p.dnyTydne.map((d) => d.dnu));
  const nejcastejsi = nejvicDnu > 0 ? p.dnyTydne.filter((d) => d.dnu === nejvicDnu) : [];
  const dnuTydneCelkem = p.dnyTydne.reduce((s, d) => s + d.dnu, 0);
  const posledniPopis = p.posledni ? popisDne(p.posledni, dnes) : null;
  const litryPiv = p.piva.reduce((s, v) => s + Math.max(0, v.litry), 0);
  const kusuObalu = p.obaly.reduce((s, o) => s + Math.max(0, o.kusu), 0);
  const mesiceSDaty = p.mesice.filter((m) => m.maData).slice().reverse();

  return (
    <div className="space-y-4" data-testid="statistika-prodejny">
      <section className="card p-3.5 sm:p-5" data-testid="prodejna-souhrn">
        <Nadpis
          text="Prodejna — fasování do obchodu"
          popis={sArchivem
            ? 'Do 30. 6. 2026 z tabulky Fasování prodejna na Disku, od 1. 7. 2026 zápisy z Fasování → Prodejna. Litry = kusy × objem obalu.'
            : `Zápisy z Fasování → Prodejna, v appce ${odMesice(p.prvni.slice(0, 7))}. Litry = kusy × objem obalu.`}
        />
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
          <div>
            <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Za 12 měsíců</dt>
            <dd className="text-lg font-display font-black text-neutral-900 tabular-nums">{litry(p.litry12)}</dd>
            <dd className="text-udaj font-bold text-neutral-500">{kusyText(p.kusu12)} · {p.dnu12} {slovoDnu(p.dnu12)} fasování</dd>
          </div>
          <div>
            <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Průměrně týdně</dt>
            <dd className="text-lg font-display font-black text-neutral-900 tabular-nums">{p.prumerTydneL !== null ? litry(p.prumerTydneL) : '—'}</dd>
            <dd className="text-udaj font-bold text-neutral-500">z ukončených týdnů</dd>
          </div>
          <div>
            <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Naposledy</dt>
            <dd className="text-lg font-display font-black text-neutral-900">{p.posledni ? kratkyDen(p.posledni, dnes) : '—'}</dd>
            {posledniPopis && <dd className="text-udaj font-bold text-neutral-500">{posledniPopis.kdy}</dd>}
          </div>
          <div>
            <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Fasuje se zhruba</dt>
            <dd className="text-lg font-display font-black text-neutral-900">{p.kazdychDni !== null ? `každých ${p.kazdychDni} ${p.kazdychDni === 1 ? 'den' : p.kazdychDni <= 4 ? 'dny' : 'dní'}` : '—'}</dd>
          </div>
        </dl>
        {radekLimonad && <div className="mt-3">{radekLimonad}</div>}
      </section>

      <section className="card p-3.5 sm:p-5" data-testid="prodejna-graf">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Nadpis
            text={pohled === 'mesice' ? 'Fasování po měsících' : 'Fasování po týdnech'}
            popis={`${miera === 'litry' ? 'Litry' : 'Kusy'} v posledních 12 ${pohled === 'mesice' ? 'měsících' : 'týdnech'}`}
          />
          <div className="flex flex-wrap gap-2">
            <Prepinac volby={[['mesice', 'Měsíce'], ['tydny', 'Týdny']] as const} vybrano={pohled} onZmena={setPohled} />
            <Prepinac volby={[['litry', 'Litry'], ['kusy', 'Kusy']] as const} vybrano={miera} onZmena={setMiera} />
          </div>
        </div>
        {/* Prodejna je v litrech (nebo kusech), ne v hl jako Výstav. */}
        <TrendVeta trend={graf.trend} slova={pohled === 'mesice' ? SLOVA_MESICE : SLOVA_TYDNY} jednotka={jednotka} />
        <div className="h-[200px] sm:h-[240px] -ml-3">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={graf.radky} barCategoryGap="22%" margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
              <XAxis dataKey="popis" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
              <YAxis tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
              <Tooltip
                {...barvy.stylTooltipu}
                formatter={(v: unknown, n: unknown) => [v === null || v === undefined ? 'bez dat' : `${cz(Number(v), 1)} ${jednotka}`, String(n)]}
                labelFormatter={(l: unknown) => (pohled === 'mesice' ? String(l) : `Týden od ${l}`)}
              />
              {graf.trend && <Legend {...legenda} />}
              <Bar dataKey="hodnota" name="Fasováno" fill={barvy.HLAVNI} radius={[4, 4, 0, 0]} maxBarSize={MAX_SLOUPEC}>
                {graf.radky.map((d) => <Cell key={d.popis} fillOpacity={d.bezi ? 0.45 : 1} />)}
                <LabelList dataKey="hodnota" content={popisekSloupcu(graf.popisky, INK)} />
              </Bar>
              {graf.trend && (
                <Line type="linear" dataKey="trend" name="Trend" stroke={INK} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} legendType="plainline" />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="text-udaj font-semibold text-neutral-500 mt-1">
          Světlejší sloupec {pohled === 'mesice' ? 'je měsíc, který' : 'je týden, který'} ještě běží — do trendu se nepočítá.
          {graf.trend ? ' Čárkovaná čára je trend.' : ''}
          {p.mesice.some((m) => !m.maData) ? ` Před prvním zápisem (${kratkyDen(p.prvni, dnes)}) sloupce nejsou — nejsou data.` : ''}
        </p>
        <TabulkaObdobi
          nadpis={pohled === 'mesice' ? 'Čísla po měsících' : 'Čísla po týdnech'}
          sloupec={pohled === 'mesice' ? 'Měsíc' : 'Týden od'}
          radky={graf.radky.filter((r) => r.maData).map((r) => ({ popis: r.popis, hodnota: r.hodnota ?? 0, bezi: r.bezi }))}
          jednotka={jednotka}
        />
      </section>

      {/* 📅 Porovnání let — každý rok jedna čára, letošek proti stejnému období loni. */}
      <PorovnaniLet
        nadpis="Porovnání let"
        popis="Litry vyfasované do prodejny po měsících — každý rok jedna čára."
        poDnech={poDnechLet}
        pokrytiOd={pokrytiLet}
        dnes={dnes}
        testId="prodejna-po-letech"
        poznamka={sArchivem ? 'Do 30. 6. 2026 ze staré tabulky Fasování prodejna, od 1. 7. 2026 z appky.' : undefined}
      />

      <section className="card p-3.5 sm:p-5" data-testid="prodejna-kdy">
        <Nadpis text="Kdy se fasuje" popis="Z posledních 12 měsíců; nejvíc a nejmíň jen z ukončených měsíců." />
        <ul className="space-y-1.5 text-sm">
          <li data-testid="prodejna-nejvic">
            <span className="font-black text-neutral-900">Nejvíc:</span>{' '}
            {p.nejvic ? <>{popisMesice(p.nejvic.klic)} — <span className="font-black tabular-nums">{litry(p.nejvic.litry)}</span></> : 'zatím není ukončený měsíc s fasováním'}
          </li>
          {p.nejmin && (
            <li data-testid="prodejna-nejmin">
              <span className="font-black text-neutral-900">Nejmíň:</span>{' '}
              {popisMesice(p.nejmin.klic)} — <span className="font-black tabular-nums">{litry(p.nejmin.litry)}</span>
            </li>
          )}
          {p.mesicuBez > 0 && (
            <li data-testid="prodejna-bez">
              <span className="font-black text-neutral-900">Bez fasování:</span>{' '}
              {p.mesicuBez} {p.mesicuBez === 1 ? 'měsíc' : p.mesicuBez <= 4 ? 'měsíce' : 'měsíců'}
            </li>
          )}
        </ul>
        {dnuTydneCelkem > 0 && (
          <>
            <h4 className="mt-4 text-xs font-black uppercase tracking-wider text-neutral-500">Den v týdnu</h4>
            <p className="text-sm text-neutral-700 mt-1" data-testid="prodejna-nejcastejsi-den">
              Nejčastěji {vycet(nejcastejsi.map((d) => d.nazev))} ({nejvicDnu} z {dnuTydneCelkem} dní).
            </p>
            <ul className="mt-2 space-y-1" data-testid="prodejna-dny">
              {p.dnyTydne.map((d) => (
                <li key={d.den} className="flex items-center gap-2 text-xs font-bold text-neutral-700">
                  <span className="w-6 shrink-0">{d.zkratka}</span>
                  <span className="flex-1 h-3 rounded-full bg-neutral-100 overflow-hidden" aria-hidden="true">
                    <span className="block h-full rounded-full" style={{ width: `${nejvicDnu > 0 ? (d.dnu / nejvicDnu) * 100 : 0}%`, backgroundColor: barvy.HLAVNI }} />
                  </span>
                  <span className="w-20 text-right tabular-nums">{d.dnu} · {litry(d.litry)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card p-3.5 sm:p-5" data-testid="prodejna-piva">
        <Nadpis text="Jaká piva" popis="Za posledních 12 měsíců, podle litrů." />
        {p.piva.length === 0 ? (
          <p className="text-sm text-neutral-600">Za posledních 12 měsíců nic.</p>
        ) : (
          <ul className="space-y-1.5">
            {p.piva.map((v) => (
              <li key={v.id} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-neutral-900 truncate">{v.nazev}</span>
                  <span className="tabular-nums shrink-0"><span className="font-black text-neutral-900">{litry(v.litry)}</span> <span className="text-neutral-500">· {kusyText(v.kusu)}</span></span>
                </div>
                <span className="block h-2 mt-0.5 rounded-full bg-neutral-100 overflow-hidden" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${litryPiv > 0 ? (Math.max(0, v.litry) / litryPiv) * 100 : 0}%`, backgroundColor: barvy.HLAVNI }} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-3.5 sm:p-5" data-testid="prodejna-obaly">
        <Nadpis text="V jakých obalech" popis="Za posledních 12 měsíců, podle počtu kusů." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                <th scope="col" className="text-left py-2">Obal</th>
                <th scope="col" className="text-right py-2">Kusů</th>
                <th scope="col" className="text-right py-2">Litrů</th>
                <th scope="col" className="text-right py-2">Podíl kusů</th>
              </tr>
            </thead>
            <tbody>
              {p.obaly.map((o) => (
                <tr key={o.id} className="border-b border-neutral-100 last:border-0">
                  <td className="py-2 font-bold text-neutral-900">{o.nazev}</td>
                  <td className="text-right tabular-nums font-black text-neutral-900">{cz(o.kusu)}</td>
                  <td className="text-right tabular-nums text-neutral-700">{cz(o.litry, 1)}</td>
                  <td className="text-right tabular-nums text-neutral-700">{kusuObalu > 0 ? `${Math.round((Math.max(0, o.kusu) / kusuObalu) * 100)} %` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {p.matice.length > 0 && (
        <section className="card p-3.5 sm:p-5" data-testid="prodejna-matice">
          <Nadpis text="Co přesně: pivo × obal" popis="Kusy za posledních 12 měsíců." />
          <div className="overflow-x-auto roluje-vodorovne">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                  <th scope="col" className="text-left py-2 pr-2">Pivo</th>
                  {p.obaly.map((o) => <th key={o.id} scope="col" className="text-right py-2 px-1.5 whitespace-nowrap">{o.nazev}</th>)}
                  <th scope="col" className="text-right py-2 pl-1.5">Litrů</th>
                </tr>
              </thead>
              <tbody>
                {p.matice.map((r) => (
                  <tr key={r.id} className="border-b border-neutral-100 last:border-0">
                    <td className="py-2 pr-2 font-bold text-neutral-900 whitespace-nowrap">{r.nazev}</td>
                    {r.kusy.map((k, i) => (
                      <td key={p.obaly[i].id} className={`text-right tabular-nums px-1.5 ${k !== 0 ? 'font-black text-neutral-900' : 'text-neutral-400'}`}>{k !== 0 ? cz(k) : '·'}</td>
                    ))}
                    <td className="text-right tabular-nums pl-1.5 text-neutral-700">{cz(r.litry, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card p-3.5 sm:p-5" data-testid="prodejna-mesice">
        <Nadpis text="Po měsících podrobně" popis="Od nejnovějšího; dní = ve kolika dnech se fasovalo." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                <th scope="col" className="text-left py-2">Měsíc</th>
                <th scope="col" className="text-right py-2 pl-2">Litrů</th>
                <th scope="col" className="text-right py-2 pl-2">Kusů</th>
                <th scope="col" className="text-right py-2 pl-2">Dní</th>
                <th scope="col" className="text-left py-2 pl-3">Nejvíc</th>
              </tr>
            </thead>
            <tbody>
              {mesiceSDaty.map((m) => (
                <tr key={m.klic} className="border-b border-neutral-100 last:border-0">
                  <td className="py-2 font-bold text-neutral-900 whitespace-nowrap">{popisMesice(m.klic)}{m.bezi ? ' (běží)' : ''}</td>
                  <td className="text-right tabular-nums font-black text-neutral-900 pl-2">{cz(m.litry, 1)}</td>
                  <td className="text-right tabular-nums text-neutral-700 pl-2">{cz(m.kusu)}</td>
                  <td className="text-right tabular-nums text-neutral-700 pl-2">{m.dnu}</td>
                  <td className="py-2 pl-3 text-neutral-700 truncate max-w-[9rem]">{m.nejPivo ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-udaj font-semibold text-neutral-500 px-1" data-testid="prodejna-poznamka">
        {sArchivem
          ? 'Do 30. 6. 2026 data z tabulky na Disku (Excel → Import → Starší data do statistik), od 1. 7. 2026 z appky.'
          : <>Data jsou v appce {odMesice(p.prvni.slice(0, 7))}. Starší fasování (do června) nahraje správce v Excel → Import → Starší data do statistik.</>}
      </p>
    </div>
  );
}
