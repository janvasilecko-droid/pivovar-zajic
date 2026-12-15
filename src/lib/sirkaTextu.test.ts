// Odhad šířky textu v grafu. Kotvy „měřeno“ jsou šířky celých řetězců při písmu 100 px, řezu 800 Plus Jakarta Sans, které naměřil
// prohlížeč (canvas measureText, 14. 12. 2026) — tabulka v sirkaTextu.ts je má trefit na zlomky procenta. Jména jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { sirkaTextu, zalomJmeno, zkratText } from './sirkaTextu';

const MERENO: Array<[string, number]> = [
  ['Restaurace a penzion', 1038.5],
  ['Restaurace a penzion U Zlatého Lva', 1696.3],
  ['HOSPODA NA VÝHLEDECH', 1314.3],
  ['Lokálka Říčany', 726.6],
  ['WWWWWWWWWW', 1032],
  ['iiiiiiiiii', 260],
  ['Žluťoučký kůň úpěl ďábelské ódy', 1629.5],
  ['Penzion a restaurace Říčany Růžový palouček', 2207.7],
];

describe('sirkaTextu', () => {
  it.each(MERENO)('odhad „%s“ se od měření v prohlížeči liší nejvýš o 2 %%', (text, namereno) => {
    const odhad = sirkaTextu(text, 100);
    expect(Math.abs(odhad - namereno) / namereno).toBeLessThan(0.02);
  });

  it('škáluje s velikostí písma a prázdný text je nulový', () => {
    expect(sirkaTextu('', 11)).toBe(0);
    expect(sirkaTextu('Maneo', 11)).toBeCloseTo(sirkaTextu('Maneo', 22) / 2, 6);
  });

  it('znaky nejsou stejně široké: velká písmena a „W“ jsou víc než malá a „i“', () => {
    expect(sirkaTextu('ABCDEFGHIJ', 11)).toBeGreaterThan(sirkaTextu('abcdefghij', 11) * 1.1);
    expect(sirkaTextu('WWWW', 11)).toBeGreaterThan(sirkaTextu('iiii', 11) * 3);
  });

  it('pevná mezera (v popiscích „47 %“) je stejně široká jako obyčejná, ne jako neznámý znak', () => {
    const pevna = String.fromCharCode(160);
    expect(sirkaTextu(`47${pevna}%`, 10)).toBeCloseTo(sirkaTextu('47 %', 10), 6);
    expect(sirkaTextu(pevna, 10)).toBeLessThan(3);
  });

  it('znak, který tabulka nezná, se počítá jako široký — spíš se zkrátí, než aby přetekl', () => {
    expect(sirkaTextu('Ж', 10)).toBeGreaterThanOrEqual(8.5);
    expect(sirkaTextu('😀', 10)).toBeGreaterThanOrEqual(8.5);
  });
});

describe('zkratText', () => {
  it('co se vejde, vrátí beze změny', () => {
    expect(zkratText('Maneo', 100, 11)).toBe('Maneo');
  });

  it('co se nevejde, zkrátí na „…“ a výsledek se vejde', () => {
    const max = 80;
    const vysledek = zkratText('Restaurace a penzion U Zlatého Lva', max, 11);
    expect(vysledek.endsWith('…')).toBe(true);
    expect(sirkaTextu(vysledek, 11)).toBeLessThanOrEqual(max);
    expect(vysledek.length).toBeGreaterThan(5); // nezkrátí zbytečně moc
  });

  it('před „…“ nenechá mezeru', () => {
    expect(zkratText('aaaa bbbb cccc dddd', sirkaTextu('aaaa bbbb', 11) + 1, 11)).not.toMatch(/ …$/);
  });

  it('velká písmena se zkrátí dřív než malá stejné délky', () => {
    const max = 90;
    const male = zkratText('abcdefghijklmnopqrstuvwxyz', max, 11);
    const velke = zkratText('ABCDEFGHIJKLMNOPQRSTUVWXYZ', max, 11);
    expect(velke.length).toBeLessThan(male.length);
    expect(sirkaTextu(velke, 11)).toBeLessThanOrEqual(max);
    expect(sirkaTextu(male, 11)).toBeLessThanOrEqual(max);
  });

  it('když se nevejde ani „…“, zbyde jen „…“', () => {
    expect(zkratText('Maneo', 3, 11)).toBe('…');
  });
});

