import { describe, it, expect } from 'vitest';
import { computeKeggingPlan, dayKeyFromISO, mergeWeekPlan, datumProDenVTydnu, rozpadPoObalech, objednavkyVTydnu, textJenOdskrtnuto } from './keggingPlan';

// Týden 2026-35 = pondělí 24. 8. – neděle 30. 8. 2026 (stejný týden, na kterém
// se chyba reálně projevila v produkci).
const WEEK = '2026-35';

const beers = [
  { id: 'b-des', name: '10° Desítka' },
  { id: 'b-11', name: '11° Světlá' },
];
const packages = [
  { id: 'p30', label: '30l', kind: 'keg', volume_l: 30 },
  { id: 'p50', label: '50l', kind: 'keg', volume_l: 50 },
  { id: 'pet', label: 'PET 1.5l', kind: 'bottle', volume_l: 1.5 },
];

function plan(over: Partial<Parameters<typeof computeKeggingPlan>[0]> = {}) {
  return computeKeggingPlan({
    beers,
    packages,
    orders: [],
    orderItems: [],
    keggingRows: [],
    weekKey: WEEK,
    ...over,
  });
}
const day = (plans: ReturnType<typeof plan>, d: string) => plans.find((p) => p.day === d)!;

describe('dayKeyFromISO', () => {
  it('mapuje datum na den v týdnu', () => {
    expect(dayKeyFromISO('2026-08-24')).toBe('po');
    expect(dayKeyFromISO('2026-08-27')).toBe('ct');
    expect(dayKeyFromISO('2026-08-30')).toBe('ne');
  });
});

