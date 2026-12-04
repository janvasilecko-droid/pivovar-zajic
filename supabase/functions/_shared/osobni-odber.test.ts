// Osobní odběr ze zprávy → „Bez závozu" (majitel 4. 12. 2026). Zprávy jsou vymyšlené.
import { describe, expect, it } from 'vitest';
import { jeOsobniOdber } from './osobni-odber';

describe('jeOsobniOdber', () => {
  it.each([
    'Pro firmu Novák 2x30 12sv. Vyzvedne pan Dvořák v příštím týdnu',
    'Ještě dá vědět, kdy si to vyzvednou.',
    '3x50 jantar. Vyzvedne zítra nebo v pátek',
    'Na zítra 2x30 Summer, zítra si přijede Novák',
    'Pepa si dnes přijede pro 2x50 12sv',
    'přijedu si pro to v pátek',
    'vyzvednu si to ve čtvrtek ráno',
    'si to vyzvedneme odpoledne',
    'Na akci 2x30 11sv, osobní odběr',
    'OSOBNĚ VYZVEDNE PAN NOVÁK',
    'Osobně vyzvedneme v pátek',
    'Zítra to vyzvednou kluci z hospody',
    'Já si to zítra vyzvednu',
    'vyzvedneme si to v pátek',
    'Zítra si přijedeme pro 3x30',
    'V pátek si pro to přijedou',
    'Já si pro to přijedu',
    'Přijede si pro to Pepa ve středu',
    'přijedeme si v pátek',
    'přijedou si pro to ve středu',
    'Vyzvedne pan Novák, dosud nevím kdy',
    'Vyzvedneme sice až v pátek',
    'Vyzvedne Pepa okolo poledne. Při závozu vezměte prázdné sudy',
  ])('„%s" = osobní odběr', (text) => {
    expect(jeOsobniOdber(text)).toBe(true);
  });

  it.each([
    'Při závozu vyzvedněte prázdné sudy',
    'Prosím vyzvednout 3 sudy u Manea',
    'Řidič vyzvedne prázdné sudy v pátek',
    'Vyzvedne si sudy zpátky',
    'Vyzvedne 2 kegy zpátky',
    'Řidič vyzvedne prázdné v pátek',
    'Řidič vyzvedne lahve',
    'vyzvednou přepravky',
    'Vyzvedne bedny',
    'Vyzvedne obaly',
    'Vyzvedněte prosím v pátek',
    'Osobně si myslím, že 12sv je lepší',
    'Řidič asi přijede v pátek',
    'Řidič přijede sice pozdě',
    'Kdy si pro to přijedeš?',
    'Nepřijede si pro to, přivezte to',
    'Minule si to vyzvednul Pepa',
    'Asi to zítra vyzvednu u Manea',
    'Nevyzvednu si to, přivezte to',
    'Pan Novák to nevyzvedne, přivezte to',
    'Řidič přijede v pátek',
    'přijede pro prázdné obaly',
    'Na středu 2x30 12sv',
    '',
  ])('„%s" není osobní odběr', (text) => {
    expect(jeOsobniOdber(text)).toBe(false);
  });

  // Věta končí koncem řádku, tečkou, vykřičníkem, otazníkem nebo středníkem — prázdné sudy v jiné větě odběr nezruší.
  it.each(['\n', '. ', '! ', '? ', '; '])('hranice věty %j', (hranice) => {
    expect(jeOsobniOdber(`Vyzvedne Pepa${hranice}Vezměte prázdné sudy`)).toBe(true);
  });

  it('bez textu nic', () => {
    expect(jeOsobniOdber(null)).toBe(false);
    expect(jeOsobniOdber(undefined)).toBe(false);
  });
});
