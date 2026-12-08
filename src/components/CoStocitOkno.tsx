// 🍺 Přehled „Co stočit" na úvodní stránce — co je potřeba stočit dnes, na
// vybraný den nebo za celý týden, sudy (KEG) i lahve najednou.
// ---------------------------------------------------------------------------
// Tvar je MATICE: jeden řádek = jedno pivo, sloupce = obaly (nejdřív sudy,
// pak lahve), v buňce kolik ještě chybí. Z provozu 14. 9. 2026: seznam
// „pivo × obal" pod sebou zabral při deseti pivech tři obrazovky a na
// telefonu byl vidět jen nadpis. Jde o přehled, proto se stočená piva
// nevypisují — jen se sečtou do řádku pod tabulkou.
//
// Čísla jsou z téhož výpočtu jako „Co stočit na který den" na obrazovkách
// Sudy a Lahve (lib/keggingPlan.ts) — plocha a obrazovka stáčení se tak
// nemůžou rozejít. Načítá se jen aktuální týden, ne celá historie.
//
// Volba období (týden nebo den v týdnu) a sbalení okna se pamatuje v telefonu.
import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Check, ChevronDown, ChevronRight, Truck } from 'lucide-react';
import { beerBg, beerName } from '../lib/supabase';
import { businessDateISO } from '../lib/businessDate';
import { isoWeekKey, weekRange } from './WeeklyOrderSummaryCard';
import { dayKeyFromISO, BEZ_TERMINU, type DayPlan } from '../lib/keggingPlan';
import { usePlanStaceni } from '../lib/usePlanStaceni';
import StaraDataPruh from './StaraDataPruh';
import PredemObjednaneUpozorneni from './PredemObjednaneUpozorneni';
import { planProVyber, ulozeneObdobi, denDalsihoZavozu, vlastniSudyVPlanu, chybiMimoVyber as spoctiChybiMimoVyber } from '../lib/coStocit';
import { predemObjednane, radkyUpozorneni } from '../lib/predemObjednane';
import { DAYS } from '../lib/shared';
import { uloz } from '../lib/uloziste';
import { IkonaSud, IkonaLahev } from './ikony';
import type { Page } from './Layout';

type Druh = 'sudy' | 'lahve';
// Nový klíč od 6. 10. 2026 — výchozí je celý týden pro všechny, i kdo měl
// uložené „dnes" (viz ulozeneObdobi).
const KLIC_OBDOBI = 'pivovar_costocit_obdobi2';
// Od 28. 9. 2026 je okno po otevření sbalené (z provozu: plocha s daty byla
// celá zabraná přehledy a k dlaždicím se muselo posouvat). Nový klíč, ať se
// sbalí všem jednou — kdo si ho pak rozbalí, tomu zůstane rozbalené.
const KLIC_SBALENO = 'pivovar_costocit_sbaleno2';
// „Rozumím" u upozornění na předem objednané (lib/predemObjednane.ts) — pamatuje se v zařízení do konce
// týdne (týden je součástí klíče), nová předem objednaná objednávka ho ukáže znovu.
const KLIC_PREDEM = 'pivovar_predem_skryto_';
const ctiSeznam = (klic: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(klic) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
};

const cti = (klic: string) => { try { return localStorage.getItem(klic); } catch { return null; } };


type Sloupec = { package_id: string; label: string; druh: Druh; volume_l: number };
type Radek = { beer_id: string; chybi: Map<string, number>; objednano: Set<string>; celkem: number };

/** Popisek obalu do úzkého sloupce: „KEG 50l" → „50l", „Lahev 0,5l" → „0,5l". */
function kratkyObal(label: string): string {
  const m = label.match(/\d+(?:[,.]\d+)?\s*l\b/i);
  return m ? m[0].replace(/\s+/g, '') : label;
}

/**
 * Sestaví matici z plánu sudů a lahví za vybrané období. Sloupce jen pro
 * obaly, které někdo objednal; řádky jen pro piva, kde ještě něco chybí.
 */
