// 🔎 Filtr jedním klepnutím: pivo, obal, odběratel (lib/polozkovyFiltr.ts).
// Majitel 8. 12. 2026: „kliknu na 12sv 30 a uvidím všechny objednávky, kde jsou 12sv 30 l". Všechna jména
// a čísla jsou vymyšlená (repozitář je veřejný).
import { describe, expect, it } from 'vitest';
import { klicNakladky } from './coNalozit';
import {
  BEZ_FILTRU, klicObalu, klicOdberatele, klicPiva, maFiltr, maPolozkovyFiltr, polozkyFiltru, popisFiltru,
  sestavChipy, souhrnFiltru, vyhovujeObjednavka, vyhovujePolozka,
  type FiltrPolozek, type ObjednavkaFiltru, type PolozkaFiltru,
} from './polozkovyFiltr';

const PIVA = [
  { id: 'b12', name: '12° Světlá', beer_color: '#e8b923', sort_order: 1 },
  { id: 'b11', name: '11° Světlá', beer_color: '#f0c850', sort_order: 2 },
  { id: 'bjan', name: 'Jantar', beer_color: '#b5651d', sort_order: 3 },
];
const OBALY = [
  { id: 'k50', label: ' 50l', sort_order: 1 },
  { id: 'k30', label: '30l', sort_order: 2 },
  { id: 'k20', label: '20l', sort_order: 3 },
  { id: 'l1', label: '1l', sort_order: 4 },
];
const f = (cast: Partial<FiltrPolozek>): FiltrPolozek => ({ ...BEZ_FILTRU, ...cast });
const pol = (beer: string | null, obal: string | null, quantity: number, beer_name: string | null = null, package_label: string | null = null): PolozkaFiltru =>
  ({ beer_id: beer, package_id: obal, quantity, beer_name, package_label });

const OBJ: ObjednavkaFiltru[] = [
  { id: 'o1', place_id: 'pA', place_name: 'Hospoda U Zajíce' },
  { id: 'o2', place_id: 'pB', place_name: 'Bistro Chmel' },
  { id: 'o3', place_id: 'pC', place_name: 'Pivnice Sud' },
];
const POLOZKY: Record<string, PolozkaFiltru[]> = {
  o1: [pol('b12', 'k30', 4), pol('b11', 'k50', 2)],
  o2: [pol('b12', 'k50', 1), pol('bjan', 'k30', 3)],
  o3: [pol('b11', 'k30', 5), pol('b12', 'l1', 12)],
};
const polozky = (id: string) => POLOZKY[id] ?? [];
const chipy = (filtr: FiltrPolozek, extra: Partial<Parameters<typeof sestavChipy>[0]> = {}) =>
  sestavChipy({ objednavky: OBJ, polozky, f: filtr, piva: PIVA, obaly: OBALY, ...extra });

describe('identita piva, obalu a odběratele', () => {
  it('má-li položka id, je klíčem id; bez id malá písmena z názvu', () => {
    expect(klicPiva(pol('b12', 'k30', 1))).toBe('b12');
    expect(klicPiva(pol(null, 'k30', 1, ' 12° Světlá '))).toBe('n:12° světlá');
    expect(klicObalu(pol('b12', 'k30', 1), OBALY)).toBe('k30');
    expect(klicObalu(pol('b12', null, 1, null, ' 30L '), OBALY)).toBe('l:30l');
    expect(klicObalu(pol('b12', null, 1), OBALY)).toBe('l:neurčeno');
    expect(klicOdberatele({ id: 'x', place_id: 'pA', place_name: 'Cokoli' })).toBe('pA');
    expect(klicOdberatele({ id: 'x', place_id: null, place_name: ' Bistro CHMEL ' })).toBe('n:bistro chmel');
  });

  it('chip znamená totéž co řádek „Co naložit": klíč nakládky je pivo__obal', () => {
    for (const p of [pol('b12', 'k30', 1), pol(null, null, 1, 'Jantar', '20l'), pol('b11', null, 2, null, '1l')]) {
      expect(klicNakladky(p, OBALY)).toBe(`${klicPiva(p)}__${klicObalu(p, OBALY)}`);
    }
  });
});

