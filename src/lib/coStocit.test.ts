import { describe, it, expect } from 'vitest';
import { planProVyber, coZbyvaStocit, ulozeneObdobi, denDalsihoZavozu, chybiMimoVyber, vlastniSudyVPlanu } from './coStocit';
import { computeKeggingPlan, type DayPlan, type PlanItem } from './keggingPlan';

const polozka = (key: string, beer: string, ordered: number, missing: number): PlanItem => ({
  key, beer_id: key.split('__')[0], beer_name: beer, package_id: key.split('__')[1], package_label: 'KEG 50l', volume_l: 50,
  ordered, done: ordered - missing, autoDone: ordered - missing, nachystano: 0, zChladaku: 0, checked: 0, missing, orders: [],
});
const den = (day: string, items: PlanItem[]): DayPlan => ({
  day, label: day, date: '2026-09-14', items,
  totalOrdered: items.reduce((s, x) => s + x.ordered, 0),
  totalDone: items.reduce((s, x) => s + x.done, 0),
  totalMissing: items.reduce((s, x) => s + x.missing, 0),
  missingLiters: items.reduce((s, x) => s + x.missing * x.volume_l, 0),
});

describe('okno „Co stočit" na úvodní stránce', () => {
  const plans = [
    den('po', [polozka('a__k50', 'Světlá', 4, 1), polozka('b__k50', 'Tmavá', 2, 0)]),
    den('ut', [polozka('a__k50', 'Světlá', 3, 3)]),
    den('bez', [polozka('b__k50', 'Tmavá', 1, 1)]),
  ];

  it('den ukáže jen ten den', () => {
    expect(planProVyber(plans, 'po', 'T').totalMissing).toBe(1);
  });

  it('týden sečte všechny dny i objednávky bez termínu', () => {
    const t = planProVyber(plans, 'tyden', 'T');
    expect(t.totalMissing).toBe(5);
    expect(t.items.find((i) => i.key === 'a__k50')?.missing).toBe(4);
  });

  it('den bez objednávek je prázdný, ne chyba', () => {
    expect(planProVyber(plans, 'ne', 'T').items).toEqual([]);
  });

  it('hotové položky se nevypisují, nejvíc chybějící je nahoře', () => {
    const r = coZbyvaStocit(planProVyber(plans, 'tyden', 'T'));
    expect(r.map((i) => i.beer_name)).toEqual(['Světlá', 'Tmavá']);
    expect(coZbyvaStocit(planProVyber(plans, 'po', 'T')).map((i) => i.key)).toEqual(['a__k50']);
  });
});

describe('ulozeneObdobi — výchozí týden, zvolený den se pamatuje (6. 10. 2026)', () => {
  // „primárně ať to ukazuje na týden, pokud si překliknu na středu, ať si
  // to pamatuje středu a ukazuje to středu, dokud nekliknu na jiný."
  it('bez uložené volby je celý týden', () => {
    expect(ulozeneObdobi(null, 'ut')).toBe('tyden');
    expect(ulozeneObdobi('nesmysl', 'ut')).toBe('tyden');
  });

  it('zvolená středa zůstane středou i další den', () => {
    expect(ulozeneObdobi('st', 'ut')).toBe('st');
    expect(ulozeneObdobi('st', 'ct')).toBe('st');
  });

  it('uložený týden zůstává týdnem; stará hodnota „dnes" = dnešní den', () => {
    expect(ulozeneObdobi('tyden', 'ut')).toBe('tyden');
    expect(ulozeneObdobi('dnes', 'ct')).toBe('ct');
  });
});