describe('zalomJmeno', () => {
  const MAX = 108;
  const PX = 11;

  it('krátké jméno zůstane na jednom řádku beze změny', () => {
    expect(zalomJmeno('Lokálka Říčany', MAX, PX)).toEqual(['Lokálka Říčany']);
  });

  it('dlouhé jméno se zalomí na mezeře na dva řádky, každý se vejde, nic se neztratí', () => {
    const radky = zalomJmeno('Hospoda U Černého vola Říčany', MAX, PX);
    expect(radky).toEqual(['Hospoda U Černého', 'vola Říčany']);
    expect(radky.join(' ')).toBe('Hospoda U Černého vola Říčany');
    for (const r of radky) expect(sirkaTextu(r, PX)).toBeLessThanOrEqual(MAX);
  });

  it('zalamuje na slovech, ne uprostřed slova: „Restaurace a penzion…“ nekončí uříznutým slovem', () => {
    const radky = zalomJmeno('Restaurace a penzion U Zlatého Lva', MAX, PX);
    expect(radky.length).toBe(2);
    expect(radky[0]).toBe('Restaurace a');
    expect(radky[1].startsWith('penzion U')).toBe(true);
    for (const r of radky) expect(sirkaTextu(r, PX)).toBeLessThanOrEqual(MAX);
  });

  it('co se nevejde ani do dvou řádků, je na konci druhého zkrácené „…“', () => {
    const radky = zalomJmeno('Penzion a restaurace Říčany Růžový palouček u rybníka', MAX, PX);
    expect(radky.length).toBe(2);
    expect(radky[1].endsWith('…')).toBe(true);
    for (const r of radky) expect(sirkaTextu(r, PX)).toBeLessThanOrEqual(MAX);
    expect(radky[0].startsWith('Penzion a')).toBe(true);
  });

  it('jedno dlouhé slovo bez mezer se zkrátí na jednom řádku', () => {
    const radky = zalomJmeno('WWWWWWWWWWWWWWWWWWWWWWWW', MAX, PX);
    expect(radky.length).toBe(1);
    expect(radky[0].endsWith('…')).toBe(true);
    expect(sirkaTextu(radky[0], PX)).toBeLessThanOrEqual(MAX);
  });

  it('dlouhé slovo na začátku se zkrátí a zbytek jména jde na druhý řádek', () => {
    const radky = zalomJmeno('Hospodářsko-restauračnínemožnýnázevpodniku u Fojtů', MAX, PX);
    expect(radky.length).toBe(2);
    expect(radky[0].endsWith('…')).toBe(true);
    expect(radky[1]).toBe('u Fojtů');
    for (const r of radky) expect(sirkaTextu(r, PX)).toBeLessThanOrEqual(MAX);
  });

  it('velká písmena (nejširší jména) se vejdou taky — žádný řádek nepřeteče', () => {
    for (const jmeno of ['HOSPODA NA VÝHLEDECH SPOLEK PŘÁTEL PIVA', 'WWWWW MMMMM OOOOO QQQQQ WWWWW', 'ŘEZNICTVÍ A UZENÁŘSTVÍ ŠŤASTNÝ ČTVRTEK']) {
      const radky = zalomJmeno(jmeno, MAX, PX);
      expect(radky.length).toBeLessThanOrEqual(2);
      for (const r of radky) expect(sirkaTextu(r, PX)).toBeLessThanOrEqual(MAX);
    }
  });

  it('víc mezer a okraje se sjednotí; nejvýš tolik řádků, kolik se povolilo', () => {
    expect(zalomJmeno('  Lokálka   Říčany ', MAX, PX)).toEqual(['Lokálka Říčany']);
    expect(zalomJmeno('Restaurace a penzion U Zlatého Lva', MAX, PX, 1).length).toBe(1);
    expect(zalomJmeno('Restaurace a penzion U Zlatého Lva Říčany a okolí', MAX, PX, 3).length).toBeLessThanOrEqual(3);
  });
});