describe('filtr položek a objednávek', () => {
  it('bez filtru nic nezúží a vrací tentýž seznam', () => {
    expect(maFiltr(BEZ_FILTRU)).toBe(false);
    expect(maPolozkovyFiltr(BEZ_FILTRU)).toBe(false);
    expect(polozkyFiltru(POLOZKY.o1, BEZ_FILTRU, OBALY)).toBe(POLOZKY.o1);
    expect(OBJ.every((o) => vyhovujeObjednavka(o, polozky(o.id), BEZ_FILTRU, OBALY))).toBe(true);
  });

  it('pivo + obal se posuzují na JEDNÉ položce: 12° ve 30l není 12° v 50l a 30l jiného piva', () => {
    const filtr = f({ pivo: 'b12', obal: 'k30' });
    expect(maPolozkovyFiltr(filtr)).toBe(true);
    expect(OBJ.filter((o) => vyhovujeObjednavka(o, polozky(o.id), filtr, OBALY)).map((o) => o.id)).toEqual(['o1']);
    // o2 má 12° (v 50l) i 30l (Jantar), ale ne 12° ve 30l → nevyhoví.
    expect(vyhovujeObjednavka(OBJ[1], polozky('o2'), filtr, OBALY)).toBe(false);
  });

  it('jen pivo nebo jen obal', () => {
    expect(OBJ.filter((o) => vyhovujeObjednavka(o, polozky(o.id), f({ pivo: 'b12' }), OBALY)).map((o) => o.id)).toEqual(['o1', 'o2', 'o3']);
    expect(OBJ.filter((o) => vyhovujeObjednavka(o, polozky(o.id), f({ obal: 'k50' }), OBALY)).map((o) => o.id)).toEqual(['o1', 'o2']);
  });

  it('ukazují se jen vyhovující řádky objednávky', () => {
    expect(polozkyFiltru(POLOZKY.o2, f({ obal: 'k30' }), OBALY)).toEqual([pol('bjan', 'k30', 3)]);
    expect(polozkyFiltru(POLOZKY.o3, f({ pivo: 'b12', obal: 'k30' }), OBALY)).toEqual([]);
  });

  it('odběratel je filtr celé objednávky a nemění její řádky', () => {
    const filtr = f({ odberatel: 'pB' });
    expect(OBJ.filter((o) => vyhovujeObjednavka(o, polozky(o.id), filtr, OBALY)).map((o) => o.id)).toEqual(['o2']);
    expect(polozkyFiltru(POLOZKY.o2, filtr, OBALY)).toBe(POLOZKY.o2);
    expect(maPolozkovyFiltr(filtr)).toBe(false);
    expect(maFiltr(filtr)).toBe(true);
  });

  it('odběratel + pivo dohromady', () => {
    expect(vyhovujeObjednavka(OBJ[0], polozky('o1'), f({ odberatel: 'pA', pivo: 'bjan' }), OBALY)).toBe(false);
    expect(vyhovujeObjednavka(OBJ[0], polozky('o1'), f({ odberatel: 'pA', pivo: 'b11' }), OBALY)).toBe(true);
  });

  it('položka bez id se najde podle jména a popisku', () => {
    const bezId = pol(null, null, 2, '12° Světlá', '30l');
    expect(vyhovujePolozka(bezId, f({ pivo: 'n:12° světlá', obal: 'l:30l' }), OBALY)).toBe(true);
    expect(vyhovujePolozka(bezId, f({ pivo: 'b12' }), OBALY)).toBe(false);
  });
});

