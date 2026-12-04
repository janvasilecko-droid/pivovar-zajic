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
    'Vyzvedne Pepa okolo poledne. Při závozu vezměte prázdné sudy',
  ])('„%s" = osobní odběr', (text) => {
    expect(jeOsobniOdber(text)).toBe(true);
  });

  it.each([
    'Při závozu vyzvedněte prázdné sudy',
    'Prosím vyzvednout 3 sudy u Manea',
    'Řidič vyzvedne prázdné sudy v pátek',
    'Vyzvedne si sudy zpátky',
    'vyzvednou přepravky a lahve',
    'Pan Novák to nevyzvedne, přivezte to',
    'Řidič přijede v pátek',
    'přijede pro prázdné obaly',
    'Na středu 2x30 12sv',
    '',
  ])('„%s" není osobní odběr', (text) => {
    expect(jeOsobniOdber(text)).toBe(false);
  });

  it('bez textu nic', () => {
    expect(jeOsobniOdber(null)).toBe(false);
    expect(jeOsobniOdber(undefined)).toBe(false);
  });
});
