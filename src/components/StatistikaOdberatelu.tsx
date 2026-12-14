// 🏠 Statistika → Odběratelé: jeden odběratel podrobně.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „přidej do statistiky statistiky odběratelů, ať se můžu
// v grafu kouknout na měsíční odběry daného odběratele, roční atd… ať vidím,
// kdy bere nejvíc, kdy nejmíň, jestli odbyt klesá, stoupá, ať vidím, kolik
// v HL a jednotlivých sudech objednává, atd., případně pokud tě ještě něco
// napadne, tak to tam přidej".
//
// Výpočet je v lib/statistikaOdberatele.ts (stejná pravidla jako žebříček
// odběratelů ve Výstavu). Grafy a trend vypadají jako ve Výstavu — sdílené
// kousky (TrendVeta, TabulkaObdobi, popisky sloupců) jsou odtud.
import { useMemo, useState } from 'react';
import {
  Bar, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Search } from 'lucide-react';
import { EmptyState } from './ui';
import {
  MAX_SLOUPEC, Nadpis, Prepinac, TabulkaObdobi, TrendVeta, barvaZMotivu, barvyGrafu, indexyPopisku, popisekSloupcu,
} from './StatistikaVystav';
import {
  hledejOdberatele, litryOdberatelePoDnech, odMesice, odberateleKVyberu, popisMesice, prehledOdberatele, prvniDenObjednavek, vycet,
  type ObjednavkaOdberatele, type PolozkaOdberatele,
} from '../lib/statistikaOdberatele';
import PorovnaniLet from './PorovnaniLet';
import PodilOdberatelu, { type CelekPodilu } from './PodilOdberatelu';
import { OKNO_TRENDU_MESICE, SLOVA_MESICE, SLOVA_TYDNY, radaProTrend, trendRady } from '../lib/trendRady';
import { popisDne } from '../lib/denZapisu';
import { nactiJson, ulozJson } from '../lib/uloziste';
import type { Obal } from '../lib/statistika';

type Props = {
  orders: ObjednavkaOdberatele[];
  /** Položky objednávek BEZ limonád (jako do Výstavu). */
  orderItems: PolozkaOdberatele[];
  obaly: Obal[];
  piva: { id: string; name: string }[];
  dnes: string;
  /**
   * Celek pro „Podíl z celku" (všechny objednávky i se jmény, která ještě nejsou přiřazená, a zápisy stáčení).
   * Bez něj se přepínač „Podíl z celku" neukáže a obrazovka je jen detail jednoho odběratele.
   */
  celek?: CelekPodilu;
  /** Odběratel → jména, která se pod něj sloučila podle skupiny závozu (Radek ← Jona, Dadali). */
  sloucena?: Map<string, string[]>;
};

const LS_ODBERATEL = 'statistika_odberatel';
const LS_REZIM = 'statistika_odberatele_rezim';
const hl = (litry: number) => litry / 100;
const hlText = (litry: number) => `${hl(litry).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} hl`;
/** „pá 27. 11." (rok jen když není letošní). */
const kratkyDen = (iso: string, dnes: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'][d.getUTCDay()]} ${d.getUTCDate()}. ${d.getUTCMonth() + 1}.${iso.slice(0, 4) !== dnes.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ''}`;
};