describe('computeKeggingPlan', () => {
  it('lahve: sklad 80 a objednávka 100 → chybí 20, závoz se do fondu nevrací', () => {
    // 26. 10. 2026. Kniha říká 80 (inventura). Odvoz 14 by se dřív přičetl
    // zpátky: fond 94, chybí 6. Správně je 100 − 80.
    const p = plan({
      jeCilovyObal: (kind) => kind !== 'keg',
      currentStockMap: new Map([['b-11__pet', 80]]),
      dnes: '2026-08-27',
      orders: [
        { id: 'o1', delivery_date: '2026-08-27', order_date: '2026-08-27', status: 'nova', place_name: 'Hospoda' },
        { id: 'o0', delivery_date: '2026-08-24', order_date: '2026-08-24', status: 'nova', is_delivered: true, place_name: 'Odvezeno' },
      ],
      orderItems: [
        { id: 'lah-1', order_id: 'o1', beer_id: 'b-11', package_id: 'pet', quantity: 100 },
        { id: 'lah-0', order_id: 'o0', beer_id: 'b-11', package_id: 'pet', quantity: 14 },
      ],
      zavozDeductionRows: [{ deduct_date: '2026-08-24', beer_id: 'b-11', package_id: 'pet', quantity: 14, order_id: 'o0', order_item_id: 'lah-0' }],
    });
    const tyden = mergeWeekPlan(p, 'týden');
    const it = tyden.items.find((x) => x.package_id === 'pet')!;
    expect(it.ordered).toBe(114);
    expect(it.missing).toBe(20);
  });

  describe('zavezené a předem odečtené objednávky (29. 10. 2026: „vše je stočený")', () => {
    const DNES = '2026-08-27';
    const obj = (id: string, extra: any = {}) => ({ id, delivery_date: DNES, order_date: DNES, status: 'nova', place_name: id, ...extra });
    const radek = (id: string, order_id: string, q: number) => ({ id, order_id, beer_id: 'b-des', package_id: 'p30', quantity: q });
    const baleni = [{ id: 'p30', label: '30l', kind: 'keg', volume_l: 30 }];
    const pl = (over: any) => computeKeggingPlan({ beers, packages: baleni, keggingRows: [], weekKey: WEEK, dnes: DNES, ...over });
    const odpocet = (q: number, den = DNES) => [{ deduct_date: den, order_id: 'o1', order_item_id: 'i1', beer_id: 'b-des', package_id: 'p30', quantity: q }];

    it('zavezená objednávka není „chybí stočit", ani když je sklad po odvozu nulový', () => {
      const p = pl({ currentStockMap: new Map([['b-des__p30', 0]]), orders: [obj('o1', { is_delivered: true })], orderItems: [radek('i1', 'o1', 8)], zavozDeductionRows: odpocet(8) });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(0);
    });

    it('zavezená objednávka neubírá zásobu dalším dnům', () => {
      const p = pl({
        currentStockMap: new Map([['b-des__p30', 5]]),
        orders: [obj('o1', { is_delivered: true, delivery_date: '2026-08-25', order_date: '2026-08-25' }), obj('o2')],
        orderItems: [radek('i1', 'o1', 5), radek('i2', 'o2', 5)],
      });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(0);
    });

    it('odpočet zapsaný o půlnoci předem se vrátí: 8 stočeno, 8 objednáno → nic nechybí', () => {
      const p = pl({ currentStockMap: new Map([['b-des__p30', 0]]), orders: [obj('o1')], orderItems: [radek('i1', 'o1', 8)], zavozDeductionRows: odpocet(8) });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(0);
    });

    it('chybějící sud zůstane vidět: sklad −1 po odpočtu 8 znamená chybí 1, ne 9', () => {
      const p = pl({ currentStockMap: new Map([['b-des__p30', -1]]), orders: [obj('o1')], orderItems: [radek('i1', 'o1', 8)], zavozDeductionRows: odpocet(8) });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(1);
    });

    it('odpočet s budoucím datem se nevrací (sklad ho ještě nemá odečtený)', () => {
      const p = pl({ currentStockMap: new Map([['b-des__p30', 0]]), orders: [obj('o1')], orderItems: [radek('i1', 'o1', 8)], zavozDeductionRows: odpocet(8, '2026-08-28') });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(8);
    });

    it('vrací se nejvýš objednané množství', () => {
      const p = pl({ currentStockMap: new Map([['b-des__p30', 0]]), orders: [obj('o1')], orderItems: [radek('i1', 'o1', 4)], zavozDeductionRows: odpocet(9) });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(0);
    });
  });

  const objednavka = (id: string, date: string, extra: any = {}) => ({
    id, delivery_date: date, order_date: date, status: 'nova', place_name: `Hospoda ${id}`, ...extra,
  });
  let itemSeq = 0;
  const polozka = (order_id: string, beer_id: string, package_id: string, quantity: number, id?: string) => ({
    id: id ?? `i${++itemSeq}`, order_id, beer_id, package_id, quantity,
  });

  it('položka s vlastním dnem se plánuje na svůj den, ne na den objednávky', () => {
    // Z provozu: „část objednávky od Radka se vezla o den dřív." Objednávka
    // je na čtvrtek, ale čtyři sudy z ní jedou ve středu.
    const p = plan({
      orders: [objednavka('o1', '2026-08-27')], // čtvrtek
      orderItems: [
        { ...polozka('o1', 'b-des', 'p30', 4), delivery_day: 'st' },
        polozka('o1', 'b-des', 'p30', 6),
      ],
    });
    expect(day(p, 'st').totalOrdered).toBe(4);
    expect(day(p, 'ct').totalOrdered).toBe(6);
    // Dohromady pořád deset — přesun nesmí sudy vyrobit ani ztratit.
    expect(day(p, 'st').totalOrdered + day(p, 'ct').totalOrdered).toBe(10);
  });

  it('vlastní den nevytáhne do týdne objednávku z jiného týdne', () => {
    // Kdyby o dni rozhodovala jen položka, přesunutý řádek by přitáhl
    // i objednávku, která se tenhle týden vůbec neveze.
    const p = plan({
      orders: [objednavka('o1', '2026-09-10')], // úplně jiný týden
      orderItems: [{ ...polozka('o1', 'b-des', 'p30', 4), delivery_day: 'st' }],
    });
    expect(day(p, 'st').totalOrdered).toBe(0);
  });

  it('neplatný den u položky se ignoruje a platí den objednávky', () => {
    // Překlep v datech nesmí položku vyhodit z plánu — nikdo by ji nestočil.
    const p = plan({
      orders: [objednavka('o1', '2026-08-27')],
      orderItems: [{ ...polozka('o1', 'b-des', 'p30', 4), delivery_day: 'streda' }],
    });
    expect(day(p, 'ct').totalOrdered).toBe(4);
  });

  it('u položky je vidět, na který řádek objednávky se dá sáhnout', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-27')],
      orderItems: [polozka('o1', 'b-des', 'p30', 4, 'radek-42')],
    });
    const odkaz = day(p, 'ct').items[0].orders[0];
    expect(odkaz.order_item_id).toBe('radek-42');
    expect(odkaz.vlastniDen).toBe(null);
  });

  it('rozpadne objednávky na dny a spočítá, co chybí', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26'), objednavka('o2', '2026-08-28')],
      orderItems: [polozka('o1', 'b-des', 'p30', 10), polozka('o2', 'b-des', 'p30', 5)],
    });
    expect(day(p, 'st').totalOrdered).toBe(10);
    expect(day(p, 'st').totalMissing).toBe(10);
    expect(day(p, 'pa').totalMissing).toBe(5);
    expect(day(p, 'ut').totalOrdered).toBe(0);
  });

  it('stočený sud se odečte okamžitě a přesně o zapsané množství', () => {
    const orders = [objednavka('o1', '2026-08-26')];
    const orderItems = [polozka('o1', 'b-des', 'p30', 10)];
    expect(day(plan({ orders, orderItems }), 'st').totalMissing).toBe(10);

    const po4 = plan({ orders, orderItems, keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 4 }] });
    expect(day(po4, 'st').totalMissing).toBe(6);
    expect(day(po4, 'st').totalDone).toBe(4);
  });

  // Tohle je jádro původní chyby: měsíční model měl u 11° Světlé 30l saldo
  // −12 ks, ořízl se na nulu a čerstvé stáčení pak nejdřív umazávalo ten
  // neexistující dluh, místo aby snížilo „chybí stočit".
  it('minulý schodek ve skladu neschovává čerstvé stáčení', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26')],
      orderItems: [polozka('o1', 'b-11', 'p30', 20)],
      keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-11', package_id: 'p30', quantity: 15 }],
      // Schodek z předchozích týdnů — nesmí ovlivnit tenhle týden.
      zavozDeductionRows: [{ deduct_date: '2026-08-10', beer_id: 'b-11', package_id: 'p30', quantity: 46 }],
    });
    expect(day(p, 'st').totalMissing).toBe(5);
  });

  // Z provozu 11.–12. 9. 2026: u pátku svítilo „vše stočeno", i když se
  // nestočilo — odpočet ze skladu se zapisuje podle kalendáře a plán ho bral
  // jako důkaz stočení. Od 13. 9. (migrace 20261231080000) o stočení rozhoduje
  // stáčení a ruční odškrtnutí, ne odpočet.
  it('odpočet ze skladu sám o sobě neznamená, že je stočeno', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26')],
      orderItems: [polozka('o1', 'b-des', 'p30', 10, 'item-1')],
      zavozDeductionRows: [{ deduct_date: '2026-08-26', beer_id: 'b-des', package_id: 'p30', quantity: 10, order_item_id: 'item-1' }],
    });
    expect(day(p, 'st').totalMissing).toBe(10);
    expect(day(p, 'st').totalDone).toBe(0);
  });

  it('odpočet neubírá stočené sudy — objednávka, na kterou se stočilo, je hotová', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26')],
      orderItems: [polozka('o1', 'b-des', 'p30', 10, 'item-1')],
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 10 }],
      zavozDeductionRows: [{ deduct_date: '2026-08-26', beer_id: 'b-des', package_id: 'p30', quantity: 10, order_item_id: 'item-1' }],
    });
    expect(day(p, 'st').totalMissing).toBe(0);
    expect(day(p, 'st').totalDone).toBe(10);
  });

  it('už zavezená objednávka se stáčet nemusí', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-25', { is_delivered: true })],
      orderItems: [polozka('o1', 'b-des', 'p30', 8)],
    });
    expect(day(p, 'ut').totalMissing).toBe(0);
    expect(day(p, 'ut').totalDone).toBe(8);
  });

  it('objednávka se stavem „vyřízeno"/„hotová" (bez is_delivered) se taky nemusí stáčet', () => {
    // `wholeOrderDone` dřív znal jen 'vyrizeno'/'vyrizeno_zavoz' natvrdo —
    // stav 'vyrizena'/'hotova', který jeVyrizena() (lib/stavyObjednavek.ts)
    // odjinud v appce taky počítá jako odbavený, tu chyběl.
    const p = plan({
      orders: [objednavka('o1', '2026-08-25', { status: 'vyrizena', is_delivered: false })],
      orderItems: [polozka('o1', 'b-des', 'p30', 8)],
    });
    expect(day(p, 'ut').totalMissing).toBe(0);
    expect(day(p, 'ut').totalDone).toBe(8);
  });

  it('sudy, které už odjely, nemůžou pokrýt další den', () => {
    const p = plan({
      orders: [
        objednavka('o1', '2026-08-25', { is_delivered: true }),
        objednavka('o2', '2026-08-27'),
      ],
      orderItems: [polozka('o1', 'b-des', 'p30', 6), polozka('o2', 'b-des', 'p30', 6)],
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 6 }],
      zavozDeductionRows: [{ deduct_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 6 }],
    });
    expect(day(p, 'ut').totalMissing).toBe(0);
    // Úterní sudy odjely — čtvrtek si je nesmí započítat znovu.
    expect(day(p, 'ct').totalMissing).toBe(6);
  });

  it('přebytek se přelije na další den, ne zpátky', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-25'), objednavka('o2', '2026-08-27')],
      orderItems: [polozka('o1', 'b-des', 'p30', 4), polozka('o2', 'b-des', 'p30', 4)],
      keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-des', package_id: 'p30', quantity: 6 }],
    });
    expect(day(p, 'ut').totalMissing).toBe(0);
    expect(day(p, 'ct').totalMissing).toBe(2);
  });

  it('respektuje ručně přehozený den závozu', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26', { delivery_day: 'pa' })],
      orderItems: [polozka('o1', 'b-des', 'p30', 3)],
    });
    expect(day(p, 'st').totalOrdered).toBe(0);
    expect(day(p, 'pa').totalOrdered).toBe(3);
  });

  // ── HLÁŠENÍ Z PROVOZU 8. 9. 2026 ────────────────────────────────────────
  // „Mám tam na úterý co stočit sudy, některý co se mají stočit až ve středu."
  //
  // Objednávka bez uvedeného dne dovozu se plánovala na den, kdy se ZADALA
  // (`order_date`) — u WhatsApp objednávky je to den, kdy ji někdo schválil.
  // Kdo v úterý schválil objednávku na středu, u které AI den nevytáhla,
  // dostal její sudy na úterý. Appka to ale nemůže vědět, takže si to nesmí
  // domýšlet: patří do vlastní přihrádky „bez termínu", kde je vidět a dá se
  // s tím něco udělat.
  describe('objednávka bez uvedeného dne dovozu', () => {
    it('se NEPLÁNUJE na den, kdy se zadala', () => {
      // Zadáno v úterý 25. 8., žádný den ani datum dovozu.
      const p = plan({
        orders: [{ id: 'o1', delivery_date: null, delivery_day: null, order_date: '2026-08-25', status: 'nova', place_name: 'Hospoda' }],
        orderItems: [polozka('o1', 'b-des', 'p30', 4)],
      });
      expect(day(p, 'ut').totalOrdered).toBe(0);
    });

    it('ale nezmizí — čeká v přihrádce „bez termínu"', () => {
      // Zmizet by bylo horší než špatný den: nikdo by ty sudy nestočil.
      const p = plan({
        orders: [{ id: 'o1', delivery_date: null, delivery_day: null, order_date: '2026-08-25', status: 'nova', place_name: 'Hospoda' }],
        orderItems: [polozka('o1', 'b-des', 'p30', 4)],
      });
      expect(day(p, 'bez').totalOrdered).toBe(4);
      expect(day(p, 'bez').totalMissing).toBe(4);
    });

    it('počítá se do týdenního součtu — stočit se musí tak jako tak', () => {
      const p = plan({
        orders: [{ id: 'o1', delivery_date: null, delivery_day: null, order_date: '2026-08-25', status: 'nova', place_name: 'Hospoda' }],
        orderItems: [polozka('o1', 'b-des', 'p30', 4)],
      });
      expect(mergeWeekPlan(p, 'týden').totalMissing).toBe(4);
    });

    it('zásobu z chlaďáku dostanou nejdřív dny s termínem', () => {
      // Stočené sudy patří přednostně tomu, co se opravdu veze; teprve zbytek
      // pokrývá objednávky, u kterých se ještě neví kdy.
      const p = plan({
        orders: [
          objednavka('o1', '2026-08-26'),
          { id: 'o2', delivery_date: null, delivery_day: null, order_date: '2026-08-25', status: 'nova', place_name: 'Hospoda' },
        ],
        orderItems: [polozka('o1', 'b-des', 'p30', 3), polozka('o2', 'b-des', 'p30', 3)],
        keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-des', package_id: 'p30', quantity: 3 }],
      });
      expect(day(p, 'st').totalMissing).toBe(0);
      expect(day(p, 'bez').totalMissing).toBe(3);
    });

    it('stačí SAMOTNÝ den dovozu — pak se plánuje podle něj', () => {
      // Objednávka z duplikace („To co posledně") nemá datum, jen den.
      const p = plan({
        orders: [{ id: 'o1', delivery_date: null, delivery_day: 'st', order_date: '2026-08-25', status: 'nova', place_name: 'Hospoda' }],
        orderItems: [polozka('o1', 'b-des', 'p30', 4)],
      });
      expect(day(p, 'st').totalOrdered).toBe(4);
      expect(day(p, 'bez').totalOrdered).toBe(0);
    });
  });

  it('ignoruje storno a lahve', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26', { status: 'storno' }), objednavka('o2', '2026-08-26')],
      orderItems: [polozka('o1', 'b-des', 'p30', 9), polozka('o2', 'b-des', 'pet', 40)],
    });
    expect(day(p, 'st').totalOrdered).toBe(0);
  });

  it('počítá litry, které ještě chybí', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26')],
      orderItems: [polozka('o1', 'b-des', 'p30', 2), polozka('o1', 'b-11', 'p50', 1)],
    });
    expect(day(p, 'st').missingLiters).toBe(2 * 30 + 50);
  });

  it('u položky drží seznam odběratelů', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26'), objednavka('o2', '2026-08-26')],
      orderItems: [polozka('o1', 'b-des', 'p30', 3), polozka('o2', 'b-des', 'p30', 2)],
    });
    const item = day(p, 'st').items[0];
    expect(item.ordered).toBe(5);
    expect(item.orders.map((o) => o.place_name).sort()).toEqual(['Hospoda o1', 'Hospoda o2']);
  });
});

