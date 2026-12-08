import { describe, expect, it } from 'vitest';
import {
  navrhniPripojeniZapsaneho, otevrenePolozkyVlastnich, priradDoVlastnich,
  rozdelRadkyDoSuduOdberatele, rozdelRadkyNaVlastni,
} from './stoceniDoVlastnich';

const obaly = [
  { id: 'k30', kind: 'keg', volume_l: 30 },
  { id: 'k15', kind: 'keg', volume_l: 15 },
  { id: 'k50', kind: 'keg', volume_l: 50 },
];
const objednavky = [
  { id: 'o1', place_name: 'Michal Fojtovice', status: 'nova', is_delivered: false, delivery_date: '2026-10-09' },
  { id: 'o2', place_name: 'Michal fojtovice', status: 'nova', is_delivered: false, delivery_date: '2026-10-08' },
  { id: 'o3', place_name: 'Martin', status: 'nova', is_delivered: false, delivery_date: '2026-10-08' },
  { id: 'o4', place_name: 'Restaurace U Zajíce', status: 'nova', is_delivered: false, delivery_date: '2026-10-08' },
  { id: 'o5', place_name: 'Michal Fojtovice', status: 'storno', is_delivered: false, delivery_date: '2026-10-08' },
  { id: 'o6', place_name: 'Michal Fojtovice', status: 'nova', is_delivered: true, delivery_date: '2026-10-01' },
];
const polozky = [
  { id: 'i1', order_id: 'o1', beer_id: 'b12', package_id: 'k30', quantity: 2 },
  { id: 'i2', order_id: 'o2', beer_id: 'b12', package_id: 'k30', quantity: 3 },
  { id: 'i3', order_id: 'o3', beer_id: 'b12', package_id: 'k15', quantity: 1 },
  { id: 'i3b', order_id: 'o3', beer_id: 'b12', package_id: 'k50', quantity: 1 },
  { id: 'i4', order_id: 'o4', beer_id: 'b12', package_id: 'k30', quantity: 5 },
  { id: 'i5', order_id: 'o5', beer_id: 'b12', package_id: 'k30', quantity: 1 },
  { id: 'i6', order_id: 'o6', beer_id: 'b12', package_id: 'k30', quantity: 1 },
  { id: 'i7', order_id: 'o1', beer_id: 'b10', package_id: 'k30', quantity: 1 },
];

describe('stáčení do vlastních sudů odběratele', () => {
  it('nabídne jen otevřené položky odběratelů s vlastními sudy, nejdřívější napřed', () => {
    const o = otevrenePolozkyVlastnich({ objednavky, polozky, obaly, stoceni: [{ order_item_id: 'i7' }] });
    // Martin jen malé sudy (15 l ano, 50 l ne); běžná restaurace, storno,
    // zavezené a už stočená položka ne.
    expect(o.map((x) => x.polozkaId)).toEqual(['i2', 'i3', 'i1']);
  });

  // 8. 10. 2026: sklad se odepisuje automaticky ráno v den závozu, ne po
  // stočení — položka „odepsaná" proto NEZNAMENÁ, že odjela. Bez nabídky
  // „Do jejich sudů?" zůstalo „Zbývá stočit" i po zapsaném stáčení.
  it('položka odepsaná automatickým odpočtem závozu se nabízí dál', () => {
    const o = otevrenePolozkyVlastnich({ objednavky, polozky, obaly, stoceni: [] });
    expect(o.map((x) => x.polozkaId)).toEqual(['i2', 'i3', 'i1', 'i7']);
  });

  it('objednávka ve stavu Zavezeno se nenabízí', () => {
    const o = otevrenePolozkyVlastnich({
      objednavky: [{ id: 'oz', place_name: 'Michal Fojtovice', status: 'vyrizeno_zavoz', is_delivered: false, delivery_date: '2026-10-08' }],
      polozky: [{ id: 'iz', order_id: 'oz', beer_id: 'b12', package_id: 'k30', quantity: 2 }],
      obaly, stoceni: [],
    });
    expect(o).toEqual([]);
  });

  it('rozdělí řádek: část do sudů odběratelů, zbytek do sudů pivovaru', () => {
    const otevrene = otevrenePolozkyVlastnich({ objednavky, polozky, obaly, stoceni: [] });
    const radky = [{ beerId: 'b12', pkgId: 'k30', qty: '10', tankId: 't1' }, { beerId: 'b10', pkgId: 'k50', qty: '4', tankId: '' }];
    const prirazeni = priradDoVlastnich(radky.map((r) => ({ beerId: r.beerId, pkgId: r.pkgId, pocet: Number(r.qty) })), otevrene);
    expect(prirazeni).toEqual([
      { radek: 0, polozkaId: 'i2', odberatel: 'Michal fojtovice', kusu: 3 },
      { radek: 0, polozkaId: 'i1', odberatel: 'Michal Fojtovice', kusu: 2 },
    ]);
    const rozdelene = rozdelRadkyNaVlastni(radky, prirazeni);
    expect(rozdelene).toEqual([
      { beerId: 'b12', pkgId: 'k30', qty: '3', tankId: 't1', orderItemId: 'i2' },
      { beerId: 'b12', pkgId: 'k30', qty: '2', tankId: 't1', orderItemId: 'i1' },
      { beerId: 'b12', pkgId: 'k30', qty: '5', tankId: 't1', orderItemId: null },
      { beerId: 'b10', pkgId: 'k50', qty: '4', tankId: '', orderItemId: null },
    ]);
    // Součet kusů se nemění.
    expect(rozdelene.reduce((s, r) => s + Number(r.qty), 0)).toBe(14);
  });

  it('méně sudů, než odběratel chce: celý řádek jde k jeho položce', () => {
    const otevrene = otevrenePolozkyVlastnich({ objednavky, polozky, obaly, stoceni: [] });
    const prirazeni = priradDoVlastnich([{ beerId: 'b12', pkgId: 'k30', pocet: 1 }], otevrene);
    expect(prirazeni).toEqual([{ radek: 0, polozkaId: 'i2', odberatel: 'Michal fojtovice', kusu: 1 }]);
    expect(rozdelRadkyNaVlastni([{ qty: '1' }], prirazeni)).toEqual([{ qty: '1', orderItemId: 'i2' }]);
  });
});

