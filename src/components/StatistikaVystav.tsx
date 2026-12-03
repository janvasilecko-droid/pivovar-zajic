// 📊 Výstav — hlavní pohled Statistiky.
// ---------------------------------------------------------------------------
// Odpovídá na otázky, které o pivovaru padnou nejčastěji: kolik se uvařilo
// tento týden / měsíc / rok, jak to vypadá proti loňsku, které pivo táhne
// a kdo je největší odběratel.
//
// VÝSTAV JSOU JEN SUDY. Lahvuje se z už stočených sudů, takže lahve do výstavu
// nepatří — jinak by se tentýž objem počítal dvakrát. Lahvování se ukazuje
// zvlášť jako „přestočeno do lahví": kam pivo z výstavu putovalo.
//
// K barvám: řada barev je pevná a přiřazuje se podle POŘADÍ položky, ne podle
// aktuálního umístění v žebříčku — když se změní filtr, pivo si nechá svoji
// barvu. Řada je ověřená výpočtem pro světlý i tmavý režim a pro
// barvoslepost (lib/barvyGrafu.ts; 2. 12. 2026 nahradila tlumenou řadu
// s hnědou, která splývala s tlačítky). Vedle barvy je vždycky i popisek —
// barva sama nikdy nenese informaci.
//
// K trendu (2. 12. 2026: „ať to ukazuje trend, jestli to roste nebo klesá"):
// sloupce po měsících a týdnech mají přímku trendu a nad sebou větu „roste /
// klesá / drží se" (lib/trendRady.ts). Období, které ještě běží, je světlejší
// a do trendu se nepočítá; dlaždice nahoře ho srovnávají se STEJNOU ČÁSTÍ
// předchozího období, ne s celým.
import { useMemo, useState, type ReactNode } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { TrendingDown, TrendingUp, Minus, Store, ChevronDown } from 'lucide-react';
import { EmptyState } from './ui';
import { SipkyObdobi } from './SipkyObdobi';

export { SipkyObdobi };
import {
  formatHl, hl, litryPoMesicich, litryPoTydnech, litryPoObdobiAObalech, litryVRozsahu,
  obalyVCislech, obalyVDatech, pivaVCislech,
  podleOdberatelu, pondeliTydne, posunDnu,
  prumernaPotrebaKegu, popisRozsahu, denObdobi, rozpocetSudu, rozsahObdobi, zmenaProcent, podilSudyLahve, odberatelPoMesicich,
  posunMesicu, staceniAObjednavkyPoMesicich, predchoziKeSrovnani, predchoziStejnaCast, stejneObdobiLoni,
  type CisloRadek, type Obal, type Obdobi, type Pivo, type VyrobniRadek,
} from '../lib/statistika';
import { RADA_SVETLA } from '../lib/barvyGrafu';
import { nactiJson, ulozJson } from '../lib/uloziste';
import { popisDatumu, popisDneVRoce, prvniDen } from '../lib/porovnaniLet';
import { odMesice, prvniDenObjednavek } from '../lib/statistikaOdberatele';
import { normJmena } from '../lib/archivOdberatele';
import {
  OKNO_TRENDU_MESICE, SLOVA_MESICE, SLOVA_TYDNY, popisTrendu, radaProTrend, trendRady,
  type SlovaObdobi, type TrendRady,
} from '../lib/trendRady';

// Pořadí je záměrné — sousední dvojice musí být rozlišitelné i při barvosleposti.
/**
 * 🎨 Barvy grafu se berou z PROMĚNNÝCH, ne z napsaných hodnot.
 *
 * Recharts kreslí do SVG přes atributy `fill`/`stroke`, takže se na ně
 * nedají použít třídy — hodnota musí být řetězec. Dřív tu byly napsané
 * odstíny natvrdo, takže v tmavém režimu zůstala mřížka světlá, popisky
 * os tmavé (na tmavém pozadí je nebylo vidět) a koláč byl obtažený bílou.
 *
 * `barvaZMotivu()` přečte tutéž proměnnou, na které stojí celý
 * tailwind.config.js — takže graf sleduje motiv sám a nemá druhou sadu
 * barev, která by se rozešla.
 *
 * Čte se až při vykreslení (ne do konstanty), protože motiv se dá přepnout
 * za běhu v Nastavení.
 */
export function barvaZMotivu(promenna: string, zaloha: string): string {
  if (typeof window === 'undefined') return zaloha;
  const hodnota = getComputedStyle(document.documentElement).getPropertyValue(promenna).trim();
  // Proměnné jsou uložené jako „R G B" pro rgb(var(--x) / <alpha>).
  return hodnota ? `rgb(${hodnota.split(/\s+/).join(' ')})` : zaloha;
}

/**
 * Kategorická řada grafů podle motivu — osm barev v ověřeném pořadí
 * (lib/barvyGrafu.ts). První je hlavní barva jednořadých grafů.
 */
export function radaBarev(): string[] {
  return RADA_SVETLA.map((zaloha, i) => barvaZMotivu(`--graf-${i + 1}`, zaloha));
}

/** Sloupce širší než 24 px působí jako bloky, ne jako data — strop pro všechny grafy. */
export const MAX_SLOUPEC = 24;

/** Popisek v bublině grafu KEG vs lahve: hektolitry a podíl v tom sloupci. */
function popisSudyLahve(v: any, n: any, polozka: any): [string, string] {
  const p = polozka?.payload ?? {};
  const celkem = Number(p.sudy ?? 0) + Number(p.lahve ?? 0);
  const podil = celkem > 0 ? ` (${Math.round((Number(v) / celkem) * 100)} %)` : '';
  return [`${Number(v).toFixed(1)} hl${podil}`, n];
}

/** Sloupcový graf „jak odběratel objednával" — hl po měsících. */
function GrafOdberatele({ data, zvyraznitOd, zvyraznitDo, stylTooltipu, mrizka, inkTlumena, barvaOstatni, barvaHlavni }: {
  data: { mesic: string; litry: number; kusy: number }[];
  zvyraznitOd: string;
  zvyraznitDo: string;
  stylTooltipu: any;
  mrizka: string;
  inkTlumena: string;
  /** Barva vybraného období (hlavní barva grafů). */
  barvaHlavni: string;
  /** Barva měsíců mimo vybrané období (z motivu, viz BARVA_LONI). */
  barvaOstatni: string;
}) {
  const body = data.map((d) => ({
    // Číslo měsíce, ne zkratka: 12 zkratek se na telefonu do šířky nevejde
    // a slévaly se. Celý název s rokem je v bublině po klepnutí.
    popis: `${Number(d.mesic.slice(5, 7))}.`,
    hl: hl(d.litry),
    kusy: d.kusy,
    vybrano: d.mesic >= zvyraznitOd && d.mesic <= zvyraznitDo,
    mesic: d.mesic,
  }));
  const celkem = data.reduce((s, d) => s + d.litry, 0);
  return (
    <div className="pt-2 mt-1 border-t border-neutral-200">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-udaj font-black uppercase tracking-wider text-neutral-500">Jak objednával — posledních 12 měsíců</span>
        <span className="text-udaj font-bold text-neutral-500 tabular-nums shrink-0">{formatHl(celkem)} hl</span>
      </div>
      {celkem === 0 ? (
        <p className="text-udaj font-semibold text-neutral-500 py-2">Za posledních 12 měsíců nic neobjednal.</p>
      ) : (
        <div className="h-[140px] -ml-3 mt-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={body} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={mrizka} vertical={false} />
              <XAxis dataKey="popis" tick={{ fontSize: 10, fill: inkTlumena, fontWeight: 700 }} axisLine={false} tickLine={false} interval={0} />
              <YAxis tick={{ fontSize: 10, fill: inkTlumena }} axisLine={false} tickLine={false} width={30} />
              <Tooltip
                {...stylTooltipu}
                formatter={(v: any, _n: any, polozka: any) => [`${Number(v).toFixed(1)} hl · ${polozka?.payload?.kusy ?? 0} ks`, 'Objednáno']}
                labelFormatter={(_l: any, p: any) => {
                  const m = p?.[0]?.payload?.mesic as string | undefined;
                  return m ? `${MESICE_ZKR[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : '';
                }}
              />
              <Bar dataKey="hl" radius={[3, 3, 0, 0]} maxBarSize={22}>
                {body.map((b) => <Cell key={b.mesic} fill={b.vybrano ? barvaHlavni : barvaOstatni} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export const MESICE_ZKR = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];

type Props = {
  bottlingRows: VyrobniRadek[];
  keggingRows: VyrobniRadek[];
  /** Vyfasované a odepsané kusy — podklad pro rozpočet sudů. */
  fasovaniRows: VyrobniRadek[];
  writeoffRows: VyrobniRadek[];
  obaly: Obal[];
  piva: Pivo[];
  orders: { id: string; place_name: string | null; delivery_date: string | null; order_date: string; status: string }[];
  orderItems: { order_id: string; package_id: string | null; quantity: number | null }[];
  dnes: string;
  obdobi: Obdobi;
  onObdobi: (o: Obdobi) => void;
  /**
   * Starší data z tabulek na Disku (do 30. 6. 2026, lib/archivStatistiky.ts).
   * Jdou do grafů, součtů a srovnání stočeno × objednáno. Do žebříčku
   * odběratelů jen objednávky s přiřazeným odběratelem (lib/archivOdberatele.ts);
   * do rozpočtu sudů ne (u tabulek chybí fasování personálu a odpisy).
   */
  archiv?: {
    sudy: VyrobniRadek[];
    lahve: VyrobniRadek[];
    orders: (Props['orders'][number] & { prirazeni?: 'prirazeno' | 'neuvedeny' | 'neprirazeno'; jmeno_tabulky?: string | null })[];
    orderItems: Props['orderItems'];
    /** Poslední den v archivu objednávek (pro poznámku u odběratelů). */
    objednavkyDo?: string | null;
  };
  /** Správce: otevře okno „Odběratelé z tabulek" (poznámka u žebříčku odběratelů). */
  onPriradit?: () => void;
  /** Karta vložená pod graf po měsících — porovnání let (VystavPoLetech, vkládá History.tsx). */
  poMesicich?: ReactNode;
};

const POPIS_OBDOBI: Record<Obdobi, string> = {
  tyden: 'tento týden', mesic: 'tento měsíc', rok: 'letos', vse: 'za celou dobu',
};
const VOLBY_OBDOBI = [
  ['tyden', 'Týden'], ['mesic', 'Měsíc'], ['rok', 'Rok'], ['vse', 'Celkem'],
] as const satisfies readonly (readonly [Obdobi, string])[];

/** Zapamatovaná volba „Srovnat: s minulým / s loňskem" u týdne a měsíce (3. 12. 2026). */
const LS_SROVNANI = 'statistika.vystav.srovnani';
/** Zapamatovaný rozsah karty „Stočeno vs. objednáno" (6 měsíců / rok / vše). */
const LS_ROZSAH_SROVNANI = 'statistika.vystav.staceniRozsah';
type RozsahSrovnani = '6' | '12' | 'vse';
const VOLBY_ROZSAHU_SROVNANI = [['6', '6 měsíců'], ['12', 'Rok'], ['vse', 'Vše']] as const satisfies readonly (readonly [RozsahSrovnani, string])[];

const POPIS_PREDCHOZI: Record<Obdobi, string> = {
  tyden: 'minulý týden', mesic: 'minulý měsíc', rok: 'loni', vse: '',
};

export function Trend({ zmena }: { zmena: number | null }) {
  if (zmena === null) return null;
  const roste = zmena > 1, klesa = zmena < -1;
  const Ikona = roste ? TrendingUp : klesa ? TrendingDown : Minus;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-black ${
      roste ? 'text-emerald-700' : klesa ? 'text-rose-700' : 'text-neutral-500'
    }`}>
      <Ikona className="w-3.5 h-3.5" />
      {zmena > 0 ? '+' : ''}{zmena.toFixed(0)} %
    </span>
  );
}

function Dlazdice({ popis, litry, zmena, protiCemu }: {
  popis: string; litry: number; zmena: number | null; protiCemu?: string;
}) {
  return (
    <div className="card p-3.5 sm:p-4">
      <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">{popis}</div>
      <div className="font-display font-extrabold text-2xl sm:text-3xl text-neutral-900 tabular-nums mt-1">
        {formatHl(litry)} <span className="text-base font-bold text-neutral-400">hl</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 min-h-[18px]">
        <Trend zmena={zmena} />
        {zmena !== null && protiCemu && <span className="text-udaj font-semibold text-neutral-400">proti {protiCemu}</span>}
      </div>
    </div>
  );
}

/** Popisek nad grafem — název nese informaci, takže u jedné řady netřeba legendu. */
export function Nadpis({ text, popis }: { text: string; popis?: string }) {
  return (
    <div className="mb-3">
      <h3 className="font-display font-extrabold text-sm text-neutral-900">{text}</h3>
      {popis && <p className="text-udaj font-semibold text-neutral-500 mt-0.5">{popis}</p>}
    </div>
  );
}

/**
 * Segmentový přepínač — pruh voleb, ze kterých je vybraná právě jedna.
 *
 * Schválně jedna komponenta pro VŠECHNY přepínače na téhle obrazovce
 * (období i pohled grafů): druhé místo se stejnými třídami by byla druhá
 * kopie téhož významu, a ta se dřív nebo později rozejde.
 */
export function Prepinac<T extends string>({ volby, vybrano, onZmena }: {
  volby: readonly (readonly [T, string])[];
  vybrano: T;
  onZmena: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 p-1 rounded-2xl bg-white border border-neutral-200 w-fit">
      {volby.map(([k, popisek]) => (
        <button
          key={k}
          type="button"
          onClick={() => onZmena(k)}
          aria-pressed={vybrano === k}
          className={`min-h-[44px] px-3 rounded-xl text-xs font-black transition ${
            vybrano === k ? 'bg-primary-600 text-white shadow-sm' : 'text-neutral-600 hover:bg-neutral-100'
          }`}
        >
          {popisek}
        </button>
      ))}
    </div>
  );
}

/** Kusy na jedno desetinné místo — průměr celé číslo skoro nikdy nevyjde. */
const ksFormat = (v: number) => v.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });

export const stylTooltipuZaklad = {
  contentStyle: { borderRadius: 12, fontSize: 12, fontWeight: 700 },
  labelStyle: { fontWeight: 800 },
};

/**
 * Skupina řádků tabulky „Obaly v číslech" — mezinadpis, řádky a součet.
 *
 * Součet je ZÁMĚRNĚ za skupinu, ne za celou tabulku: sudy a lahve se sčítat
 * nesmí (lahvuje se z už stočených sudů, tentýž objem by se počítal dvakrát)
 * a „kolik celkem lahví a kegů dohromady" je stejně údaj, který nikomu
 * neodpoví na nic.
 */
function SkupinaObalu({ nazev, radky, barvy, maZmenu }: {
  nazev: string; radky: CisloRadek[]; barvy: Map<string, string>; maZmenu: boolean;
}) {
  if (radky.length === 0) return null;
  const kusy = radky.reduce((s, r) => s + r.kusy, 0);
  const litry = radky.reduce((s, r) => s + r.litry, 0);
  return (
    <>
      <tr className="bg-neutral-50">
        <th scope="colgroup" colSpan={maZmenu ? 5 : 4} className="text-left py-1.5 text-udaj font-black uppercase tracking-wider text-neutral-500">
          {nazev}
        </th>
      </tr>
      {radky.map((r) => (
        <tr key={r.id} className="border-b border-neutral-100">
          <td className="py-2.5">
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvy.get(r.id) ?? RADA_SVETLA[1] }} />
              <span className="font-bold text-neutral-900">{r.nazev}</span>
            </span>
          </td>
          <td className="text-right tabular-nums font-black text-neutral-900">{r.kusy.toLocaleString('cs-CZ')}</td>
          <td className="text-right tabular-nums font-semibold text-neutral-700">{formatHl(r.litry)}</td>
          <td className="text-right tabular-nums font-semibold text-neutral-500 whitespace-nowrap">{(r.podil * 100).toFixed(0)} %</td>
          {maZmenu && <td className="text-right whitespace-nowrap"><Trend zmena={r.zmena} /></td>}
        </tr>
      ))}
      <tr className="border-b-2 border-neutral-200">
        <td className="py-2 font-black text-neutral-500 text-udaj uppercase tracking-wider">Dohromady</td>
        <td className="text-right tabular-nums font-black text-neutral-900">{kusy.toLocaleString('cs-CZ')}</td>
        <td className="text-right tabular-nums font-black text-neutral-900">{formatHl(litry)}</td>
        <td />
        {maZmenu && <td />}
      </tr>
    </>
  );
}

