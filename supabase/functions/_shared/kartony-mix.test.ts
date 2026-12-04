// Kartony s mixem piv (majitel 4. 12. 2026: „55 kartonů po 4 ks, to znamená každý pivo 55×1 0.33").
// Zprávy jsou VYMYŠLENÉ, stejného tvaru jako ta skutečná.
import { describe, expect, it } from 'vitest';
import { kartonyZTextu, otazkaOKartonech, poKolikaZTextu, rozpocitejKartony, type PolozkaCteni } from './kartony-mix';

const ZPRAVA = 'Pro firmu Novák prosím 20 kartonů na 4x0,33l\nDo kartonu mix druhů po jednom:\n12sv\n12tm\nOsma\nJantar\nFakturovat včetně kartonu\nVyzvedne pan Dvořák v příštím týdnu';
const pol = (raw_line: string, beer_name: string | null, quantity: number | null = null, package_label: string | null = 'Lahve 0.33l', degree: string | null = null): PolozkaCteni =>
  ({ raw_line, beer_name, quantity, package_label, degree });
/** Tak to AI vrátila 3. 12. 2026: zvlášť „N × 0,33 l" bez piva a piva bez počtu. */
const odAi = () => [
  pol('Pro firmu Novák prosím 20 kartonů na 4x0,33l', null, 20),
  pol('12sv', '12° Světlá', null, 'Lahve 0.33l', '12°'),
  pol('12tm', '12° Tmavá', null, 'Lahve 0.33l', '12°'),
  pol('Osma', 'Osma', null, 'Lahve 0.33l', '8°'),
  pol('Jantar', 'Jantar', null, null),
];

describe('kartonyZTextu', () => {
  it('počet kartonů, lahví v kartonu a objem', () => {
    expect(kartonyZTextu(ZPRAVA)).toEqual({ kartonu: 20, kusuVKartonu: 4, objemL: 0.33 });
    expect(kartonyZTextu('prosím 10 krabic po 6 x 0,5 l mix')).toEqual({ kartonu: 10, kusuVKartonu: 6, objemL: 0.5 });
    expect(kartonyZTextu('3 KARTONY 12ks 0.33L')).toEqual({ kartonu: 3, kusuVKartonu: 12, objemL: 0.33 });
  });

  it('bez objemu, dvakrát nebo nesmyslně nic', () => {
    expect(kartonyZTextu('55 kartonků lahví sklo po 4 kusech')).toBeNull();
    expect(kartonyZTextu('5 kartonů na 4x0,33l a 2 kartony na 6x0,5l')).toBeNull();
    expect(kartonyZTextu('5 kartonů na 30x0,33l')).toBeNull();
    expect(kartonyZTextu('5 kartonů na 4x5l')).toBeNull();
    expect(kartonyZTextu('Fakturovat včetně kartonu')).toBeNull();
    expect(kartonyZTextu('')).toBeNull();
  });
});

describe('poKolikaZTextu', () => {
  it('„mix … po jednom / po dvou / po třech"', () => {
    expect(poKolikaZTextu(ZPRAVA)).toBe(1);
    expect(poKolikaZTextu('míchané, od každého po dvou')).toBe(2);
    expect(poKolikaZTextu('mix druhů po 3')).toBe(3);
    expect(poKolikaZTextu('mix po 1 od každého')).toBe(1);
  });

  it('bez slova o mixu, nebo „po N kusech" (velikost kartonu) nic', () => {
    expect(poKolikaZTextu('20 kartonů po jednom')).toBeNull();
    expect(poKolikaZTextu('mix kartonů po 4 kusech')).toBeNull();
    expect(poKolikaZTextu('mix po 2 ks')).toBeNull();
    expect(poKolikaZTextu('mix druhů')).toBeNull();
  });
});