// 8. 10. 2026: stáčení zapsané bez dotazu „Do jejich sudů?" zůstalo sudem
// pivovaru a „Zbývá stočit" u DaD se nehnulo.
describe('navrhniPripojeniZapsaneho', () => {
  const dd = [{ id: 'od', place_name: 'Michal Fojtovice', status: 'nova', is_delivered: false, delivery_date: '2026-10-08' }];
  const polDD = [
    { id: 'p50', order_id: 'od', beer_id: 'b11', package_id: 'k50', quantity: 10 },
    { id: 'p30', order_id: 'od', beer_id: 'b11', package_id: 'k30', quantity: 17 },
  ];
  const radek = (id: string, pkg: string, qty: number, extra: object = {}) => ({
    id, beer_id: 'b11', package_id: pkg, quantity: qty, entry_date: '2026-10-08', order_item_id: null, ...extra,
  });
  const navrh = (stoceni: ReturnType<typeof radek>[]) => navrhniPripojeniZapsaneho({
    objednavky: dd, polozky: polDD, obaly, stoceni, odData: '2026-10-05',
  });

  it('řádek, který sedí na položku DaD, navrhne připojit', () => {
    expect(navrh([radek('r1', 'k50', 10), radek('r2', 'k30', 17)]).map((n) => [n.radekId, n.polozkaId, n.kusu]))
      .toEqual([['r1', 'p50', 10], ['r2', 'p30', 17]]);
  });
  it('menší počet než objednávka se připojí celý (zbytek zůstane k stočení)', () => {
    expect(navrh([radek('r1', 'k50', 4)]).map((n) => [n.polozkaId, n.kusu])).toEqual([['p50', 4]]);
  });
  it('větší počet než položka se nenavrhuje (musel by se dělit)', () => {
    expect(navrh([radek('r1', 'k50', 14)])).toEqual([]);
  });
  it('už připojený řádek, jiné pivo, starší týden a lahve se nenavrhují', () => {
    expect(navrh([
      radek('r1', 'k50', 10, { order_item_id: 'p50' }),
      radek('r2', 'k30', 17, { beer_id: 'b12' }),
      radek('r3', 'k30', 17, { entry_date: '2026-10-02' }),
    ])).toEqual([]);
  });
  it('jedna položka dostane nejvýš jeden řádek', () => {
    const n = navrh([radek('r1', 'k50', 5), radek('r2', 'k50', 5)]);
    expect(n.map((x) => x.radekId)).toEqual(['r1']);
  });
  it('objednávka běžné restaurace se nenabízí', () => {
    const n = navrhniPripojeniZapsaneho({
      objednavky: [{ id: 'od', place_name: 'Restaurace U Zajíce', status: 'nova', is_delivered: false, delivery_date: '2026-10-08' }],
      polozky: polDD, obaly, stoceni: [radek('r1', 'k50', 10)], odData: '2026-10-05',
    });
    expect(n).toEqual([]);
  });
});

