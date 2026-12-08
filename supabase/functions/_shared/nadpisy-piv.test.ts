// 🍺 Nadpis piva nad řádky bez piva (_shared/nadpisy-piv.ts).
// 8. 12. 2026: zpráva „… / Winter / 3x 30l keg / (prázdný řádek) / Ležák 12° / 1x30l keg / 24x 1l PET" dala všem
// třem položkám 12° Světlou. Tady se hlídá pravidlo, které pivo z nadpisu přiřadí — a hlavně to, že se nevymýšlí:
// nadpis je jen řádek, který je celý označením piva, a skupina řádků bez piva končí prázdným řádkem, jiným
// textem nebo řádkem, který pivo jmenuje sám. Všechna jména a zprávy jsou vymyšlené.
import { describe, expect, it } from 'vitest';
import { jePolozkaBezPiva, maMnozstvi, pivaZNadpisu, pivoNadpisu } from './nadpisy-piv';

const PIVA = [
  { id: 'b10', name: '10° Desítka', degree: '10°', short_name: null },
  { id: 'b11', name: '11° Světlá', degree: '11°', short_name: null },
  { id: 'b12', name: '12° Světlá', degree: '12°', short_name: null },
  { id: 'b12t', name: '12° Tmavá', degree: '12°', short_name: null },
  { id: 'jantar', name: 'Jantar', degree: null, short_name: null },
  { id: 'osma', name: 'Osma', degree: '8', short_name: null },
  { id: 'hazy', name: 'Hazy Spring Day', degree: null, short_name: null },
  { id: 'winter', name: 'winter', degree: '12', short_name: null },
];
const ALIASY = { beer: new Map<string, string>(), package: new Map<string, string>() };
const jmeno = (id: string | null) => (id ? PIVA.find((p) => p.id === id)?.name ?? id : null);
const nadpis = (r: string) => jmeno(pivoNadpisu(r, PIVA, ALIASY));
const bezPiva = (r: string) => jePolozkaBezPiva(r, PIVA, ALIASY);
const cti = (text: string | null, ...radky: string[]) => pivaZNadpisu(radky.map((raw_line) => ({ raw_line })), text, PIVA, ALIASY).map(jmeno);

describe('množství na řádku', () => {
  it('pozná „3x", „24x 1l", „10xpet", „5 ks", „2 bedny"; číslo bez počtu množství není', () => {
    for (const r of ['3x 30l keg', '1x30l keg', '24x 1l PET', '10xpet', '5 ks', '2 bedny', '4 sudy', '3 X 30l']) expect(maMnozstvi(r), r).toBe(true);
    for (const r of ['Ležák 12°', '12 tm', 'Winter', '30l keg', '1,5l', '12']) expect(maMnozstvi(r), r).toBe(false);
  });

  it('číslo uvnitř desetinného („0,33x24", „1.5x") počet není — řádek se pak čte jako dosud', () => {
    for (const r of ['0,33x24', '1.5x', 'Jantar 0,5x']) expect(maMnozstvi(r), r).toBe(false);
  });
});

describe('nadpis piva = řádek, který je celý označením piva', () => {
  it('jméno z katalogu, i s dvojtečkou a odrážkou', () => {
    expect(nadpis('Winter')).toBe('winter');
    expect(nadpis('WINTER:')).toBe('winter');
    expect(nadpis('• Winter')).toBe('winter');
    expect(nadpis('⁠• ⁠Jantar')).toBe('Jantar');
    expect(nadpis('Osma')).toBe('Osma');
  });

  it('stupeň s barvou nebo slovem: „Ležák 12°", „12 tm", „Tmavé", „11 sv", „Desítka", „10°"', () => {
    expect(nadpis('Ležák 12°')).toBe('12° Světlá');
    expect(nadpis('12 tm')).toBe('12° Tmavá');
    expect(nadpis('Tmavé')).toBe('12° Tmavá');
    expect(nadpis('11 sv')).toBe('11° Světlá');
    expect(nadpis('Desítka')).toBe('10° Desítka');
    expect(nadpis('10°')).toBe('10° Desítka');
  });

  it('více slov jednoho piva je pořád nadpis („Winter hazy 12")', () => {
    expect(nadpis('Winter hazy 12')).toBe('winter');
  });

  it('řádek, který je ještě něco jiného, nadpis není', () => {
    expect(nadpis('Hospoda U Vymyšleného')).toBeNull();
    expect(nadpis('Hospoda Jantar')).toBeNull(); // „hospoda" o pivu neříká nic
    expect(nadpis('Jantar bar')).toBeNull();
    expect(nadpis('Winter prosím')).toBeNull();
    expect(nadpis('Díky')).toBeNull();
    expect(nadpis('PET')).toBeNull(); // nadpis OBALU, ne piva
    expect(nadpis('Pivní nápoje na zítra, děkuji moc')).toBeNull();
  });

  it('řádek s množstvím, objemem, samotným číslem ani prázdný nadpis není', () => {
    expect(nadpis('Winter 3x30l')).toBeNull();
    expect(nadpis('3x 30l keg')).toBeNull();
    expect(nadpis('30l keg')).toBeNull();
    expect(nadpis('12')).toBeNull(); // holé číslo může být počet
    expect(nadpis('')).toBeNull();
    expect(nadpis('   ')).toBeNull();
    expect(nadpis('Winter Jantar Osma Winter Jantar Osma')).toBeNull(); // víc než pět slov
  });
});