/**
 * Barvy grafů podle motivu pro další karty Statistiky (Tržby, trendy) —
 * stejné, jaké si počítá Výstav níž, ať grafy vypadají všude stejně.
 */
export function barvyGrafu() {
  const MRIZKA = barvaZMotivu('--bd-neutral-200', '#e2e8f0');
  const OBTAZENI = barvaZMotivu('--bg-white', '#ffffff');
  const RADA = radaBarev();
  return {
    INK_TLUMENA: barvaZMotivu('--ink-neutral-500', '#64748b'),
    MRIZKA,
    /** Celá kategorická řada a její první (hlavní) barva. */
    RADA,
    HLAVNI: RADA[0],
    BARVA_LONI: barvaZMotivu('--ink-neutral-400', '#94a3b8'),
    stylTooltipu: {
      contentStyle: {
        ...stylTooltipuZaklad.contentStyle,
        border: `1px solid ${MRIZKA}`,
        background: OBTAZENI,
        color: barvaZMotivu('--ink-neutral-900', '#0f172a'),
      },
      labelStyle: { ...stylTooltipuZaklad.labelStyle, color: barvaZMotivu('--ink-neutral-900', '#0f172a') },
    },
  };
}

/**
 * 📈 Věta k trendu nad grafem: šipka, slovo „roste / klesá / drží se" a o kolik.
 * Barva a šipka jsou navíc — co se děje, říká text (lib/trendRady.ts).
 */
export function TrendVeta({ trend, slova, jednotka = 'hl' }: { trend: TrendRady | null; slova: SlovaObdobi; jednotka?: string }) {
  const { slovo, veta } = popisTrendu(trend, slova, jednotka);
  const smer = trend?.smer;
  const Ikona = smer === 'roste' ? TrendingUp : smer === 'klesa' ? TrendingDown : Minus;
  const barva = smer === 'roste' ? 'text-emerald-700' : smer === 'klesa' ? 'text-rose-700' : 'text-neutral-700';
  return (
    <p className="flex items-start gap-1.5 text-xs font-semibold text-neutral-600 mb-2" data-testid="trend-veta" data-smer={smer ?? 'neurcen'}>
      <Ikona className={`w-4 h-4 shrink-0 mt-px ${barva}`} aria-hidden="true" />
      <span>
        <span className={`font-black ${barva}`}>{trend ? `Trend: ${slovo.toLowerCase()}` : slovo}</span>
        {trend ? ' — ' : '. '}{veta}
      </span>
    </p>
  );
}

export type RadekObdobi = { popis: string; hodnota: number; bezi: boolean };

/**
 * 🔢 Čísla pod grafem — totéž co sloupce, k přečtení bez míření prstem na
 * sloupec, a u každého období změna proti předchozímu. Běžící období změnu
 * nemá (srovnávala by se část s celkem).
 */
