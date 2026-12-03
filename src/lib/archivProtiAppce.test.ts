// Tabulka z Disku × appka po 30. 6. 2026 (okno nahrání, majitel 3. 12. 2026).
// Řádky jsou VYMYŠLENÉ — žádná čísla ze skutečných tabulek.
import { describe, expect, it } from 'vitest';
import type { RadekArchivu } from './archivTabulek';
import { obdobiPorovnani, porovnejSAppkou, type RadekAppky } from './archivProtiAppce';

const ex = (den: string, pivo: string, objemL: number, kusu: number, druhObalu: 'keg' | 'bottle' = objemL >= 5 ? 'keg' : 'bottle', limonada = false): RadekArchivu => ({
  zdroj: 'prodejna', den, radek: 20, pivo, pivoText: null, limonada, odberatelText: null, druhObalu, objemL, kusu, litry: kusu * objemL,
});
const ap = (den: string, pivo: string, objemL: number, kusu: number, druh: 'keg' | 'bottle' = objemL >= 5 ? 'keg' : 'bottle'): RadekAppky => ({ den, pivo, druh, objemL, kusu });

describe('obdobiPorovnani', () => {
  it('bez řádků po 30. 6. není co porovnat', () => {
    expect(obdobiPorovnani([])).toBeNull();
    expect(obdobiPorovnani([ex('2026-06-30', 'Desítka', 1, 3)])).toBeNull();
  });

  it('od 1. dne měsíce prvního zápisu po 30. 6. do posledního zápisu (řádky nemusí jít popořadě)', () => {
    expect(obdobiPorovnani([ex('2026-06-30', 'Desítka', 1, 3), ex('2026-08-14', 'Desítka', 1, 1), ex('2026-07-03', 'Desítka', 1, 1)]))
      .toEqual({ od: '2026-07-01', do: '2026-08-14' });
    expect(obdobiPorovnani([ex('2026-09-20', 'Desítka', 1, 1)])).toEqual({ od: '2026-09-01', do: '2026-09-20' });
  });
});