describe('řádek položky bez vlastního piva', () => {
  it('počet a obal bez jména, stupně a barvy', () => {
    for (const r of ['3x 30l keg', '1x30l keg', '24x 1l PET', '10xpet', '• 2x 20l']) expect(bezPiva(r), r).toBe(true);
  });

  it('řádek, který pivo jmenuje (jméno, stupeň, barva), je položka s pivem', () => {
    for (const r of ['2x30l 12sv', '3x 30l Jantar', 'tmavé 2x30l', '5x 1l 11°', '4x 20l winter']) expect(bezPiva(r), r).toBe(false);
  });

  it('řádek bez počtu (nadpis, text) není položka', () => {
    for (const r of ['Winter', 'Hospoda U Vymyšleného', '']) expect(bezPiva(r), r).toBe(false);
  });
});

describe('pivo z nadpisu nad řádkem položky', () => {
  const ZPRAVA = 'Hospoda U Vymyšleného\nWinter\n3x 30l keg\n\nLežák 12°\n1x30l keg\n24x 1l PET';

  it('8. 12. 2026: nadpis „Winter" patří řádku pod ním, „Ležák 12°" dvěma řádkům za prázdným řádkem', () => {
    expect(cti(ZPRAVA, '3x 30l keg', '1x30l keg', '24x 1l PET')).toEqual(['winter', '12° Světlá', '12° Světlá']);
  });

  it('víc řádků pod jedním nadpisem; další nadpis bez prázdného řádku skupinu mění', () => {
    expect(cti('Winter\n3x 30l keg\n2x 20l keg\nJantar\n1x30l', '3x 30l keg', '2x 20l keg', '1x30l')).toEqual(['winter', 'winter', 'Jantar']);
  });

  it('prázdný řádek skupinu ukončí — řádek za ním bez nadpisu se čte jako dosud (null)', () => {
    expect(cti('Winter\n3x 30l keg\n\n2x 20l keg', '3x 30l keg', '2x 20l keg')).toEqual(['winter', null]);
  });

  it('jiný text mezi nadpisem a řádkem skupinu přeruší (i nadpis obalu)', () => {
    expect(cti('Winter\nPET\n10x 1l', '10x 1l')).toEqual([null]);
    expect(cti('Winter\nprosím pozor na termín\n3x30l', '3x30l')).toEqual([null]);
  });

  it('řádek, který pivo jmenuje sám, se nepřepisuje a skupinu ukončuje', () => {
    expect(cti('Winter\n3x30l 12sv\n2x20l', '3x30l 12sv', '2x20l')).toEqual([null, null]);
  });

  it('zákazník, jehož jméno obsahuje jméno piva, nadpis není', () => {
    expect(cti('Hospoda Jantar\n3x30l', '3x30l')).toEqual([null]);
  });

  it('nadpis nad řádkem, který je mezi „zákazníkem" a položkou, se bere jen když je řádek hned pod ním', () => {
    expect(cti('Jantar\nHospoda U Vymyšleného\n3x30l', '3x30l')).toEqual([null]);
  });

  it('stejný řádek pod různými nadpisy se páruje podle pořadí položek', () => {
    expect(cti('Winter\n1x30l\n\nJantar\n1x30l', '1x30l', '1x30l')).toEqual(['winter', 'Jantar']);
  });

  it('víc položek na jednom řádku zprávy (AI ho rozdělí) dostane pivo ze stejného nadpisu', () => {
    expect(cti('Winter\n3x 30l keg', '3x 30l keg', '3x 30l keg', '3x 30l keg')).toEqual(['winter', 'winter', 'winter']);
  });

  it('velká a malá písmena, odrážky i neviditelné znaky kolem nich nevadí', () => {
    expect(cti('Winter\n⁠• ⁠3X 30L KEG', '3x 30l keg')).toEqual(['winter']);
    expect(cti('Winter\r\n3x 30l keg\r\n', '3x 30l keg')).toEqual(['winter']);
  });

  it('řádek, který ve zprávě není (nebo je jen část řádku), pivo z nadpisu nedostane', () => {
    expect(cti('Winter\n3x 30l keg a 2x 20l', '3x 30l keg')).toEqual([null]);
    expect(cti('Winter\n3x 30l keg', '3x 30l keg', null as unknown as string)).toEqual(['winter', null]);
    expect(cti('Winter\n3x 30l keg', '')).toEqual([null]);
  });

  it('bez zprávy nebo bez nadpisu se nic nepřiřadí', () => {
    expect(cti(null, '3x 30l keg')).toEqual([null]);
    expect(cti('', '3x 30l keg')).toEqual([null]);
    expect(cti('3x 30l keg', '3x 30l keg')).toEqual([null]);
    expect(cti('Hospoda\n3x 30l keg', '3x 30l keg')).toEqual([null]);
  });

  it('nadpis stupně platí pro řádky bez piva, ale ne pro řádky s vlastní barvou', () => {
    expect(cti('12°\n2x30l\n3x50l tm', '2x30l', '3x50l tm')).toEqual(['12° Světlá', null]);
  });
});