// 14. 10. 2026, Egon: „do jejich sudu“ v poznámce objednávky.
describe('stáčení do vlastních sudů — poznámka objednávky', () => {
  it('objednávka s poznámkou „do vlastního sudu“ se při zápisu stáčení nabídne, bez ní ne', () => {
    const pol = [{ id: 'ie', order_id: 'oe', beer_id: 'b12', package_id: 'k30', quantity: 1 }];
    const bez = [{ id: 'oe', place_name: 'EGON', status: 'nova', is_delivered: false, delivery_date: '2026-10-14' }];
    const s = [{ ...bez[0], note: 'do vlastního sudu' }];
    expect(otevrenePolozkyVlastnich({ objednavky: bez, polozky: pol, obaly, stoceni: [] })).toEqual([]);
    expect(otevrenePolozkyVlastnich({ objednavky: s, polozky: pol, obaly, stoceni: [] }).map((x) => x.polozkaId)).toEqual(['ie']);
  });
});

// 8. 12. 2026: Duck and Dog je zpět mezi odběrateli s vlastními sudy („jde vždy do vlastních sudů, nepočítej ho do
// skladových zásob“). Stáčení se k jeho položce připojuje jako u ostatních (jeden řádek na položku) a řádek nese
// značku „do sudů odběratele (Duck and Dog)“ — přehled stočení jeho kusy nepočítá mezi sudy pivovaru, litry ano.
describe('Duck and Dog při zápisu stáčení — vlastní sudy s vazbou na položku', () => {
  const sudy = [
    { id: 'k50', kind: 'keg', volume_l: 50 },
    { id: 'k30', kind: 'keg', volume_l: 30 },
    { id: 'k20', kind: 'keg', volume_l: 20 },
    { id: 'l05', kind: 'bottle', volume_l: 0.5 },
  ];
  const dad = { id: 'd1', place_name: 'Duck and Dog', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' };
  const polozkyDad = [
    { id: 'p1', order_id: 'd1', beer_id: 'b11', package_id: 'k50', quantity: 3 },
    { id: 'p2', order_id: 'd1', beer_id: 'b11', package_id: 'k30', quantity: 13 },
    { id: 'p3', order_id: 'd1', beer_id: 'b11', package_id: 'k20', quantity: 4 },
    { id: 'p4', order_id: 'd1', beer_id: 'b11', package_id: 'l05', quantity: 40 },
  ];
  const otevrene = (over: Partial<Parameters<typeof otevrenePolozkyVlastnich>[0]> = {}) =>
    otevrenePolozkyVlastnich({ objednavky: [dad], polozky: polozkyDad, obaly: sudy, stoceni: [], ...over });

  it('nabídne všechny otevřené sudy DaD (lahve ne), i 50 l a 20 l', () => {
    expect(otevrene()).toEqual([
      { polozkaId: 'p1', beerId: 'b11', pkgId: 'k50', kusu: 3, odberatel: 'Duck and Dog', datum: '2026-12-02' },
      { polozkaId: 'p2', beerId: 'b11', pkgId: 'k30', kusu: 13, odberatel: 'Duck and Dog', datum: '2026-12-02' },
      { polozkaId: 'p3', beerId: 'b11', pkgId: 'k20', kusu: 4, odberatel: 'Duck and Dog', datum: '2026-12-02' },
    ]);
  });

  it('zapsané „Duck & Dog“ a „DUCK AND DOG“ je týž odběratel', () => {
    for (const jmeno of ['Duck & Dog', 'DUCK AND DOG']) {
      expect(otevrene({ objednavky: [{ ...dad, place_name: jmeno }] }).map((x) => x.polozkaId), jmeno).toEqual(['p1', 'p2', 'p3']);
    }
  });

  it('zavezená, stornovaná a vyřízená objednávka se nenabízí; položka, která už má řádek stáčení, také ne', () => {
    expect(otevrene({ objednavky: [{ ...dad, is_delivered: true }] })).toEqual([]);
    expect(otevrene({ objednavky: [{ ...dad, status: 'storno' }] })).toEqual([]);
    expect(otevrene({ objednavky: [{ ...dad, status: 'vyrizeno_zavoz' }] })).toEqual([]);
    expect(otevrene({ stoceni: [{ order_item_id: 'p2' }] }).map((x) => x.polozkaId)).toEqual(['p1', 'p3']);
  });

  it('objednávka, která ještě čeká (předem objednaná na pozdější týden), se nenabízí ani nenavrhuje', () => {
    const ceka = (o: { id: string }) => o.id === 'd1';
    expect(otevrene({ ceka })).toEqual([]);
    expect(navrhniPripojeniZapsaneho({
      objednavky: [dad], polozky: polozkyDad, obaly: sudy, odData: '2026-11-30', ceka,
      stoceni: [{ id: 'r1', beer_id: 'b11', package_id: 'k50', quantity: 2, entry_date: '2026-12-01', order_item_id: null }],
    })).toEqual([]);
    // Jiná objednávka téhož odběratele, která nečeká, se nabízí dál.
    const druha = { ...dad, id: 'd2' };
    const polozkyDruha = [{ id: 'q1', order_id: 'd2', beer_id: 'b11', package_id: 'k50', quantity: 1 }];
    expect(otevrene({ objednavky: [dad, druha], polozky: [...polozkyDad, ...polozkyDruha], ceka }).map((x) => x.polozkaId)).toEqual(['q1']);
  });

  it('řádek 16× 30 l: 13 kusů jde k položce DaD, zbytek zůstává našim sudům', () => {
    const prirazeni = priradDoVlastnich([{ beerId: 'b11', pkgId: 'k30', pocet: 16 }], otevrene());
    expect(prirazeni).toEqual([{ radek: 0, polozkaId: 'p2', odberatel: 'Duck and Dog', kusu: 13 }]);
    const radky = rozdelRadkyDoSuduOdberatele([{ beerId: 'b11', pkgId: 'k30', qty: '16' }], prirazeni);
    expect(radky).toEqual([
      { beerId: 'b11', pkgId: 'k30', qty: '13', orderItemId: 'p2', sudyOdberatele: 'Duck and Dog' },
      { beerId: 'b11', pkgId: 'k30', qty: '3', orderItemId: null, sudyOdberatele: null },
    ]);
  });

  it('méně kusů, než DaD chce: celý řádek jde k jeho položce; číselné množství zůstává číslem', () => {
    const prirazeni = priradDoVlastnich([{ beerId: 'b11', pkgId: 'k50', pocet: 2 }], otevrene());
    expect(rozdelRadkyDoSuduOdberatele([{ qty: 2 }], prirazeni)).toEqual([{ qty: 2, orderItemId: 'p1', sudyOdberatele: 'Duck and Dog' }]);
  });

  it('bez přiřazení se řádek nemění a nese jen prázdný cíl', () => {
    expect(rozdelRadkyDoSuduOdberatele([{ qty: '7', x: 1 }], [])).toEqual([{ qty: '7', x: 1, orderItemId: null, sudyOdberatele: null }]);
  });

  it('stejné rozdělení jako dosavadní „jen vazby“, jen s jménem odběratele navíc', () => {
    const prirazeni = priradDoVlastnich([{ beerId: 'b11', pkgId: 'k30', pocet: 20 }, { beerId: 'b11', pkgId: 'k20', pocet: 4 }], otevrene());
    const radky = [{ qty: '20' }, { qty: '4' }];
    const stare = rozdelRadkyNaVlastni(radky, prirazeni);
    expect(rozdelRadkyDoSuduOdberatele(radky, prirazeni).map(({ sudyOdberatele, ...zbytek }) => zbytek)).toEqual(stare);
  });

  it('už zapsané, neoznačené stáčení 2× 50 l se nabídne k připojení k položce DaD (návrh, ne automat)', () => {
    const navrh = navrhniPripojeniZapsaneho({
      objednavky: [dad], polozky: polozkyDad, obaly: sudy, odData: '2026-11-30',
      stoceni: [{ id: 'r1', beer_id: 'b11', package_id: 'k50', quantity: 2, entry_date: '2026-12-01', order_item_id: null }],
    });
    expect(navrh).toEqual([{ radekId: 'r1', polozkaId: 'p1', odberatel: 'Duck and Dog', beerId: 'b11', pkgId: 'k50', kusu: 2 }]);
  });
});
