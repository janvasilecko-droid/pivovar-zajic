import { describe, expect, it } from 'vitest';
import {
  navrhniPripojeniZapsaneho, otevreneMimoNaseObaly, otevrenePolozkyVlastnich, priradDoVlastnich, priradMimoNaseObaly,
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

// 29. 11. 2026: majitel chce sudy Duck and Dog nepočítat ani v Přehledu stočení — při stáčení se označí.
// DaD je ve skladu a plánu normální zákazník, takže se řádek k jeho položce NEPŘIPOJUJE; rozhoduje značka.
describe('sudy odběratele mimo naše obaly (Duck and Dog) při zápisu stáčení', () => {
  const sudy = [
    { id: 'k50', kind: 'keg', volume_l: 50 },
    { id: 'k30', kind: 'keg', volume_l: 30 },
    { id: 'k20', kind: 'keg', volume_l: 20 },
    { id: 'k15', kind: 'keg', volume_l: 15 },
    { id: 'l05', kind: 'bottle', volume_l: 0.5 },
  ];
  const dad = { id: 'd1', place_name: 'Duck and Dog', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' };
  const polozkyDad = [
    { id: 'p1', order_id: 'd1', beer_id: 'b11', package_id: 'k50', quantity: 3 },
    { id: 'p2', order_id: 'd1', beer_id: 'b11', package_id: 'k30', quantity: 13 },
    { id: 'p3', order_id: 'd1', beer_id: 'b11', package_id: 'k20', quantity: 4 },
    { id: 'p4', order_id: 'd1', beer_id: 'b11', package_id: 'l05', quantity: 40 },
  ];
  const otevrene = (stoceni: Parameters<typeof otevreneMimoNaseObaly>[0]['stoceni'] = [], objednavkyNavic: typeof dad[] = [], polozkyNavic: typeof polozkyDad = []) =>
    otevreneMimoNaseObaly({ objednavky: [dad, ...objednavkyNavic], polozky: [...polozkyDad, ...polozkyNavic], obaly: sudy, stoceni });

  it('nabídne otevřené sudy DaD (lahve ne) s plným počtem, dokud nic není označené', () => {
    expect(otevrene()).toEqual([
      { beerId: 'b11', pkgId: 'k20', zbyva: 4, odberatel: 'Duck and Dog', datum: '2026-12-02' },
      { beerId: 'b11', pkgId: 'k30', zbyva: 13, odberatel: 'Duck and Dog', datum: '2026-12-02' },
      { beerId: 'b11', pkgId: 'k50', zbyva: 3, odberatel: 'Duck and Dog', datum: '2026-12-02' },
    ]);
  });

  it('běžný odběratel, storno, zavezená a vyřízená objednávka se nenabízí', () => {
    const jine = [
      { id: 'r1', place_name: 'Restaurace U Zajíce', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' },
      { id: 'd2', place_name: 'Duck and Dog', status: 'storno', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' },
      { id: 'd3', place_name: 'Duck and Dog', status: 'nova', is_delivered: true, order_date: '2026-11-16', delivery_date: '2026-11-18' },
      { id: 'd4', place_name: 'Duck and Dog', status: 'vyrizeno_zavoz', is_delivered: false, order_date: '2026-11-16', delivery_date: '2026-11-18' },
    ];
    const o = otevreneMimoNaseObaly({
      objednavky: jine,
      polozky: jine.map((x, i) => ({ id: `x${i}`, order_id: x.id, beer_id: 'b11', package_id: 'k30', quantity: 5 })),
      obaly: sudy, stoceni: [],
    });
    expect(o).toEqual([]);
  });

  it('odběratel s vlastními sudy (vazba na položku) sem nepatří — toho vede otevrenePolozkyVlastnich', () => {
    const o = otevreneMimoNaseObaly({
      objednavky: [{ id: 'f1', place_name: 'Michal Fojtovice', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' }],
      polozky: [{ id: 'fx', order_id: 'f1', beer_id: 'b11', package_id: 'k30', quantity: 2 }],
      obaly: sudy, stoceni: [],
    });
    expect(o).toEqual([]);
  });

  it('objednávka DaD s poznámkou „do jejich sudu“ jde starou cestou (vazbou), ne touhle', () => {
    const sPoznamkou = { ...dad, note: 'Duck and Dog na středu; do jejich sudů' };
    expect(otevreneMimoNaseObaly({ objednavky: [sPoznamkou], polozky: polozkyDad, obaly: sudy, stoceni: [] })).toEqual([]);
    expect(otevrenePolozkyVlastnich({ objednavky: [sPoznamkou], polozky: polozkyDad, obaly: sudy, stoceni: [] }).map((x) => x.polozkaId).sort())
      .toEqual(['p1', 'p2', 'p3']);
  });

  it('označené řádky od dne objednání počet snižují; plně označená položka se už nenabízí', () => {
    const o = otevrene([
      { beer_id: 'b11', package_id: 'k30', quantity: 10, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)' },
      { beer_id: 'b11', package_id: 'k50', quantity: 3, entry_date: '2026-12-01', note: 'Řez: A 50 % + B 50 %; do sudů odběratele (Duck and Dog)' },
    ]);
    expect(o).toEqual([
      { beerId: 'b11', pkgId: 'k20', zbyva: 4, odberatel: 'Duck and Dog', datum: '2026-12-02' },
      { beerId: 'b11', pkgId: 'k30', zbyva: 3, odberatel: 'Duck and Dog', datum: '2026-12-02' },
    ]);
  });

  it('nekryje: neoznačený řádek, řádek před dnem objednání, jiné pivo či obal, řádek s vazbou a značka jiného odběratele', () => {
    const o = otevrene([
      { beer_id: 'b11', package_id: 'k30', quantity: 13, entry_date: '2026-11-30', note: null },
      { beer_id: 'b11', package_id: 'k30', quantity: 13, entry_date: '2026-11-26', note: 'do sudů odběratele (Duck and Dog)' },
      { beer_id: 'b12', package_id: 'k30', quantity: 13, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)' },
      { beer_id: 'b11', package_id: 'k15', quantity: 13, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)' },
      { beer_id: 'b11', package_id: 'k30', quantity: 13, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)', order_item_id: 'jina' },
      { beer_id: 'b11', package_id: 'k30', quantity: 13, entry_date: '2026-11-30', note: 'do sudů odběratele (Hospoda U Lípy)' },
      { beer_id: 'b11', package_id: 'k30', quantity: -2, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)' },
    ]);
    expect(o.find((x) => x.pkgId === 'k30')?.zbyva).toBe(13);
  });

  it('ruční značka beze jména kryje taky; den objednání se počítá', () => {
    const o = otevrene([{ beer_id: 'b11', package_id: 'k20', quantity: 4, entry_date: '2026-11-27', note: 'do sudů odběratele' }]);
    expect(o.map((x) => x.pkgId)).toEqual(['k30', 'k50']);
  });

  it('dvě otevřené objednávky téhož piva a sudu se sečtou; počítá se od té dřívější', () => {
    const druha = { id: 'd9', place_name: 'Duck and dog', status: 'nova', is_delivered: false, order_date: '2026-11-25', delivery_date: '2026-11-30' };
    const o = otevrene(
      [{ beer_id: 'b11', package_id: 'k30', quantity: 6, entry_date: '2026-11-26', note: 'do sudů odběratele (Duck and Dog)' }],
      [druha],
      [{ id: 'p9', order_id: 'd9', beer_id: 'b11', package_id: 'k30', quantity: 5 }],
    );
    // 13 + 5 objednáno, 6 označeno po 25. 11. → zbývá 12; řadí se podle dřívějšího závozu.
    expect(o.find((x) => x.pkgId === 'k30')).toEqual({ beerId: 'b11', pkgId: 'k30', zbyva: 12, odberatel: 'Duck and Dog', datum: '2026-11-30' });
    expect(o[0].pkgId).toBe('k30');
  });

  it('objednávka bez jakéhokoli data se nekryje ničím — appka se radši zeptá', () => {
    const bezData = { id: 'd1', place_name: 'Duck and Dog', status: 'nova', is_delivered: false, order_date: '', delivery_date: '' };
    const o = otevreneMimoNaseObaly({
      objednavky: [bezData], polozky: polozkyDad, obaly: sudy,
      stoceni: [{ beer_id: 'b11', package_id: 'k30', quantity: 13, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)' }],
    });
    expect(o.find((x) => x.pkgId === 'k30')?.zbyva).toBe(13);
  });

  it('položka s nulovým nebo záporným počtem se nenabízí a ostatním nic neubere', () => {
    const o = otevreneMimoNaseObaly({
      objednavky: [dad], polozky: [{ id: 'p0', order_id: 'd1', beer_id: 'b11', package_id: 'k30', quantity: 0 }], obaly: sudy, stoceni: [],
    });
    expect(o).toEqual([]);
    // Překlep se záporným počtem nesmí zmenšit to, co je objednáno doopravdy (13 kusů).
    const sChybou = otevrene([], [], [{ id: 'pz', order_id: 'd1', beer_id: 'b11', package_id: 'k30', quantity: -2 }]);
    expect(sChybou.find((x) => x.pkgId === 'k30')?.zbyva).toBe(13);
  });

  it('předem objednaná na pozdější týden se nenabízí, dokud nepřijde její týden', () => {
    const vstup = { objednavky: [dad], polozky: polozkyDad, obaly: sudy, stoceni: [] };
    expect(otevreneMimoNaseObaly({ ...vstup, ceka: () => true })).toEqual([]);
    expect(otevreneMimoNaseObaly({ ...vstup, ceka: () => false })).toHaveLength(3);
    // Rozhoduje se po objednávkách: čekající se vynechá, druhá téhož odběratele zůstává.
    const druha = { id: 'd9', place_name: 'Duck and Dog', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-16' };
    const o = otevreneMimoNaseObaly({
      objednavky: [dad, druha], polozky: [...polozkyDad, { id: 'p9', order_id: 'd9', beer_id: 'b11', package_id: 'k30', quantity: 5 }], obaly: sudy, stoceni: [],
      ceka: (x) => x.id === 'd9',
    });
    expect(o.find((x) => x.pkgId === 'k30')).toEqual({ beerId: 'b11', pkgId: 'k30', zbyva: 13, odberatel: 'Duck and Dog', datum: '2026-12-02' });
  });

  it('jedna z objednávek nemá žádné datum: nekryje se nic, ani podle té druhé', () => {
    const bezData = { id: 'd7', place_name: 'Duck and Dog', status: 'nova', is_delivered: false, order_date: '', delivery_date: '' };
    const o = otevrene(
      [{ beer_id: 'b11', package_id: 'k30', quantity: 13, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck and Dog)' }],
      [bezData],
      [{ id: 'p7', order_id: 'd7', beer_id: 'b11', package_id: 'k30', quantity: 2 }],
    );
    // 13 + 2 objednáno; označených 13 se nezapočte, protože u jedné objednávky není od kdy počítat.
    expect(o.find((x) => x.pkgId === 'k30')?.zbyva).toBe(15);
  });

  it('víc označených kusů, než je objednáno, nedá záporný zbytek', () => {
    const o = otevrene([{ beer_id: 'b11', package_id: 'k30', quantity: 20, entry_date: '2026-11-30', note: 'do sudů odběratele' }]);
    expect(o.map((x) => x.pkgId)).toEqual(['k20', 'k50']);
  });

  it('„Duck & Dog“ a „Duck and Dog“ je jeden odběratel — objednávky se sečtou a značka kryje obě', () => {
    const sAmpersandem = { id: 'd8', place_name: 'Duck & Dog', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' };
    const o = otevrene(
      [{ beer_id: 'b11', package_id: 'k30', quantity: 15, entry_date: '2026-11-30', note: 'do sudů odběratele (Duck & Dog)' }],
      [sAmpersandem],
      [{ id: 'p8', order_id: 'd8', beer_id: 'b11', package_id: 'k30', quantity: 4 }],
    );
    expect(o.filter((x) => x.pkgId === 'k30')).toEqual([{ beerId: 'b11', pkgId: 'k30', zbyva: 2, odberatel: 'Duck and Dog', datum: '2026-12-02' }]);
  });

  it('dva různí odběratelé mimo obaly: jeden označený řádek beze jména nekryje oba dva', () => {
    const o = otevreneMimoNaseObaly({
      jeMimo: () => true,
      objednavky: [
        { id: 'a', place_name: 'Hospoda A', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-01' },
        { id: 'b', place_name: 'Hospoda B', status: 'nova', is_delivered: false, order_date: '2026-11-27', delivery_date: '2026-12-02' },
      ],
      polozky: [
        { id: 'pa', order_id: 'a', beer_id: 'b11', package_id: 'k30', quantity: 5 },
        { id: 'pb', order_id: 'b', beer_id: 'b11', package_id: 'k30', quantity: 5 },
      ],
      obaly: sudy,
      stoceni: [
        { beer_id: 'b11', package_id: 'k30', quantity: 6, entry_date: '2026-11-30', note: 'do sudů odběratele' },
        { beer_id: 'b11', package_id: 'k30', quantity: 2, entry_date: '2026-11-30', note: 'do sudů odběratele (Hospoda B)' },
      ],
    });
    // Řádek beze jména (6 ks): 5 pokryje dřívější Hospodu A, zbylý 1 Hospodu B; ta má navíc svoje 2 se jménem.
    expect(o).toEqual([{ beerId: 'b11', pkgId: 'k30', zbyva: 2, odberatel: 'Hospoda B', datum: '2026-12-02' }]);
  });

  it('přiřadí kusy zapisovaných řádků: nejvýš kolik zbývá, zbytek zůstává našim sudům', () => {
    const radky = [
      { beerId: 'b11', pkgId: 'k30', pocet: 16 },
      { beerId: 'b12', pkgId: 'k50', pocet: 18 },
      { beerId: 'b11', pkgId: 'k30', pocet: 15 },
      { beerId: 'b11', pkgId: 'k50', pocet: 2 },
    ];
    expect(priradMimoNaseObaly(radky, otevrene())).toEqual([
      { radek: 0, odberatel: 'Duck and Dog', kusu: 13 },
      { radek: 3, odberatel: 'Duck and Dog', kusu: 2 },
    ]);
  });

  it('dva odběratelé chtějí totéž pivo a sud: řádek se mezi ně rozdělí, žádný kus dvakrát', () => {
    const dva = [
      { beerId: 'b11', pkgId: 'k30', zbyva: 6, odberatel: 'Hospoda A', datum: '2026-12-01' },
      { beerId: 'b11', pkgId: 'k30', zbyva: 6, odberatel: 'Hospoda B', datum: '2026-12-02' },
    ];
    expect(priradMimoNaseObaly([{ beerId: 'b11', pkgId: 'k30', pocet: 10 }], dva)).toEqual([
      { radek: 0, odberatel: 'Hospoda A', kusu: 6 },
      { radek: 0, odberatel: 'Hospoda B', kusu: 4 },
    ]);
  });

  it('kusy, které už šly k odběrateli s vlastními sudy, znovu nenabídne', () => {
    const radky = [{ beerId: 'b11', pkgId: 'k30', pocet: 10 }];
    expect(priradMimoNaseObaly(radky, otevrene(), [4])).toEqual([{ radek: 0, odberatel: 'Duck and Dog', kusu: 6 }]);
    expect(priradMimoNaseObaly(radky, otevrene(), [10])).toEqual([]);
    expect(priradMimoNaseObaly(radky, [])).toEqual([]);
  });

  it('rozdělí řádky: vazba na položku, sudy DaD a zbytek do sudů pivovaru', () => {
    const radky = [
      { beerId: 'b11', pkgId: 'k30', qty: '20', tankId: 't4' },
      { beerId: 'b12', pkgId: 'k50', qty: '6', tankId: '' },
      { beerId: 'b11', pkgId: 'k20', qty: '4', tankId: 't4' },
    ];
    const vysledek = rozdelRadkyDoSuduOdberatele(
      radky,
      [{ radek: 0, polozkaId: 'f1', odberatel: 'Michal Fojtovice', kusu: 2 }],
      [{ radek: 0, odberatel: 'Duck and Dog', kusu: 13 }, { radek: 2, odberatel: 'Duck and Dog', kusu: 4 }],
    );
    expect(vysledek).toEqual([
      { beerId: 'b11', pkgId: 'k30', qty: '2', tankId: 't4', orderItemId: 'f1', sudyOdberatele: 'Michal Fojtovice' },
      { beerId: 'b11', pkgId: 'k30', qty: '13', tankId: 't4', orderItemId: null, sudyOdberatele: 'Duck and Dog' },
      { beerId: 'b11', pkgId: 'k30', qty: '5', tankId: 't4', orderItemId: null, sudyOdberatele: null },
      { beerId: 'b12', pkgId: 'k50', qty: '6', tankId: '', orderItemId: null, sudyOdberatele: null },
      // Celý řádek do sudů odběratele: žádný nulový zbytek navíc.
      { beerId: 'b11', pkgId: 'k20', qty: '4', tankId: 't4', orderItemId: null, sudyOdberatele: 'Duck and Dog' },
    ]);
    // Součet kusů se rozdělením nezmění.
    expect(vysledek.reduce((s, r) => s + Number(r.qty), 0)).toBe(30);
  });

  it('číselné množství zůstává číslem a bez přiřazení se řádek nemění', () => {
    expect(rozdelRadkyDoSuduOdberatele([{ qty: 7 }], [], [{ radek: 0, odberatel: 'Duck and Dog', kusu: 3 }])).toEqual([
      { qty: 3, orderItemId: null, sudyOdberatele: 'Duck and Dog' },
      { qty: 4, orderItemId: null, sudyOdberatele: null },
    ]);
    expect(rozdelRadkyDoSuduOdberatele([{ qty: '7' }], [], [])).toEqual([{ qty: '7', orderItemId: null, sudyOdberatele: null }]);
    // Řádek bez kusů a bez přiřazení zůstává (stejně jako ve starém rozkladu) — o tom, co se zapíše, rozhoduje volající.
    expect(rozdelRadkyDoSuduOdberatele([{ qty: '0' }], [], [])).toEqual([{ qty: '0', orderItemId: null, sudyOdberatele: null }]);
  });

  it('starý rozklad (jen vazby) dává stejné řádky jako nový bez sudů DaD', () => {
    const radky = [{ beerId: 'b12', pkgId: 'k30', qty: '10', tankId: 't1' }];
    const vazby = [{ radek: 0, polozkaId: 'i2', odberatel: 'Michal fojtovice', kusu: 3 }];
    expect(rozdelRadkyDoSuduOdberatele(radky, vazby, []).map(({ sudyOdberatele: _s, ...r }) => r)).toEqual(rozdelRadkyNaVlastni(radky, vazby));
  });
});