describe('mergeWeekPlan — souhrn za celý týden', () => {
  const objednavka = (id: string, date: string, extra: any = {}) => ({
    id, delivery_date: date, order_date: date, status: 'nova', place_name: `Hospoda ${id}`, ...extra,
  });
  const polozka = (order_id: string, beer_id: string, package_id: string, quantity: number, id = `x${Math.random()}`) => ({
    id, order_id, beer_id, package_id, quantity,
  });

  it('sečte stejnou položku napříč dny', () => {
    const plans = computeKeggingPlan({
      beers, packages, weekKey: WEEK, keggingRows: [],
      orders: [objednavka('o1', '2026-08-25'), objednavka('o2', '2026-08-27')],
      orderItems: [polozka('o1', 'b-des', 'p30', 4), polozka('o2', 'b-des', 'p30', 6)],
    });
    const tyden = mergeWeekPlan(plans, '24. 8. – 30. 8.');
    expect(tyden.items).toHaveLength(1);
    expect(tyden.items[0].ordered).toBe(10);
    expect(tyden.totalMissing).toBe(10);
    expect(tyden.missingLiters).toBe(300);
    expect(tyden.items[0].orders).toHaveLength(2);
  });

  // Souhrn musí vždy odpovídat součtu dnů — právě tím, že se počítá z nich
  // a ne vlastní cestou, se nemůže rozejít (bývalá záložka „Potřeba stočit
  // KEGy" ukazovala jiná čísla než denní rozpad).
  it('nikdy se nerozejde se součtem dnů', () => {
    const plans = computeKeggingPlan({
      beers, packages, weekKey: WEEK,
      orders: [objednavka('o1', '2026-08-25'), objednavka('o2', '2026-08-27'), objednavka('o3', '2026-08-28')],
      orderItems: [polozka('o1', 'b-des', 'p30', 4), polozka('o2', 'b-11', 'p50', 6), polozka('o3', 'b-des', 'p30', 2)],
      keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-des', package_id: 'p30', quantity: 5 }],
    });
    const tyden = mergeWeekPlan(plans, 'T');
    expect(tyden.totalMissing).toBe(plans.reduce((s, p) => s + p.totalMissing, 0));
    expect(tyden.totalOrdered).toBe(plans.reduce((s, p) => s + p.totalOrdered, 0));
    expect(tyden.totalDone).toBe(plans.reduce((s, p) => s + p.totalDone, 0));
  });
});

// Odškrtávátko je pracovní pomůcka, ne evidence stáčení. Do `kegging` nic
// nezapisuje, takže se s ním musí počítat zvlášť — a hlavně se nesmí sečíst
// se skutečným stočením, protože stáčeč běžně udělá obojí.
describe('ruční odškrtnutí (kegging_plan_checks)', () => {
  const objednavka = (id: string, date: string) => ({
    id, delivery_date: date, order_date: date, status: 'nova', place_name: 'Hospoda', is_delivered: false,
  });
  const zaklad = {
    beers, packages, weekKey: WEEK,
    orders: [objednavka('o1', '2026-08-26')],
    orderItems: [{ id: 'oi-1', order_id: 'o1', beer_id: 'b-des', package_id: 'p30', quantity: 10 }],
  };
  const check = (qty: number) => [{ week_key: WEEK, day: 'st', beer_id: 'b-des', package_id: 'p30', qty }];
  const st = (over: any) => computeKeggingPlan({ keggingRows: [], ...zaklad, ...over }).find((p) => p.day === 'st')!;

  it('odškrtnutí sníží „chybí", i když se nic nestočilo', () => {
    const d = st({ checkRows: check(4) });
    expect(d.totalMissing).toBe(6);
    expect(d.items[0].checked).toBe(4);
    expect(d.items[0].autoDone).toBe(0);
  });

  it('odškrtnutí a stejné stočení se NEsečtou', () => {
    const d = st({
      checkRows: check(4),
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 4 }],
    });
    // 4 odškrtnuté a 4 stočené jsou tytéž sudy — ne osm.
    expect(d.totalMissing).toBe(6);
    expect(d.items[0].done).toBe(4);
  });

  it('vyšší z obou rozhoduje', () => {
    const d = st({
      checkRows: check(2),
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 7 }],
    });
    expect(d.items[0].done).toBe(7);
    expect(d.totalMissing).toBe(3);
  });

  it('odškrtnout jde nejvýš tolik, kolik je objednáno', () => {
    expect(st({ checkRows: check(99) }).items[0].checked).toBe(10);
  });

  it('odškrtnutí z jiného týdne nebo dne se nepoužije', () => {
    expect(st({ checkRows: [{ week_key: '2026-34', day: 'st', beer_id: 'b-des', package_id: 'p30', qty: 10 }] }).totalMissing).toBe(10);
    expect(st({ checkRows: [{ week_key: WEEK, day: 'pa', beer_id: 'b-des', package_id: 'p30', qty: 10 }] }).totalMissing).toBe(10);
  });
});

describe('datumProDenVTydnu — přehození dne musí posunout i datum', () => {
  // `delivery_day` a `delivery_date` popisují tutéž věc. Dřív se při přehození
  // dne měnil jen den, takže si mohla odporovat: plán stáčení se řídí dnem,
  // ale filtr týdne, Závoz a přehledy datem.
  it('najde datum dne ve stejném týdnu', () => {
    // Středa 26. 8. 2026 → úterý téhož týdne je 25. 8.
    expect(datumProDenVTydnu('ut', '2026-08-26')).toBe('2026-08-25');
    expect(datumProDenVTydnu('pa', '2026-08-26')).toBe('2026-08-28');
  });

  it('funguje i z pondělí a z neděle — týden začíná pondělím', () => {
    expect(datumProDenVTydnu('ne', '2026-08-24')).toBe('2026-08-30');
    expect(datumProDenVTydnu('po', '2026-08-30')).toBe('2026-08-24');
  });

  it('stejný den vrátí totéž datum', () => {
    expect(datumProDenVTydnu('st', '2026-08-26')).toBe('2026-08-26');
  });

  it('neznámý den ani nesmyslné datum nic nemění', () => {
    // Volající pak `delivery_date` nechá být — radši staré datum než vymyšlené.
    expect(datumProDenVTydnu('xx', '2026-08-26')).toBeNull();
    expect(datumProDenVTydnu('ut', 'nesmysl')).toBeNull();
  });

  it('po přehození dne sedí plán stáčení s datem dovozu', () => {
    // Celý smysl: den i datum ukazují na totéž, takže je jedno, podle čeho
    // se která obrazovka řídí.
    const kotva = '2026-08-26';
    const noveDatum = datumProDenVTydnu('pa', kotva)!;
    expect(dayKeyFromISO(noveDatum)).toBe('pa');
  });
});