export function TabulkaObdobi({ nadpis, sloupec, radky, jednotka = 'hl' }: {
  nadpis: string; sloupec: string; radky: RadekObdobi[]; jednotka?: string;
}) {
  if (radky.length === 0) return null;
  return (
    <details className="mt-2 rounded-xl border border-neutral-200" data-testid="tabulka-obdobi">
      <summary className="cursor-pointer select-none px-3 py-3 text-xs font-black text-neutral-700">{nadpis}</summary>
      <div className="px-3 pb-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
              <th scope="col" className="text-left py-2">{sloupec}</th>
              <th scope="col" className="text-right py-2">{jednotka}</th>
              <th scope="col" className="text-right py-2">Proti předchozímu</th>
            </tr>
          </thead>
          <tbody>
            {radky.map((r, i) => (
              <tr key={r.popis} className="border-b border-neutral-100 last:border-0">
                <td className="py-2 font-bold text-neutral-900">{r.popis}</td>
                <td className="text-right tabular-nums font-black text-neutral-900">{r.hodnota.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}</td>
                <td className="text-right">
                  {r.bezi
                    ? <span className="text-udaj font-black text-neutral-500">ještě běží</span>
                    : i > 0 ? <Trend zmena={zmenaProcent(r.hodnota, radky[i - 1].hodnota)} /> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * Popisek hodnoty jen u vybraných sloupců (nejvyšší, poslední ukončený,
 * běžící) — číslo nad každým sloupcem by se na telefonu slilo a nikdo by
 * ho nečetl. Ostatní hodnoty jsou v bublině a v tabulce pod grafem.
 */
export function popisekSloupcu(indexy: Set<number>, ink: string) {
  return function Popisek(props: any) {
    const { x, y, width, value, index } = props;
    if (!indexy.has(index) || !(Number(value) > 0)) return null;
    return (
      <text x={Number(x) + Number(width) / 2} y={Number(y) - 5} textAnchor="middle" fontSize={10} fontWeight={800} fill={ink}>
        {Number(value).toLocaleString('cs-CZ', { maximumFractionDigits: Number(value) >= 100 ? 0 : 1 })}
      </text>
    );
  };
}

/** Které sloupce dostanou popisek: nejvyšší ukončený, poslední ukončený a běžící. */
export function indexyPopisku(hodnoty: number[], pocitane: boolean[], bezi: number): Set<number> {
  const out = new Set<number>();
  let nejvyssi = -1;
  let posledni = -1;
  hodnoty.forEach((v, i) => {
    if (!pocitane[i] || i === bezi) return;
    if (nejvyssi < 0 || v > hodnoty[nejvyssi]) nejvyssi = i;
    posledni = i;
  });
  if (nejvyssi >= 0) out.add(nejvyssi);
  if (posledni >= 0) out.add(posledni);
  if (bezi >= 0 && bezi < hodnoty.length) out.add(bezi);
  return out;
}

/** Kolik objemu z tabulek v období čeká na přiřazení odběratele a kolik je to jmen. */
function neprirazenoVRozsahu(archiv: Props['archiv'], mapaObalu: Map<string, Obal>, odDne: string, doDne: string) {
  const nepr = new Map<string, string>();
  for (const o of archiv?.orders ?? []) {
    if (o.prirazeni !== 'neprirazeno') continue;
    const den = o.delivery_date || o.order_date;
    if (!den || den < odDne || den > doDne) continue;
    nepr.set(o.id, normJmena(o.jmeno_tabulky ?? o.place_name ?? ''));
  }
  let litry = 0;
  for (const p of archiv?.orderItems ?? []) {
    if (!nepr.has(p.order_id)) continue;
    litry += Number(p.quantity || 0) * Number(mapaObalu.get(p.package_id ?? '')?.volume_l ?? 0);
  }
  return { litry, jmen: new Set(nepr.values()).size };
}

export default function StatistikaVystav({
  bottlingRows, keggingRows, fasovaniRows, writeoffRows, obaly, piva, orders, orderItems,
  dnes, obdobi, onObdobi, archiv, onPriradit, poMesicich,
}: Props) {
  // Barvy grafu podle motivu. Přepočítají se při každém vykreslení, takže
  // přepnutí světlý/tmavý v Nastavení se projeví bez znovunačtení stránky.
  const INK_TLUMENA = barvaZMotivu('--ink-neutral-500', '#64748b');
  const MRIZKA = barvaZMotivu('--bd-neutral-200', '#e2e8f0');
  const BARVA_LONI = barvaZMotivu('--ink-neutral-400', '#94a3b8');
  // Obtažení výsečí koláče musí být barva PODKLADU, ne bílá — v tmavém
  // režimu z bílé vznikly svítící linky přes celý graf.
  const OBTAZENI = barvaZMotivu('--bg-white', '#ffffff');
  // Kategorická řada podle motivu; první barva je hlavní (výstav, sudy).
  const RADA_BAREV = radaBarev();
  const BARVA_LETOS = RADA_BAREV[0];
  // Čára trendu a popisky sloupců — barva písma, ne barva řady.
  const INK = barvaZMotivu('--ink-neutral-900', '#0f172a');
  // Text legendy má barvu písma; kterou řadu znamená, říká barevná značka vedle
  // něj (světlá žlutá nebo tyrkysová by jako písmo na bílé nešla přečíst).
  const legenda = {
    wrapperStyle: { fontSize: 12, fontWeight: 700 },
    formatter: (text: any) => <span style={{ color: barvaZMotivu('--ink-neutral-700', '#334155') }}>{text}</span>,
  };
  const stylTooltipu = {
    contentStyle: {
      ...stylTooltipuZaklad.contentStyle,
      border: `1px solid ${MRIZKA}`,
      background: OBTAZENI,
      color: barvaZMotivu('--ink-neutral-900', '#0f172a'),
    },
    labelStyle: { ...stylTooltipuZaklad.labelStyle, color: barvaZMotivu('--ink-neutral-900', '#0f172a') },
  };

  const mapaObalu = useMemo(() => new Map(obaly.map((o) => [o.id, o])), [obaly]);
  // Výstav = stočené SUDY. Lahvování se sleduje zvlášť (viz komentář nahoře).
  // Starší data z tabulek (do 30. 6. 2026) se přidají k datům appky — doby se
  // nepřekrývají, nic se nezdvojí (viz lib/archivStatistiky.ts).
  const vyroba = useMemo(() => (archiv?.sudy.length ? [...archiv.sudy, ...keggingRows] : keggingRows), [archiv, keggingRows]);
  const lahvovani = useMemo(() => (archiv?.lahve.length ? [...archiv.lahve, ...bottlingRows] : bottlingRows), [archiv, bottlingRows]);
  const objednavkySrovnani = useMemo(() => (archiv?.orders.length ? [...archiv.orders, ...orders] : orders), [archiv, orders]);
  const polozkySrovnani = useMemo(() => (archiv?.orderItems.length ? [...archiv.orderItems, ...orderItems] : orderItems), [archiv, orderItems]);
  const [posunSrovnani, setPosunSrovnani] = useState(0);
  // Kolik měsíců karta „Stočeno vs. objednáno" ukazuje. Majitel 3. 12. 2026 viděl jen
  // červenec–prosinec a myslel si, že se objednávky z Excelu nenačetly — starší měsíce byly
  // jen za šipkou. „Vše" ukáže celou dobu od prvního zápisu (tabulky z Disku od listopadu 2024).
  const [rozsahSrovnani, setRozsahSrovnani] = useState<RozsahSrovnani>(() => {
    const v = nactiJson<string>(LS_ROZSAH_SROVNANI, '6');
    return v === '12' || v === 'vse' ? v : '6';
  });
  const zvolRozsahSrovnani = (r: RozsahSrovnani) => { setRozsahSrovnani(r); setPosunSrovnani(0); ulozJson(LS_ROZSAH_SROVNANI, r); };
  // První měsíc, ve kterém je stočeno nebo objednáno (storno se nepočítá).
  const prvniMesicSrovnani = useMemo(() => {
    let min = '';
    for (const r of vyroba) { const m = (r.entry_date ?? '').slice(0, 7); if (m && (min === '' || m < min)) min = m; }
    const obj = prvniDenObjednavek(objednavkySrovnani);
    if (obj && (min === '' || obj.slice(0, 7) < min)) min = obj.slice(0, 7);
    return min;
  }, [vyroba, objednavkySrovnani]);
  const staceniVsObjednavky = useMemo(() => {
    const tento = dnes.slice(0, 7);
    if (rozsahSrovnani === 'vse') {
      const od = prvniMesicSrovnani && prvniMesicSrovnani < tento ? prvniMesicSrovnani : tento;
      const mesicu = (Number(tento.slice(0, 4)) - Number(od.slice(0, 4))) * 12 + Number(tento.slice(5, 7)) - Number(od.slice(5, 7)) + 1;
      return staceniAObjednavkyPoMesicich(vyroba, objednavkySrovnani, polozkySrovnani, mapaObalu, tento, mesicu);
    }
    return staceniAObjednavkyPoMesicich(vyroba, objednavkySrovnani, polozkySrovnani, mapaObalu, posunMesicu(tento, posunSrovnani), Number(rozsahSrovnani));
  }, [vyroba, objednavkySrovnani, polozkySrovnani, mapaObalu, dnes, posunSrovnani, rozsahSrovnani, prvniMesicSrovnani]);

  // O kolik období zpět se zrovna kouká (0 = to, ve kterém jsme teď).
  // Posouvají se jím jen ROZPADY pod přepínačem; dlaždice a grafy nahoře
  // ukazují pořád aktuální stav.
  const [posun, setPosun] = useState(0);
  // S čím karty za období (obaly, piva, „Které pivo táhne") srovnávají: s minulým obdobím,
  // nebo se stejným obdobím loni (majitel 3. 12. 2026: „ať si můžu porovnávat s loňským rokem").
  const [srovnaniS, setSrovnaniS] = useState<'predchozi' | 'loni'>(() => (nactiJson<string>(LS_SROVNANI, 'predchozi') === 'loni' ? 'loni' : 'predchozi'));
  const zvolSrovnani = (s: 'predchozi' | 'loni') => { setSrovnaniS(s); ulozJson(LS_SROVNANI, s); };
  // Grafy umí dva pohledy: souhrn (a proti loňsku) a rozpad na konkrétní
  // obaly. Přepínač je společný pro oba grafy — jinak by šlo přepnout jeden
  // a druhý ne a člověk by porovnával dvě různé věci.
  const [rezimGrafu, setRezimGrafu] = useState<'celkem' | 'sudyLahve' | 'obaly'>('celkem');
  // Rozbalený odběratel v žebříčku — najednou jen jeden, ať se seznam
  // nerozjede přes celý displej.
  const [rozbalenyOdberatel, setRozbalenyOdberatel] = useState<string | null>(null);
  const denProObdobi = denObdobi(obdobi, dnes, posun);

  // Nadpisy pod přepínačem musí říkat, co je OPRAVDU vidět. Dokud se
  // needituje posun, zůstává zažité „tento měsíc"; po posunu se ukáže
  // konkrétní období, ať popisek nelže.
  const popisVybraneho = posun === 0 ? POPIS_OBDOBI[obdobi] : popisRozsahu(obdobi, denProObdobi);

  const { od, do: doKdy } = rozsahObdobi(obdobi, denProObdobi);
  // Nová identita objektu při každém renderu by shazovala každé `useMemo`,
  // které ho má v závislostech — proto se drží stabilní přes useMemo.
  // Běžící období se srovnává se STEJNOU ČÁSTÍ předchozího (2. 12. 2026), ukončené
  // (po listování šipkou) s celým předchozím — viz predchoziKeSrovnani.
  const predchozi = useMemo(() => predchoziKeSrovnani(obdobi, denProObdobi, dnes), [obdobi, denProObdobi, dnes]);
  const srovnavaCast = obdobi !== 'vse' && posun === 0;

  const soucty = useMemo(() => {
    const zaObdobi = (o: Obdobi) => {
      const r = rozsahObdobi(o, dnes);
      // Stejná část předchozího období, ne celé: druhého v měsíci by jinak
      // dlaždice hlásila −90 % jen proto, že měsíc teprve začal.
      const p = predchoziStejnaCast(o, dnes);
      const ted = litryVRozsahu(vyroba, mapaObalu, r.od, r.do);
      const drive = p ? litryVRozsahu(vyroba, mapaObalu, p.od, p.do) : 0;
      return { ted, zmena: p ? zmenaProcent(ted, drive) : null };
    };
    return { tyden: zaObdobi('tyden'), mesic: zaObdobi('mesic'), rok: zaObdobi('rok'), vse: zaObdobi('vse') };
  }, [vyroba, mapaObalu, dnes]);

  // První den, ze kterého existuje zápis výstavu. Období před ním nejsou nula,
  // jen ještě nemají data — do trendu ani do tabulky pod grafem nepatří.
  const prvniZaznam = useMemo(() => {
    let min = '';
    for (const r of vyroba) if (r.entry_date && (min === '' || r.entry_date < min)) min = r.entry_date;
    return min;
  }, [vyroba]);

  // ── Porovnání měsíců: letos vs. loni, měsíc po měsíci ────────────────────
  const mesice = useMemo(() => {
    const podleMesice = litryPoMesicich(vyroba, mapaObalu);
    const letos = dnes.slice(0, 4);
    const loni = String(Number(letos) - 1);
    const tento = dnes.slice(0, 7);
    const zaklad = MESICE_ZKR.map((zkr, i) => {
      const mm = String(i + 1).padStart(2, '0');
      const klic = `${letos}-${mm}`;
      return {
        mesic: zkr,
        klic,
        letos: hl(podleMesice.get(klic) ?? 0),
        loni: hl(podleMesice.get(`${loni}-${mm}`) ?? 0),
        bezi: klic === tento,
        // Měsíc od prvního zápisu do dneška; budoucí měsíce roku data mít nemůžou.
        maData: prvniZaznam !== '' && klic >= prvniZaznam.slice(0, 7) && klic <= tento,
      };
    });
    const bezi = zaklad.findIndex((r) => r.bezi);
    // Jen posledních pár ukončených měsíců: přímka přes celý rok by měřila sezónu
    // (od ledna do listopadu „roste" skoro vždy), ne to, co se děje teď.
    const trend = trendRady(radaProTrend(zaklad.map((r) => r.letos), zaklad.map((r) => r.maData), bezi, OKNO_TRENDU_MESICE));
    return {
      radky: zaklad.map((r, i) => ({ ...r, trend: trend ? trend.primka[i] : null })),
      trend,
      bezi,
      popisky: indexyPopisku(zaklad.map((r) => r.letos), zaklad.map((r) => r.maData), bezi),
    };
  }, [vyroba, mapaObalu, dnes, prvniZaznam]);
  const dataMesice = mesice.radky;

  const maLonskaData = useMemo(() => dataMesice.some((d) => d.loni > 0), [dataMesice]);

  // ── Posledních 12 týdnů ────────────────────────────────────────────────
  const tydny = useMemo(() => {
    const podleTydne = litryPoTydnech(vyroba, mapaObalu);
    const zaklad: { tyden: string; hl: number; bezi: boolean; maData: boolean }[] = [];
    for (let i = 11; i >= 0; i--) {
      const klic = pondeliTydne(posunDnu(dnes, -7 * i));
      zaklad.push({
        tyden: `${Number(klic.slice(8, 10))}.${Number(klic.slice(5, 7))}.`,
        hl: hl(podleTydne.get(klic) ?? 0),
        // Poslední sloupec je týden, ve kterém jsme — ještě běží.
        bezi: i === 0,
        // Týden, který skončil dřív, než vznikl první zápis, nemá data (ne nulu).
        maData: prvniZaznam !== '' && posunDnu(klic, 6) >= prvniZaznam,
      });
    }
    const bezi = zaklad.length - 1;
    const trend = trendRady(radaProTrend(zaklad.map((r) => r.hl), zaklad.map((r) => r.maData), bezi));
    return {
      radky: zaklad.map((r, i) => ({ ...r, trend: trend ? trend.primka[i] : null })),
      trend,
      bezi,
      popisky: indexyPopisku(zaklad.map((r) => r.hl), zaklad.map((r) => r.maData), bezi),
    };
  }, [vyroba, mapaObalu, dnes, prvniZaznam]);
  const dataTydny = tydny.radky;

  // Srovnání s předchozím obdobím se počítá rovnou u rozpadu — dřív se
  // dopočítávalo uvnitř `.map()` tabulky, tedy celý průchod daty na každý
  // jednotlivý řádek.
  // ── Stohované řady podle KONKRÉTNÍHO obalu ─────────────────────────────
  // Jeden sloupec = jeden měsíc/týden, jedna barva = jedna velikost sudu.
  // Souhrnný sloupec neukáže, že se výroba překlopila z třicítek na
  // padesátky — objem zůstane stejný a graf mlčí.
  const radyObalu = useMemo(() => obalyVDatech(vyroba, mapaObalu), [vyroba, mapaObalu]);

  const dataMesiceObaly = useMemo(() => {
    const podle = litryPoObdobiAObalech(vyroba, mapaObalu, (d) => d.slice(0, 7));
    const letos = dnes.slice(0, 4);
    return MESICE_ZKR.map((zkr, i) => {
      const vnitrni = podle.get(`${letos}-${String(i + 1).padStart(2, '0')}`);
      const radek: Record<string, string | number> = { mesic: zkr };
      for (const o of radyObalu) radek[o.id] = hl(vnitrni?.get(o.id) ?? 0);
      return radek;
    });
  }, [vyroba, mapaObalu, dnes, radyObalu]);

  const dataTydnyObaly = useMemo(() => {
    const podle = litryPoObdobiAObalech(vyroba, mapaObalu, pondeliTydne);
    const out: Record<string, string | number>[] = [];
    for (let i = 11; i >= 0; i--) {
      const pondeli = pondeliTydne(posunDnu(dnes, -7 * i));
      const vnitrni = podle.get(pondeli);
      const radek: Record<string, string | number> = {
        tyden: `${Number(pondeli.slice(8, 10))}.${Number(pondeli.slice(5, 7))}.`,
      };
      for (const o of radyObalu) radek[o.id] = hl(vnitrni?.get(o.id) ?? 0);
      out.push(radek);
    }
    return out;
  }, [vyroba, mapaObalu, dnes, radyObalu]);

  // ── KEG vs lahve po měsících a týdnech ─────────────────────────────────
  // Stejný výpočet jako karta „KEG vs lahve" (podilSudyLahve): lahve jsou
  // část výstavu, v sudech zůstal výstav − přestočeno do lahví.
  const dataMesiceSudyLahve = useMemo(() => {
    const sudy = litryPoMesicich(vyroba, mapaObalu);
    const lahve = litryPoMesicich(lahvovani, mapaObalu);
    const letos = dnes.slice(0, 4);
    return MESICE_ZKR.map((zkr, i) => {
      const k = `${letos}-${String(i + 1).padStart(2, '0')}`;
      const r = podilSudyLahve(sudy.get(k) ?? 0, lahve.get(k) ?? 0);
      return { mesic: zkr, sudy: hl(r.sudyL), lahve: hl(r.lahveL) };
    });
  }, [vyroba, lahvovani, mapaObalu, dnes]);

  const dataTydnySudyLahve = useMemo(() => {
    const sudy = litryPoTydnech(vyroba, mapaObalu);
    const lahve = litryPoTydnech(lahvovani, mapaObalu);
    const out: { tyden: string; sudy: number; lahve: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const pondeli = pondeliTydne(posunDnu(dnes, -7 * i));
      const r = podilSudyLahve(sudy.get(pondeli) ?? 0, lahve.get(pondeli) ?? 0);
      out.push({ tyden: `${Number(pondeli.slice(8, 10))}.${Number(pondeli.slice(5, 7))}.`, sudy: hl(r.sudyL), lahve: hl(r.lahveL) });
    }
    return out;
  }, [vyroba, lahvovani, mapaObalu, dnes]);

  // 📅 S čím se srovnává: s minulým obdobím, nebo (přepínač u týdne a měsíce) se stejným obdobím
  // loni — běžící období jen do téhož dne. Rok se proti loňsku srovnává vždy.
  // Srovnává se jen s obdobím, které má zápisy CELÉ (začíná v den prvního zápisu nebo později):
  // tabulky z Disku začínají 4. 11. 2024, prosinec 2024 proti listopadu nebo rok 2025 proti
  // roku 2024 by ukázaly nesmyslný nárůst. Chybějící data nejsou nula. Lahve mají vlastní začátek.
  const loniRozsah = useMemo(() => stejneObdobiLoni(obdobi, denProObdobi, dnes), [obdobi, denProObdobi, dnes]);
  const protiLonsku = srovnaniS === 'loni' && (obdobi === 'tyden' || obdobi === 'mesic');
  const kandidat = protiLonsku ? loniRozsah : predchozi;
  const prvniLahve = useMemo(() => prvniDen(lahvovani) ?? '', [lahvovani]);
  const srovnani = kandidat && prvniZaznam !== '' && kandidat.od >= prvniZaznam ? kandidat : null;
  const srovnaniLahve = kandidat && prvniLahve !== '' && kandidat.od >= prvniLahve ? kandidat : null;
  // Loňské období přesně: běžící jen do téhož dne („1. 12. – 3. 12. 2025"), ukončené celé („prosinec 2025").
  const rozsahLoni = srovnani && protiLonsku
    ? srovnavaCast ? `${popisDneVRoce(srovnani.od)} – ${popisDatumu(srovnani.do)}` : popisRozsahu(obdobi, srovnani.od)
    : '';
  const popisSrovnani = srovnani
    ? protiLonsku
      ? ` · změna proti stejnému období loni (${rozsahLoni})`
      : ` · změna proti období ${POPIS_PREDCHOZI[obdobi]}${srovnavaCast ? ' (jeho stejná část)' : ''}`
    : kandidat && prvniZaznam
      ? ` · ${protiLonsku ? 's loňskem' : `s obdobím ${POPIS_PREDCHOZI[obdobi]}`} srovnat nejde — zápisy jsou až od ${popisDatumu(prvniZaznam)}`
      : '';
  const lahveBezSrovnani = srovnani !== null && srovnaniLahve === null && prvniLahve !== '';
  const podlePiv = useMemo(
    () => pivaVCislech(vyroba, mapaObalu, piva, od, doKdy, srovnani),
    [vyroba, mapaObalu, piva, od, doKdy, srovnani],
  );
  const podleObalu = useMemo(
    () => obalyVCislech(vyroba, mapaObalu, od, doKdy, srovnani),
    [vyroba, mapaObalu, od, doKdy, srovnani],
  );
  // Kam pivo z výstavu putovalo — lahve a PET. Do výstavu se to nepřičítá.
  const podleLahvi = useMemo(
    () => obalyVCislech(lahvovani, mapaObalu, od, doKdy, srovnaniLahve),
    [lahvovani, mapaObalu, od, doKdy, srovnaniLahve],
  );
  const litryDoLahvi = useMemo(
    () => litryVRozsahu(lahvovani, mapaObalu, od, doKdy),
    [lahvovani, mapaObalu, od, doKdy],
  );
  // Odběratelé mají vlastní přepínač Měsíc / Rok (zadání 26. 9. 2026: „u
  // odběratelů dej nejen za měsíc, ale ať se dá překliknout i na rok").
  // Bere se aktuální měsíc / rok — žebříček se čte hlavně „kdo teď bere nejvíc".
  const [obdobiOdberatelu, setObdobiOdberatelu] = useState<'mesic' | 'rok'>('mesic');
  // Šipkami zpátky do minulých měsíců / let (0 = teď), stejně jako přepínač
  // období výš — jen vlastní, ať se dá listovat odběrateli zvlášť.
  const [posunOdberatelu, setPosunOdberatelu] = useState(0);
  const denOdberatelu = denObdobi(obdobiOdberatelu, dnes, posunOdberatelu);
  const rozsahOdberatelu = rozsahObdobi(obdobiOdberatelu, denOdberatelu);
  // Objednávky z tabulek s přiřazeným odběratelem (nebo bez jména = neuvedený) jdou do žebříčku
  // vedle appky; nepřiřazená jména ne — o těch je poznámka (lib/archivOdberatele.ts, 3. 12. 2026).
  const objednavkyOdberatelu = useMemo(() => {
    const zArchivu = (archiv?.orders ?? []).filter((o) => o.prirazeni === 'prirazeno' || o.prirazeni === 'neuvedeny');
    return zArchivu.length ? [...zArchivu, ...orders] : orders;
  }, [archiv, orders]);
  const polozkyOdberatelu = useMemo(() => (archiv?.orderItems.length ? [...archiv.orderItems, ...orderItems] : orderItems), [archiv, orderItems]);
  const odberatele = useMemo(
    () => podleOdberatelu(objednavkyOdberatelu, polozkyOdberatelu, mapaObalu, rozsahOdberatelu.od, rozsahOdberatelu.do).slice(0, 10),
    [objednavkyOdberatelu, polozkyOdberatelu, mapaObalu, rozsahOdberatelu.od, rozsahOdberatelu.do],
  );
  // Kolik objemu z tabulek v tomhle období čeká na přiřazení odběratele.
  const neprirazeno = useMemo(
    () => neprirazenoVRozsahu(archiv, mapaObalu, rozsahOdberatelu.od, rozsahOdberatelu.do),
    [archiv, mapaObalu, rozsahOdberatelu.od, rozsahOdberatelu.do],
  );

  // 📅 Odběratelé proti loňsku (majitel 3. 12. 2026): stejné období loni. Běžící měsíc / rok se
  // srovnává jen do dneška — objednávky na později v měsíci se do srovnání nepočítají, loni se
  // taky bere jen do téhož dne. Srovnává se jen s obdobím, které objednávky pokrývají celé
  // (tabulky z Disku nezačínají 1. ledna); nepřiřazená jména z tabulek se nepočítají ani loni.
  const loniOdberatelu = useMemo(() => stejneObdobiLoni(obdobiOdberatelu, denOdberatelu, dnes), [obdobiOdberatelu, denOdberatelu, dnes]);
  const prvniObjednavka = useMemo(() => prvniDenObjednavek(objednavkySrovnani) ?? '', [objednavkySrovnani]);
  const odberateleBezi = dnes >= rozsahOdberatelu.od && dnes <= rozsahOdberatelu.do;
  const srovnaniOdberatelu = useMemo(() => {
    if (!loniOdberatelu || prvniObjednavka === '' || loniOdberatelu.od < prvniObjednavka) return null;
    const litryPodle = (odDne: string, doDne: string) => new Map(
      podleOdberatelu(objednavkyOdberatelu, polozkyOdberatelu, mapaObalu, odDne, doDne).map((o) => [o.nazev, o.litry] as const),
    );
    return {
      letos: litryPodle(rozsahOdberatelu.od, odberateleBezi ? dnes : rozsahOdberatelu.do),
      loni: litryPodle(loniOdberatelu.od, loniOdberatelu.do),
      rozsah: loniOdberatelu,
    };
  }, [loniOdberatelu, prvniObjednavka, objednavkyOdberatelu, polozkyOdberatelu, mapaObalu, rozsahOdberatelu.od, rozsahOdberatelu.do, odberateleBezi, dnes]);
  const neprirazenoLoni = useMemo(
    () => (srovnaniOdberatelu ? neprirazenoVRozsahu(archiv, mapaObalu, srovnaniOdberatelu.rozsah.od, srovnaniOdberatelu.rozsah.do) : { litry: 0, jmen: 0 }),
    [srovnaniOdberatelu, archiv, mapaObalu],
  );
  const popisLoniOdberatelu = srovnaniOdberatelu
    ? ` · proti loňsku: ${odberateleBezi ? `${popisDneVRoce(srovnaniOdberatelu.rozsah.od)} – ${popisDatumu(srovnaniOdberatelu.rozsah.do)}` : popisRozsahu(obdobiOdberatelu, srovnaniOdberatelu.rozsah.od)}`
    : loniOdberatelu && prvniObjednavka
      ? ` · s loňskem srovnat nejde — objednávky jsou až od ${popisDatumu(prvniObjednavka)}`
      : '';

  // 🛢️ Kolik sudů průměrně padne za týden a za měsíc — podklad pro to, kolik
  // jich mít doma umytých. Počítá se z ukončených období (viz lib/statistika).
  const potrebaKegu = useMemo(
    () => prumernaPotrebaKegu(vyroba, mapaObalu, dnes),
    [vyroba, mapaObalu, dnes],
  );

  // 🛢️ Rozpočet sudů — co se stočilo proti tomu, co se vyfasovalo
  // a odepsalo. Dřív to bylo v měsíčních přehledech jako „Ztráty KEG",
  // ale jen souhrnem za měsíc; tady je to za zvolené období a po
  // konkrétních velikostech, protože sudy se neztrácejí rovnoměrně.
  // Jen z appky — u starších tabulek chybí fasování personálu a odpisy, rozpočet by lhal.
  const rozpocet = useMemo(
    () => rozpocetSudu(keggingRows, fasovaniRows, writeoffRows, orders, orderItems, mapaObalu, od, doKdy),
    [keggingRows, fasovaniRows, writeoffRows, orders, orderItems, mapaObalu, od, doKdy],
  );

  // Barva podle pořadí v katalogu, ne v žebříčku — pivo si barvu drží,
  // i když se filtrem změní pořadí. Bez useMemo schválně: barvy se berou
  // z motivu (světlý/tmavý) při každém vykreslení a mapa má pár položek.
  const barvaPiva = new Map(piva.map((p, i) => [p.id, RADA_BAREV[i % RADA_BAREV.length]] as const));
  const barvaObalu = new Map(obaly.map((o, i) => [o.id, RADA_BAREV[i % RADA_BAREV.length]] as const));

  const litryObdobi = litryVRozsahu(vyroba, mapaObalu, od, doKdy);
  const sudyVsLahve = podilSudyLahve(litryObdobi, litryDoLahvi);
  // Podíl v období ke srovnání — jen když jsou v něm celé zápisy sudů i lahví.
  const podilDrive = srovnani && srovnaniLahve
    ? podilSudyLahve(litryVRozsahu(vyroba, mapaObalu, srovnani.od, srovnani.do), litryVRozsahu(lahvovani, mapaObalu, srovnani.od, srovnani.do))
    : null;
  const ukazPodilDrive = podilDrive !== null && podilDrive.sudyL + podilDrive.lahveL > 0;
  const kdyDrive = protiLonsku ? 'loni' : POPIS_PREDCHOZI[obdobi];
  const kusuLahvi = podleLahvi.reduce((s, p) => s + p.kusy, 0);

  return (
    <div className="space-y-4">
      {/* Souhrn — čtyři čísla, na která se ptá každý */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Srovnává se se STEJNOU ČÁSTÍ předchozího období (pondělí–dnešek proti
            pondělí–témuž dni minulého týdne…), ne s celým — jinak by začátek
            týdne i měsíce vždycky vypadal jako propad. */}
        <Dlazdice popis="Tento týden" litry={soucty.tyden.ted} zmena={soucty.tyden.zmena} protiCemu="stejné části minulého týdne" />
        <Dlazdice popis="Tento měsíc" litry={soucty.mesic.ted} zmena={soucty.mesic.zmena} protiCemu="stejné části minulého měsíce" />
        <Dlazdice popis="Letos" litry={soucty.rok.ted} zmena={soucty.rok.zmena} protiCemu="loňsku ke stejnému dni" />
        <Dlazdice popis="Výstav celkem" litry={soucty.vse.ted} zmena={null} />
      </div>

      {/* 🛢️ Průměrná potřeba sudů — v KUSECH, ne v hektolitrech: odpovídá na
          „kolik jich musím mít doma umytých", a na to hektolitry neodpoví
          (padesátka i desítka je pořád jeden sud). Z ukončených období —
          běžící týden by průměr v pondělí strhl dolů. */}
      <section className="card p-3.5 sm:p-5">
        <Nadpis
          text="Průměrná potřeba sudů"
          popis={`Kolik sudů se průměrně stočí — z posledních ${potrebaKegu.tydnu} ukončených týdnů a ${potrebaKegu.mesicu} měsíců`}
        />
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-neutral-200 bg-white p-3">
            <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Na týden</div>
            <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums mt-1">
              {ksFormat(potrebaKegu.tyden)}{' '}
              <span className="text-base font-bold text-neutral-400">sudů</span>
            </div>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-3">
            <div className="text-udaj font-black uppercase tracking-wider text-neutral-500">Na měsíc</div>
            <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums mt-1">
              {ksFormat(potrebaKegu.mesic)}{' '}
              <span className="text-base font-bold text-neutral-400">sudů</span>
            </div>
          </div>
        </div>

        {/* 📦 Rozpad podle VELIKOSTI sudu. Souhrnné číslo nahoře neřekne,
            jestli mít nachystané padesátky, nebo třicítky — a přitom přesně
            to je ta otázka, kvůli které se sem člověk dívá. */}
        {potrebaKegu.obaly.length > 0 && (
          <div className="mt-3 overflow-x-auto -mx-1 px-1">
            <table className="table-drzi-prvni-sloupec w-full text-sm">
              <thead>
                <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                  <th scope="col" className="text-left py-2">Velikost sudu</th>
                  <th scope="col" className="text-right py-2">Na týden</th>
                  <th scope="col" className="text-right py-2">Na měsíc</th>
                </tr>
              </thead>
              <tbody>
                {potrebaKegu.obaly.map((o) => (
                  <tr key={o.id} className="border-b border-neutral-100 last:border-0">
                    <td className="py-2.5">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaObalu.get(o.id) ?? RADA_BAREV[1] }} />
                        <span className="font-bold text-neutral-900">{o.nazev}</span>
                      </span>
                    </td>
                    <td className="text-right tabular-nums font-black text-neutral-900">{ksFormat(o.tyden)} ks</td>
                    <td className="text-right tabular-nums font-semibold text-neutral-700">{ksFormat(o.mesic)} ks</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Přepínač pohledu grafů — souhrn, KEG vs lahve, nebo rozpad na
          konkrétní obaly. */}
      <Prepinac
        volby={[['celkem', 'Celkem'], ['sudyLahve', 'KEG vs lahve'], ['obaly', 'Po obalech']] as const}
        vybrano={rezimGrafu}
        onZmena={setRezimGrafu}
      />

      {/* Porovnání měsíců — dvě řady ve stejné jednotce, jedna osa. */}
      <section className="card p-3.5 sm:p-5">
        <Nadpis
          text="Výstav po měsících (sudy)"
          popis={
            rezimGrafu === 'sudyLahve'
              ? `Hektolitry za rok ${dnes.slice(0, 4)} — co zůstalo v sudech a co šlo do lahví`
              : rezimGrafu === 'obaly'
              ? `Hektolitry za rok ${dnes.slice(0, 4)} — sloupec rozpadlý na velikosti sudů`
              : maLonskaData
                ? `Hektolitry — ${dnes.slice(0, 4)} proti ${Number(dnes.slice(0, 4)) - 1}`
                : `Hektolitry za rok ${dnes.slice(0, 4)}`
          }
        />
        <TrendVeta trend={mesice.trend} slova={SLOVA_MESICE} />
        <div className="h-[240px] sm:h-[300px] -ml-3">
          <ResponsiveContainer width="100%" height="100%">
            {rezimGrafu === 'sudyLahve' ? (
              <BarChart data={dataMesiceSudyLahve} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={MRIZKA} vertical={false} />
                <XAxis dataKey="mesic" tick={{ fontSize: 11, fill: INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip {...stylTooltipu} formatter={popisSudyLahve} />
                <Legend {...legenda} />
                <Bar dataKey="sudy" name="V sudech (KEG)" stackId="sl" fill={RADA_BAREV[0]} stroke={OBTAZENI} strokeWidth={2} maxBarSize={22} />
                <Bar dataKey="lahve" name="V lahvích" stackId="sl" fill={RADA_BAREV[1]} stroke={OBTAZENI} strokeWidth={2} maxBarSize={22} />
              </BarChart>
            ) : rezimGrafu === 'obaly' ? (
              <BarChart data={dataMesiceObaly} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={MRIZKA} vertical={false} />
                <XAxis dataKey="mesic" tick={{ fontSize: 11, fill: INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip {...stylTooltipu} formatter={(v: any, n: any) => [`${Number(v).toFixed(1)} hl`, n]} />
                <Legend {...legenda} />
                {radyObalu.map((o) => (
                  <Bar key={o.id} dataKey={o.id} name={o.nazev} stackId="obaly" fill={barvaObalu.get(o.id) ?? RADA_BAREV[1]} stroke={OBTAZENI} strokeWidth={2} maxBarSize={22} />
                ))}
              </BarChart>
            ) : (
              <ComposedChart data={dataMesice} barGap={2} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={MRIZKA} vertical={false} />
                <XAxis dataKey="mesic" tick={{ fontSize: 11, fill: INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip {...stylTooltipu} formatter={(v: any, n: any) => [`${Number(v).toFixed(1)} hl`, n]} />
                {(maLonskaData || mesice.trend) && <Legend {...legenda} />}
                {maLonskaData && <Bar dataKey="loni" name={String(Number(dnes.slice(0, 4)) - 1)} fill={BARVA_LONI} radius={[4, 4, 0, 0]} maxBarSize={18} />}
                <Bar dataKey="letos" name={dnes.slice(0, 4)} fill={BARVA_LETOS} radius={[4, 4, 0, 0]} maxBarSize={18}>
                  {/* Měsíc, který ještě běží, je světlejší — není to propad, jen není celý. */}
                  {dataMesice.map((d) => <Cell key={d.klic} fillOpacity={d.bezi ? 0.45 : 1} />)}
                  <LabelList dataKey="letos" content={popisekSloupcu(mesice.popisky, INK)} />
                </Bar>
                {mesice.trend && (
                  <Line type="linear" dataKey="trend" name="Trend" stroke={INK} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} legendType="plainline" />
                )}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
        {rezimGrafu === 'celkem' && mesice.bezi >= 0 && (
          <p className="text-udaj font-semibold text-neutral-500 mt-1">
            Světlejší sloupec je měsíc, který ještě běží — do trendu se nepočítá.{mesice.trend ? ' Čárkovaná čára je trend.' : ''}
          </p>
        )}
        <TabulkaObdobi
          nadpis={`Čísla po měsících ${dnes.slice(0, 4)}`}
          sloupec="Měsíc"
          radky={dataMesice.filter((d) => d.maData).map((d) => ({ popis: d.mesic, hodnota: d.letos, bezi: d.bezi }))}
        />
      </section>

      {/* 📅 Porovnání let (3. 12. 2026) — každý rok jedna čára, tabulka po letech. */}
      {poMesicich}

      {/* Týdny — výstav a přímka trendu; běžící týden je světlejší. */}
      <section className="card p-3.5 sm:p-5">
        <Nadpis
          text="Posledních 12 týdnů"
          popis={
            rezimGrafu === 'sudyLahve' ? 'Hektolitry po týdnech — co zůstalo v sudech a co šlo do lahví'
              : rezimGrafu === 'obaly' ? 'Hektolitry po týdnech, sloupec rozpadlý na velikosti sudů'
                : 'Hektolitry stočené v jednotlivých týdnech'
          }
        />
        <TrendVeta trend={tydny.trend} slova={SLOVA_TYDNY} />
        <div className="h-[200px] sm:h-[240px] -ml-3">
          <ResponsiveContainer width="100%" height="100%">
            {rezimGrafu === 'sudyLahve' ? (
              <BarChart data={dataTydnySudyLahve} barCategoryGap="22%" margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={MRIZKA} vertical={false} />
                <XAxis dataKey="tyden" tick={{ fontSize: 10, fill: INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tick={{ fontSize: 11, fill: INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip {...stylTooltipu} formatter={popisSudyLahve} labelFormatter={(l) => `Týden od ${l}`} />
                <Legend {...legenda} />
                <Bar dataKey="sudy" name="V sudech (KEG)" stackId="sl" fill={RADA_BAREV[0]} stroke={OBTAZENI} strokeWidth={2} maxBarSize={MAX_SLOUPEC} />
                <Bar dataKey="lahve" name="V lahvích" stackId="sl" fill={RADA_BAREV[1]} stroke={OBTAZENI} strokeWidth={2} maxBarSize={MAX_SLOUPEC} />
              </BarChart>
            ) : rezimGrafu === 'obaly' ? (
              <BarChart data={dataTydnyObaly} barCategoryGap="22%" margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={MRIZKA} vertical={false} />
                <XAxis dataKey="tyden" tick={{ fontSize: 10, fill: INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tick={{ fontSize: 11, fill: INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip {...stylTooltipu} formatter={(v: any, n: any) => [`${Number(v).toFixed(1)} hl`, n]} labelFormatter={(l) => `Týden od ${l}`} />
                <Legend {...legenda} />
                {radyObalu.map((o) => (
                  <Bar key={o.id} dataKey={o.id} name={o.nazev} stackId="obaly" fill={barvaObalu.get(o.id) ?? RADA_BAREV[1]} stroke={OBTAZENI} strokeWidth={2} maxBarSize={MAX_SLOUPEC} />
                ))}
              </BarChart>
            ) : (
              <ComposedChart data={dataTydny} barCategoryGap="22%" margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={MRIZKA} vertical={false} />
                <XAxis dataKey="tyden" tick={{ fontSize: 10, fill: INK_TLUMENA, fontWeight: 700 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tick={{ fontSize: 11, fill: INK_TLUMENA }} axisLine={false} tickLine={false} width={38} />
                <Tooltip {...stylTooltipu} formatter={(v: any, n: any) => [`${Number(v).toFixed(1)} hl`, n]} labelFormatter={(l) => `Týden od ${l}`} />
                {tydny.trend && <Legend {...legenda} />}
                <Bar dataKey="hl" name="Výstav" fill={BARVA_LETOS} radius={[4, 4, 0, 0]} maxBarSize={MAX_SLOUPEC}>
                  {dataTydny.map((d) => <Cell key={d.tyden} fillOpacity={d.bezi ? 0.45 : 1} />)}
                  <LabelList dataKey="hl" content={popisekSloupcu(tydny.popisky, INK)} />
                </Bar>
                {tydny.trend && (
                  <Line type="linear" dataKey="trend" name="Trend" stroke={INK} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} legendType="plainline" />
                )}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
        {rezimGrafu === 'celkem' && (
          <p className="text-udaj font-semibold text-neutral-500 mt-1">
            Světlejší sloupec je týden, který ještě běží — do trendu se nepočítá.{tydny.trend ? ' Čárkovaná čára je trend.' : ''}
          </p>
        )}
        <TabulkaObdobi
          nadpis="Čísla po týdnech"
          sloupec="Týden od"
          radky={dataTydny.filter((d) => d.maData).map((d) => ({ popis: d.tyden, hodnota: d.hl, bezi: d.bezi }))}
        />
      </section>

      {/* Přepínač období pro rozpady pod ním + posouvání šipkami.
          Zadání 23. 9. 2026: „uprav ten filtr tyden, tento tyden at to
          ukazuje, mesic aktualni, rok aktualni a at se daj vsechny tyto
          udaje sipkama jednoduse posouvat." Výchozí je vždycky období,
          ve kterém jsme teď (posun 0); šipka vlevo jde do minulosti. */}
      <div className="flex flex-wrap items-center gap-2">
        <Prepinac
          volby={VOLBY_OBDOBI}
          vybrano={obdobi}
          onZmena={(o) => { onObdobi(o); setPosun(0); }}
        />

        {/* U „Celkem" není co posouvat — celá doba je jen jedna. */}
        {obdobi !== 'vse' && (
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white border border-neutral-200 w-fit">
            <button
              type="button"
              onClick={() => setPosun((p) => p - 1)}
              className="btn-ghost !rounded-xl !py-2 !px-3 font-black text-base"
              title="Předchozí období"
              aria-label="Předchozí období"
            >
              ‹
            </button>
            <span className="px-2 text-xs font-black text-neutral-900 tabular-nums whitespace-nowrap">
              {popisRozsahu(obdobi, denProObdobi)}
            </span>
            <button
              type="button"
              onClick={() => setPosun((p) => Math.min(0, p + 1))}
              disabled={posun >= 0}
              className="btn-ghost !rounded-xl !py-2 !px-3 font-black text-base disabled:opacity-30"
              title="Následující období"
              aria-label="Následující období"
            >
              ›
            </button>
            {posun !== 0 && (
              <button
                type="button"
                onClick={() => setPosun(0)}
                className="btn-ghost !rounded-xl !py-2 !px-3 text-xs font-black text-amber-700"
              >
                Teď
              </button>
            )}
          </div>
        )}

        {/* S čím srovnávat — majitel 3. 12. 2026: „I tyhle statistiky udělej tak, ať si můžu
            porovnávat s loňským rokem". Rok se proti loňsku srovnává vždy, u Celkem není s čím. */}
        {(obdobi === 'tyden' || obdobi === 'mesic') && (
          <div className="flex items-center gap-2" data-testid="srovnani-prepinac">
            <span className="text-udaj font-black uppercase tracking-wider text-neutral-500">Srovnat</span>
            <Prepinac
              volby={[['predchozi', obdobi === 'tyden' ? 'S minulým týdnem' : 'S minulým měsícem'], ['loni', 'S loňskem']] as const}
              vybrano={srovnaniS}
              onZmena={zvolSrovnani}
            />
          </div>
        )}
      </div>

      {/* 🛢️🍾 KEG vs lahve — zadání 26. 9. 2026: „dej ať je tam určitě podíl
          keg vs lahve". Lahve se plní z už stočených sudů, takže nejsou
          navíc k výstavu, ale jeho část: v sudech zůstal výstav minus to,
          co se přestočilo do lahví (lib/statistika.ts, podilSudyLahve). */}
      <section className="card p-3.5 sm:p-5">
        <Nadpis
          text="KEG vs lahve"
          popis={`${popisVybraneho} — kolik stočeného piva zůstalo v sudech a kolik šlo do lahví${!ukazPodilDrive ? '' : protiLonsku ? ` · pod tím loni (${rozsahLoni})` : ` · pod tím ${POPIS_PREDCHOZI[obdobi]}${srovnavaCast ? ' (jeho stejná část)' : ''}`}`}
        />
        {sudyVsLahve.sudyL + sudyVsLahve.lahveL === 0 ? (
          <p className="text-sm text-neutral-500 font-semibold py-4 text-center">V tomhle období se nic nestočilo.</p>
        ) : (
          <>
            <div
              className="flex h-4 gap-[2px] rounded-full overflow-hidden"
              role="img"
              aria-label={`Sudy ${(sudyVsLahve.podilSudy * 100).toFixed(0)} %, lahve ${(sudyVsLahve.podilLahve * 100).toFixed(0)} %`}
            >
              {/* Díl s nulou se nekreslí — po mezeře by z něj zbyl proužek, který nic neznamená. */}
              {sudyVsLahve.podilSudy > 0 && <div style={{ flexGrow: sudyVsLahve.podilSudy, flexBasis: 0, backgroundColor: RADA_BAREV[0] }} />}
              {sudyVsLahve.podilLahve > 0 && <div style={{ flexGrow: sudyVsLahve.podilLahve, flexBasis: 0, backgroundColor: RADA_BAREV[1] }} />}
            </div>
            <div className="grid grid-cols-2 gap-3 mt-3">
              <div>
                <div className="flex items-center gap-2 text-udaj font-black uppercase tracking-wider text-neutral-500">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: RADA_BAREV[0] }} />
                  V sudech (KEG)
                </div>
                <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums mt-1">
                  {(sudyVsLahve.podilSudy * 100).toFixed(0)} %
                </div>
                <div className="text-xs font-semibold text-neutral-500 tabular-nums">{formatHl(sudyVsLahve.sudyL)} hl</div>
                {ukazPodilDrive && (
                  <div className="text-udaj font-semibold text-neutral-500 tabular-nums mt-0.5" data-testid="podil-drive-sudy">
                    {kdyDrive} {(podilDrive.podilSudy * 100).toFixed(0)} % · {formatHl(podilDrive.sudyL)} hl
                  </div>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 text-udaj font-black uppercase tracking-wider text-neutral-500">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: RADA_BAREV[1] }} />
                  V lahvích
                </div>
                <div className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums mt-1">
                  {(sudyVsLahve.podilLahve * 100).toFixed(0)} %
                </div>
                <div className="text-xs font-semibold text-neutral-500 tabular-nums">{formatHl(sudyVsLahve.lahveL)} hl · {kusuLahvi} ks</div>
                {ukazPodilDrive && (
                  <div className="text-udaj font-semibold text-neutral-500 tabular-nums mt-0.5" data-testid="podil-drive-lahve">
                    {kdyDrive} {(podilDrive.podilLahve * 100).toFixed(0)} % · {formatHl(podilDrive.lahveL)} hl
                  </div>
                )}
              </div>
            </div>
            <p className="text-udaj text-neutral-400 font-semibold mt-2">
              Lahve se plní ze stočených sudů, proto jsou podílem výstavu ({formatHl(litryObdobi)} hl), ne něčím navíc.
              {sudyVsLahve.zDrivejsich && ' V tomhle období se lahvovalo víc, než se stočilo — i ze sudů stočených dřív.'}
            </p>
          </>
        )}
      </section>

      {/* 📦 Obaly v číslech — jádro toho, kvůli čemu se sem chodí.
          Zadání 23. 9. 2026: „nestojim o data kolik celkem bylo stoceny
          lahvi a kegu najednou (udaj k nicemu, je potreba vedet konkretni
          obaly kolik za jaky obdobi)." Řádek je proto JEDEN OBAL, ne skupina.

          Sudy a lahve mají vlastní podíl a vlastní součet, každá skupina
          zvlášť: sečíst je do jednoho by tentýž objem počítalo dvakrát,
          protože se lahvuje z už stočených sudů. */}
      {(podleObalu.length > 0 || podleLahvi.length > 0) && (
        <section className="card p-3.5 sm:p-5">
          <Nadpis
            text="Obaly v číslech"
            popis={`${popisVybraneho}${popisSrovnani}`}
          />
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="table-drzi-prvni-sloupec w-full text-sm">
              <thead>
                <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                  <th scope="col" className="text-left py-2">Obal</th>
                  <th scope="col" className="text-right py-2">Kusů</th>
                  <th scope="col" className="text-right py-2">Hektolitrů</th>
                  <th scope="col" className="text-right py-2">Podíl</th>
                  {srovnani && <th scope="col" className="text-right py-2">Změna</th>}
                </tr>
              </thead>
              <tbody>
                <SkupinaObalu
                  nazev="Sudy (výstav)"
                  radky={podleObalu}
                  barvy={barvaObalu}
                  maZmenu={!!srovnani}
                />
                <SkupinaObalu
                  nazev="Lahve a PET (přestočeno ze sudů)"
                  radky={podleLahvi}
                  barvy={barvaObalu}
                  maZmenu={!!srovnani}
                />
              </tbody>
            </table>
          </div>
          {lahveBezSrovnani && podleLahvi.length > 0 && (
            <p className="text-udaj font-semibold text-neutral-500 mt-2" data-testid="lahve-bez-srovnani">
              Lahve se srovnat nedají — jejich zápisy jsou až od {popisDatumu(prvniLahve)}.
            </p>
          )}
        </section>
      )}

      {/* Pivo a odběratelé vedle sebe — „kdo a co" za zvolené období. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Podíl piv */}
        <section className="card p-3.5 sm:p-5">
          <Nadpis text="Které pivo táhne" popis={`Podíl na výstavu ${popisVybraneho} · celkem ${formatHl(litryObdobi)} hl${popisSrovnani}`} />
          {podlePiv.length === 0 ? (
            <p className="text-sm text-neutral-500 font-semibold py-8 text-center">V tomhle období se nic nestočilo.</p>
          ) : (
            <>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={podlePiv} dataKey="litry" nameKey="nazev" innerRadius="52%" outerRadius="80%" paddingAngle={2} stroke={OBTAZENI} strokeWidth={2}>
                      {podlePiv.map((p) => <Cell key={p.id} fill={barvaPiva.get(p.id) ?? RADA_BAREV[0]} />)}
                    </Pie>
                    <Tooltip {...stylTooltipu} formatter={(v: any, n: any) => [`${(Number(v) / 100).toFixed(1)} hl`, n]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              {/* Tabulka vedle grafu — barva sama nikdy nenese informaci. */}
              <div className="space-y-1 mt-2">
                {podlePiv.map((p) => (
                  <div key={p.id} className="flex items-center gap-2.5 text-sm">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaPiva.get(p.id) }} />
                    <span className="flex-1 min-w-0 truncate font-bold text-neutral-800">{p.nazev}</span>
                    <span className="tabular-nums font-black text-neutral-900">{formatHl(p.litry)} hl</span>
                    <span className="tabular-nums font-semibold text-neutral-400 w-11 text-right">{(p.podil * 100).toFixed(0)} %</span>
                    {srovnani && <span className="w-16 text-right shrink-0" data-testid="pivo-zmena"><Trend zmena={p.zmena} /></span>}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Odběratelé */}
        <section className="card p-3.5 sm:p-5">
          <Nadpis
            text="Největší odběratelé"
            popis={`Podle objednaného množství ${obdobiOdberatelu === 'rok' ? 'za rok' : 'za měsíc'} ${popisRozsahu(obdobiOdberatelu, denOdberatelu)} — rozhoduje den závozu${popisLoniOdberatelu}`}
          />
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Prepinac
              volby={[['mesic', 'Měsíc'], ['rok', 'Rok']] as const}
              vybrano={obdobiOdberatelu}
              onZmena={(o) => { setObdobiOdberatelu(o); setPosunOdberatelu(0); }}
            />
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-white border border-neutral-200 w-fit">
              <button
                type="button"
                onClick={() => setPosunOdberatelu((p) => p - 1)}
                className="btn-ghost !rounded-xl !py-2 !px-3 font-black text-base"
                title="Předchozí období odběratelů"
                aria-label="Předchozí období odběratelů"
              >
                ‹
              </button>
              <span className="px-2 text-xs font-black text-neutral-900 tabular-nums whitespace-nowrap">
                {popisRozsahu(obdobiOdberatelu, denOdberatelu)}
              </span>
              <button
                type="button"
                onClick={() => setPosunOdberatelu((p) => Math.min(0, p + 1))}
                disabled={posunOdberatelu >= 0}
                className="btn-ghost !rounded-xl !py-2 !px-3 font-black text-base disabled:opacity-30"
                title="Následující období odběratelů"
                aria-label="Následující období odběratelů"
              >
                ›
              </button>
              {posunOdberatelu !== 0 && (
                <button
                  type="button"
                  onClick={() => setPosunOdberatelu(0)}
                  className="btn-ghost !rounded-xl !py-2 !px-3 text-xs font-black text-amber-700"
                >
                  Teď
                </button>
              )}
            </div>
          </div>
          {archiv?.objednavkyDo && neprirazeno.jmen > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="odberatele-archiv">
              <p className="text-udaj font-semibold text-neutral-500">
                Z tabulek (do {Number(archiv.objednavkyDo.slice(8, 10))}. {Number(archiv.objednavkyDo.slice(5, 7))}. {archiv.objednavkyDo.slice(0, 4)}) ještě
                {' '}{neprirazeno.jmen === 1 ? 'není přiřazené 1 jméno' : neprirazeno.jmen < 5 ? `nejsou přiřazená ${neprirazeno.jmen} jména` : `není přiřazeno ${neprirazeno.jmen} jmen`}
                {' '}({formatHl(neprirazeno.litry)} hl) — do žebříčku se nepočítají.
              </p>
              {onPriradit && (
                <button type="button" className="btn-secondary btn-sm tap" onClick={onPriradit}>Přiřadit odběratele</button>
              )}
            </div>
          )}
          {srovnaniOdberatelu && neprirazenoLoni.jmen > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="odberatele-loni-neprirazeno">
              <p className="text-udaj font-semibold text-neutral-500">
                Loni ve stejném období {neprirazenoLoni.jmen === 1 ? 'je v tabulkách 1 nepřiřazené jméno' : neprirazenoLoni.jmen < 5 ? `jsou v tabulkách ${neprirazenoLoni.jmen} nepřiřazená jména` : `je v tabulkách ${neprirazenoLoni.jmen} nepřiřazených jmen`}
                {' '}({formatHl(neprirazenoLoni.litry)} hl) — srovnání s loňskem je nepočítá.
              </p>
              {onPriradit && !(archiv?.objednavkyDo && neprirazeno.jmen > 0) && (
                <button type="button" className="btn-secondary btn-sm tap" onClick={onPriradit}>Přiřadit odběratele</button>
              )}
            </div>
          )}
          {odberatele.length === 0 ? (
            <EmptyState text="V tomhle období není žádná objednávka." icon={Store} />
          ) : (
            <div className="space-y-1.5">
              {odberatele.map((o, i) => {
                const podil = odberatele[0].litry > 0 ? o.litry / odberatele[0].litry : 0;
                const rozbaleno = rozbalenyOdberatel === o.nazev;
                return (
                  <div key={o.nazev}>
                    {/* 📦 Klik rozbalí, DO ČEHO se tomu odběrateli vozí.
                        Souhrnné „16 ks" se pro nachystání závozu použít nedá —
                        šest padesátek a deset PET je jiná práce než šestnáct
                        třicítek. */}
                    <button
                      type="button"
                      onClick={() => setRozbalenyOdberatel(rozbaleno ? null : o.nazev)}
                      aria-expanded={rozbaleno}
                      className="w-full text-left flex items-center gap-3 min-h-[44px] rounded-xl hover:bg-neutral-50 px-1 -mx-1 transition"
                    >
                      <span className="w-6 text-right tabular-nums font-black text-neutral-400 text-xs shrink-0">{i + 1}.</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold text-sm text-neutral-900 truncate">{o.nazev}</span>
                          <span className="tabular-nums font-black text-sm text-neutral-900 shrink-0">{formatHl(o.litry)} hl</span>
                        </div>
                        {/* Pruh je jen doplněk k číslu, ne jediný nositel informace. */}
                        <div className="h-1.5 rounded-full bg-neutral-100 mt-1 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${Math.max(2, podil * 100)}%`, backgroundColor: BARVA_LETOS }} />
                        </div>
                        <div className="text-udaj font-semibold text-neutral-500 mt-0.5 flex items-center gap-1">
                          <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${rozbaleno ? 'rotate-180' : ''}`} />
                          {o.kusy} ks · {o.objednavek} {o.objednavek === 1 ? 'objednávka' : o.objednavek < 5 ? 'objednávky' : 'objednávek'}
                          {!rozbaleno && o.obaly.length > 0 && <span className="text-neutral-400">· do čeho ▸</span>}
                        </div>
                        {srovnaniOdberatelu && (() => {
                          const letosL = srovnaniOdberatelu.letos.get(o.nazev) ?? 0;
                          const loniL = srovnaniOdberatelu.loni.get(o.nazev) ?? 0;
                          return (
                            <div className="text-udaj font-semibold text-neutral-500 mt-0.5 flex flex-wrap items-center gap-x-1.5" data-testid="odberatel-loni">
                              {odberateleBezi && <><span className="tabular-nums">do {popisDneVRoce(dnes)}: letos {formatHl(letosL)} hl ·</span>{' '}</>}
                              <span className="tabular-nums">loni {loniL > 0 ? `${formatHl(loniL)} hl` : 'nic'}</span>{' '}
                              <Trend zmena={zmenaProcent(letosL, loniL)} />
                            </div>
                          );
                        })()}
                      </div>
                    </button>
                    {rozbaleno && (
                      <div className="ml-9 mt-1 mb-2 rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 space-y-1">
                        {o.obaly.length === 0 ? (
                          <p className="text-udaj font-semibold text-neutral-500">U položek není uvedený obal.</p>
                        ) : (
                          <>
                            {o.obaly.map((ob) => (
                              <div key={ob.id} className="flex items-center gap-2.5 text-sm">
                                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaObalu.get(ob.id) ?? RADA_BAREV[1] }} />
                                <span className="flex-1 min-w-0 truncate font-bold text-neutral-800">{ob.nazev}</span>
                                <span className="tabular-nums font-black text-neutral-900">{ob.kusy} ks</span>
                                <span className="tabular-nums font-semibold text-neutral-400 w-24 text-right">
                                  {o.objednavek > 0 ? `${ksFormat(ob.kusy / o.objednavek)} / závoz` : ''}
                                </span>
                              </div>
                            ))}
                            <p className="text-udaj font-semibold text-neutral-500 pt-1 border-t border-neutral-200">
                              „/ závoz" = průměr na jednu objednávku v tomhle období — podklad pro to, co naložit.
                            </p>
                          </>
                        )}
                        {/* 📈 Jak objednával v čase — zadání 26. 9. 2026: „dej tam
                            možnost u odběratelů graf, jak objednával v čase každý
                            měsíc". 12 měsíců končících vybraným obdobím; měsíce
                            vybraného období jsou zvýrazněné. */}
                        <GrafOdberatele
                          data={odberatelPoMesicich(
                            objednavkyOdberatelu, polozkyOdberatelu, mapaObalu, o.nazev,
                            (rozsahOdberatelu.do.slice(0, 7) < dnes.slice(0, 7) ? rozsahOdberatelu.do : dnes).slice(0, 7),
                          )}
                          zvyraznitOd={rozsahOdberatelu.od.slice(0, 7)}
                          zvyraznitDo={rozsahOdberatelu.do.slice(0, 7)}
                          stylTooltipu={stylTooltipu}
                          mrizka={MRIZKA}
                          inkTlumena={INK_TLUMENA}
                          barvaOstatni={BARVA_LONI}
                          barvaHlavni={BARVA_LETOS}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

      </div>

      {/* Další rozpady — sbalené. Na telefonu dělaly skoro třetinu stránky
          a z velké části opakují, co je výš („Do jakých sudů" a „Přestočeno
          do lahví" jsou tytéž obaly jako v tabulce „Obaly v číslech", „Piva
          v číslech" tentýž rozpad jako graf „Které pivo táhne"). Čísla se
          nemění, jen jsou o klepnutí dál. */}
      {/* Stočeno vs. objednáno po měsících — 2. 10. 2026: „udělej tabulku,
          kde bude stáčení a pak objednávky, ta by se měla rozcházet o něco". */}
      <section className="card p-3.5 sm:p-5">
        <Nadpis
          text="Stočeno vs. objednáno"
          popis="Po měsících, v hl. Stočeno = výstav (sudy z tanku, lahve se plní z nich). Objednáno = objednávky bez storna podle dne závozu."
        />
        <div className="mb-3 flex flex-wrap items-center gap-2" data-testid="staceni-rozsah">
          <Prepinac volby={VOLBY_ROZSAHU_SROVNANI} vybrano={rozsahSrovnani} onZmena={zvolRozsahSrovnani} />
          {rozsahSrovnani === 'vse' ? (
            <span className="text-xs font-black text-neutral-900 tabular-nums">
              {popisRozsahu('mesic', (staceniVsObjednavky[0]?.mesic ?? dnes.slice(0, 7)) + '-01')} – {popisRozsahu('mesic', dnes.slice(0, 7) + '-01')}
            </span>
          ) : (
            <SipkyObdobi popis={`${popisRozsahu('mesic', (staceniVsObjednavky[0]?.mesic ?? dnes.slice(0, 7)) + '-01')} – ${popisRozsahu('mesic', (staceniVsObjednavky[staceniVsObjednavky.length - 1]?.mesic ?? dnes.slice(0, 7)) + '-01')}`} posun={posunSrovnani} onPosun={setPosunSrovnani} nazev="měsíc" />
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-udaj font-black uppercase tracking-wide text-neutral-500 border-b border-neutral-200">
                <th scope="col" className="text-left py-1.5 pr-2">Měsíc</th>
                <th scope="col" className="text-right py-1.5 px-2">Stočeno</th>
                {/* Měkké dělení: na úzkém telefonu se nadpis zalomí, místo aby tabulka utekla doprava. */}
                <th scope="col" className="text-right py-1.5 px-2">Objed{'\u00AD'}náno</th>
                <th scope="col" className="text-right py-1.5 pl-2">Rozdíl</th>
              </tr>
            </thead>
            <tbody>
              {staceniVsObjednavky.map((r) => {
                const rozdil = r.stocenoL - r.objednanoL;
                return (
                  <tr key={r.mesic} className="border-b border-neutral-100">
                    <td className="py-1.5 pr-2 font-bold text-neutral-900 whitespace-nowrap">{popisRozsahu('mesic', r.mesic + '-01')}</td>
                    {/* Jednotka je v popisku karty („v hl") — v buňkách by se na telefonu tabulka nevešla. */}
                    <td className="py-1.5 px-2 text-right tabular-nums font-black text-neutral-900 whitespace-nowrap">{formatHl(r.stocenoL)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums font-black text-neutral-900 whitespace-nowrap">{formatHl(r.objednanoL)}</td>
                    <td className={`py-1.5 pl-2 text-right tabular-nums font-bold whitespace-nowrap ${rozdil < 0 ? 'text-rose-700' : 'text-neutral-600'}`}>{rozdil > 0 ? '+' : rozdil < 0 ? '−' : ''}{formatHl(Math.abs(rozdil))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-udaj font-semibold text-neutral-500">
          Rozdíl je normální: co se stočí na konci měsíce, často odjede až v dalším, a část piva jde na fasování, prodejnu a akce. Velký rozdíl několik měsíců po sobě stojí za kontrolu.
        </p>
        {(archiv?.sudy.length || archiv?.orders.length) ? (
          <p className="mt-1 text-udaj font-semibold text-neutral-500" data-testid="staceni-zdroj">
            Do 30. 6. 2026 je stočeno i objednáno ze starých tabulek z Disku{prvniMesicSrovnani ? ` (${odMesice(prvniMesicSrovnani)})` : ''}, od 1. 7. 2026 z appky. Starší měsíce: „Vše“ nebo šipka ‹.
          </p>
        ) : null}
      </section>

      <details className="group">
        <summary className="card p-3.5 sm:p-4 cursor-pointer select-none list-none flex items-center justify-between gap-2">
          <span>
            <span className="block font-display font-black text-base text-neutral-900">Další rozpady</span>
            <span className="block text-udaj font-semibold text-neutral-500">Velikosti sudů v grafu, přestočeno do lahví, rozpočet sudů, piva v číslech</span>
          </span>
          <ChevronDown size={18} className="shrink-0 text-neutral-500 transition group-open:rotate-180" />
        </summary>
        <div className="space-y-4 mt-4">
          {/* Podíl obalů */}
          <section className="card p-3.5 sm:p-5">
            <Nadpis text="Do jakých sudů" popis={`Rozpad výstavu podle velikosti sudu ${popisVybraneho}`} />
            {podleObalu.length === 0 ? (
              <p className="text-sm text-neutral-500 font-semibold py-8 text-center">V tomhle období se nic nestočilo.</p>
            ) : (
              <>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={podleObalu} dataKey="litry" nameKey="nazev" innerRadius="52%" outerRadius="80%" paddingAngle={2} stroke={OBTAZENI} strokeWidth={2}>
                        {podleObalu.map((p) => <Cell key={p.id} fill={barvaObalu.get(p.id) ?? RADA_BAREV[1]} />)}
                      </Pie>
                      <Tooltip {...stylTooltipu} formatter={(v: any, n: any) => [`${(Number(v) / 100).toFixed(1)} hl`, n]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1 mt-2">
                  {podleObalu.map((p) => (
                    <div key={p.id} className="flex items-center gap-2.5 text-sm">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaObalu.get(p.id) }} />
                      <span className="flex-1 min-w-0 truncate font-bold text-neutral-800">{p.nazev}</span>
                      <span className="tabular-nums font-black text-neutral-900">{p.kusy} ks</span>
                      <span className="tabular-nums font-semibold text-neutral-400 w-16 text-right">{formatHl(p.litry)} hl</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        {/* Přestočeno do lahví — údaj o tom, kam pivo z výstavu šlo dál. */}
        <section className="card p-3.5 sm:p-5">
          <Nadpis
            text="Přestočeno do lahví"
            popis={`${popisVybraneho} — lahvuje se z už stočených sudů, do výstavu se to proto NEpřičítá`}
          />
          {podleLahvi.length === 0 ? (
            <p className="text-sm text-neutral-500 font-semibold py-6 text-center">V tomhle období se nelahvovalo.</p>
          ) : (
            <>
              <div className="flex items-baseline gap-2 mb-3">
                <span className="font-display font-extrabold text-2xl text-neutral-900 tabular-nums">{formatHl(litryDoLahvi)}</span>
                <span className="text-base font-bold text-neutral-400">hl</span>
                {litryObdobi > 0 && (
                  <span className="text-xs font-semibold text-neutral-500">
                    = {((litryDoLahvi / litryObdobi) * 100).toFixed(0)} % výstavu
                  </span>
                )}
              </div>
              <div className="space-y-1">
                {podleLahvi.map((p) => (
                  <div key={p.id} className="flex items-center gap-2.5 text-sm">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaObalu.get(p.id) }} />
                    <span className="flex-1 min-w-0 truncate font-bold text-neutral-800">{p.nazev}</span>
                    <span className="tabular-nums font-black text-neutral-900">{p.kusy} ks</span>
                    <span className="tabular-nums font-semibold text-neutral-400 w-16 text-right">{formatHl(p.litry)} hl</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 🛢️ Rozpočet sudů — přesunuto sem ze záložky „Měsíční přehledy",
            kde to viselo jako „Ztráty KEG" jen jako souhrn za měsíc.
            Vzorec je tentýž (stočeno − fasováno − odpisy), jen po konkrétních
            velikostech a za zvolené období. */}
        {rozpocet.length > 0 && (
          <section className="card p-3.5 sm:p-5">
            <Nadpis
              text="Rozpočet sudů"
              popis={`${popisVybraneho} — co se stočilo proti tomu, co se vyfasovalo a odepsalo`}
            />
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="table-drzi-prvni-sloupec w-full text-sm">
                <thead>
                  <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                    <th scope="col" className="text-left py-2">Sud</th>
                    <th scope="col" className="text-right py-2">Stočeno</th>
                    <th scope="col" className="text-right py-2">Fasováno</th>
                    <th scope="col" className="text-right py-2">Odpisy</th>
                    <th scope="col" className="text-right py-2">Objednáno</th>
                    <th scope="col" className="text-right py-2">Nerozpočteno</th>
                  </tr>
                </thead>
                <tbody>
                  {rozpocet.map((r) => (
                    <tr key={r.id} className="border-b border-neutral-100 last:border-0">
                      <td className="py-2.5">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaObalu.get(r.id) ?? RADA_BAREV[1] }} />
                          <span className="font-bold text-neutral-900">{r.nazev}</span>
                        </span>
                      </td>
                      <td className="text-right tabular-nums font-black text-neutral-900">{r.stoceno}</td>
                      <td className="text-right tabular-nums font-semibold text-neutral-700">{r.fasovano}</td>
                      <td className="text-right tabular-nums font-semibold text-neutral-700">{r.odpisy}</td>
                      <td className="text-right tabular-nums font-semibold text-neutral-500">{r.objednano}</td>
                      <td className={`text-right tabular-nums font-black ${r.nerozpocteno > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {r.nerozpocteno}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-udaj text-neutral-400 font-semibold mt-2">
              Nerozpočteno = stočeno − fasováno − odpisy. Objednané kusy jsou vedle jen jako kontext (podle dne závozu),
              do rozdílu nevstupují — objednávka není pohyb skladu.
            </p>
          </section>
        )}

        {/* Piva v číslech — tabulka jako alternativa ke grafu */}
        {podlePiv.length > 0 && (
          <section className="card p-3.5 sm:p-5">
            <Nadpis text="Piva v číslech" popis={`${popisVybraneho}${popisSrovnani}`} />
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="table-drzi-prvni-sloupec w-full text-sm">
                <thead>
                  <tr className="text-udaj font-black uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                    <th scope="col" className="text-left py-2">Pivo</th>
                    <th scope="col" className="text-right py-2">Kusů</th>
                    <th scope="col" className="text-right py-2">Hektolitrů</th>
                    <th scope="col" className="text-right py-2">Podíl</th>
                    {srovnani && <th scope="col" className="text-right py-2">Změna</th>}
                  </tr>
                </thead>
                <tbody>
                  {podlePiv.map((p) => {
                    return (
                      <tr key={p.id} className="border-b border-neutral-100 last:border-0">
                        <td className="py-2.5">
                          <span className="inline-flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: barvaPiva.get(p.id) }} />
                            <span className="font-bold text-neutral-900">{p.nazev}</span>
                          </span>
                        </td>
                        <td className="text-right tabular-nums font-semibold text-neutral-700">{p.kusy}</td>
                        <td className="text-right tabular-nums font-black text-neutral-900">{formatHl(p.litry)}</td>
                        <td className="text-right tabular-nums font-semibold text-neutral-500">{(p.podil * 100).toFixed(0)} %</td>
                        {srovnani && <td className="text-right"><Trend zmena={p.zmena} /></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        </div>
      </details>

      <p className="text-udaj text-neutral-400 font-semibold px-1">
        Výstav = objem stočených <strong>sudů</strong> (množství × objem obalu). Lahve se do něj nepočítají —
        lahvuje se z už stočených sudů, takže pivo v lahvi do výstavu vstoupilo už jako sud; přičítat ho znovu
        by tentýž objem počítalo dvakrát. Ze skladu se sudy na lahvování odečítají (viz Sklad → „Sud spotřebován
        na lahve"). Objednávky se do výstavu nepočítají — objednané pivo nemusí být stočené a naopak.
      </p>
    </div>
  );
}