export function sestavMatici(plany: { druh: Druh; plan: DayPlan }[]) {
  const sloupce = new Map<string, Sloupec>();
  const radky = new Map<string, Radek>();
  const hotovaPiva = new Set<string>();
  for (const { druh, plan } of plany) {
    for (const it of plan.items) {
      if (it.ordered <= 0) continue;
      if (!sloupce.has(it.package_id)) {
        sloupce.set(it.package_id, { package_id: it.package_id, label: kratkyObal(it.package_label), druh, volume_l: it.volume_l });
      }
      const r = radky.get(it.beer_id) ?? { beer_id: it.beer_id, chybi: new Map(), objednano: new Set(), celkem: 0 };
      r.objednano.add(it.package_id);
      if (it.missing > 0) {
        r.chybi.set(it.package_id, (r.chybi.get(it.package_id) ?? 0) + it.missing);
        r.celkem += it.missing;
      }
      radky.set(it.beer_id, r);
    }
  }
  for (const r of radky.values()) if (r.celkem === 0) hotovaPiva.add(r.beer_id);
  const serazeneSloupce = [...sloupce.values()].sort((a, z) =>
    (a.druh === z.druh ? 0 : a.druh === 'sudy' ? -1 : 1) || z.volume_l - a.volume_l);
  const serazeneRadky = [...radky.values()].filter((r) => r.celkem > 0).sort((a, z) => z.celkem - a.celkem);
  const soucty = new Map(serazeneSloupce.map((s) => [
    s.package_id, serazeneRadky.reduce((n, r) => n + (r.chybi.get(s.package_id) ?? 0), 0),
  ]));
  return { sloupce: serazeneSloupce, radky: serazeneRadky, soucty, hotovaPiva };
}