describe('nabídka chipů', () => {
  it('bez filtru: jen to, co v objednávkách je, s počtem kusů a objednávek; piva i obaly v pořadí katalogu', () => {
    const c = chipy(BEZ_FILTRU);
    expect(c.piva.map((x) => [x.nazev, x.kusu, x.objednavek])).toEqual([['12° Světlá', 17, 3], ['11° Světlá', 7, 2], ['Jantar', 3, 1]]);
    expect(c.obaly.map((x) => [x.nazev, x.kusu, x.objednavek])).toEqual([['50l', 3, 2], ['30l', 12, 3], ['1l', 12, 1]]);
    expect(c.piva[0].barva).toBe('#e8b923');
  });

  it('odběratelé podle abecedy (česky), s počtem kusů', () => {
    const c = chipy(BEZ_FILTRU);
    expect(c.odberatele.map((x) => [x.nazev, x.kusu])).toEqual([['Bistro Chmel', 4], ['Hospoda U Zajíce', 6], ['Pivnice Sud', 17]]);
  });

  it('vybrané pivo zúží nabídku obalů na ty, ve kterých ho někdo objednal; samo pivo zůstane celé', () => {
    const c = chipy(f({ pivo: 'b12' }));
    expect(c.obaly.map((x) => [x.klic, x.kusu])).toEqual([['k50', 1], ['k30', 4], ['l1', 12]]);
    expect(c.piva.map((x) => x.klic)).toEqual(['b12', 'b11', 'bjan']);
    expect(c.odberatele.map((x) => x.nazev)).toEqual(['Bistro Chmel', 'Hospoda U Zajíce', 'Pivnice Sud']);
  });

  it('vybrané pivo a obal zúží odběratele a druhé skupiny se přepočtou bez sebe', () => {
    const c = chipy(f({ pivo: 'b12', obal: 'k30' }));
    expect(c.odberatele.map((x) => [x.nazev, x.kusu])).toEqual([['Hospoda U Zajíce', 4]]);
    // Pivo se počítá s obalem 30l → 12° (4 ks) a 11° (5 ks) a Jantar (3 ks), ale ne 12° v 50l.
    expect(c.piva.map((x) => [x.klic, x.kusu])).toEqual([['b12', 4], ['b11', 5], ['bjan', 3]]);
    // Obal se počítá s pivem 12° → 50l (1 ks), 30l (4 ks), 1l (12 ks).
    expect(c.obaly.map((x) => [x.klic, x.kusu])).toEqual([['k50', 1], ['k30', 4], ['l1', 12]]);
  });

  it('vybraný odběratel zúží piva i obaly na jeho objednávky', () => {
    const c = chipy(f({ odberatel: 'pB' }));
    expect(c.piva.map((x) => [x.klic, x.kusu])).toEqual([['b12', 1], ['bjan', 3]]);
    expect(c.obaly.map((x) => [x.klic, x.kusu])).toEqual([['k50', 1], ['k30', 3]]);
  });

  it('vybraný chip, který ostatní filtry vyřadily, zůstane s nulou (jde zrušit)', () => {
    const c = chipy(f({ odberatel: 'pB', pivo: 'b11' }));
    expect(c.piva.find((x) => x.klic === 'b11')).toMatchObject({ nazev: '11° Světlá', kusu: 0, objednavek: 0 });
    expect(c.obaly).toEqual([]);
    expect(c.odberatele.find((x) => x.klic === 'pB')).toMatchObject({ nazev: 'Bistro Chmel', kusu: 0 });
  });

  it('vybraný chip bez katalogu a bez objednávek se pojmenuje z klíče', () => {
    const c = sestavChipy({ objednavky: [], polozky, f: f({ pivo: 'n:kvelb', obal: 'l:30l', odberatel: 'n:u zajice' }), piva: PIVA, obaly: OBALY });
    expect(c.piva[0].nazev).toBe('kvelb');
    expect(c.obaly[0].nazev).toBe('30l');
    expect(c.odberatele[0].nazev).toBe('u zajice');
  });

  it('jméno odběratele z katalogu, když objednávka nemá place_name; vlastní funkce má přednost', () => {
    const bezJmena: ObjednavkaFiltru[] = [{ id: 'o1', place_id: 'pA', place_name: null }];
    const katalog = [{ id: 'pA', name: 'Hospoda U Zajíce' }];
    expect(chipy(BEZ_FILTRU, { objednavky: bezJmena, odberatele: katalog }).odberatele[0].nazev).toBe('Hospoda U Zajíce');
    expect(chipy(BEZ_FILTRU, { objednavky: bezJmena }).odberatele[0].nazev).toBe('Neznámý odběratel');
    expect(chipy(BEZ_FILTRU, { objednavky: bezJmena, jmeno: () => 'Z hlavičky' }).odberatele[0].nazev).toBe('Z hlavičky');
  });

  it('položky bez id: pivo a obal podle názvu, názvy ze záznamu; katalogová jména mají přednost', () => {
    const c = sestavChipy({
      objednavky: [OBJ[0]],
      polozky: () => [pol(null, null, 3, 'Kvelb', '20L'), pol(null, null, 2, 'Kvelb', '20l'), pol('b12', 'k30', 1, 'jiný zápis', 'jiný popisek')],
      f: BEZ_FILTRU, piva: PIVA, obaly: OBALY,
    });
    expect(c.piva.map((x) => [x.klic, x.nazev, x.kusu])).toEqual([['b12', '12° Světlá', 1], ['n:kvelb', 'Kvelb', 5]]);
    expect(c.obaly.map((x) => [x.klic, x.nazev, x.kusu])).toEqual([['k30', '30l', 1], ['l:20l', '20L', 5]]);
  });

  it('prázdné množství a nečíselné množství se počítá jako 0, ne NaN', () => {
    const c = sestavChipy({ objednavky: [OBJ[0]], polozky: () => [{ beer_id: 'b12', package_id: 'k30', quantity: 'x' }], f: BEZ_FILTRU, piva: PIVA, obaly: OBALY });
    expect(c.piva[0]).toMatchObject({ klic: 'b12', kusu: 0, objednavek: 1 });
  });

  it('popis zapnutého filtru', () => {
    const filtr = f({ pivo: 'b12', obal: 'k30', odberatel: 'pA' });
    expect(popisFiltru(filtr, chipy(filtr))).toBe('12° Světlá · 30l · Hospoda U Zajíce');
    expect(popisFiltru(BEZ_FILTRU, chipy(BEZ_FILTRU))).toBe('');
  });
});

describe('věta nad seznamem', () => {
  it('počet objednávek se skloňuje česky', () => {
    const veta = (n: number) => souhrnFiltru('12° Světlá · 30l', n, 8);
    expect(veta(0)).toBe('12° Světlá · 30l — 0 objednávek, 8 ks');
    expect(veta(1)).toBe('12° Světlá · 30l — 1 objednávka, 8 ks');
    expect(veta(2)).toBe('12° Světlá · 30l — 2 objednávky, 8 ks');
    expect(veta(4)).toBe('12° Světlá · 30l — 4 objednávky, 8 ks');
    expect(veta(5)).toBe('12° Světlá · 30l — 5 objednávek, 8 ks');
    expect(veta(12)).toBe('12° Světlá · 30l — 12 objednávek, 8 ks');
    expect(veta(21)).toBe('12° Světlá · 30l — 21 objednávek, 8 ks');
    expect(veta(22)).toBe('12° Světlá · 30l — 22 objednávky, 8 ks');
  });
});
