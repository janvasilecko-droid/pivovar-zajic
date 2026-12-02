// Trend řady (2. 12. 2026: „ať to ukazuje trend, jestli to roste nebo klesá").
import { describe, expect, it } from 'vitest';
import { MIN_OBDOBI_TRENDU, OKNO_TRENDU_MESICE, PRAH_TRENDU, SLOVA_MESICE, SLOVA_TYDNY, popisTrendu, radaProTrend, trendRady } from './trendRady';

describe('trendRady — směr a sklon', () => {
  it('rovnoměrný růst: sklon je přesně přírůstek za období', () => {
    const t = trendRady([10, 12, 14, 16, 18])!;
    expect(t.smer).toBe('roste');
    expect(t.obdobi).toBe(5);
    expect(t.zaObdobi).toBeCloseTo(2, 10);
    expect(t.prumer).toBeCloseTo(14, 10);
    // 2 hl × 4 kroky = 8 hl z průměru 14 → +57 %
    expect(t.procentCelkem).toBeCloseTo((8 / 14) * 100, 8);
    expect(t.primka.map((v) => Number(v!.toFixed(6)))).toEqual([10, 12, 14, 16, 18]);
  });

  it('rovnoměrný pokles', () => {
    const t = trendRady([30, 25, 20, 15])!;
    expect(t.smer).toBe('klesa');
    expect(t.zaObdobi).toBeCloseTo(-5, 10);
    expect(t.procentCelkem).toBeLessThan(0);
  });

  it('skákavé týdny ze snímku majitele: směr se pozná i tam, kde ho oko nevidí', () => {
    const t = trendRady([43, 24, 20, 44, 21, 37, 28, 41, 4, 37, 22])!;
    expect(t.obdobi).toBe(11);
    expect(t.smer).toBe('klesa');
    expect(t.zaObdobi).toBeLessThan(0);
    expect(t.zaObdobi).toBeGreaterThan(-2);
  });

  it('změna pod prahem se nebere ani jako růst, ani jako pokles', () => {
    const t = trendRady([20, 21, 19, 20, 21, 20])!;
    expect(Math.abs(t.procentCelkem)).toBeLessThan(PRAH_TRENDU);
    expect(t.smer).toBe('drzi');
  });

  it('změna pár procent (pod prahem 10 %) je pořád „drží se", ne růst', () => {
    // průměr 20,5, za dva kroky +1 → +4,9 %
    const t = trendRady([20, 20.5, 21])!;
    expect(t.procentCelkem).toBeGreaterThan(1);
    expect(t.procentCelkem).toBeLessThan(PRAH_TRENDU);
    expect(t.smer).toBe('drzi');
    expect(PRAH_TRENDU).toBe(10);
  });

  it('přesně na prahu už je to směr (práh je ostrá hranice)', () => {
    // průměr 100, sklon 5, dva kroky → přesně +10 %
    const t = trendRady([95, 100, 105])!;
    expect(t.procentCelkem).toBeCloseTo(10, 10);
    expect(t.smer).toBe('roste');
  });

  it('z míň než tří období se směr neurčuje — dvěma body projde přímka vždycky', () => {
    expect(MIN_OBDOBI_TRENDU).toBe(3);
    expect(trendRady([10, 30])).toBeNull();
    expect(trendRady([])).toBeNull();
    expect(trendRady([null, 10, null, 30, null])).toBeNull();
  });

  it('samé nuly nejsou trend', () => {
    expect(trendRady([0, 0, 0, 0])).toBeNull();
  });

  it('vyřazená období (null) se nepočítají, ale drží své místo na ose', () => {
    // první dva měsíce bez dat, poslední běží
    const t = trendRady([null, null, 10, 20, 30, null])!;
    expect(t.obdobi).toBe(3);
    expect(t.zaObdobi).toBeCloseTo(10, 10);
    expect(t.primka[0]).toBeNull();
    expect(t.primka[1]).toBeNull();
    expect(t.primka[5]).toBeNull();
    expect(t.primka.slice(2, 5).map((v) => Number(v!.toFixed(6)))).toEqual([10, 20, 30]);
  });

  it('díra uprostřed: přímka se kreslí i přes ni, sklon bere skutečný odstup', () => {
    const t = trendRady([10, null, 30, null, 50])!;
    expect(t.zaObdobi).toBeCloseTo(10, 10);
    expect(t.primka.map((v) => Number(v!.toFixed(6)))).toEqual([10, 20, 30, 40, 50]);
  });

  it('nula uprostřed je skutečná nula a počítá se', () => {
    const sNulou = trendRady([30, 0, 30])!;
    expect(sNulou.obdobi).toBe(3);
    expect(sNulou.prumer).toBeCloseTo(20, 10);
  });

  it('přímka nejde pod nulu (stočit méně než nic nejde)', () => {
    const t = trendRady([50, 10, 0, 0, 0])!;
    expect(t.primka.every((v) => v === null || v >= 0)).toBe(true);
    expect(t.primka[4]).toBe(0);
  });

  it('neplatná čísla se berou jako vyřazená', () => {
    expect(trendRady([10, Number.NaN, 20, undefined, 30])!.obdobi).toBe(3);
  });
});