describe('rozpadPoObalech — kolik čeho zbývá stočit', () => {
  // Z provozu: „musí tam být i přehled, kolik jednotlivých KEG sudů zbývá
  // stočit — kolik dohromady třicítek, padesátek atd." U linky se chystají
  // OBALY, ne piva: prázdné sudy se tahají po velikostech.
  const den = (items: any[]): any => ({
    day: 'st', label: 'Středa', date: '2026-08-26', items,
    totalOrdered: 0, totalDone: 0, totalMissing: 0, missingLiters: 0,
  });
  const polozka = (package_id: string, package_label: string, volume_l: number, ordered: number, missing: number) => ({
    key: `${package_id}`, beer_id: 'b', beer_name: 'Pivo', package_id, package_label, volume_l,
    ordered, done: ordered - missing, autoDone: ordered - missing, checked: 0, missing, orders: [],
  });

  it('sečte stejný obal přes všechna piva', () => {
    // Tři piva ve třicítkách → jedna třicítková položka se součtem.
    const r = rozpadPoObalech(den([
      { ...polozka('p30', 'KEG 30l', 30, 5, 3), beer_id: 'des' },
      { ...polozka('p30', 'KEG 30l', 30, 4, 2), beer_id: '11sv' },
      { ...polozka('p30', 'KEG 30l', 30, 2, 1), beer_id: 'jantar' },
    ]));
    expect(r).toHaveLength(1);
    expect(r[0].missing).toBe(6);
    expect(r[0].ordered).toBe(11);
  });

  it('řadí od největšího sudu — tak se o nich mluví i tak se staví na paletu', () => {
    const r = rozpadPoObalech(den([
      polozka('p20', 'KEG 20l', 20, 2, 2),
      polozka('p50', 'KEG 50l', 50, 3, 3),
      polozka('p30', 'KEG 30l', 30, 4, 4),
    ]));
    expect(r.map((x) => x.package_label)).toEqual(['KEG 50l', 'KEG 30l', 'KEG 20l']);
  });

  it('počítá litry z chybějících kusů, ne z objednaných', () => {
    // 5 objednaných třicítek, 2 chybí → 60 L, ne 150 L.
    const r = rozpadPoObalech(den([polozka('p30', 'KEG 30l', 30, 5, 2)]));
    expect(r[0].missingLiters).toBe(60);
  });

  it('obal, který je celý hotový, v rozpadu zůstane s nulou', () => {
    // Zmizet nesmí: „padesátky 0" je informace „hotovo", prázdné místo
    // vypadá jako by se na ně zapomnělo. Skrývání řeší až obrazovka.
    const r = rozpadPoObalech(den([
      polozka('p50', 'KEG 50l', 50, 3, 0),
      polozka('p30', 'KEG 30l', 30, 4, 4),
    ]));
    expect(r).toHaveLength(2);
    expect(r.find((x) => x.package_label === 'KEG 50l')!.missing).toBe(0);
  });

  it('prázdný den dá prázdný rozpad', () => {
    expect(rozpadPoObalech(den([]))).toEqual([]);
  });

  it('sedí se součtem celého plánu', () => {
    // Kdyby se rozešly, ukazovala by obrazovka dvě různá čísla o téže věci.
    const p = plan({
      orders: [{ id: 'o1', delivery_date: '2026-08-26', order_date: '2026-08-26', status: 'nova', place_name: 'Hospoda' }],
      orderItems: [
        { id: 'r1', order_id: 'o1', beer_id: 'b-des', package_id: 'p30', quantity: 4 },
        { id: 'r2', order_id: 'o1', beer_id: 'b-11', package_id: 'p50', quantity: 3 },
      ],
    });
    const streda = day(p, 'st');
    const soucet = rozpadPoObalech(streda).reduce((s, x) => s + x.missing, 0);
    expect(soucet).toBe(streda.totalMissing);
    expect(soucet).toBe(7);
  });
});

