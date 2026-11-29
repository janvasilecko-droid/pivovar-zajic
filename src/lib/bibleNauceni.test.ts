// Naučit AI sládka (R40): název z textu, volby „jak moc to platí“ podle role a vstup k uložení.
import { describe, expect, it } from 'vitest';
import {
  JISTOTY, jdeNaucit, jistotyProRoli, NAUCENI_MAX_NAZEV, NAUCENI_MAX_TEXT, nazevOpravy, nazevZTextu, otazkaNaZkousku, vstupNauceni, vychoziJistota,
  ZDROJ_NAUCENI, ZDROJ_OPRAVY,
} from './bibleNauceni';

describe('název z textu', () => {
  it('první věta bez tečky; další věty a řádky se do názvu nedostanou', () => {
    expect(nazevZTextu('Dvanáctku kvasíme sedm dní při 9 °C. Potom jde do ležáku.')).toBe('Dvanáctku kvasíme sedm dní při 9 °C');
    expect(nazevZTextu('\n  Podlahy myjeme pěnou  \nV pátek celý sklep.')).toBe('Podlahy myjeme pěnou');
    expect(nazevZTextu('Pozor na tank 7! Má vadný teploměr.')).toBe('Pozor na tank 7!');
    expect(nazevZTextu('Proč padá pěna? Špatný oplach.')).toBe('Proč padá pěna?');
  });

  it('tečka za číslicí větu nedělí (datum, pořadí) a příliš krátký začátek se nebere jako celá věta', () => {
    expect(nazevZTextu('Od 12. 11. sanitujeme tank 7. dvakrát týdně.')).toBe('Od 12. 11. sanitujeme tank 7. dvakrát týdně');
    expect(nazevZTextu('Ano. U nás se to dělá jinak.')).toBe('Ano. U nás se to dělá jinak');
    expect(nazevZTextu('Ano. U nás se to dělá jinak. A ještě něco dalšího.')).toBe('Ano. U nás se to dělá jinak');
    expect(nazevZTextu('Sanitujeme tank číslo 7. v pátek. Potom oplach.')).toBe('Sanitujeme tank číslo 7. v pátek');
    // Hranice je 12 znaků i s tečkou: „Dvanáct zde.“ (12) je věta, „Jedenáct z.“ (11) ještě ne.
    expect(nazevZTextu('Dvanáct zde. Dál už ne.')).toBe('Dvanáct zde');
    expect(nazevZTextu('Jedenáct z. Dál už ne.')).toBe('Jedenáct z. Dál už ne');
  });

  it('dlouhý text se zkrátí na celá slova s výpustkou; prázdný dá prázdný název', () => {
    const dlouhy = nazevZTextu('Při stáčení do sudů vždy nejdřív propláchneme hadice horkou vodou a potom ještě kyselinou peroctovou podle návodu výrobce');
    expect(dlouhy.length).toBeLessThanOrEqual(80);
    expect(dlouhy.endsWith('…')).toBe(true);
    expect(dlouhy).toBe('Při stáčení do sudů vždy nejdřív propláchneme hadice horkou vodou a potom ještě…');
    expect(nazevZTextu(`${'a'.repeat(120)}`)).toBe(`${'a'.repeat(79)}…`);
    // Mezera hned na začátku nestačí — po ní by z názvu nezbylo nic; řeže se natvrdo.
    expect(nazevZTextu(`ab ${'c'.repeat(120)}`)).toBe(`ab ${'c'.repeat(76)}…`);
    // Řez přesně v polovině se ještě vrátí k mezeře.
    expect(nazevZTextu(`${'d'.repeat(40)} ${'e'.repeat(60)}`)).toBe(`${'d'.repeat(40)}…`);
    expect(nazevZTextu(`${'d'.repeat(39)} ${'e'.repeat(60)}`)).toBe(`${'d'.repeat(39)} ${'e'.repeat(39)}…`);
    expect(nazevZTextu('   \n ')).toBe('');
    expect(nazevZTextu('Krátce')).toBe('Krátce');
    expect(nazevZTextu(`${'slovo '.repeat(13)}konec`.trim()).length).toBeLessThanOrEqual(80);
  });
});