export default function CoStocitOkno({ setPage, sudy, lahve }: {
  setPage: (p: Page, targetSection?: string, subTab?: string) => void;
  /** Smí uživatel vidět stáčení sudů / lahví. */
  sudy: boolean;
  lahve: boolean;
}) {
  const dnes = businessDateISO();
  const weekKey = isoWeekKey(dnes);
  const { label: weekLabel } = weekRange(weekKey);
  const dnesniDen = dayKeyFromISO(dnes);

  // 'tyden' nebo den v týdnu — výchozí celý týden, zvolený den se pamatuje,
  // dokud se neklikne na jiný (6. 10. 2026, lib/coStocit.ts ulozeneObdobi).
  const [obdobi, setObdobi] = useState<string>(() => ulozeneObdobi(cti(KLIC_OBDOBI), dnesniDen));
  const [sbaleno, setSbaleno] = useState(() => cti(KLIC_SBALENO) !== '0');
  const [skrytoPredem, setSkrytoPredem] = useState<string[]>(() => ctiSeznam(KLIC_PREDEM + weekKey));

  // Data i plán sudů a lahví — sdílené se Sklepem (lib/usePlanStaceni.ts),
  // ať obě místa počítají „co stočit" jedním výpočtem.
  const { data, chyba, zPameti, nacti: nactiPlan, planySudy, planyLahve } = usePlanStaceni(weekKey, { sudy, lahve });

  // 🚚 Den dalšího závozu se jen barevně označí, nevybírá se (6. 10. 2026:
  // „den dalšího závozu jen označ barevně, třeba šedě"). Dřív se na nejbližší
  // den s chybějícím stočením okno samo přepínalo a zvolený den nedrželo.
  const dalsiZavoz = useMemo(() => denDalsihoZavozu([...planySudy, ...planyLahve], dnes), [planySudy, planyLahve, dnes]);

  const planSudy = useMemo(() => planProVyber(planySudy, obdobi, weekLabel), [planySudy, obdobi, weekLabel]);
  const planLahve = useMemo(() => planProVyber(planyLahve, obdobi, weekLabel), [planyLahve, obdobi, weekLabel]);
  const matice = useMemo(() => sestavMatici([
    ...(sudy ? [{ druh: 'sudy' as Druh, plan: planSudy }] : []),
    ...(lahve ? [{ druh: 'lahve' as Druh, plan: planLahve }] : []),
  ]), [sudy, lahve, planSudy, planLahve]);
  const pivoPodleId = useMemo(() => new Map((data?.beers ?? []).map((b) => [b.id, b])), [data]);

  // 📅 Předem objednané (lib/predemObjednane.ts): objednávky s týdenním předstihem a dnem závozu v tomhle
  // týdnu. Majitel 26. 11. 2026: „…upozornit v pondělí týden kdy to má být stočený." Plán je do týdne zařadí
  // sám, tohle je výslovné upozornění nad ním — vidět i při sbaleném okně.
  const predem = useMemo(() => (data ? predemObjednane(data.orders, data.orderItems, dnes) : []), [data, dnes]);
  const predemRadky = useMemo(() => {
    const obalPodleId = new Map((data?.packages ?? []).map((p) => [p.id, p]));
    return radkyUpozorneni(
      predem.filter((o) => !skrytoPredem.includes(o.id)),
      (id) => { const b = id ? pivoPodleId.get(id) : null; return b ? beerName(b) : 'pivo'; },
      (id) => { const p = id ? obalPodleId.get(id) : null; return p ? kratkyObal(p.label) : 'obal'; },
    );
  }, [predem, skrytoPredem, data, pivoPodleId]);
  function rozumimPredem() {
    const vse = predem.map((o) => o.id);
    setSkrytoPredem(vse);
    uloz(KLIC_PREDEM + weekKey, JSON.stringify(vse));
  }

  const objednanoCelkem = planSudy.totalOrdered + planLahve.totalOrdered;
  const sloupceSudu = matice.sloupce.filter((s) => s.druh === 'sudy').length;
  const sloupceLahvi = matice.sloupce.length - sloupceSudu;
  // ⚠️ Kolik chybí za CELÝ týden — i když se kouká na jeden den.
  //
  // Z provozu 22. 9. 2026: „na skladě mi to ukazuje −1×30 12sv, ale Co stočit
  // na středu mi ukazuje, že je vše stočené". Obojí byla pravda: středa
  // opravdu pokrytá byla, jenže ten chybějící sud visel na JINÉM dni (nebo
  // na objednávce bez dne dovozu) a denní pohled o něm mlčel — dokonce
  // svítil zelené „hotovo". Sklad počítá celý týden, plán jen vybraný den,
  // takže si navzájem odporovaly. Schodek mimo vybraný den se proto ukazuje
  // vždycky.
  // ✍️ Jen ODŠKRTNUTÉ, ale ve stáčení nezapsané.
  //
  // Tlačítko „Mám všech X" v plánu zapisuje do kegging_plan_checks —
  // je to pracovní odškrtávátko, ne evidence stáčení (a samo to říká).
  // Jenže tím položce spadne „chybí" na nulu a z plochy BEZE STOPY
  // zmizí: ve stáčení není zápis, ve skladu pořád nula, a nikdo už
  // neví, že se na to má sáhnout. Z provozu 22. 9. 2026: „klikl jsem
  // u 5×30 desítky na ‚vše mám‘, zmizely z hlavní plochy, ale nejsou
  // zapsané ve stáčení". Proto se to tady přizná.
  const jenOdskrtnuto = [...planSudy.items, ...planLahve.items]
    .reduce((s, it) => s + Math.max(0, Math.min(it.checked, it.ordered) - it.autoDone), 0);
  const chybiVeVyberu = planSudy.totalMissing + planLahve.totalMissing;
  const chybiMimoVyber = spoctiChybiMimoVyber(planySudy, obdobi) + spoctiChybiMimoVyber(planyLahve, obdobi);
  // 🛢️ Do vlastních sudů odběratelů (Duck and Dog, Michal Fojtovice, Martin u malých — lib/vlastniSudy.ts):
  // sklad je nepokryje, počítají se zvlášť. Majitel 8. 12. 2026: „vedle sudů co je potřeba stočit ukaž kolik
  // je potřeba stočit sudů DaD … ať vím, jestli mám dostatek našich sudů" (6. 10.: „počítej zvlášť, mimo
  // zásoby skladu"). Počítá se z vybraného období, stejně jako číslo v hlavičce.
  const vlastni = vlastniSudyVPlanu(planSudy);
  const doVlastnichSudu = vlastni.polozky.map((it) => {
    const kdo = [...new Set(it.orders.filter((o) => o.doVlastnichSudu && !o.delivered).map((o) => o.place_name))];
    const pivo = pivoPodleId.get(it.beer_id);
    return `${it.doVlastnichSudu}× ${kratkyObal(it.package_label)} ${pivo ? beerName(pivo) : it.beer_name} (${kdo.join(', ')})`;
  });
  const bezTerminu = (planySudy.find((p) => p.day === BEZ_TERMINU)?.totalMissing ?? 0)
    + (planyLahve.find((p) => p.day === BEZ_TERMINU)?.totalMissing ?? 0);

  const nazevObdobi = obdobi === 'tyden'
    ? `tento týden (${weekLabel})`
    : obdobi === dnesniDen ? 'dnes' : `na ${DAYS.find((d) => d.v === obdobi)?.label ?? obdobi}`;

  function zvolObdobi(o: string) {
    setObdobi(o);
    uloz(KLIC_OBDOBI, o);
  }
  function prepniSbaleni() {
    setSbaleno((s) => { uloz(KLIC_SBALENO, s ? '0' : '1'); return !s; });
  }

  const tlacitko = (aktivni: boolean, zavoz = false) =>
    `px-3 py-1.5 rounded font-black text-xs shrink-0 flex items-center gap-1.5 min-h-[36px] transition ${
      aktivni ? 'bg-amber-500 text-neutral-950 shadow-xs'
        : zavoz ? 'bg-neutral-200 text-neutral-950 border border-neutral-400 hover:bg-amber-50'
          : 'bg-white text-neutral-700 border border-neutral-200 hover:bg-amber-50'
    }`;
  // 🧱 Řádky i sloupce potřebovaly víc kontrastu — z provozu 15. 9. 2026:
  // „ať jsou vidět řádky i sloupce líp, hodně to splívá". Každá datová
  // buňka teď má tenkou svislou linku vlevo (oddělí ji od sousedního
  // obalu) a sudý řádek má sytější podklad než dřív skoro neviditelné
  // neutral-50/70.
  const bunka = 'px-1 py-1 text-center tabular-nums w-11 border-l border-neutral-200';
  /** Přechod ze sudů na lahve dostane sytější linku — pokračování barevného
   * předělu z hlavičky (border-sky-300) dolů přes celou tabulku. */
  const hranicaSkupiny = (i: number) =>
    i > 0 && matice.sloupce[i].druh === 'lahve' && matice.sloupce[i - 1].druh === 'sudy' ? 'border-l-2 border-sky-300' : '';

  return (
    <section className="bg-white rounded border border-neutral-200/90 shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={prepniSbaleni}
        className="w-full flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3.5 py-2.5 text-left bg-neutral-50/60"
        aria-expanded={!sbaleno}
      >
        <span className="font-display font-black text-neutral-950 flex items-center gap-2 min-w-0 flex-1">
          <IkonaSud className="shrink-0" />
          <span className="truncate">Co stočit {nazevObdobi}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {data && (planSudy.totalMissing + planLahve.totalMissing > 0 ? (
            <>
              {planSudy.totalMissing > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-neutral-950 font-black text-xs tabular-nums flex items-center gap-1">
                  <IkonaSud size={12} /> {planSudy.totalMissing}
                </span>
              )}
              {planLahve.totalMissing > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-neutral-950 font-black text-xs tabular-nums flex items-center gap-1">
                  <IkonaLahev size={12} /> {planLahve.totalMissing}
                </span>
              )}
            </>
          ) : chybiMimoVyber > 0 ? (
            /* Na vybraný den je hotovo, ale TÝDEN chybí — zelené „hotovo" by
               tady lhalo (viz komentář u chybiMimoVyber). */
            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-neutral-950 font-black text-xs tabular-nums flex items-center gap-1">
              <AlertTriangle size={12} /> týden {chybiMimoVyber}
            </span>
          ) : objednanoCelkem > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white font-black text-xs"><Check size={12} className="inline" /> hotovo</span>
          ) : null)}
          {sbaleno ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </span>
        {/* Hned pod počtem sudů vidět, kolik z nich je do vlastních sudů odběratelů (DaD…) — z toho je znát,
            kolik našich sudů je potřeba (8. 12. 2026). Vlastní řádek přes celou šířku: číslo se na telefonu
            nesmí useknout spolu s nadpisem. */}
        {data && vlastni.ks > 0 && (
          <span
            data-testid="costocit-vlastni-hlavicka"
            className="basis-full order-last truncate text-udaj font-black text-sky-950 bg-sky-50 border border-sky-300 rounded px-1.5 py-0.5"
          >
            z toho vlastní sudy odběratelů: {vlastni.ks} ({vlastni.odberatele.join(', ')})
          </span>
        )}
      </button>

      {predemRadky.length > 0 && <PredemObjednaneUpozorneni radky={predemRadky} onRozumim={rozumimPredem} />}

      {!sbaleno && (
        <div className="px-3.5 pb-3 pt-2 space-y-2">
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
            <button type="button" className={tlacitko(obdobi === 'tyden')} onClick={() => zvolObdobi('tyden')}>
              <CalendarDays size={14} /> Týden
            </button>
            {DAYS.map((d) => {
              const chybi = (planySudy.find((x) => x.day === d.v)?.totalMissing ?? 0)
                + (planyLahve.find((x) => x.day === d.v)?.totalMissing ?? 0);
              return (
                <button key={d.v} type="button" className={tlacitko(obdobi === d.v, d.v === dalsiZavoz)} onClick={() => zvolObdobi(d.v)}
                  title={d.v === dalsiZavoz ? 'Den dalšího závozu' : undefined}>
                  {d.v === dalsiZavoz && <Truck size={12} className="shrink-0" />}
                  {d.v === dnesniDen ? 'Dnes' : d.label}
                  {chybi > 0 && (
                    <span className={`px-1.5 rounded-full text-udaj font-black ${obdobi === d.v ? 'bg-neutral-950 text-amber-300' : 'bg-amber-300 text-amber-950'}`}>
                      {chybi}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Plán z paměti telefonu nebo po neúspěšném načtení: „kolik chybí
              stočit" pak nemusí být aktuální. */}
          {data && (
            <StaraDataPruh
              className="mb-2"
              zPameti={zPameti}
              chyba={chyba ? 'Plán stáčení se nepodařilo obnovit.' : null}
              onZnovu={nactiPlan}
            />
          )}

          {chyba && !data ? (
            <p className="text-udaj font-bold text-rose-700">Plán stáčení se nepodařilo načíst.</p>
          ) : !data ? (
            <p className="text-udaj font-bold text-neutral-500">Načítám…</p>
          ) : objednanoCelkem === 0 ? (
            <p className="text-sm font-bold text-emerald-700">Nic k stočení — žádné objednávky.</p>
          ) : matice.radky.length === 0 ? (
            <p className="text-sm font-bold text-emerald-700"><Check size={14} className="inline" /> Všechno je stočené.</p>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm border-collapse">
                <thead>
                  {sloupceSudu > 0 && sloupceLahvi > 0 && (
                    <tr className="text-udaj font-black text-neutral-500">
                      <th />
                      <th colSpan={sloupceSudu} className="px-1 pt-0.5 text-center border-b-2 border-amber-300">
                        <span className="inline-flex items-center gap-1"><IkonaSud size={12} /> Sudy</span>
                      </th>
                      <th colSpan={sloupceLahvi} className="px-1 pt-0.5 text-center border-b-2 border-sky-300">
                        <span className="inline-flex items-center gap-1"><IkonaLahev size={12} /> Lahve</span>
                      </th>
                    </tr>
                  )}
                  <tr className="text-udaj font-black text-neutral-600 border-b border-neutral-200">
                    <th className="text-left px-1 py-1">Pivo</th>
                    {matice.sloupce.map((s, i) => (
                      <th key={s.package_id} className={`${bunka} whitespace-nowrap ${hranicaSkupiny(i)}`}>{s.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matice.radky.map((r) => {
                    const pivo = pivoPodleId.get(r.beer_id);
                    return (
                      <tr key={r.beer_id} className="border-b border-neutral-200 even:bg-neutral-100/80">
                        <td className="px-1 py-1 max-w-0 w-full">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0 border border-neutral-300" style={{ background: beerBg(pivo) }} />
                            <span className="truncate font-bold text-neutral-900">{pivo ? beerName(pivo) : '?'}</span>
                          </span>
                        </td>
                        {matice.sloupce.map((s, i) => {
                          const n = r.chybi.get(s.package_id) ?? 0;
                          return (
                            <td key={s.package_id} className={`${bunka} ${hranicaSkupiny(i)}`}>
                              {/* Jen to, co je potřeba stočit — pokryté položky se nezobrazují
                                  (13. 10. 2026: „jen ukazuj, čeho je potřeba stočit"). */}
                              {n > 0 ? <span className="font-display font-black text-amber-800">{n}</span> : null}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-neutral-300 font-black">
                    <td className="px-1 py-1 text-udaj text-neutral-600">Celkem</td>
                    {matice.sloupce.map((s, i) => (
                      <td key={s.package_id} className={`${bunka} ${hranicaSkupiny(i)} font-display text-neutral-950`}>{matice.soucty.get(s.package_id) || ''}</td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* ➖ Mínus ve skladu je v číslech připočtený (30. 9. 2026: „proč když
              je v objednávce 1× 30 l Osma, mi to píše, že mám stočit 2"). */}

          {/* ⚠️ Schodek, který na vybraný den nevidíš. Bez tohohle řádku
              tvrdil denní pohled „vše stočeno", zatímco Sklad ukazoval
              mínus — a chybějící sud se našel až u závozu. */}
          {data && vlastni.ks > 0 && (
            <div data-testid="costocit-vlastni" className="text-udaj font-bold text-sky-950 bg-sky-50 border border-sky-300 rounded px-2 py-1.5 space-y-0.5">
              <p className="font-black">
                <IkonaSud size={12} className="inline mr-1" />
                Sudů celkem {planSudy.totalMissing}: vlastní sudy odběratelů {vlastni.ks} (sklad je nepokryje), naše {vlastni.naseKs}
              </p>
              <p>{doVlastnichSudu.join(' · ')}</p>
            </div>
          )}

          {data && chybiMimoVyber > 0 && (
            <p className="text-udaj font-black text-amber-900 bg-amber-50 border border-amber-300 rounded px-2 py-1.5 flex items-start gap-1.5">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>
                {chybiVeVyberu === 0
                  ? `Na ${nazevObdobi} je vše stočené, ale tento týden ještě chybí ${chybiMimoVyber} ks`
                  : `Mimo ${nazevObdobi} chybí tento týden ještě ${chybiMimoVyber} ks`}
                {bezTerminu > 0 ? ` (z toho ${bezTerminu} ks u objednávek bez dne dovozu)` : ' (na jiný den)'}
                {' — přepni na Týden.'}
              </span>
            </p>
          )}

          {/* ✍️ Odškrtnuté, ale nezapsané — viz komentář u jenOdskrtnuto. */}
          {data && jenOdskrtnuto > 0 && (
            <p className="text-udaj font-black text-amber-900 bg-amber-50 border border-amber-300 rounded px-2 py-1.5 flex items-start gap-1.5">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>
                {jenOdskrtnuto} ks je jen odškrtnuto v plánu, ale ve stáčení nezapsáno — ve skladu se to neprojeví.
                {' '}Zapiš je v „Začátek stáčení", nebo odškrtnutí zruš.
              </span>
            </p>
          )}

          {data && bezTerminu > 0 && obdobi === 'tyden' && (
            <p className="text-udaj font-bold text-neutral-500">Včetně {bezTerminu} ks z objednávek bez dne dovozu.</p>
          )}

          <div className="flex gap-3">
            {sudy && (
              <button type="button" onClick={() => setPage('kegging', undefined, 'plan')} className="text-xs font-black text-amber-800 hover:underline min-h-[44px]">
                Plán sudů →
              </button>
            )}
            {lahve && (
              <button type="button" onClick={() => setPage('bottling', undefined, 'potreba')} className="text-xs font-black text-amber-800 hover:underline min-h-[44px]">
                Plán lahví →
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