describe('denDalsihoZavozu — jen barevné označení dalšího závozu', () => {
  const plany = [den('ut', [polozka('b__k', 'X', 2, 0)]), den('st', [polozka('b__k', 'X', 3, 3)]), den('pa', [polozka('b__k', 'X', 1, 0)])];

  it('v úterý je dalším závozem středa (dnešek se nepočítá)', () => {
    expect(denDalsihoZavozu(plany, '2026-10-06')).toBe('st');
  });

  it('ve čtvrtek pátek — i když je na něj všechno stočené', () => {
    expect(denDalsihoZavozu(plany, '2026-10-08')).toBe('pa');
  });

  it('po posledním závozu týdne žádný', () => {
    expect(denDalsihoZavozu(plany, '2026-10-10')).toBeNull();
  });
});

describe('chybiMimoVyber — schodek, který denní pohled schovává', () => {
  // Přesně případ z provozu 22. 9. 2026: sklad ukazuje −1, ale „Co stočit
  // na středu" tvrdí, že je vše stočené, protože ten chybějící sud visí
  // na jiném dni / na objednávce bez dne dovozu.
  const plans = [
    den('po', [polozka('a__k30', 'Světlá 12', 3, 0)]),
    den('st', [polozka('a__k30', 'Světlá 12', 5, 0)]),
    den('bez', [polozka('a__k30', 'Světlá 12', 1, 1)]),
  ];

  it('den, kde je hotovo, přesto nahlásí schodek jinde v týdnu', () => {
    expect(planProVyber(plans, 'st', 'T').totalMissing).toBe(0);
    expect(chybiMimoVyber(plans, 'st')).toBe(1);
  });

  it('u výběru „tyden" nehlásí nic navíc — celý týden je vidět', () => {
    expect(chybiMimoVyber(plans, 'tyden')).toBe(0);
  });

  it('když nikde nic nechybí, je to nula', () => {
    const hotovo = [den('po', [polozka('a__k30', 'Světlá 12', 3, 0)])];
    expect(chybiMimoVyber(hotovo, 'po')).toBe(0);
    expect(chybiMimoVyber(hotovo, 'tyden')).toBe(0);
  });

  it('odečte jen vybraný den, zbytek týdne zůstává', () => {
    const p2 = [
      den('po', [polozka('a__k30', 'Světlá 12', 3, 2)]),
      den('st', [polozka('a__k30', 'Světlá 12', 5, 3)]),
    ];
    expect(chybiMimoVyber(p2, 'po')).toBe(3);
    expect(chybiMimoVyber(p2, 'st')).toBe(2);
  });
});

