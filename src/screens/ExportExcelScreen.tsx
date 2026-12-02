// 📗 Export do Excelu — jedno místo pro všechny měsíční zápisy.
// ---------------------------------------------------------------------------
// Dřív měla každá obrazovka vlastní tlačítko „Export Excel" a vznikalo z toho
// pět souborů z pěti míst. Tady se vybere období (výchozí je minulý měsíc,
// protože se to dělá po jeho uzavření) a stáhne se JEDEN sešit, ve kterém má
// každý zápis svůj list — se stejným rozvržením, jaké má pivovar v ručních
// listech, aby se z něj dalo rovnou kopírovat.
import { useEffect, useMemo, useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { fetchAllRows, Package } from '../lib/supabase';
import { Kostra } from '../components/ui';
import { chyba, uspech, varovani } from '../lib/toast';
import { posunMesic } from '../lib/businessDate';
import { zavibruj } from '../lib/haptika';
import { jenStoceno, minusyVeStaceni, nazevSouboru, poctyRadku, stahniSesit, type ListExportu } from '../lib/mesicniExport';
import { jeLimonada } from '../lib/limonady';
import { prehledDoTsv, sestavPrehled, type VydejRadek } from '../lib/prehledVydeje';
import { buildMovements, expectedForMonth } from '../lib/stockLedger';
import { inventuraDoTsv, sestavInventuruExportu, type BeerProInventuru, type InventuraExportRadek } from '../lib/inventuraExport';
import { nactiSdilenouTabulku } from '../lib/sdilenaData';
import { EmailExportu } from '../components/EmailExportu';
import { predmetExportu } from '../../supabase/functions/_shared/export-email';

type Nactene = {
  packages: Package[];
  beers: BeerProInventuru[];
  fasovani: any[];
  prodejna: any[];
  odpis: any[];
  bottling: any[];
  kegging: any[];
  inventura: any[];
  zavoz: any[];
  akce: any[];
  prefuk: any[];
  dorovnani: any[];
  tanky: { id: string; label: string | null }[];
};

/** Minulý měsíc — uzávěrka se dělá po jeho konci, ne uprostřed. */
function minulyMesic(): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7);
}

function rozsahMesice(mesic: string): { od: string; do: string } {
  const [r, m] = mesic.split('-').map(Number);
  const posledni = new Date(Date.UTC(r, m, 0)).getUTCDate();
  return { od: `${mesic}-01`, do: `${mesic}-${String(posledni).padStart(2, '0')}` };
}