describe('porovnejSAppkou', () => {
  it('bez řádků po 30. 6. vrátí null', () => {
    expect(porovnejSAppkou([ex('2026-06-15', 'Desítka', 1, 2)], [ap('2026-07-02', 'Desítka', 1, 2)])).toBeNull();
  });

  it('měsíce celého období i bez zápisu v tabulce; appka jen v období, archiv do 30. 6. se nepočítá', () => {
    const v = porovnejSAppkou(
      [ex('2026-06-30', 'Desítka', 1, 50), ex('2026-07-03', 'Desítka', 1, 4), ex('2026-09-10', 'Desítka', 1, 2)],
      [
        ap('2026-06-30', 'Desítka', 1, 50), // před obdobím
        ap('2026-07-03', 'Desítka', 1, 4),
        ap('2026-08-12', 'Desítka', 1, 7), // tabulka v srpnu nic — „přestalo se psát"
        ap('2026-09-10', 'Desítka', 1, 2),
        ap('2026-09-11', 'Desítka', 1, 9), // po posledním zápisu tabulky
      ],
    )!;
    expect([v.od, v.do]).toEqual(['2026-07-01', '2026-09-10']);
    expect(v.mesice.map((m) => [m.mesic, m.excelL, m.appkaL])).toEqual([
      ['2026-07', 4, 4],
      ['2026-08', 0, 7],
      ['2026-09', 2, 2],
    ]);
    expect(v.mesice[1].dnyRozdil).toEqual([{ den: '2026-08-12', excelL: 0, appkaL: 7 }]);
    expect(v.mesice[1].polozky).toEqual([{ pivo: 'Desítka', obal: 'lahev 1 l', excelKs: 0, appkaKs: 7 }]);
    expect([v.mesice[0].dnySedi, v.mesice[0].dnyRozdil, v.mesice[0].polozky, v.mesice[0].polozekSedi]).toEqual([1, [], [], 1]);
  });

  it('dny a položky, kde se liší; pivo bez háčků a velkých písmen je totéž; největší rozdíl první', () => {
    const v = porovnejSAppkou(
      [
        ex('2026-07-03', '12° Světlá', 1, 10),
        ex('2026-07-10', 'Desítka', 0.5, 20),
        ex('2026-07-25', 'Limonáda pomeranč', 0.33, 6, 'bottle', true),
      ],
      [
        ap('2026-07-03', '12° svetla', 1, 10),
        ap('2026-07-10', 'Desítka', 0.5, 18),
        ap('2026-07-21', 'Jantar', 1, 6),
        ap('2026-07-25', 'Limonáda pomeranč', 0.33, 6),
      ],
    )!;
    const m = v.mesice[0];
    expect([m.excelL, m.appkaL]).toEqual([21.98, 26.98]);
    expect(m.dnyRozdil).toEqual([
      { den: '2026-07-10', excelL: 10, appkaL: 9 },
      { den: '2026-07-21', excelL: 0, appkaL: 6 },
    ]);
    expect(m.dnySedi).toBe(2);
    expect(m.polozky).toEqual([
      { pivo: 'Jantar', obal: 'lahev 1 l', excelKs: 0, appkaKs: 6 },
      { pivo: 'Desítka', obal: 'lahev 0,5 l', excelKs: 20, appkaKs: 18 },
    ]);
    expect(m.polozekSedi).toBe(2); // 12° Světlá a limonáda
  });

  it('položka nese název z tabulky, i když appka píše jinak', () => {
    const v = porovnejSAppkou([ex('2026-07-03', '12° Světlá', 1, 3)], [ap('2026-07-03', '12° SVETLA', 1, 2)])!;
    expect(v.mesice[0].polozky).toEqual([{ pivo: '12° Světlá', obal: 'lahev 1 l', excelKs: 3, appkaKs: 2 }]);
    const jenAppka = porovnejSAppkou([ex('2026-07-03', 'Desítka', 1, 1)], [ap('2026-07-03', 'Jantar', 1, 2)])!;
    expect(jenAppka.mesice[0].polozky.map((p) => p.pivo)).toEqual(['Jantar', 'Desítka']);
  });

  it('obal podle druhu a objemu: stejné litry v jiném obalu sedí ve dni, ale ne v položkách', () => {
    const v = porovnejSAppkou([ex('2026-07-08', 'Desítka', 30, 1)], [ap('2026-07-08', 'Desítka', 1, 30), ap('2026-07-08', 'Desítka', 30, 0.5, 'bottle')])!;
    const m = v.mesice[0];
    expect(m.dnyRozdil).toEqual([{ den: '2026-07-08', excelL: 30, appkaL: 45 }]);
    const jinak = porovnejSAppkou([ex('2026-07-08', 'Desítka', 30, 1)], [ap('2026-07-08', 'Desítka', 1, 30)])!.mesice[0];
    expect([jinak.dnyRozdil, jinak.dnySedi]).toEqual([[], 1]);
    expect(jinak.polozky).toEqual([
      { pivo: 'Desítka', obal: 'lahev 1 l', excelKs: 0, appkaKs: 30 },
      { pivo: 'Desítka', obal: 'sud 30 l', excelKs: 1, appkaKs: 0 },
    ]);
    expect(m.polozky.map((p) => p.obal)).toEqual(['lahev 1 l', 'sud 30 l', 'lahev 30 l']);
  });

  it('součty po setinách: 0,33 + 0,66 l je 0,99 l, žádný falešný rozdíl', () => {
    const v = porovnejSAppkou([ex('2026-07-08', 'Osma', 0.33, 1), ex('2026-07-08', 'Osma', 0.33, 2), ex('2026-07-08', 'Ignác', 0.1, 1), ex('2026-07-08', 'Ignác', 0.1, 2)],
      [ap('2026-07-08', 'Osma', 0.33, 3), ap('2026-07-08', 'Ignác', 0.1, 3)])!;
    const m = v.mesice[0];
    expect([m.dnyRozdil, m.dnySedi, m.polozky, m.polozekSedi]).toEqual([[], 1, [], 2]);
    expect([m.excelL, m.appkaL]).toEqual([1.29, 1.29]);
  });

  it('rozdíl pod půl setiny litru se nepočítá, od setiny výš ano', () => {
    const tesne = porovnejSAppkou([ex('2026-07-08', 'Osma', 1, 1)], [ap('2026-07-08', 'Osma', 1.004, 1, 'bottle')])!.mesice[0];
    expect(tesne.dnyRozdil).toEqual([]);
    const setina = porovnejSAppkou([ex('2026-07-08', 'Osma', 1, 1)], [ap('2026-07-08', 'Osma', 1, 1.01)])!.mesice[0];
    expect(setina.dnyRozdil).toEqual([{ den: '2026-07-08', excelL: 1, appkaL: 1.01 }]);
    expect(setina.polozky).toEqual([{ pivo: 'Osma', obal: 'lahev 1 l', excelKs: 1, appkaKs: 1.01 }]);
  });

  it('součty s plovoucí čárkou se zaokrouhlí na setiny (0,1 + 0,2 není 0,30000000000000004)', () => {
    const mesic = porovnejSAppkou([ex('2026-07-08', 'Osma', 0.1, 1), ex('2026-07-08', 'Osma', 0.2, 1)], [ap('2026-07-08', 'Osma', 0.1, 1), ap('2026-07-08', 'Osma', 0.2, 1)])!.mesice[0];
    expect([mesic.excelL, mesic.appkaL]).toEqual([0.3, 0.3]);
    const m = porovnejSAppkou(
      [ex('2026-07-08', 'Osma', 0.1, 1), ex('2026-07-08', 'Osma', 0.2, 1), ex('2026-07-09', 'Osma', 1, 0.1), ex('2026-07-09', 'Osma', 1, 0.2), ex('2026-07-10', 'Desítka', 1, 1)],
      [ap('2026-07-08', 'Ignác', 1, 1), ap('2026-07-09', 'Osma', 1, 0.3), ap('2026-07-10', 'Osma', 0.1, 1), ap('2026-07-10', 'Osma', 0.2, 1)],
    )!.mesice[0];
    expect(m.dnyRozdil).toEqual([{ den: '2026-07-08', excelL: 0.3, appkaL: 1 }, { den: '2026-07-10', excelL: 1, appkaL: 0.3 }]);
    // Osma 1 l: v tabulce 0,1 + 0,2 kusu, v appce 0,3 kusu — sedí, mezi rozdíly není (Osma 0,1 a 0,2 l sedí za měsíc).
    expect(m.polozky.map((p) => `${p.pivo} · ${p.obal}`)).toEqual(['Desítka · lahev 1 l', 'Ignác · lahev 1 l']);
    expect(m.polozekSedi).toBe(3);
  });

  it('dny popořadě, i když den jen z appky je dřív; stejný rozdíl položek → podle piva', () => {
    const v = porovnejSAppkou(
      [ex('2026-07-20', 'Desítka', 1, 5), ex('2026-07-20', 'Ale', 30, 1)],
      [ap('2026-07-05', 'Desítka', 1, 2), ap('2026-07-20', 'Desítka', 1, 6)],
    )!;
    expect(v.mesice[0].dnyRozdil.map((d) => d.den)).toEqual(['2026-07-05', '2026-07-20']);
    // Desítka: 5 × 8 (rozdíl 3), Ale sud 30 l: 1 × 0 (rozdíl 1) — a se stejným rozdílem rozhodne pivo, ne obal.
    const stejne = porovnejSAppkou([ex('2026-07-20', 'Ale', 30, 1), ex('2026-07-20', 'Desítka', 1, 1)], [])!;
    expect(stejne.mesice[0].polozky.map((p) => p.pivo)).toEqual(['Ale', 'Desítka']);
    expect(v.mesice[0].polozky.map((p) => [p.pivo, p.excelKs, p.appkaKs])).toEqual([['Desítka', 5, 8], ['Ale', 1, 0]]);
  });

  it('přes přelom roku: prosinec → leden', () => {
    const v = porovnejSAppkou([ex('2026-12-30', 'Desítka', 1, 1), ex('2027-01-04', 'Desítka', 1, 1)], [])!;
    expect(v.mesice.map((m) => m.mesic)).toEqual(['2026-12', '2027-01']);
  });
});