// 8. 12. 2026: „vedle sudů co je potřeba stočit ukaž kolik je potřeba stočit sudů DaD (do vlastních obalů) — ten
// počet sudů potřebuju vidět, ať vím, jestli mám dostatek našich sudů." Čtvrtek z provozu (čísla vymyšlená podle něj).
describe('vlastniSudyVPlanu — kolik sudů jde do vlastních sudů odběratelů', () => {
  const piva = [{ id: 'b11', name: '11° Světlá' }, { id: 'b12', name: '12° Světlá' }];
  const obaly = [
    { id: 'p50', label: '50l', kind: 'keg', volume_l: 50 },
    { id: 'p30', label: '30l', kind: 'keg', volume_l: 30 },
    { id: 'p20', label: '20l', kind: 'keg', volume_l: 20 },
  ];
  const obj = (id: string, place_name: string, extra: any = {}) => ({
    id, delivery_date: '2026-08-27', order_date: '2026-08-24', status: 'nova', place_name, ...extra,
  });
  const pol = (id: string, order_id: string, beer_id: string, package_id: string, quantity: number) => ({ id, order_id, beer_id, package_id, quantity });
  const vypocet = (over: Partial<Parameters<typeof computeKeggingPlan>[0]> = {}) => computeKeggingPlan({
    beers: piva, packages: obaly, weekKey: '2026-35', orders: [], orderItems: [], keggingRows: [],
    currentStockMap: new Map([['b11__p50', 2]]), ...over,
  });
  const stav = {
    orders: [obj('d', 'Duck and Dog'), obj('m', 'Malešice')],
    orderItems: [
      pol('d1', 'd', 'b11', 'p50', 3), pol('d2', 'd', 'b11', 'p30', 13), pol('d3', 'd', 'b11', 'p20', 4),
      pol('m1', 'm', 'b12', 'p30', 4),
    ],
  };

  it('čtvrtek: ve skladu 2×50, ale DaD 3×50 + 13×30 + 4×20 a Malešice 4×30 → 24 sudů, z toho 20 DaD, našich 4', () => {
    const plans = vypocet(stav);
    const ct = planProVyber(plans, 'ct', 'T');
    expect(ct.totalMissing).toBe(24);
    const v = vlastniSudyVPlanu(ct);
    expect(v.ks).toBe(20);
    expect(v.naseKs).toBe(4);
    expect(v.odberatele).toEqual(['Duck and Dog']);
    expect(v.polozky.map((x) => [x.package_id, x.doVlastnichSudu])).toEqual([['p30', 13], ['p20', 4], ['p50', 3]]);
  });

  it('celý týden sečte totéž; jiný den bez DaD nic neukáže', () => {
    const plans = vypocet(stav);
    const t = vlastniSudyVPlanu(planProVyber(plans, 'tyden', 'T'));
    expect([t.ks, t.naseKs]).toEqual([20, 4]);
    const po = vlastniSudyVPlanu(planProVyber(plans, 'po', 'T'));
    expect(po).toEqual({ ks: 0, naseKs: 0, odberatele: [], polozky: [] });
  });

  it('když jsou jejich sudy stočené (Stočeno u položky), do „vlastních“ se nepočítají a odběratel zmizí ze seznamu', () => {
    const plans = vypocet({
      ...stav,
      keggingRows: [
        { entry_date: '2026-08-26', beer_id: 'b11', package_id: 'p30', quantity: 13, order_item_id: 'd2' },
        { entry_date: '2026-08-26', beer_id: 'b11', package_id: 'p20', quantity: 4, order_item_id: 'd3' },
      ],
      currentStockMap: new Map([['b11__p50', 2], ['b11__p30', 13], ['b11__p20', 4]]),
    });
    const v = vlastniSudyVPlanu(planProVyber(plans, 'ct', 'T'));
    expect(v.ks).toBe(3);                // zbývají jen 3×50
    expect(v.polozky.map((x) => x.package_id)).toEqual(['p50']);
    const hotovo = vlastniSudyVPlanu(vypocet({
      ...stav,
      orders: [obj('d', 'Duck and Dog', { is_delivered: true }), obj('m', 'Malešice')],
    }).find((x) => x.day === 'ct')!);
    expect(hotovo.ks).toBe(0);
    expect(hotovo.odberatele).toEqual([]);
  });

  it('dva odběratelé s vlastními sudy na tomtéž pivu a sudu: kdo už má stočeno, ze seznamu zmizí', () => {
    const plans = vypocet({
      orders: [obj('d', 'Duck and Dog'), obj('f', 'Michal Fojtovice')],
      orderItems: [pol('d1', 'd', 'b11', 'p50', 3), pol('f1', 'f', 'b11', 'p50', 2)],
      keggingRows: [{ entry_date: '2026-08-26', beer_id: 'b11', package_id: 'p50', quantity: 3, order_item_id: 'd1' }],
      currentStockMap: new Map([['b11__p50', 3]]),
    });
    const v = vlastniSudyVPlanu(planProVyber(plans, 'ct', 'T'));
    expect(v.ks).toBe(2);
    expect(v.odberatele).toEqual(['Michal Fojtovice']);
  });

  it('jen obyčejní odběratelé: nic „vlastního“ a všechny chybějící sudy jsou naše', () => {
    const plans = vypocet({ orders: [obj('m', 'Malešice')], orderItems: [pol('m1', 'm', 'b12', 'p30', 4)] });
    const v = vlastniSudyVPlanu(planProVyber(plans, 'ct', 'T'));
    expect(v.ks).toBe(0);
    expect(v.naseKs).toBe(4);
  });
});