describe('z čeho je „hotovo" — rozpad, který si vyžádal provoz', () => {
  const objednavka = (id: string, date: string, extra: any = {}) => ({
    id, delivery_date: date, order_date: date, status: 'nova', place_name: `Hospoda ${id}`, ...extra,
  });
  const polozka = (order_id: string, beer_id: string, package_id: string, quantity: number, id = `p${order_id}${beer_id}${package_id}`) => ({
    id, order_id, beer_id, package_id, quantity,
  });

  // „Píše mi, že chybí 2 kusy, ale podle objednávek jich má být 6."
  // Appka do té chvíle tvrdila výsledek bez důkazu: stáčeč viděl objednávky
  // na šest a číslo dvě a neměl jak zjistit, kde se ty čtyři vzaly.
  it('rozliší, co je zavezené, a co leží stočené v chlaďáku', () => {
    const p = plan({
      orders: [objednavka('o0', '2026-08-26', { is_delivered: true }), objednavka('o1', '2026-08-26')],
      orderItems: [polozka('o0', 'b-des', 'p30', 2, 'radek0'), polozka('o1', 'b-des', 'p30', 6, 'radek1')],
      // 6 stočených tenhle týden; 2 z nich odjely se zavezenou objednávkou o0,
      // v chlaďáku tak na o1 zbývají 4. Odpočet ze skladu na o1 nic nemění —
      // o stočení nerozhoduje (migrace 20261231080000).
      keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-des', package_id: 'p30', quantity: 6 }],
      zavozDeductionRows: [
        { order_item_id: 'radek1', deduct_date: '2026-08-26', beer_id: 'b-des', package_id: 'p30', quantity: 6 },
      ],
    });
    const it0 = day(p, 'st').items[0];
    expect(it0.ordered).toBe(8);
    expect(it0.nachystano).toBe(2);
    expect(it0.zChladaku).toBe(4);
    expect(it0.done).toBe(6);
    expect(it0.missing).toBe(2);
  });

  it('rozpad se vždycky sečte na „hotovo" — jinak by vysvětloval něco jiného', () => {
    // Kdyby se rozpad rozešel se součtem, byla by to horší lež než žádný
    // rozpad: obsluha by mu věřila.
    const p = plan({
      orders: [objednavka('o1', '2026-08-26'), objednavka('o2', '2026-08-27')],
      orderItems: [polozka('o1', 'b-des', 'p30', 4, 'a1'), polozka('o2', 'b-11', 'p50', 3, 'a2')],
      zavozDeductionRows: [
        { order_item_id: 'a1', deduct_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 1 },
      ],
      keggingRows: [
        { entry_date: '2026-08-24', beer_id: 'b-des', package_id: 'p30', quantity: 2 },
        { entry_date: '2026-08-24', beer_id: 'b-11', package_id: 'p50', quantity: 1 },
      ],
    });
    for (const den of p) {
      for (const it of den.items) {
        expect(it.nachystano + it.zChladaku, `${den.day} ${it.beer_name}`).toBe(it.autoDone);
      }
    }
  });

  it('nedotčená položka nemá co vysvětlovat', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26')],
      orderItems: [polozka('o1', 'b-des', 'p30', 4)],
    });
    const it0 = day(p, 'st').items[0];
    expect(it0.nachystano).toBe(0);
    expect(it0.zChladaku).toBe(0);
    expect(it0.missing).toBe(4);
  });

  it('týdenní souhrn rozpad sčítá taky', () => {
    const p = plan({
      orders: [objednavka('o1', '2026-08-26', { is_delivered: true }), objednavka('o2', '2026-08-27')],
      orderItems: [polozka('o1', 'b-des', 'p30', 2, 'r1'), polozka('o2', 'b-des', 'p30', 4, 'r2')],
    });
    const tyden = mergeWeekPlan(p, 'týden');
    expect(tyden.items[0].nachystano).toBe(2);
  });

  describe('currentStockMap — skutečná zásoba skladem (i z minulých týdnů)', () => {
    // Z provozu 15. 9. 2026: „mám na skladě 9× 30l, appka mi stejně píše,
    // že musím stočit další" — stočeno minulý týden, plán to bez
    // currentStockMap neviděl (jen tento týden), viz komentář u pool výš.
    it('zásoba ze skladové knihy pokryje objednávku, i když se nic nestočilo TENTO týden', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 1)],
        keggingRows: [], // nic stočeno tento týden
        currentStockMap: new Map([['b-des__p30', 9]]),
      });
      const it0 = day(p, 'st').items[0];
      expect(it0.missing).toBe(0);
      expect(it0.zChladaku).toBe(1);
    });

    it('zásoba nestačí na celou objednávku — chybí jen rozdíl', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 12)],
        currentStockMap: new Map([['b-des__p30', 9]]),
      });
      expect(day(p, 'st').items[0].missing).toBe(3);
    });

    // Z provozu 30. 9. 2026: „1× 30 l Osma, píše mi stočit 2 — na skladě −1,
    // v pondělí byl 0". Odpočet s datem minulého týdne, objednávka tento.
    it('odpočet se do skladu nevrací — mínus zůstane a přičte se k tomu, co chybí', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 1)],
        zavozDeductionRows: [{ deduct_date: '2026-08-20', beer_id: 'b-des', package_id: 'p30', quantity: 1, order_id: 'o1' }],
        currentStockMap: new Map([['b-des__p30', -1]]),
      });
      const it0 = day(p, 'st').items[0];
      expect(it0.missing).toBe(2); // 1 objednáno − (−1) skladem
      expect(it0.dluh ?? 0).toBe(1);
    });

    it('odpočet objednávky z jiného týdne se nevrací — skutečný mínus zůstane', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26'), objednavka('stara', '2026-08-19')],
        orderItems: [polozka('o1', 'b-des', 'p30', 1)],
        zavozDeductionRows: [{ deduct_date: '2026-08-26', beer_id: 'b-des', package_id: 'p30', quantity: 1, order_id: 'stara' }],
        currentStockMap: new Map([['b-des__p30', -1]]),
      });
      const it0 = day(p, 'st').items[0];
      expect(it0.missing).toBe(2);
      expect(it0.dluh).toBe(1);
    });

    it('bez currentStockMap se chová jako dřív — jen tento týden', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 1)],
        keggingRows: [{ entry_date: '2026-08-17', beer_id: 'b-des', package_id: 'p30', quantity: 9 }], // minulý týden
      });
      expect(day(p, 'st').items[0].missing).toBe(1);
    });

    // Mapa je skladová kniha tak, jak ji volající pošle. Odpočet v
    // zavozDeductionRows fond nenafoukne: 23 ve knize pokryje 12 + 4.
    it('odpočet závozu fond nenafukuje — kniha 23 pokryje objednaných 16', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26'), objednavka('o2', '2026-08-27')],
        orderItems: [polozka('o1', 'b-des', 'p30', 12, 'i-st'), polozka('o2', 'b-des', 'p30', 4, 'i-ct')],
        zavozDeductionRows: [{ deduct_date: '2026-08-26', beer_id: 'b-des', package_id: 'p30', quantity: 12, order_item_id: 'i-st' }],
        currentStockMap: new Map([['b-des__p30', 23]]),
      });
      expect(day(p, 'st').items[0].missing).toBe(0);
      expect(day(p, 'st').items[0].zChladaku).toBe(12);
      expect(day(p, 'ct').items[0].missing).toBe(0);
    });

    // Zásoba je skladová kniha po odvozu. Sklad 10, objednáno 5 + 13.
    // Odpočet se nevrací: úterý vezme 5, ve středu chybí 8.
    it('skutečný sklad se o odpočet tohoto týdne nenafukuje', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-25'), objednavka('o2', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 5, 'i-ut'), polozka('o2', 'b-des', 'p30', 13, 'i-st')],
        zavozDeductionRows: [{ deduct_date: '2026-08-25', beer_id: 'b-des', package_id: 'p30', quantity: 5, order_item_id: 'i-ut' }],
        currentStockMap: new Map([['b-des__p30', 10]]),
      });
      expect(day(p, 'ut').items[0].missing).toBe(0);
      expect(day(p, 'st').items[0].missing).toBe(8);
    });

    it('bez currentStockMap odečtený závoz dál nic nevykrývá', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 3, 'i-x')],
        zavozDeductionRows: [{ deduct_date: '2026-08-26', beer_id: 'b-des', package_id: 'p30', quantity: 3, order_item_id: 'i-x' }],
      });
      expect(day(p, 'st').items[0].missing).toBe(3);
    });

    it('zásoba se mezi dny nezdvojuje — pokryje jen jeden den, ne oba', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-25'), objednavka('o2', '2026-08-26')], // út, st
        orderItems: [polozka('o1', 'b-des', 'p30', 5), polozka('o2', 'b-des', 'p30', 5)],
        currentStockMap: new Map([['b-des__p30', 6]]),
      });
      // 6 kusů pokryje úterý (5) a jeden z deseti kusů středy — ne obojí zvlášť.
      expect(day(p, 'ut').items[0].missing).toBe(0);
      expect(day(p, 'st').items[0].missing).toBe(4);
    });

    // Kniha 21, objednáno 10 + 4. Odpočet v datech fond nenafukuje ani
    // nezdvojuje: oba dny jsou kryté z jedné zásoby.
    it('jedna kniha pokryje pondělní i čtvrteční objednávku', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-24'), objednavka('o2', '2026-08-27')], // po, čt
        orderItems: [
          polozka('o1', 'b-des', 'p30', 10, 'polozka-po'),
          polozka('o2', 'b-des', 'p30', 4, 'polozka-ct'),
        ],
        // 21 ve skladové knize. Odpočet se k tomu nepřičítá.
        currentStockMap: new Map([['b-des__p30', 21]]),
      });
      expect(day(p, 'po').totalMissing).toBe(0);
      expect(day(p, 'ct').totalMissing).toBe(0);
    });

    // Nález z auditu 15. 9. 2026: záporný fond (skutečný dluh ze skladové
    // knihy — vydalo se víc, než kdy bylo stočeno) se dřív tiše ořezal na
    // nulu, takže dluh navždy zmizel z „co stočit", i když ho Sklad
    // ukazoval poctivě záporný.
    it('záporný fond (dluh) se připočítá k tomu, co chybí, ne zmizí', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 10)],
        // Sklad je v mínusu −5 (dluh z minula).
        currentStockMap: new Map([['b-des__p30', -5]]),
      });
      // 10 na objednávku + 5 na smazání dluhu = 15.
      expect(day(p, 'st').items[0].missing).toBe(15);
    });

    it('dluh se připočítá jen jednou, ne znovu na každý den', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-25'), objednavka('o2', '2026-08-27')], // út, čt
        orderItems: [polozka('o1', 'b-des', 'p30', 3), polozka('o2', 'b-des', 'p30', 4)],
        currentStockMap: new Map([['b-des__p30', -2]]),
      });
      // Úterý (první den v týdnu s touhle položkou) odnese celý dluh: 3 + 2 = 5.
      expect(day(p, 'ut').items[0].missing).toBe(5);
      // Čtvrtek už dluh neplatí podruhé — jen svoje vlastní 4.
      expect(day(p, 'ct').items[0].missing).toBe(4);
    });

    it('bez dluhu (kladný nebo nulový fond) se chová jako dřív', () => {
      const p = plan({
        orders: [objednavka('o1', '2026-08-26')],
        orderItems: [polozka('o1', 'b-des', 'p30', 10)],
        currentStockMap: new Map([['b-des__p30', 0]]),
      });
      expect(day(p, 'st').items[0].missing).toBe(10);
    });
  });
});