export default function StatistikaOdberatelu({ orders, orderItems, obaly, piva, dnes, celek, sloucena }: Props) {
  const barvy = barvyGrafu();
  const INK = barvaZMotivu('--ink-neutral-900', '#0f172a');
  const legenda = {
    wrapperStyle: { fontSize: 12, fontWeight: 700 },
    formatter: (text: string) => <span style={{ color: barvaZMotivu('--ink-neutral-700', '#334155') }}>{text}</span>,
  };

  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  const mapaPiv = useMemo(() => new Map(piva.map((b) => [b.id, b.name])), [piva]);
  const seznam = useMemo(() => odberateleKVyberu(orders, orderItems, mapaObalu, dnes), [orders, orderItems, mapaObalu, dnes]);

  const [dotaz, setDotaz] = useState('');
  const [vybranyRucne, setVybranyRucne] = useState<string | null>(() => nactiJson<string | null>(LS_ODBERATEL, null));
  const [pohled, setPohled] = useState<'mesice' | 'tydny'>('mesice');
  // Dva pohledy: detail jednoho odběratele, nebo podíl víc odběratelů z celku (14. 12. 2026).
  const [rezim, setRezim] = useState<'jeden' | 'podil'>(() => (nactiJson<string>(LS_REZIM, 'jeden') === 'podil' ? 'podil' : 'jeden'));
  const zmenRezim = (r: 'jeden' | 'podil') => { setRezim(r); ulozJson(LS_REZIM, r); };
  // Zapamatovaný odběratel jen když pořád existuje; jinak ten s největším odběrem.
  const vybrany = vybranyRucne && seznam.some((o) => o.nazev === vybranyRucne) ? vybranyRucne : seznam[0]?.nazev ?? null;
  const nabidka = useMemo(() => {
    const nalezeni = hledejOdberatele(seznam, dotaz);
    // Vybraný zůstává v nabídce, i když ho hledání nezahrnuje — jinak by výběr „skočil".
    return vybrany && !nalezeni.some((o) => o.nazev === vybrany) ? [...seznam.filter((o) => o.nazev === vybrany), ...nalezeni] : nalezeni;
  }, [seznam, dotaz, vybrany]);
  const vyber = (nazev: string) => {
    setVybranyRucne(nazev);
    ulozJson(LS_ODBERATEL, nazev);
  };

  // Odkdy jsou objednávky: v appce, a starší ze starých tabulek na Disku (status
  // „archiv", do 30. 6. 2026, jen jména přiřazená k odběrateli — 3. 12. 2026).
  const odkdy = useMemo(() => {
    let appka = '';
    let tabulky = '';
    for (const o of orders) {
      if (o.status === 'storno') continue;
      const d = (o.delivery_date || o.order_date || '').slice(0, 7);
      if (!d) continue;
      if (o.status === 'archiv') { if (!tabulky || d < tabulky) tabulky = d; } else if (!appka || d < appka) appka = d;
    }
    return { appka, tabulky };
  }, [orders]);
  const popisRoku = odkdy.tabulky
    ? `Starší objednávky jsou ze starých tabulek (${odMesice(odkdy.tabulky)} do 30. 6. 2026, jen jména přiřazená k odběrateli), novější z appky — dřívější odběry v číslech nejsou.`
    : odkdy.appka ? `Objednávky jsou v appce ${odMesice(odkdy.appka)} — dřívější odběry v číslech nejsou.` : undefined;

  const prehled = useMemo(
    () => (vybrany ? prehledOdberatele({ nazev: vybrany, orders, polozky: orderItems, obaly: mapaObalu, piva: mapaPiv, dnes }) : null),
    [vybrany, orders, orderItems, mapaObalu, mapaPiv, dnes],
  );
  // Porovnání let: litry vybraného po dnech; pokrytí = odkdy jsou objednávky vůbec (všichni odběratelé).
  const poDnechOdberatele = useMemo(
    () => (vybrany ? litryOdberatelePoDnech(vybrany, orders, orderItems, mapaObalu) : new Map<string, number>()),
    [vybrany, orders, orderItems, mapaObalu],
  );
  const pokrytiObjednavek = useMemo(() => prvniDenObjednavek(orders), [orders]);

  const graf = useMemo(() => {
    if (!prehled) return null;
    const obdobi = pohled === 'mesice' ? prehled.mesice : prehled.tydny;
    const bezi = obdobi.findIndex((o) => o.bezi);
    const hodnoty = obdobi.map((o) => hl(o.litry));
    const maData = obdobi.map((o) => o.maData);
    // Měsíce: jen posledních pár ukončených (jako ve Výstavu) — přes celý rok by
    // trend měřil sezónu. Týdny: všech dvanáct.
    const trend = trendRady(radaProTrend(hodnoty, maData, bezi, pohled === 'mesice' ? OKNO_TRENDU_MESICE : undefined));
    return {
      trend,
      bezi,
      popisky: indexyPopisku(hodnoty, maData, bezi),
      radky: obdobi.map((o, i) => ({
        popis: o.popis,
        // Před první objednávkou nejsou data — sloupec se nekreslí (není to nula).
        hl: o.maData ? hodnoty[i] : null,
        bezi: o.bezi,
        maData: o.maData,
        objednavek: o.objednavek,
        trend: trend ? trend.primka[i] : null,
      })),
    };
  }, [prehled, pohled]);

  if (seznam.length === 0) {
    return <EmptyState text="Zatím tu nejsou žádné objednávky." />;
  }

  const prepinacRezimu = celek ? (
    <div data-testid="odberatele-rezim">
      <Prepinac volby={[['jeden', 'Jeden odběratel'], ['podil', 'Podíl z celku']] as const} vybrano={rezim} onZmena={zmenRezim} />
    </div>
  ) : null;
  if (celek && rezim === 'podil') {
    return (
      <div className="space-y-4" data-testid="statistika-odberatelu">
        {prepinacRezimu}
        <PodilOdberatelu
          seznam={seznam} orders={orders} orderItems={orderItems} celek={celek} obaly={obaly} piva={piva}
          dnes={dnes} vychozi={vybrany} sloucena={sloucena}
        />
      </div>
    );
  }

  const nejvicDen = prehled ? Math.max(0, ...prehled.dnyZavozu.map((d) => d.objednavek)) : 0;
  const dnyCelkem = prehled ? prehled.dnyZavozu.reduce((s, d) => s + d.objednavek, 0) : 0;
  const nejcastejsi = prehled && nejvicDen > 0 ? prehled.dnyZavozu.filter((d) => d.objednavek === nejvicDen) : [];
  const posledniPopis = prehled?.posledni ? popisDne(prehled.posledni, dnes) : null;
  const litryObalu = prehled ? prehled.obaly.reduce((s, o) => s + o.litry, 0) : 0;
  const litryPiv = prehled ? prehled.piva.reduce((s, b) => s + b.litry, 0) : 0;

  return (
    <div className="space-y-4" data-testid="statistika-odberatelu">
      {prepinacRezimu}
      <section className="card p-3.5 sm:p-5">
        <Nadpis text="Odběratel" popis="Seřazeno podle odběru za posledních 12 měsíců. Hledá se i bez háčků." />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="relative block">
            <span className="sr-only">Hledat odběratele</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
            <input
              type="search"
              className="input !pl-9"
              placeholder="Hledat (např. lokalka)"
              value={dotaz}
              onChange={(e) => setDotaz(e.target.value)}
              data-testid="odberatel-hledat"
            />
          </label>
          <select
            className="input"
            aria-label="Vybraný odběratel"
            value={vybrany ?? ''}
            onChange={(e) => vyber(e.target.value)}
            data-testid="odberatel-vyber"
          >
            {nabidka.map((o) => (
              <option key={o.nazev} value={o.nazev}>
                {o.nazev} — {o.litry > 0 ? hlText(o.litry) : 'za 12 měsíců nic'}
              </option>
            ))}
          </select>
        </div>
        {dotaz && nabidka.length <= 1 && !hledejOdberatele(seznam, dotaz).length && (
          <p className="mt-2 text-xs font-semibold text-neutral-600">Nikoho takového nenacházím.</p>
        )}
      </section>

      {prehled && graf && (
        <>
          <section className="card p-3.5 sm:p-5" data-testid="odberatel-souhrn">
            <h3 className="font-display font-black text-base text-neutral-900 mb-3">{prehled.nazev}</h3>
            {sloucena?.get(prehled.nazev)?.length ? (
              <p className="-mt-2 mb-3 text-udaj font-semibold text-neutral-500" data-testid="odberatel-zahrnuje">
                Počítá se i: {sloucena.get(prehled.nazev)!.join(', ')} (skupina závozu {prehled.nazev}).
              </p>
            ) : null}
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
              <div>
                <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Za 12 měsíců</dt>
                <dd className="text-lg font-display font-black text-neutral-900 tabular-nums">{hlText(prehled.litry12)}</dd>
                <dd className="text-udaj font-bold text-neutral-500">{prehled.objednavek12} {prehled.objednavek12 === 1 ? 'objednávka' : prehled.objednavek12 >= 2 && prehled.objednavek12 <= 4 ? 'objednávky' : 'objednávek'}</dd>
              </div>
              <div>
                <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Průměr na objednávku</dt>
                <dd className="text-lg font-display font-black text-neutral-900 tabular-nums">
                  {prehled.objednavek12 > 0 ? `${Math.round(prehled.litry12 / prehled.objednavek12).toLocaleString('cs-CZ')} l` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Naposledy</dt>
                <dd className="text-lg font-display font-black text-neutral-900">{prehled.posledni ? kratkyDen(prehled.posledni, dnes) : '—'}</dd>
                {posledniPopis && <dd className="text-udaj font-bold text-neutral-500">{posledniPopis.kdy}</dd>}
              </div>
              <div>
                <dt className="text-udaj font-black uppercase tracking-wider text-neutral-500">Bere zhruba</dt>
                <dd className="text-lg font-display font-black text-neutral-900">
                  {prehled.prumerneKazdychDni !== null ? `každých ${prehled.prumerneKazdychDni} dní` : '—'}
                </dd>
                {prehled.pristi && <dd className="text-udaj font-bold text-neutral-500">příští závoz {kratkyDen(prehled.pristi, dnes)}</dd>}
              </div>
            </dl>
          </section>

          <section className="card p-3.5 sm:p-5" data-testid="odberatel-graf">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Nadpis
                text={pohled === 'mesice' ? 'Odběr po měsících' : 'Odběr po týdnech'}
                popis={pohled === 'mesice' ? 'Hektolitry v posledních 12 měsících — rozhoduje den závozu' : 'Hektolitry v posledních 12 týdnech — rozhoduje den závozu'}
              />
              <Prepinac volby={[['mesice', 'Měsíce'], ['tydny', 'Týdny']] as const} vybrano={pohled} onZmena={setPohled} />
            </div>
            <TrendVeta trend={graf.trend} slova={pohled === 'mesice' ? SLOVA_MESICE : SLOVA_TYDNY} />
            <div className="h-[200px] sm:h-[240px] -ml-3">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={graf.radky} barCategoryGap="22%" margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={barvy.MRIZKA} vertical={false} />
                  <XAxis dataKey="popis" tick={{ fontSize: 10, fill: barvy.INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                  <YAxis tick={{ fontSize: 11, fill: barvy.INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                  <Tooltip
                    {...barvy.stylTooltipu}
                    formatter={(v: unknown, n: unknown) => [v === null || v === undefined ? 'bez dat' : `${Number(v).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} hl`, String(n)]}
                    labelFormatter={(l: unknown) => (pohled === 'mesice' ? String(l) : `Týden od ${l}`)}
                  />
                  {graf.trend && <Legend {...legenda} />}
                  <Bar dataKey="hl" name="Odběr" fill={barvy.HLAVNI} radius={[4, 4, 0, 0]} maxBarSize={MAX_SLOUPEC}>
                    {graf.radky.map((d) => <Cell key={d.popis} fillOpacity={d.bezi ? 0.45 : 1} />)}
                    <LabelList dataKey="hl" content={popisekSloupcu(graf.popisky, INK)} />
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
              {prehled.prvni && prehled.mesice.some((m) => !m.maData) ? ` Před první objednávkou (${kratkyDen(prehled.prvni, dnes)}) sloupce nejsou — nejsou data.` : ''}
            </p>
            <TabulkaObdobi
              nadpis={pohled === 'mesice' ? 'Čísla po měsících' : 'Čísla po týdnech'}
              sloupec={pohled === 'mesice' ? 'Měsíc' : 'Týden od'}
              radky={graf.radky.filter((r) => r.maData).map((r) => ({ popis: r.popis, hodnota: r.hl ?? 0, bezi: r.bezi }))}
            />
          </section>

          <section className="card p-3.5 sm:p-5" data-testid="odberatel-kdy">
            <Nadpis text="Kdy bere nejvíc a nejmíň" popis="Z ukončených měsíců posledního roku; běžící měsíc se nepočítá." />
            <ul className="space-y-1.5 text-sm">
              <li data-testid="odberatel-nejvic">
                <span className="font-black text-neutral-900">Nejvíc:</span>{' '}
                {prehled.nejvic ? <>{popisMesice(prehled.nejvic.klic)} — <span className="font-black tabular-nums">{hlText(prehled.nejvic.litry)}</span></> : 'zatím není ukončený měsíc s odběrem'}
              </li>
              {prehled.nejmin && (
                <li data-testid="odberatel-nejmin">
                  <span className="font-black text-neutral-900">Nejmíň:</span>{' '}
                  {popisMesice(prehled.nejmin.klic)} — <span className="font-black tabular-nums">{hlText(prehled.nejmin.litry)}</span>
                </li>
              )}
              {prehled.mesicuBezOdberu > 0 && (
                <li data-testid="odberatel-bez-odberu">
                  <span className="font-black text-neutral-900">Bez objednávky:</span>{' '}
                  {prehled.mesicuBezOdberu} {prehled.mesicuBezOdberu === 1 ? 'měsíc' : prehled.mesicuBezOdberu <= 4 ? 'měsíce' : 'měsíců'}
                </li>
              )}
            </ul>

            <h4 className="mt-4 text-xs font-black uppercase tracking-wider text-neutral-500">Den závozu</h4>
            {dnyCelkem === 0 ? (
              <p className="text-sm text-neutral-600 mt-1">Za posledních 12 měsíců nemá žádná objednávka den závozu.</p>
            ) : (
              <>
                <p className="text-sm text-neutral-700 mt-1" data-testid="odberatel-nejcastejsi-den">
                  Nejčastěji {vycet(nejcastejsi.map((d) => d.nazev))} ({nejvicDen} z {dnyCelkem}).
                  {prehled.bezDneZavozu > 0 ? ` Bez dne závozu: ${prehled.bezDneZavozu}.` : ''}
                </p>
                <ul className="mt-2 space-y-1" data-testid="odberatel-dny">
                  {prehled.dnyZavozu.map((d) => (
                    <li key={d.den} className="flex items-center gap-2 text-xs font-bold text-neutral-700">
                      <span className="w-6 shrink-0">{d.zkratka}</span>
                      <span className="flex-1 h-3 rounded-full bg-neutral-100 overflow-hidden" aria-hidden="true">
                        <span className="block h-full rounded-full" style={{ width: `${nejvicDen > 0 ? (d.objednavek / nejvicDen) * 100 : 0}%`, backgroundColor: barvy.HLAVNI }} />
                      </span>
                      <span className="w-6 text-right tabular-nums">{d.objednavek}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="card p-3.5 sm:p-5" data-testid="odberatel-obaly">
            <Nadpis text="V čem bere" popis="Za posledních 12 měsíců, po velikostech sudů a lahví." />
            {prehled.obaly.length === 0 ? (
              <p className="text-sm text-neutral-600">Za posledních 12 měsíců nic.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                      <th scope="col" className="text-left py-2">Obal</th>
                      <th scope="col" className="text-right py-2">Kusů</th>
                      <th scope="col" className="text-right py-2">hl</th>
                      <th scope="col" className="text-right py-2">Podíl</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prehled.obaly.map((o) => (
                      <tr key={o.id} className="border-b border-neutral-100 last:border-0">
                        <td className="py-2 font-bold text-neutral-900">{o.nazev}</td>
                        <td className="text-right tabular-nums font-black text-neutral-900">{o.kusu.toLocaleString('cs-CZ')}</td>
                        <td className="text-right tabular-nums text-neutral-700">{hl(o.litry).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}</td>
                        <td className="text-right tabular-nums text-neutral-700">{litryObalu > 0 ? `${Math.round((o.litry / litryObalu) * 100)} %` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card p-3.5 sm:p-5" data-testid="odberatel-piva">
            <Nadpis text="Jaká piva" popis="Za posledních 12 měsíců. Limonády se nepočítají (jako ve Výstavu)." />
            {prehled.piva.length === 0 ? (
              <p className="text-sm text-neutral-600">Za posledních 12 měsíců nic.</p>
            ) : (
              <ul className="space-y-1.5">
                {prehled.piva.map((b) => (
                  <li key={b.id || b.nazev} className="text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-neutral-900 truncate">{b.nazev}</span>
                      <span className="tabular-nums font-black text-neutral-900 shrink-0">{hlText(b.litry)}</span>
                    </div>
                    <span className="block h-2 mt-0.5 rounded-full bg-neutral-100 overflow-hidden" aria-hidden="true">
                      <span className="block h-full rounded-full" style={{ width: `${litryPiv > 0 ? (b.litry / litryPiv) * 100 : 0}%`, backgroundColor: barvy.HLAVNI }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 📅 Po letech (3. 12. 2026: „u všeho … porovnávat s loňskými roky") — každý rok jedna čára. */}
          {prehled.roky.length > 0 && (
            <PorovnaniLet
              nadpis="Po letech"
              popis={`Odběr ${vybrany} po měsících — každý rok jedna čára.`}
              poDnech={poDnechOdberatele}
              pokrytiOd={pokrytiObjednavek}
              dnes={dnes}
              navic={{ nazev: 'Objednávek', hodnota: (rok) => String(prehled.roky.find((r) => r.rok === String(rok))?.objednavek ?? 0) }}
              testId="odberatel-roky"
              poznamka={popisRoku}
            />
          )}

          <p className="text-udaj font-semibold text-neutral-500 px-1">
            Počítá se den závozu (bez závozu den objednávky), zrušené objednávky ne. Odběratel = jméno na objednávce.
          </p>
        </>
      )}
    </div>
  );
}