export default function ExportExcelScreen({ setPage }: { setPage?: (p: any, sec?: string) => void } = {}) {
  const [mesic, setMesic] = useState(minulyMesic);
  const [vlastniObdobi, setVlastniObdobi] = useState(false);
  const [od, setOd] = useState(() => rozsahMesice(minulyMesic()).od);
  const [doKdy, setDoKdy] = useState(() => rozsahMesice(minulyMesic()).do);
  const [data, setData] = useState<Nactene | null>(null);
  const [nacitam, setNacitam] = useState(true);
  const [stahuji, setStahuji] = useState(false);
  // Které listy se do sešitu NEDÁVAJÍ (prázdná množina = všechny). Ať jde
  // stáhnout jen KEG nebo jen Lahve, ne pokaždé celý sešit.
  const [vynechane, setVynechane] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (vlastniObdobi) return;
    const r = rozsahMesice(mesic);
    setOd(r.od);
    setDoKdy(r.do);
  }, [mesic, vlastniObdobi]);

  useEffect(() => {
    let zruseno = false;
    (async () => {
      try {
        const [pk, bs, fa, pr, wo, bt, kg, tk, iv, zd, ak, pf, adj] = await Promise.all([
          fetchAllRows('packages', 'id,label,kind,volume_l'),
          // Pro list Inventura — potřebuje se vědět, které pivo je pořád
          // aktivní (viz lib/inventuraExport.ts, stejná úvaha jako v
          // Inventuře: skryté pivo se ukáže, jen když v měsíci mělo pohyb).
          fetchAllRows('beers', 'id,name,is_active'),
          fetchAllRows('fasovani', 'entry_date,beer_id,beer_name,package_id,quantity,who,note'),
          fetchAllRows('fasovani_private', 'entry_date,beer_id,beer_name,package_id,quantity,who,note'),
          // writeoffs nemá sloupec note (má reason) — s ním dotaz padal
          // a list „Vzorky promo a PR" se do sešitu vůbec nedostal.
          fetchAllRows('writeoffs', 'entry_date,beer_id,beer_name,package_id,quantity,who,reason'),
          fetchAllRows('bottling', 'entry_date,beer_id,beer_name,package_id,quantity,note,kegs_used,kegs_used_package_id,source_volume_l,created_at'),
          fetchAllRows('kegging', 'entry_date,beer_id,beer_name,package_id,quantity,note,cellar_tank_id'),
          fetchAllRows('cellar_tanks', 'id,label'),
          nactiSdilenouTabulku('inventory'),
          nactiSdilenouTabulku('zavoz_deductions'),
          nactiSdilenouTabulku('akce'),
          nactiSdilenouTabulku('keg_prefuk'),
          // Vrácení z objednávek a dorovnání — ať list Inventura vybírá
          // položky ze stejné skladové knihy jako appka.
          nactiSdilenouTabulku('inventory_adjustments'),
        ]);
        if (zruseno) return;
        setData({
          packages: (pk.data as Package[]) ?? [],
          beers: (bs.data as BeerProInventuru[]) ?? [],
          fasovani: (fa.data as any[]) ?? [],
          prodejna: (pr.data as any[]) ?? [],
          // Odpis nese důvod ve sloupci reason; export ho zobrazuje
          // ve stejném sloupci jako poznámku u ostatních výdejů.
          odpis: ((wo.data as any[]) ?? []).map((r) => ({ ...r, note: r.reason ?? null })),
          bottling: (bt.data as any[]) ?? [],
          kegging: (kg.data as any[]) ?? [],
          tanky: (tk.data as any[]) ?? [],
          inventura: (iv.data as any[]) ?? [],
          zavoz: (zd.data as any[]) ?? [],
          akce: (ak.data as any[]) ?? [],
          prefuk: (pf.data as any[]) ?? [],
          dorovnani: (adj.data as any[]) ?? [],
        });
      } catch (e) {
        chyba(e);
      } finally {
        if (!zruseno) setNacitam(false);
      }
    })();
    return () => { zruseno = true; };
  }, []);

  const listy = useMemo<ListExportu[]>(() => {
    if (!data) return [];
    const mapaTanku = new Map(data.tanky.map((t) => [t.id, (t.label || '').trim()]));

    // U stáčení lahví nejsou sloupce „Z sudů" obal zápisu, ale sudy
    // SPOTŘEBOVANÉ na stočení — proto z jednoho zápisu dvě položky.
    //
    // `kegs_used` patří CELÉ DÁVCE, ne jednomu cílovému obalu — jedna dávka
    // stočená do víc velikostí lahví (BottlingScreen) uloží víc řádků do
    // `bottling`, všechny se STEJNÝM `kegs_used`. Bez dedupe (jak to bylo
    // dřív) se sud odečetl znovu za KAŽDÝ cílový obal — stejná chyba, jakou
    // měla skladová kniha (viz stockLedger.ts, oprava 24. 9. 2026), jen
    // tenhle export ji ještě neměl opravenou.
    const seenKegSource = new Set<string>();
    const lahveRadky: VydejRadek[] = data.bottling.flatMap((r: any) => {
      const out: VydejRadek[] = [{
        entry_date: r.entry_date, beer_name: r.beer_name,
        package_id: r.package_id, quantity: r.quantity, note: r.note,
      }];
      if (Number(r.kegs_used) > 0 && r.kegs_used_package_id) {
        const key = `${r.entry_date}|${r.beer_id}|${r.kegs_used}|${r.kegs_used_package_id}|${r.created_at || r.note || ''}`;
        if (!seenKegSource.has(key)) {
          seenKegSource.add(key);
          out.push({
            entry_date: r.entry_date, beer_name: r.beer_name,
            package_id: r.kegs_used_package_id, quantity: r.kegs_used, note: r.note,
          });
        }
      }
      return out;
    });

    const kegRadky: VydejRadek[] = data.kegging.map((r: any) => ({
      entry_date: r.entry_date, beer_name: r.beer_name,
      package_id: r.package_id, quantity: r.quantity, note: r.note,
      tank: r.cellar_tank_id ? (mapaTanku.get(r.cellar_tank_id) ?? '') : '',
    }));

    // 🧮 Listy stáčení = přesně to, co ukazuje Stáčení v appce: jen stočené
    // (kladné) řádky a „Celkem" jako obyčejný součet řádků — nic schovaného
    // a odečteného navíc (30. 10. 2026, viz jenStoceno v lib/mesicniExport.ts).
    // Výdejové listy berou řádky, jak jsou: záporný řádek je tam vrácení na
    // sklad („Vráceno na sklad" u prodejny) a „Celkem" ho musí odečíst.
    return [
      { nazev: 'Odběr personál', varianta: 'odberatel', radky: data.fasovani },
      { nazev: 'Fasování prodejna', varianta: 'odberatel', radky: data.prodejna },
      { nazev: 'Vzorky promo a PR', varianta: 'odberatel', radky: data.odpis, popisOdberatele: 'Komu proč a zač' },
      { nazev: 'Stáčení lahve', varianta: 'staceni_lahve', radky: jenStoceno(lahveRadky.filter((r) => !jeLimonada(r.beer_name))) },
      { nazev: 'Stáčení KEG', varianta: 'staceni_keg', radky: jenStoceno(kegRadky.filter((r) => !jeLimonada(r.beer_name))) },
      // 🥤 Limonády se do výstavu nepočítají (2. 11. 2026) — vlastní listy
      // s vlastním „Celkem". Prázdný list se do sešitu nedává.
      { nazev: 'Limonády lahve', varianta: 'staceni_lahve', radky: jenStoceno(lahveRadky.filter((r) => jeLimonada(r.beer_name))) },
      { nazev: 'Limonády KEG', varianta: 'staceni_keg', radky: jenStoceno(kegRadky.filter((r) => jeLimonada(r.beer_name))) },
    ];
  }, [data]);

  // Staré záporné řádky (manko z inventury) ve stáčení za vybrané období —
  // v sešitu nejsou, takže by se „Celkem" se Stáčením v appce rozcházelo.
  const minusy = useMemo(() => {
    if (!data) return null;
    const keg = minusyVeStaceni(data.kegging, od, doKdy);
    const lahve = minusyVeStaceni(data.bottling, od, doKdy);
    return keg.radku + lahve.radku > 0 ? { keg, lahve } : null;
  }, [data, od, doKdy]);

  // Jen zaškrtnuté listy — ať jde stáhnout třeba jen KEG.
  const vybraneListy = useMemo(() => listy.filter((l) => !vynechane.has(l.nazev)), [listy, vynechane]);

  /**
   * 📒 Inventura — na rozdíl od ostatních listů NENÍ omezená na `od`/`do`
   * po dnech: je to celá skladová kniha za měsíc (viz lib/inventuraExport.ts),
   * stejná čísla jako záložka „Fyzická inventura" v Inventuře. Dřív se do
   * listu braly jen uložené fyzické zápisy — pár řádků místo desítek, jako
   * by měsíc chyběl.
   */
  const radkyInventury = useMemo<InventuraExportRadek[]>(() => {
    if (!data) return [];
    const mesicInventury = od.slice(0, 7);
    const pohyby = buildMovements({
      inventoryRows: data.inventura,
      bottlingRows: data.bottling,
      keggingRows: data.kegging,
      fasovaniRows: data.fasovani,
      prodejnaRows: data.prodejna,
      writeoffsRows: data.odpis,
      zavozDeductionRows: data.zavoz,
      akceRows: data.akce,
      prefukRows: data.prefuk,
      adjustmentRows: data.dorovnani,
      packages: data.packages as any,
    });
    const expectedLedger = expectedForMonth(pohyby, mesicInventury);

    // Fyzicky napočítaný stav toho měsíce — jen Fyzická/Schválená, ne
    // „Počáteční stav" zkopírovaný z minulé uzávěrky (to není nový zápis).
    const actualMap: Record<string, number> = {};
    data.inventura.forEach((r: any) => {
      if (r.entry_date?.slice(0, 7) !== mesicInventury) return;
      if (!/fyzick|schválen|schvalen/i.test(r.note ?? '')) return;
      if (!r.beer_id || !r.package_id) return;
      actualMap[`${r.beer_id}__${r.package_id}`] = Number(r.quantity || 0);
    });

    return sestavInventuruExportu(data.beers, data.packages as any, expectedLedger, actualMap);
  }, [data, od]);

  function prepniList(nazev: string) {
    setVynechane((prev) => {
      const next = new Set(prev);
      if (next.has(nazev)) next.delete(nazev); else next.add(nazev);
      return next;
    });
  }

  const prehled = useMemo(() => {
    if (!data) return [];
    return poctyRadku({ listy, obaly: data.packages as any, od, do: doKdy, inventura: radkyInventury });
  }, [listy, data, od, doKdy, radkyInventury]);

  // Řádky jen ze zaškrtnutých listů — podle nich se povoluje stažení.
  const vybraneNazvy = prehled.filter((p) => !vynechane.has(p.nazev)).map((p) => p.nazev);
  const celkemVybranych = prehled
    .filter((p) => !vynechane.has(p.nazev))
    .reduce((s, p) => s + p.pocet, 0);
  // Jen jeden zaškrtnutý list → soubor se jmenuje po něm (viz nazevSouboru
  // v lib/mesicniExport.ts), ať jde stažené soubory rozeznat podle jména.
  const jedinyList = vybraneNazvy.length === 1 ? vybraneNazvy[0] : undefined;

  // 📧 Totéž, co by se stáhlo, jde poslat e-mailem (2. 12. 2026: „rovnou poslat
  // na mail účetní a sobě") — viz components/EmailExportu.tsx.
  const vstupSesitu = data ? {
    listy: vybraneListy, obaly: data.packages as any, od, do: doKdy,
    inventura: vynechane.has('Inventura') ? [] : radkyInventury,
    jedinyList,
  } : null;
  const listySDaty = prehled.filter((p) => !vynechane.has(p.nazev) && p.pocet > 0).map((p) => p.nazev);

  /** Zkopíruje jeden list — když nechceš celý sešit, ale jen řádky do ruky. */
  async function kopirujList(nazev: string) {
    if (!data) return;
    // Inventura má jiný tvar než ostatní listy (viz lib/inventuraExport.ts).
    if (nazev === 'Inventura') {
      if (!radkyInventury.length) return;
      try {
        await navigator.clipboard.writeText(inventuraDoTsv(radkyInventury));
        zavibruj('hotovo');
        uspech(`Zkopírováno ${radkyInventury.length} řádků z listu Inventura.`);
      } catch {
        chyba('Schránka není dostupná — stáhni radši celý sešit.');
      }
      return;
    }
    const list = listy.find((l) => l.nazev === nazev);
    if (!list) return;
    const radky = sestavPrehled(list.radky, data.packages as any, { od, do: doKdy });
    if (!radky.length) return;
    const tsv = prehledDoTsv(radky, { varianta: list.varianta });
    try {
      await navigator.clipboard.writeText(tsv);
      zavibruj('hotovo');
      uspech(`Zkopírováno ${radky.length} řádků z listu ${nazev}.`);
    } catch {
      chyba('Schránka není dostupná — stáhni radši celý sešit.');
    }
  }

  // Knihovna na Excel (628 kB) se stahuje až tady, při kliknutí na stažení
  // sešitu — proto je funkce async (viz lib/xlsxLazy.ts). Ukazatel „Stahuji…"
  // (setStahuji) tím dostal i skutečný důvod existovat.
  async function stahni() {
    if (!vstupSesitu) return;
    setStahuji(true);
    try {
      const povedlo = await stahniSesit(vstupSesitu);
      if (povedlo) {
        zavibruj('hotovo');
        uspech(`Staženo — ${nazevSouboru(od, doKdy, jedinyList)}`);
      } else {
        varovani('V tomhle období není žádný zápis, není co stahovat.');
      }
    } catch (e) {
      chyba(e);
    } finally {
      setStahuji(false);
    }
  }

  if (nacitam) return <Kostra />;

  return (
    <div className="space-y-4 max-w-3xl">
      <p className="text-popisek font-semibold text-neutral-500 px-1">
        Jeden sešit, ve kterém má každý zápis svůj list. Rozvržení sedí s ručními listy, takže se z něj dá rovnou kopírovat.
      </p>

      <div className="card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          {!vlastniObdobi ? (
            <label className="block">
              <span className="label !mb-0.5">Měsíc</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMesic((m) => posunMesic(m, -1))}
                  className="btn-ghost jen-ikona !flex-none"
                  title="Předchozí měsíc" aria-label="Předchozí měsíc"
                >
                  ‹
                </button>
                <input
                  type="month"
                  className="input !min-h-[48px] !w-auto"
                  value={mesic}
                  onChange={(e) => setMesic(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setMesic((m) => posunMesic(m, 1))}
                  className="btn-ghost jen-ikona !flex-none"
                  title="Následující měsíc" aria-label="Následující měsíc"
                >
                  ›
                </button>
              </div>
            </label>
          ) : (
            <>
              <label className="block">
                <span className="label !mb-0.5">Od</span>
                <input type="date" className="input !min-h-[48px]" value={od} onChange={(e) => setOd(e.target.value)} />
              </label>
              <label className="block">
                <span className="label !mb-0.5">Do</span>
                <input type="date" className="input !min-h-[48px]" value={doKdy} onChange={(e) => setDoKdy(e.target.value)} />
              </label>
            </>
          )}
          <label className="flex items-center gap-2 text-xs font-bold text-neutral-600 min-h-[48px] cursor-pointer">
            <input
              type="checkbox"
              checked={vlastniObdobi}
              onChange={(e) => setVlastniObdobi(e.target.checked)}
              className="w-5 h-5 accent-amber-500"
            />
            vlastní období
          </label>
        </div>

        {minusy && (
          <div role="alert" className="rounded-xl border-2 border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-900 space-y-1">
            <p>
              Ve stáčení za tohle období leží staré minusové opravy z inventury
              {minusy.keg.radku > 0 && ` — KEG: ${minusy.keg.radku}× (${minusy.keg.kusu} ks)`}
              {minusy.lahve.radku > 0 && ` — lahve: ${minusy.lahve.radku}× (${minusy.lahve.kusu} ks)`}.
            </p>
            <p className="font-semibold">
              Do sešitu se nedávají, takže „Celkem" v Excelu je o ně vyšší než „Celkem" ve Stáčení v appce.
              Než sešit pošleš dál, spusť v Systému → Databázové migrace převod
              „20261231400000_staceni_bez_minusovych_oprav" — odečte je přímo ze stočených řádků.
            </p>
            {setPage && (
              <button type="button" onClick={() => setPage('audit')} className="btn-ghost !min-h-[44px] !text-rose-900">
                Otevřít Systém
              </button>
            )}
          </div>
        )}

        {/* Náhled a výběr listů — zaškrtni, co má být v sešitu (třeba jen
            KEG). Prázdný list se stáhnout nedá. */}
        <div className="rounded-xl border border-neutral-200 divide-y divide-neutral-100">
          {prehled.map((p) => {
            const vybrany = !vynechane.has(p.nazev);
            return (
              <label
                key={p.nazev}
                className={`flex items-center gap-3 px-3 py-2.5 ${p.pocet ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <input
                  type="checkbox"
                  checked={vybrany && p.pocet > 0}
                  disabled={p.pocet === 0}
                  onChange={() => prepniList(p.nazev)}
                  className="w-5 h-5 accent-amber-500 shrink-0 disabled:opacity-30"
                />
                <span className={`text-sm font-bold flex-1 min-w-0 ${p.pocet ? 'text-neutral-900' : 'text-neutral-400'}`}>{p.nazev}</span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className={`text-sm font-black tabular-nums ${p.pocet ? 'text-neutral-900' : 'text-neutral-300'}`}>
                    {p.pocet ? `${p.pocet} ${p.pocet === 1 ? 'řádek' : p.pocet < 5 ? 'řádky' : 'řádků'}` : '—'}
                  </span>
                  {p.pocet > 0 && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); kopirujList(p.nazev); }}
                      title="Zkopírovat jen tenhle list"
                      aria-label={`Zkopírovat list ${p.nazev}`}
                      className="w-10 h-10 grid place-items-center rounded-xl text-neutral-400 hover:text-primary-700 hover:bg-primary-50 active:scale-95 transition tap"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  )}
                </span>
              </label>
            );
          })}
        </div>

        <p className="text-udaj font-semibold text-neutral-500">
          Prázdné listy se do sešitu nedávají — sešit s prázdnými kartami jen mate.
          Hektolitry jsou vzorcem, takže se po opravě počtu přepočítají samy.
        </p>

        <button
          onClick={stahni}
          disabled={stahuji || celkemVybranych === 0}
          className="btn-primary !rounded-xl w-full !min-h-[52px] disabled:opacity-50"
        >
          <Download className="w-5 h-5" />
          {stahuji
            ? 'Připravuji…'
            : celkemVybranych === 0
              ? 'Vyber aspoň jeden list'
              : `Stáhnout sešit (${celkemVybranych} řádků)`}
        </button>

        <EmailExportu
          vstup={vstupSesitu}
          listy={listySDaty}
          radku={celkemVybranych}
          nazevSouboru={nazevSouboru(od, doKdy, jedinyList)}
          popisObdobi={predmetExportu(od, doKdy).replace(/^Zápisy pivovaru\s*–?\s*/, '')}
        />
      </div>
    </div>
  );
}