describe('objednavkyVTydnu', () => {
  it('vrátí položky objednávek, jejichž den dodání/zadání spadá do týdne', () => {
    const orders = [
      { id: 'o1', status: 'nova', delivery_date: '2026-08-25' }, // v týdnu (út)
      { id: 'o2', status: 'nova', delivery_date: '2026-09-01' }, // jiný týden
    ];
    const orderItems = [
      { order_id: 'o1', beer_id: 'b1', package_id: 'p30', quantity: 5 },
      { order_id: 'o2', beer_id: 'b1', package_id: 'p30', quantity: 9 },
    ];
    const out = objednavkyVTydnu(orders, orderItems, WEEK);
    expect(out).toHaveLength(1);
    expect(out[0].quantity).toBe(5);
  });

  it('storno objednávky se nepočítají', () => {
    const orders = [{ id: 'o1', status: 'storno', delivery_date: '2026-08-25' }];
    const orderItems = [{ order_id: 'o1', beer_id: 'b1', package_id: 'p30', quantity: 5 }];
    expect(objednavkyVTydnu(orders, orderItems, WEEK)).toEqual([]);
  });
});

import { datumProDenObjednavky } from './keggingPlan';

describe('den závozu u objednávky = aktuální týden (29. 9. 2026)', () => {
  // Úterý 29. 9.: „dal jsem restauraci na pondělí a přehodila se na minulý
  // týden, fasovalo se v pondělí tenhle týden."
  it('objednávka z minulého týdne, „Po" → toto pondělí 28. 9.', () => {
    expect(datumProDenObjednavky('po', '2026-09-22', '2026-09-29')).toBe('2026-09-28');
  });
  it('objednávka tento týden, „Po" → toto pondělí (i když už minulo)', () => {
    expect(datumProDenObjednavky('po', '2026-09-30', '2026-09-29')).toBe('2026-09-28');
    expect(datumProDenObjednavky('pa', '2026-09-30', '2026-09-29')).toBe('2026-10-02');
  });
  it('objednávka na příští týden zůstává v příštím týdnu', () => {
    expect(datumProDenObjednavky('po', '2026-10-07', '2026-09-29')).toBe('2026-10-05');
  });
  it('bez data objednávky → aktuální týden', () => {
    expect(datumProDenObjednavky('st', null, '2026-09-29')).toBe('2026-09-30');
  });
});

import { nejblizsiDatumDne } from './keggingPlan';

describe('den závozu u nové objednávky ze zprávy / fotky (29. 9. 2026)', () => {
  it('nejbližší takový den od dneška, dnešek včetně', () => {
    expect(nejblizsiDatumDne('ut', '2026-09-29')).toBe('2026-09-29');
    expect(nejblizsiDatumDne('ct', '2026-09-29')).toBe('2026-10-01');
    expect(nejblizsiDatumDne('po', '2026-09-29')).toBe('2026-10-05');
  });
});