describe('jak moc to platí', () => {
  it('správce má tři volby a výchozí „Takhle to děláme u nás“; přispěvatel dvě a výchozí zkušenost', () => {
    expect(jistotyProRoli('spravuje').map((j) => j.id)).toEqual(['pravidlo', 'zkusenost', 'neovereno']);
    expect(jistotyProRoli('prispiva').map((j) => j.id)).toEqual(['zkusenost', 'neovereno']);
    expect(jistotyProRoli('cte').map((j) => j.id)).toEqual(['zkusenost', 'neovereno']);
    expect(jistotyProRoli(null).map((j) => j.id)).toEqual(['zkusenost', 'neovereno']);
    expect(vychoziJistota('spravuje')).toBe('pravidlo');
    expect(vychoziJistota('prispiva')).toBe('zkusenost');
    expect(vychoziJistota(null)).toBe('zkusenost');
  });

  it('volby se překládají na úroveň důvěryhodnosti 3 / 4 / 5 a jen úroveň 3 je vyhrazená správci', () => {
    expect(JISTOTY.map((j) => [j.id, j.uroven, j.typ, j.jenSpravce])).toEqual([
      ['pravidlo', 3, 'postup', true], ['zkusenost', 4, 'provozni_zkusenost', false], ['neovereno', 5, 'provozni_zkusenost', false],
    ]);
  });
});

describe('vstup k uložení', () => {
  it('název se složí z textu, když ho člověk nevyplní; vyplněný má přednost', () => {
    expect(vstupNauceni({ text: '  Podlahy myjeme pěnou. V pátek celý sklep. ', nazev: '', jistota: 'pravidlo' }, 'spravuje')).toEqual({
      typ: 'postup', nazev: 'Podlahy myjeme pěnou', text: 'Podlahy myjeme pěnou. V pátek celý sklep.', oblasti: [], uroven: 3, zdroj: '',
    });
    expect(vstupNauceni({ text: 'Podlahy myjeme pěnou.', nazev: '  Mytí   podlah ', jistota: 'neovereno', zdroj: ZDROJ_NAUCENI }, 'spravuje')).toEqual({
      typ: 'provozni_zkusenost', nazev: 'Mytí podlah', text: 'Podlahy myjeme pěnou.', oblasti: [], uroven: 5, zdroj: 'naučeno v AI sládkovi',
    });
  });

  it('přispěvatel pravidlo pivovaru uložit nesmí — uloží se jako jeho zkušenost (úroveň 4)', () => {
    expect(vstupNauceni({ text: 'Tank 7 má vadný teploměr.', nazev: '', jistota: 'pravidlo' }, 'prispiva')).toMatchObject({ typ: 'provozni_zkusenost', uroven: 4 });
    expect(vstupNauceni({ text: 'Tank 7 má vadný teploměr.', nazev: '', jistota: 'neovereno' }, 'prispiva')).toMatchObject({ uroven: 5 });
    expect(vstupNauceni({ text: 'x', nazev: '', jistota: 'nesmysl' as never }, 'spravuje')).toMatchObject({ uroven: 4 });
  });

  it('délky se drží limitů databáze (text 8000, název 200, zdroj 500)', () => {
    const v = vstupNauceni({ text: 'a'.repeat(9000), nazev: 'b'.repeat(300), jistota: 'zkusenost', zdroj: 'c'.repeat(600) }, 'spravuje');
    expect(v.text).toHaveLength(NAUCENI_MAX_TEXT);
    expect(v.nazev).toHaveLength(NAUCENI_MAX_NAZEV);
    expect(v.zdroj).toHaveLength(500);
  });

  it('uložit jde jen neprázdný text (název si appka složí sama)', () => {
    expect(jdeNaucit({ text: 'Podlahy myjeme pěnou.', nazev: '' })).toBe(true);
    expect(jdeNaucit({ text: '   ', nazev: 'Název' })).toBe(false);
    expect(jdeNaucit({ text: '', nazev: '' })).toBe(false);
  });
});

describe('zkouška a oprava', () => {
  it('otázka na zkoušku se ptá přímo na naučenou věc', () => {
    expect(otazkaNaZkousku('Podlahy myjeme pěnou')).toBe('Co jsme tě naučili o tomhle: Podlahy myjeme pěnou?');
    expect(otazkaNaZkousku('  Proč padá pěna?  ')).toBe('Co jsme tě naučili o tomhle: Proč padá pěna?');
    expect(otazkaNaZkousku('')).toBe('Co všechno jsme tě o našem pivovaru naučili?');
  });

  it('oprava se jmenuje podle otázky, na kterou byla odpověď špatně (ať se příště najde)', () => {
    expect(nazevOpravy('  Čím myjeme   podlahy ve sklepě?  ')).toBe('Čím myjeme podlahy ve sklepě?');
    expect(nazevOpravy('Jak dlouho kvasíme dvanáctku.')).toBe('Jak dlouho kvasíme dvanáctku');
    expect(nazevOpravy(null)).toBe('');
    const dlouha = nazevOpravy(`${'slovo '.repeat(60)}?`);
    expect(dlouha.length).toBeLessThanOrEqual(NAUCENI_MAX_NAZEV);
    expect(dlouha.endsWith('…')).toBe(true);
    expect(ZDROJ_OPRAVY).toBe('oprava odpovědi AI sládka');
  });
});