describe('radaProTrend — co se do trendu nepočítá', () => {
  it('běžící období a období před prvním zápisem jsou null, nuly mezi nimi zůstávají', () => {
    expect(radaProTrend([0, 0, 12, 0, 18, 3], [false, false, true, true, true, true], 5))
      .toEqual([null, null, 12, 0, 18, null]);
  });

  it('bez běžícího období (index mimo rozsah) se nevyřadí nic navíc', () => {
    expect(radaProTrend([5, 6, 7], [true, true, true], -1)).toEqual([5, 6, 7]);
  });

  it('okno nechá jen poslední ukončená období — běžící a prázdná se do něj nepočítají', () => {
    const vsechny = [true, true, true, true, true, true, true];
    // posledních 3 ukončených: indexy 3, 4, 5 (6 běží)
    expect(radaProTrend([1, 2, 3, 4, 5, 6, 7], vsechny, 6, 3)).toEqual([null, null, null, 4, 5, 6, null]);
    // okno větší než data nic neubere
    expect(radaProTrend([1, 2, 3], [true, true, true], -1, 10)).toEqual([1, 2, 3]);
    // období bez dat uprostřed okno neukrajuje
    expect(radaProTrend([1, 2, 3, 4, 5], [true, true, false, true, true], -1, 3)).toEqual([null, 2, null, 4, 5]);
  });

  it('sezóna: přes celý rok „roste", posledních šest měsíců říká pravdu — klesá', () => {
    // leden–listopad ukončené, prosinec běží; vrchol v létě
    const rok = [20, 28, 58, 132, 170, 226, 238, 175, 163, 140, 71, 6];
    const maData = rok.map(() => true);
    expect(trendRady(radaProTrend(rok, maData, 11))!.smer).toBe('roste');
    const posledni = trendRady(radaProTrend(rok, maData, 11, OKNO_TRENDU_MESICE))!;
    expect(OKNO_TRENDU_MESICE).toBe(6);
    expect(posledni.obdobi).toBe(6);
    expect(posledni.smer).toBe('klesa');
    expect(posledni.primka.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(posledni.primka[11]).toBeNull();
  });
});

describe('popisTrendu — věta pro člověka', () => {
  it('růst po týdnech', () => {
    const t = trendRady([10, 12, 14, 16, 18, 20])!;
    expect(popisTrendu(t, SLOVA_TYDNY)).toEqual({
      slovo: 'Roste',
      veta: 'za posledních 6 ukončených týdnů přibývá v průměru 2 hl týdně (průměr je 15 hl týdně).',
    });
  });

  it('pokles po měsících, malý počet období se skloňuje jinak', () => {
    const t = trendRady([120, 100, 80])!;
    expect(popisTrendu(t, SLOVA_MESICE)).toEqual({
      slovo: 'Klesá',
      veta: 'za poslední 3 ukončené měsíce ubývá v průměru 20 hl měsíčně (průměr je 100 hl měsíčně).',
    });
  });

  it('drží se: řekne kolem kolika', () => {
    const t = trendRady([20, 21, 19, 20, 21, 20])!;
    expect(popisTrendu(t, SLOVA_TYDNY)).toEqual({
      slovo: 'Drží se',
      veta: 'za posledních 6 ukončených týdnů zhruba stejně, kolem 20,2 hl týdně.',
    });
  });

  it('málo dat: řekne, kolik je potřeba, a nic nehádá', () => {
    expect(popisTrendu(null, SLOVA_MESICE)).toEqual({
      slovo: 'Trend zatím nejde určit',
      veta: 'Je potřeba aspoň 3 ukončené měsíce se zápisem.',
    });
  });

  it('desetiny u malých čísel, celá čísla u velkých', () => {
    expect(popisTrendu(trendRady([1, 1.5, 2, 2.5])!, SLOVA_TYDNY).veta).toContain('přibývá v průměru 0,5 hl týdně');
    expect(popisTrendu(trendRady([1000, 1250, 1500])!, SLOVA_MESICE).veta).toContain('přibývá v průměru 250 hl měsíčně');
  });
});