describe('rozpocitejKartony', () => {
  it('každé pivo kartony × 1 kus, řádek „20 kartonů" bez piva zmizí, chybějící obal = lahev z kartonu', () => {
    const v = rozpocitejKartony(odAi(), ZPRAVA)!;
    expect(v.kusu).toBe(20);
    expect(v.items.map((p) => [p.beer_name, p.quantity, p.package_label])).toEqual([
      ['12° Světlá', 20, 'Lahve 0.33l'],
      ['12° Tmavá', 20, 'Lahve 0.33l'],
      ['Osma', 20, 'Lahve 0.33l'],
      ['Jantar', 20, 'Lahve 0.33l'],
    ]);
    expect(v.items[0].raw_line).toBe('12sv');
  });

  it('„po jednom" vzaté jako 1 kus, nebo AI sečetla všechny lahve do řádku bez piva — výsledek stejný', () => {
    const jednicky = odAi().map((p) => (p.beer_name ? { ...p, quantity: 1 } : { ...p, quantity: 80 }));
    expect(rozpocitejKartony(jednicky, ZPRAVA)!.items.map((p) => [p.beer_name, p.quantity])).toEqual([
      ['12° Světlá', 20], ['12° Tmavá', 20], ['Osma', 20], ['Jantar', 20],
    ]);
  });

  it('po dvou: 2 piva × 2 v kartonu po 4 → každé pivo 2× počet kartonů', () => {
    const text = '10 kartonů na 4x0,5l, míchané od každého po dvou: 12sv a Jantar';
    const v = rozpocitejKartony([pol('12sv', '12° Světlá', null, null), pol('Jantar', 'Jantar', null, null)], text)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity, p.package_label])).toEqual([['12° Světlá', 20, 'Lahve 0.5l'], ['Jantar', 20, 'Lahve 0.5l']]);
  });

  it('po dvou: jedno pivo už spočítané, druhé bez počtu → dopočte se jen druhé', () => {
    const text = '10 kartonů na 4x0,5l, míchané od každého po dvou: 12sv a Jantar';
    const v = rozpocitejKartony([pol('12sv', '12° Světlá', 20, null), pol('Jantar', 'Jantar', null, null)], text)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity])).toEqual([['12° Světlá', 20], ['Jantar', 20]]);
  });

  it('jiné položky ve zprávě (sud) zůstávají beze změny', () => {
    const sud = pol('a k tomu 2x50 12sv', '12° Světlá', 2, 'KEG 50l');
    const v = rozpocitejKartony([...odAi(), sud], `${ZPRAVA}\na k tomu 2x50 12sv`)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity, p.package_label])).toEqual([
      ['12° Světlá', 20, 'Lahve 0.33l'], ['12° Tmavá', 20, 'Lahve 0.33l'], ['Osma', 20, 'Lahve 0.33l'], ['Jantar', 20, 'Lahve 0.33l'],
      ['12° Světlá', 2, 'KEG 50l'],
    ]);
  });

  it('nesedí počet piv s kusy v kartonu, chybí „po jednom" nebo objem → nic se nemění (otázka AI zůstane)', () => {
    expect(rozpocitejKartony(odAi().slice(0, 4), ZPRAVA)).toBeNull(); // jen 3 piva na 4 lahve
    expect(rozpocitejKartony(odAi(), ZPRAVA.replace('Do kartonu mix druhů po jednom:\n', ''))).toBeNull(); // 4 piva bez mixu
    expect(rozpocitejKartony(odAi(), ZPRAVA.replace('na 4x0,33l', 'po 4 kusech'))).toBeNull();
    expect(rozpocitejKartony(odAi(), 'Novák 2x50 12sv')).toBeNull();
  });

  it('pivo s jiným obalem nebo jiným počtem do mixu nepatří', () => {
    const jinyObal = odAi().map((p) => (p.beer_name === 'Jantar' ? { ...p, package_label: 'Lahve 0.5l' } : p));
    expect(rozpocitejKartony(jinyObal, ZPRAVA)).toBeNull(); // zbudou 3 piva na 4 lahve
    const jinyPocet = odAi().map((p) => (p.beer_name === 'Jantar' ? { ...p, quantity: 7 } : p));
    expect(rozpocitejKartony(jinyPocet, ZPRAVA)).toBeNull();
    const sud = odAi().map((p) => (p.beer_name === 'Jantar' ? { ...p, package_label: 'KEG 30l' } : p));
    expect(rozpocitejKartony(sud, ZPRAVA)).toBeNull();
    const sudBezObjemu = odAi().map((p) => (p.beer_name === 'Jantar' ? { ...p, package_label: 'sud' } : p));
    expect(rozpocitejKartony(sudBezObjemu, ZPRAVA)).toBeNull();
  });

  it('jiný řádek bez piva (nepřečtený, jiný počet) zůstane — zmizí jen řádek s počtem kartonů', () => {
    const neprecteny = pol('3x ??? 0,33', null, 3);
    const v = rozpocitejKartony([...odAi(), neprecteny], ZPRAVA)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity])).toEqual([
      ['12° Světlá', 20], ['12° Tmavá', 20], ['Osma', 20], ['Jantar', 20], [null, 3],
    ]);
  });

  it('pivo jen se stupněm (bez názvu) je taky pivo mixu', () => {
    const v = rozpocitejKartony(odAi().map((p) => (p.beer_name === 'Osma' ? { ...p, beer_name: null } : p)), ZPRAVA)!;
    expect(v.items.map((p) => [p.degree, p.quantity])).toEqual([['12°', 20], ['12°', 20], ['8°', 20], [null, 20]]);
  });

  it('AI už to spočítala sama: uklidí se jen řádek kartonů bez piva; bez něj se nemění nic', () => {
    const spocteno = odAi().map((p) => (p.beer_name ? { ...p, quantity: 20 } : p));
    expect(rozpocitejKartony(spocteno, ZPRAVA)!.items).toHaveLength(4);
    expect(rozpocitejKartony(spocteno.slice(1), ZPRAVA)).toBeNull();
  });
});

