import { describe, expect, it } from 'vitest';
import { velkeMestoZastavky } from './velkaMesta';

describe('velké město podle adresy nebo názvu', () => {
  it('pozná město z adresy i z názvu, v různých pádech', () => {
    expect(velkeMestoZastavky('U Zajíce', 'Vinohradská 12, Praha 2')).toBe('Praha');
    expect(velkeMestoZastavky('Hospoda', 'Náměstí 1, Hradec Králové')).toBe('Hradec Králové');
    expect(velkeMestoZastavky('Pivnice v Praze', null)).toBe('Praha');
    expect(velkeMestoZastavky(null, 'Brno')).toBe('Brno');
  });

  it('adresa má přednost před názvem; malé město ani prázdné vstupy město nedají', () => {
    expect(velkeMestoZastavky('Pivnice v Praze', 'Náměstí 1, Hradec Králové')).toBe('Hradec Králové');
    expect(velkeMestoZastavky('Sokolov bar', 'Sokolov')).toBeNull();
    expect(velkeMestoZastavky(null, null)).toBeNull();
    expect(velkeMestoZastavky('', '')).toBeNull();
  });
});