// 6. 10. 2026: „Michal Fojtovice a Michal Fojtovice počítej zvlášť, mimo zásoby
// skladu, stáčí se do jejich sudů, to samý Martin malý sudy."
describe('odběratelé s vlastními sudy (lib/vlastniSudy.ts)', () => {
  const PKGS = [...packages, { id: 'p20', label: '20l', kind: 'keg', volume_l: 20 }];
  const obj = (id: string, place_name: string, extra: any = {}) => ({
    id, delivery_date: '2026-08-26', order_date: '2026-08-24', status: 'nova', place_name, ...extra,
  });
  const pol = (id: string, order_id: string, package_id: string, quantity: number) => ({ id, order_id, beer_id: 'b-des', package_id, quantity });

  it('zásoba skladem jejich objednávku nepokryje — sudy pivovaru jdou jen ostatním', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('dd', 'Michal Fojtovice'), obj('h', 'Hospoda')],
      orderItems: [pol('i-dd', 'dd', 'p50', 4), pol('i-h', 'h', 'p50', 2)],
      currentStockMap: new Map([['b-des__p50', 10]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.missing).toBe(4);          // do sudů Michal Fojtovice se musí stočit všechny 4
    expect(it.doVlastnichSudu).toBe(4);
    expect(it.zChladaku).toBe(2);        // sklad pokryl jen Hospodu
  });

  it('„Stočeno" u jejich položky je pokryje a jejich naplněné sudy nepokryjí ostatní', () => {
    // Sklad 10 = 6 sudů pivovaru + 4 naplněné sudy Michala Fojtovice (Stočeno).
    const p = plan({
      packages: PKGS,
      orders: [obj('mf', 'Michal fojtovice'), obj('h', 'Hospoda')],
      orderItems: [pol('i-mf', 'mf', 'p50', 4), pol('i-h', 'h', 'p50', 8)],
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p50', quantity: 4, order_item_id: 'i-mf' }],
      currentStockMap: new Map([['b-des__p50', 10]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.doVlastnichSudu).toBe(0);
    expect(it.zChladaku).toBe(6);        // ne 8 — 4 sudy patří Fojtovicím
    expect(it.missing).toBe(2);          // Hospodě chybí 2
  });

  // 14. 10. 2026, Egon: „Egon od důchodců prosím 20l 12sv do jejich sudu“ — odběratel
  // není v seznamu, ale objednávka to říká v poznámce.
  it('poznámka „do vlastního sudu“: sklad objednávku nepokryje, stočit se musí do jejich sudu', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('e', 'EGON', { note: 'do vlastního sudu' }), obj('h', 'Hospoda')],
      orderItems: [pol('i-e', 'e', 'p50', 2), pol('i-h', 'h', 'p50', 1)],
      currentStockMap: new Map([['b-des__p50', 10]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.doVlastnichSudu).toBe(2);
    expect(it.missing).toBe(2);
    expect(it.zChladaku).toBe(1);        // sklad pokryl jen Hospodu
  });

  it('bez té poznámky je Egon obyčejný odběratel a sklad ho pokryje', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('e', 'EGON', { note: 'vyzvednout prázdné sudy' }), obj('h', 'Hospoda')],
      orderItems: [pol('i-e', 'e', 'p50', 2), pol('i-h', 'h', 'p50', 1)],
      currentStockMap: new Map([['b-des__p50', 10]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.doVlastnichSudu ?? 0).toBe(0);
    expect(it.missing).toBe(0);
  });

  it('Martin: vlastní jen malé sudy — jeho 50 l kryje sklad normálně, 20 l ne', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('m', 'MARTIN')],
      orderItems: [pol('i-m50', 'm', 'p50', 1), pol('i-m20', 'm', 'p20', 2)],
      currentStockMap: new Map([['b-des__p50', 5], ['b-des__p20', 5]]),
    });
    const st = day(p, 'st');
    expect(st.items.find((x) => x.package_id === 'p50')?.missing).toBe(0);
    expect(st.items.find((x) => x.package_id === 'p20')?.missing).toBe(2);
  });

  it('zavezená objednávka odběratele je hotová a její odvoz se do fondu nevrací', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('dd', 'Michal Fojtovice', { is_delivered: true }), obj('h', 'Hospoda')],
      orderItems: [pol('i-dd', 'dd', 'p50', 4), pol('i-h', 'h', 'p50', 3)],
      zavozDeductionRows: [{ deduct_date: '2026-08-26', order_id: 'dd', order_item_id: 'i-dd', beer_id: 'b-des', package_id: 'p50', quantity: 4 }],
      // Stočeno 4 do jejich sudů a odvezeno 4 → sklad pivovaru 2.
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-des', package_id: 'p50', quantity: 4, order_item_id: 'i-dd' }],
      currentStockMap: new Map([['b-des__p50', 2]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.doVlastnichSudu).toBe(0);
    expect(it.zChladaku).toBe(2);
    expect(it.missing).toBe(1);          // Hospoda 3, sklad pivovaru 2
  });

  // 8. 10. 2026: „Co stočit dnes" ukazovalo 14× 50 l a 16× 20 l, přitom v
  // objednávkách (Nakládka dnes) bylo jen Michal Fojtovice 10× 50 l a 8× 20 l —
  // zbytek bylo mínus ve skladu (−4 a −8), které se přilepilo na den, kde se
  // stáčí jen do jejich vlastních sudů. Takový dluh nejde stočením do jejich
  // sudů nikdy smazat (sklad je nepočítá do fondu), takže „chybí" zůstalo.
  describe('mínus ve skladu u dne, kde je pivo jen do vlastních sudů', () => {
    const PKGS2 = [...packages, { id: 'p20', label: '20l', kind: 'keg', volume_l: 20 }];
    const objDD = (id: string, date: string, place = 'Michal Fojtovice') => ({
      id, delivery_date: date, order_date: '2026-08-24', status: 'nova', place_name: place,
    });
    const polDD = (id: string, order_id: string, package_id: string, quantity: number) => ({ id, order_id, beer_id: 'b-11', package_id, quantity });
    const nalezt = (p: ReturnType<typeof plan>, d: string, pkg: string) => day(p, d).items.find((x) => x.package_id === pkg)!;

    it('chybí jen to, co je v objednávce — ne 14 a 16, ale 10 a 8', () => {
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-27')],
        orderItems: [polDD('i50', 'dd', 'p50', 10), polDD('i20', 'dd', 'p20', 8)],
        currentStockMap: new Map([['b-11__p50', -4], ['b-11__p20', -8]]),
      });
      expect(nalezt(p, 'ct', 'p50').missing).toBe(10);
      expect(nalezt(p, 'ct', 'p20').missing).toBe(8);
      expect(nalezt(p, 'ct', 'p50').dluh ?? 0).toBe(0);
      expect(day(p, 'ct').totalMissing).toBe(18);
    });

    it('po stočení všeho do jejich sudů je hotovo, mínus ve skladu to nevrátí zpátky', () => {
      // Stočeno 10 do sudů Michal Fojtovice: sklad −4 + 10 = 6, z toho 10 jsou jejich sudy.
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-27')],
        orderItems: [polDD('i50', 'dd', 'p50', 10)],
        keggingRows: [{ entry_date: '2026-08-26', beer_id: 'b-11', package_id: 'p50', quantity: 10, order_item_id: 'i50' }],
        currentStockMap: new Map([['b-11__p50', 6]]),
      });
      expect(nalezt(p, 'ct', 'p50').doVlastnichSudu).toBe(0);
      expect(nalezt(p, 'ct', 'p50').missing).toBe(0);
    });

    it('dluh se nepropadne: převezme ho první den, kde se stáčí i do sudů pivovaru', () => {
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-26'), objDD('h', '2026-08-27', 'Hospoda')], // st = jen DaD, čt = Hospoda
        orderItems: [polDD('i-dd', 'dd', 'p50', 4), polDD('i-h', 'h', 'p50', 3)],
        currentStockMap: new Map([['b-11__p50', -2]]),
      });
      expect(nalezt(p, 'st', 'p50').missing).toBe(4);   // jen jejich objednávka
      expect(nalezt(p, 'ct', 'p50').missing).toBe(5);   // Hospoda 3 + dluh 2
      expect(nalezt(p, 'ct', 'p50').dluh).toBe(2);
    });

    // Skutečný stav z 8. 10. 2026: sklad 11° 50 l = 2 na začátku týdne + 5 stočeno
    // − 1 na lahve = 6, k tomu dnešní AUTOMATICKÝ odpočet závozu Michal Fojtovice −10
    // (odepisuje se podle dne závozu, ne podle stočení) → kniha ukazuje −4.
    const odpocet = (order_id: string, order_item_id: string, package_id: string, quantity: number) => ({
      deduct_date: '2026-08-27', order_id, order_item_id, beer_id: 'b-11', package_id, quantity,
    });

    it('odpočet závozu DaD se nepočítá jako dluh: chybí jen jejich objednávka', () => {
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-27')],
        orderItems: [polDD('i50', 'dd', 'p50', 10), polDD('i20', 'dd', 'p20', 8)],
        zavozDeductionRows: [odpocet('dd', 'i50', 'p50', 10), odpocet('dd', 'i20', 'p20', 8)],
        currentStockMap: new Map([['b-11__p50', -4], ['b-11__p20', -8]]),
      });
      expect(nalezt(p, 'ct', 'p50').missing).toBe(10);
      expect(nalezt(p, 'ct', 'p50').dluh ?? 0).toBe(0);
      expect(nalezt(p, 'ct', 'p20').missing).toBe(8);
      expect(day(p, 'ct').totalMissing).toBe(18);
    });

    it('6 sudů, co opravdu leží ve skladu, pokryje jiného odběratele, i když odvoz DaD sklad už odepsal', () => {
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-27'), objDD('h', '2026-08-28', 'Hospoda')],
        orderItems: [polDD('i50', 'dd', 'p50', 10), polDD('i-h', 'h', 'p50', 3)],
        zavozDeductionRows: [odpocet('dd', 'i50', 'p50', 10)],
        currentStockMap: new Map([['b-11__p50', -4]]),
      });
      expect(nalezt(p, 'ct', 'p50').missing).toBe(10);   // DaD: celé do jejich sudů
      // Kniha je −4. Odvoz se nevrací, Hospoda z ní nic nevezme: 3 + dluh 4.
      expect(nalezt(p, 'pa', 'p50').missing).toBe(7);
      expect(nalezt(p, 'pa', 'p50').zChladaku).toBe(0);
    });

    it('část už stočená do jejich sudů: doplní se jen zbytek, sklad pivovaru zůstane 6', () => {
      // Kniha: 6 + 4 (stočeno do sudů DaD) − 10 (odpočet) = 0.
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-27'), objDD('h', '2026-08-28', 'Hospoda')],
        orderItems: [polDD('i50', 'dd', 'p50', 10), polDD('i-h', 'h', 'p50', 6)],
        zavozDeductionRows: [odpocet('dd', 'i50', 'p50', 10)],
        keggingRows: [{ entry_date: '2026-08-26', beer_id: 'b-11', package_id: 'p50', quantity: 4, order_item_id: 'i50' }],
        currentStockMap: new Map([['b-11__p50', 0]]),
      });
      expect(nalezt(p, 'ct', 'p50').doVlastnichSudu).toBe(6);
      expect(nalezt(p, 'ct', 'p50').missing).toBe(6);
      // Kniha 0, stočené 4 do jejich sudů z ní uberou. Hospoda z toho nic nemá.
      expect(nalezt(p, 'pa', 'p50').zChladaku).toBe(0);
      expect(nalezt(p, 'pa', 'p50').missing).toBe(10);
    });

    it('když se na tom dni stáčí i do sudů pivovaru, dluh se připočítá jako dřív', () => {
      const p = plan({
        packages: PKGS2,
        orders: [objDD('dd', '2026-08-26'), objDD('h', '2026-08-26', 'Hospoda')],
        orderItems: [polDD('i-dd', 'dd', 'p50', 4), polDD('i-h', 'h', 'p50', 2)],
        currentStockMap: new Map([['b-11__p50', -3]]),
      });
      expect(nalezt(p, 'st', 'p50').missing).toBe(9);   // 4 + 2 + dluh 3
    });
  });
});