describe('rozpocitejKartony — kartony po 2 a 3 lahvích (majitel: „to tam máš vždy napsaný")', () => {
  it('3 lahve, mix po jednom: každé ze tří piv kartony × 1', () => {
    const text = 'Prosím 30 kartonů na 3x0,33l, mix po jednom: 12sv, 12tm, Osma';
    const v = rozpocitejKartony([pol('12sv', '12° Světlá'), pol('12tm', '12° Tmavá'), pol('Osma', 'Osma')], text)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity])).toEqual([['12° Světlá', 30], ['12° Tmavá', 30], ['Osma', 30]]);
  });

  it('2 lahve 0,5 l, mix po jednom: každé ze dvou piv kartony × 1, obal 0,5 l', () => {
    const text = '20 kartonů na 2x0,5l, do kartonu po jednom od každého druhu: 12sv, Jantar';
    const v = rozpocitejKartony([pol('12sv', '12° Světlá', null, null), pol('Jantar', 'Jantar', null, null)], text)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity, p.package_label])).toEqual([['12° Světlá', 20, 'Lahve 0.5l'], ['Jantar', 20, 'Lahve 0.5l']]);
  });

  it('„mix" bez „po jednom": piv je tolik, kolik lahví má karton → od každého jedna; jinak nic', () => {
    const text = '15 kartonů na 3x0,33l, mix: 12sv, 12tm, Osma';
    const tri = [pol('12sv', '12° Světlá'), pol('12tm', '12° Tmavá'), pol('Osma', 'Osma')];
    expect(rozpocitejKartony(tri, text)!.items.map((p) => p.quantity)).toEqual([15, 15, 15]);
    expect(rozpocitejKartony(tri.slice(0, 2), text)).toBeNull(); // 2 piva na 3 lahve — nejde rozdělit
    expect(rozpocitejKartony([...tri, pol('Jantar', 'Jantar')], text)).toBeNull(); // 4 piva na 3 lahve
  });

  it('karton s jedním pivem: kartony × lahve v kartonu (AI dala počet kartonů, nic, nebo lahve v kartonu)', () => {
    const text = 'Novák 10 kartonů na 2x0,5l 12sv';
    for (const q of [10, null, 2]) {
      const v = rozpocitejKartony([pol('Novák 10 kartonů na 2x0,5l 12sv', '12° Světlá', q, 'Lahve 0.5l')], text)!;
      expect(v.items.map((p) => [p.beer_name, p.quantity, p.package_label])).toEqual([['12° Světlá', 20, 'Lahve 0.5l']]);
      expect(v.kusu).toBe(20);
    }
    // Už spočítané (20 lahví) se nemění; s řádkem kartonů bez piva se uklidí jen ten řádek.
    expect(rozpocitejKartony([pol('…', '12° Světlá', 20, 'Lahve 0.5l')], text)).toBeNull();
    const sKartony = rozpocitejKartony([pol('Novák 10 kartonů na 2x0,5l', null, 10), pol('12sv', '12° Světlá', 20, 'Lahve 0.5l')], text)!;
    expect(sKartony.items.map((p) => [p.beer_name, p.quantity])).toEqual([['12° Světlá', 20]]);
  });

  it('karton s jedním pivem a další položky: sud i jiné lahve zůstanou; dvě piva bez mixu → nic', () => {
    const text = 'Novák 10 kartonů na 2x0,5l 12sv, k tomu 1x30 Jantar a 7 lahví 0,5 Osma';
    const v = rozpocitejKartony([
      pol('10 kartonů na 2x0,5l 12sv', '12° Světlá', 10, 'Lahve 0.5l'),
      pol('1x30 Jantar', 'Jantar', 1, 'KEG 30l'),
      pol('7 lahví 0,5 Osma', 'Osma', 7, 'Lahve 0.5l'),
    ], text)!;
    expect(v.items.map((p) => [p.beer_name, p.quantity])).toEqual([['12° Světlá', 20], ['Jantar', 1], ['Osma', 7]]);
    const dve = rozpocitejKartony([pol('12sv', '12° Světlá', 10, 'Lahve 0.5l'), pol('Jantar', 'Jantar', null, 'Lahve 0.5l')], 'Novák 10 kartonů na 2x0,5l 12sv Jantar');
    expect(dve).toBeNull();
  });
});

describe('otazkaOKartonech', () => {
  it('otázka „jak rozdělit mix v kartonech" je vyřešená, jiné otázky ne', () => {
    expect(otazkaOKartonech('U mixu piv v kartonech nejsou uvedena konkrétní množství pro jednotlivá piva (12sv, 12tm) — jak je rozdělit?')).toBe(true);
    expect(otazkaOKartonech('Kolik kusů je v kartonu?')).toBe(true);
    expect(otazkaOKartonech('Je „10 kartonů" 10 lahví, nebo 20?')).toBe(true);
    expect(otazkaOKartonech('Fakturovat včetně kartonu — přidat karton jako položku?')).toBe(false);
    expect(otazkaOKartonech('Ve zprávě není odběratel — pro koho to je?')).toBe(false);
  });
});
