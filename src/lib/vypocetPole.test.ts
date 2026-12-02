// Počítání v poli inventury (2. 12. 2026: „u 12 sv 1 l 58 a na druhým místě 17x12 plus 2").
import { describe, expect, it } from 'vitest';
import { cisloDoPole, cisloKUkazani, jeVypocet, pridejZnamenko, sjednotZapis, spocitejPole } from './vypocetPole';

const hodnota = (t: string) => {
  const r = spocitejPole(t);
  return 'hodnota' in r ? r.hodnota : r.stav;
};

describe('spocitejPole', () => {
  it('příklad majitele: 58 na jednom místě + 17×12+2 na druhém = 264', () => {
    expect(spocitejPole('58+17x12+2')).toEqual({ stav: 'vypocet', hodnota: 264 });
    expect(spocitejPole('58+17×12+2')).toEqual({ stav: 'vypocet', hodnota: 264 });
    expect(spocitejPole('58 + 17 * 12 + 2')).toEqual({ stav: 'vypocet', hodnota: 264 });
  });

  it('násobení a dělení jdou dřív než sčítání a odčítání', () => {
    expect(hodnota('2+3×4')).toBe(14);
    expect(hodnota('20-12/4')).toBe(17);
    expect(hodnota('10-2-3')).toBe(5);
    expect(hodnota('100/5/2')).toBe(10);
  });

  it('12x7, 100/3 (zaokrouhleno na setiny), dělení dvojtečkou a ÷', () => {
    expect(hodnota('12x7')).toBe(84);
    expect(hodnota('12X7')).toBe(84);
    expect(hodnota('100/3')).toBe(33.33);
    expect(hodnota('100:4')).toBe(25);
    expect(hodnota('9÷2')).toBe(4.5);
  });

  it('desetinná čárka i tečka, závorky, mínus', () => {
    expect(hodnota('1,5+2.5')).toBe(4);
    expect(hodnota('(17+3)×12')).toBe(240);
    expect(hodnota('10−3')).toBe(7);
    expect(hodnota('-2+5')).toBe(3);
    expect(hodnota('3×-2')).toBe(-6);
  });

  it('obyčejné číslo zůstane číslem (chová se jako dřív)', () => {
    expect(spocitejPole('58')).toEqual({ stav: 'cislo', hodnota: 58 });
    expect(spocitejPole('0')).toEqual({ stav: 'cislo', hodnota: 0 });
    expect(spocitejPole('2,5')).toEqual({ stav: 'cislo', hodnota: 2.5 });
    expect(spocitejPole('-3')).toEqual({ stav: 'cislo', hodnota: -3 });
    expect(spocitejPole('')).toEqual({ stav: 'prazdne' });
    expect(spocitejPole('   ')).toEqual({ stav: 'prazdne' });
  });

  it('rozepsaný výpočet není chyba: počítá se, co je celé', () => {
    expect(spocitejPole('58+')).toEqual({ stav: 'nedopsane', hodnota: 58 });
    expect(spocitejPole('58+17×')).toEqual({ stav: 'nedopsane', hodnota: 75 });
    expect(spocitejPole('(17+3')).toEqual({ stav: 'nedopsane', hodnota: 20 });
    expect(spocitejPole('58+(')).toEqual({ stav: 'nedopsane', hodnota: 58 });
  });

  it('co spočítat nejde, je chyba s důvodem — nikdy tiché číslo', () => {
    expect(spocitejPole('5//3').stav).toBe('chyba');
    expect(spocitejPole('5/0')).toEqual({ stav: 'chyba', duvod: 'Nulou dělit nejde.' });
    expect(spocitejPole('12ks').stav).toBe('chyba');
    expect(spocitejPole('1.2.3').stav).toBe('chyba');
    expect(spocitejPole('2)+3').stav).toBe('chyba');
    // Zavírací závorka dřív než otevírací se pozná, i když výpočet končí znaménkem.
    expect(spocitejPole(')(2+')).toEqual({ stav: 'chyba', duvod: 'Závorky nesedí.' });
    expect(spocitejPole('alert(1)').stav).toBe('chyba');
  });

  it('nic se nevyhodnocuje jako kód', () => {
    expect(spocitejPole('constructor').stav).toBe('chyba');
    expect(spocitejPole('1e3').stav).toBe('chyba');
    // „x" je krát, ne šestnáctková soustava: 0×10 = 0.
    expect(spocitejPole('0x10')).toEqual({ stav: 'vypocet', hodnota: 0 });
  });
});

describe('pomůcky', () => {
  it('sjednotZapis a jeVypocet', () => {
    expect(sjednotZapis(' 1,5 × 2 ÷ 3 − 1 ')).toBe('1.5*2/3-1');
    expect(jeVypocet('58')).toBe(false);
    expect(jeVypocet('-58')).toBe(false);
    expect(jeVypocet('58+1')).toBe(true);
    expect(jeVypocet('5-1')).toBe(true);
  });

  it('cisloDoPole / cisloKUkazani', () => {
    expect(cisloDoPole(264)).toBe('264');
    expect(cisloDoPole(100 / 3)).toBe('33.33');
    expect(cisloDoPole(-0.001)).toBe('0');
    expect(cisloKUkazani(33.333)).toBe('33,33');
  });

  it('znaménko z tlačítka jde na konec; poslední znaménko se vymění; do prázdného jen mínus', () => {
    expect(pridejZnamenko('58', '+')).toBe('58+');
    expect(pridejZnamenko('58+', '×')).toBe('58×');
    expect(pridejZnamenko('58+17', '×')).toBe('58+17×');
    expect(pridejZnamenko('', '+')).toBe('');
    expect(pridejZnamenko('', '−')).toBe('−');
    expect(pridejZnamenko('58*', '÷')).toBe('58÷');
  });
});
