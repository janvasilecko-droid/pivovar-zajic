// Skupiny závozu ve Statistice → Odběratelé (majitel 14. 12. 2026: „pro Radka jde i Jona, Sklad…").
// Jména jsou vymyšlená; stejný tvar jako v katalogu míst (name + delivery_group).
import { describe, expect, it } from 'vitest';
import { odberatelSeSkupinou, sloucSkupiny, type MistoSeSkupinou } from './skupinyOdberatelu';

// Hlavní odběratel „Alfa" má ve skupině „Beta" a „Gama"; „Truck" patří do „Delta" a pod ním tři akce (skupina „Truck").
const KATALOG: MistoSeSkupinou[] = [
  { name: 'Alfa', delivery_group: null },
  { name: 'Beta', delivery_group: 'Alfa' },
  { name: 'Gama', delivery_group: 'Alfa' },
  { name: 'Delta', delivery_group: null },
  { name: 'Truck', delivery_group: 'Delta' },
  { name: 'Akce Jedna', delivery_group: 'Truck' },
  { name: 'Akce Dva', delivery_group: 'Truck' },
  { name: 'Samotář', delivery_group: null },
  { name: 'Štítek', delivery_group: 'Skupina bez odběratele' },
];

describe('odberatelSeSkupinou', () => {
  const prevod = odberatelSeSkupinou(KATALOG);

  it('místo se skupinou patří pod odběratele se jménem skupiny', () => {
    expect(prevod('Beta')).toBe('Alfa');
    expect(prevod('Gama')).toBe('Alfa');
  });

  it('řetěz se projde až do konce (akce → Truck → Delta)', () => {
    expect(prevod('Akce Jedna')).toBe('Delta');
    expect(prevod('Truck')).toBe('Delta');
  });

  it('hlavní odběratel a místo bez skupiny zůstávají', () => {
    expect(prevod('Alfa')).toBe('Alfa');
    expect(prevod('Samotář')).toBe('Samotář');
  });

  it('skupina bez odběratele stejného jména je jen štítek — místo zůstává samo', () => {
    expect(prevod('Štítek')).toBe('Štítek');
  });

  it('bez háčků, bez velkých písmen a s mezerami na krajích', () => {
    expect(prevod('  beta ')).toBe('Alfa');
    expect(prevod('stitek')).toBe('Štítek');
    expect(prevod('ALFA')).toBe('Alfa');
  });

  it('jméno, které v katalogu není, se nemění; prázdné a null taky ne', () => {
    expect(prevod('Bývalý odběratel')).toBe('Bývalý odběratel');
    expect(prevod('')).toBe('');
    expect(prevod(null)).toBeNull();
  });

  it('cyklus (A → B → A) se zastaví, nic se nezacyklí', () => {
    const cyklus = odberatelSeSkupinou([
      { name: 'Aaa', delivery_group: 'Bbb' },
      { name: 'Bbb', delivery_group: 'Aaa' },
    ]);
    expect(['Aaa', 'Bbb']).toContain(cyklus('Aaa'));
    expect(['Aaa', 'Bbb']).toContain(cyklus('Bbb'));
  });

  it('místo odkazující samo na sebe zůstane', () => {
    const sam = odberatelSeSkupinou([{ name: 'Sám', delivery_group: 'Sám' }]);
    expect(sam('Sám')).toBe('Sám');
  });

  it('první místo téhož jména vyhrává; místa bez jména se přeskočí', () => {
    const p = odberatelSeSkupinou([{ name: null }, { name: ' ' }, { name: 'Alfa', delivery_group: null }, { name: 'alfa', delivery_group: 'Beta' }, { name: 'Beta' }]);
    expect(p('alfa')).toBe('Alfa');
  });
});

describe('sloucSkupiny', () => {
  const o = (id: string, place_name: string | null) => ({ id, place_name, delivery_date: '2026-11-02', order_date: '2026-11-01', status: 'nova' });

  it('přepíše jméno na odběratele a řekne, co se pod koho sloučilo', () => {
    const vstup = [o('1', 'Alfa'), o('2', 'Beta'), o('3', 'Beta'), o('4', 'Gama'), o('5', 'Samotář'), o('6', 'Akce Dva')];
    const { objednavky, sloucena } = sloucSkupiny(vstup, KATALOG);
    expect(objednavky.map((x) => x.place_name)).toEqual(['Alfa', 'Alfa', 'Alfa', 'Alfa', 'Samotář', 'Delta']);
    expect(sloucena.get('Alfa')).toEqual(['Beta', 'Gama']);
    expect(sloucena.get('Delta')).toEqual(['Akce Dva']);
    expect(sloucena.has('Samotář')).toBe(false);
  });

  it('ostatní pole objednávky zůstanou, nezměněné objednávky jsou tytéž objekty', () => {
    const vstup = [o('1', 'Alfa'), o('2', 'Beta')];
    const { objednavky } = sloucSkupiny(vstup, KATALOG);
    expect(objednavky[0]).toBe(vstup[0]);
    expect(objednavky[1]).toEqual({ ...vstup[1], place_name: 'Alfa' });
    expect(vstup[1].place_name).toBe('Beta'); // vstup se nemění
  });

  it('jen jiná velikost písmen není „sloučeno" — do poznámky nepatří', () => {
    const { objednavky, sloucena } = sloucSkupiny([o('1', 'alfa'), o('2', 'ALFA')], KATALOG);
    expect(objednavky.map((x) => x.place_name)).toEqual(['Alfa', 'Alfa']);
    expect(sloucena.size).toBe(0);
  });

  it('bez katalogu se nic nemění (stará databáze bez skupin, bez signálu)', () => {
    const vstup = [o('1', 'Beta'), o('2', null)];
    const { objednavky, sloucena } = sloucSkupiny(vstup, []);
    expect(objednavky).toBe(vstup);
    expect(sloucena.size).toBe(0);
  });

  it('objednávka bez jména zůstane bez jména', () => {
    const { objednavky } = sloucSkupiny([o('1', null)], KATALOG);
    expect(objednavky[0].place_name).toBeNull();
  });
});