// 20. 10. 2026: Michal Fojtovice 21× 30 l 11° odvezeno (odpočet ze skladu), 17 stočeno bez
// vazby na položku (Řezání), 4 ze skladu. Fond měl o vrácená 4 víc než sklad a plán tvrdil,
// že 5× 30 l 11° pro Radka je kryto, i když skladem byly jen 4.
describe('zavezený odběratel s vlastními sudy: stočení bez vazby na položku', () => {
  const stav = (dadStatus: string, dnes?: string) => computeKeggingPlan({
    beers, packages,
    orders: [
      { id: 'dad', delivery_date: '2026-08-25', order_date: '2026-08-24', status: dadStatus, place_name: 'Michal Fojtovice' },
      { id: 'radek', delivery_date: '2026-08-27', order_date: '2026-08-26', status: 'nova', place_name: 'Radek' },
    ],
    orderItems: [
      { id: 'i-dad', order_id: 'dad', beer_id: 'b-11', package_id: 'p30', quantity: 21 },
      { id: 'i-radek', order_id: 'radek', beer_id: 'b-11', package_id: 'p30', quantity: 5 },
    ],
    keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-11', package_id: 'p30', quantity: 17, order_item_id: null }],
    zavozDeductionRows: [{ order_id: 'dad', order_item_id: 'i-dad', beer_id: 'b-11', package_id: 'p30', quantity: 21, deduct_date: '2026-08-25' }],
    weekKey: WEEK,
    currentStockMap: new Map([['b-11__p30', 4]]),
    dnes,
  } as any).find((d) => d.day === 'ct')!.items.find((i) => i.beer_id === 'b-11')!;

  it('zavezená DaD: Radkových 5 se kryje jen 4 sudy ze skladu, chybí 1', () => {
    const r = stav('vyrizeno_zavoz');
    expect(r.zChladaku).toBe(4);
    expect(r.missing).toBe(1);
  });
  it('dokud DaD zavezená není, platí stará úvaha (zbytek se ještě stočí)', () => {
    expect(stav('nova').zChladaku).toBe(4);
  });
  it('v den dovozu DaD (i neoznačená) a se stočením bez vazby se bere jako odvezená: chybí 1', () => {
    const r = stav('nova', '2026-08-25');
    expect(r.zChladaku).toBe(4);
    expect(r.missing).toBe(1);
  });
  it('DaD v den dovozu se stočením bez vazby: jeho položky nejsou „chybí stočit"', () => {
    const dad = computeKeggingPlan({
      beers, packages,
      orders: [{ id: 'dad', delivery_date: '2026-08-25', order_date: '2026-08-24', status: 'nova', place_name: 'Michal Fojtovice' }],
      orderItems: [{ id: 'i-dad', order_id: 'dad', beer_id: 'b-11', package_id: 'p30', quantity: 21 }],
      keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-11', package_id: 'p30', quantity: 17, order_item_id: null }],
      weekKey: WEEK,
      dnes: '2026-08-25',
    } as any).find((d) => d.day === 'ut')!.items[0];
    expect(dad.missing).toBe(0);
    // Před dnem dovozu zůstává „chybí" jako dřív.
    const pred = computeKeggingPlan({
      beers, packages,
      orders: [{ id: 'dad', delivery_date: '2026-08-25', order_date: '2026-08-24', status: 'nova', place_name: 'Michal Fojtovice' }],
      orderItems: [{ id: 'i-dad', order_id: 'dad', beer_id: 'b-11', package_id: 'p30', quantity: 21 }],
      keggingRows: [{ entry_date: '2026-08-24', beer_id: 'b-11', package_id: 'p30', quantity: 17, order_item_id: null }],
      weekKey: WEEK,
      dnes: '2026-08-24',
    } as any).find((d) => d.day === 'ut')!.items[0];
    expect(pred.missing).toBeGreaterThan(0);
  });
  it('odškrtnutí bez řádku ve stáčení není stočení', () => {
    expect(textJenOdskrtnuto(4, 0)).toBe('jen odškrtnuto v plánu');
    expect(textJenOdskrtnuto(4, 2)).toBeNull();
    expect(textJenOdskrtnuto(0, 0)).toBeNull();
  });

  it('před dnem dovozu DaD se nic nemění', () => {
    expect(stav('nova', '2026-08-24').zChladaku).toBe(4);
  });
});

// 8. 12. 2026: „Duck and Dog jde vždy do vlastních sudů … když budu mít ve skladě 2×50, stejně se musí stočit 3×50
// 11° DaD" a „seznam už máš — Martin, DaD, důchodci, Michal Fojtovice — nepočítej je do nebo ze skladových zásob,
// ale zvlášť". DaD je zpátky v seznamu vlastních sudů (od 20. 10. to byl normální zákazník s našimi sudy).
describe('Duck and Dog — vždy do vlastních sudů (8. 12. 2026)', () => {
  const PKGS = [...packages, { id: 'p20', label: '20l', kind: 'keg', volume_l: 20 }];
  const obj = (id: string, place_name: string, extra: any = {}) => ({
    id, delivery_date: '2026-08-26', order_date: '2026-08-24', status: 'nova', place_name, ...extra,
  });
  const pol = (id: string, order_id: string, package_id: string, quantity: number) => ({ id, order_id, beer_id: 'b-11', package_id, quantity });

  it('případ majitele: ve skladu 2×50, DaD chce 3×50 → stočit pořád 3×50, sklad se nepoužije', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('d', 'Duck and Dog')],
      orderItems: [pol('i-d', 'd', 'p50', 3)],
      currentStockMap: new Map([['b-11__p50', 2]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.ordered).toBe(3);
    expect(it.missing).toBe(3);
    expect(it.doVlastnichSudu).toBe(3);
    expect(it.zChladaku).toBe(0);
  });

  it('obyčejný odběratel na stejném dni sklad čerpá, DaD ne — i když je skladem víc než obojí dohromady', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('d', 'Duck and Dog'), obj('h', 'Hospoda')],
      orderItems: [pol('i-d', 'd', 'p50', 3), pol('i-h', 'h', 'p50', 2)],
      currentStockMap: new Map([['b-11__p50', 20]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.zChladaku).toBe(2);        // jen Hospoda
    expect(it.missing).toBe(3);          // DaD
    expect(it.doVlastnichSudu).toBe(3);
  });

  it('„Duck & Dog“ a „DUCK AND DOG“ je týž odběratel', () => {
    for (const jmeno of ['Duck & Dog', 'DUCK AND DOG', 'duck  and  dog']) {
      const p = plan({
        packages: PKGS,
        orders: [obj('d', jmeno)],
        orderItems: [pol('i-d', 'd', 'p50', 3)],
        currentStockMap: new Map([['b-11__p50', 9]]),
      });
      expect(day(p, 'st').items[0].missing, jmeno).toBe(3);
    }
  });

  it('naplněné sudy DaD (Stočeno u položky) pokryjí DaD, ale ne ostatní objednávky', () => {
    // Sklad 10 = 6 sudů pivovaru + 4 naplněné sudy DaD.
    const p = plan({
      packages: PKGS,
      orders: [obj('d', 'Duck and Dog'), obj('h', 'Hospoda')],
      orderItems: [pol('i-d', 'd', 'p50', 4), pol('i-h', 'h', 'p50', 8)],
      keggingRows: [{ entry_date: '2026-08-25', beer_id: 'b-11', package_id: 'p50', quantity: 4, order_item_id: 'i-d' }],
      currentStockMap: new Map([['b-11__p50', 10]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.doVlastnichSudu).toBe(0);
    expect(it.zChladaku).toBe(6);        // ne 8 — 4 sudy patří DaD
    expect(it.missing).toBe(2);          // Hospodě chybí 2
  });

  it('všechny velikosti sudů, i 20 l a 30 l; lahve DaD se plánují jako každé jiné', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('d', 'Duck and Dog')],
      orderItems: [pol('i-1', 'd', 'p50', 3), pol('i-2', 'd', 'p30', 13), pol('i-3', 'd', 'p20', 4)],
      currentStockMap: new Map([['b-11__p50', 5], ['b-11__p30', 20], ['b-11__p20', 9]]),
    });
    const items = day(p, 'st').items;
    expect(items.map((x) => [x.package_id, x.missing, x.doVlastnichSudu])).toEqual([
      ['p30', 13, 13], ['p20', 4, 4], ['p50', 3, 3],
    ]);
  });

  it('ruční odškrtnutí „Mám všech X“ kryje i jejich sudy; „z toho vlastní“ nepřečnívá přes „chybí“', () => {
    const vstup = {
      packages: PKGS,
      orders: [obj('d', 'Duck and Dog')],
      orderItems: [pol('i-d', 'd', 'p50', 3)],
      currentStockMap: new Map([['b-11__p50', 2]]),
    };
    const castecne = plan({ ...vstup, checkRows: [{ week_key: WEEK, day: 'st', beer_id: 'b-11', package_id: 'p50', qty: 2 }] });
    const it = day(castecne, 'st').items[0];
    expect(it.missing).toBe(1);
    expect(it.doVlastnichSudu).toBe(1);
    const vse = plan({ ...vstup, checkRows: [{ week_key: WEEK, day: 'st', beer_id: 'b-11', package_id: 'p50', qty: 3 }] });
    expect(day(vse, 'st').items[0].missing).toBe(0);
    expect(day(vse, 'st').items[0].doVlastnichSudu).toBe(0);
  });

  it('zavezená objednávka DaD je hotová a „vlastní“ nevykazuje nic', () => {
    const p = plan({
      packages: PKGS,
      orders: [obj('d', 'Duck and Dog', { is_delivered: true })],
      orderItems: [pol('i-d', 'd', 'p50', 3)],
      currentStockMap: new Map([['b-11__p50', 0]]),
    });
    const it = day(p, 'st').items[0];
    expect(it.missing).toBe(0);
    expect(it.doVlastnichSudu).toBe(0);
  });
});
