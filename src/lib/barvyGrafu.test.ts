// Barvy grafů: řada je ověřená výpočtem (kontrast, barvoslepost) — test hlídá,
// že ji nikdo nezmění „od oka" jen na jednom ze dvou míst.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RADA_SVETLA, RADA_TMAVA, hexNaTrojici } from './barvyGrafu';

const cestaCss = 'src/index.css';
const css = readFileSync(cestaCss, 'utf8');

/**
 * Hodnoty --graf-1…8 z `kolikaty`-tého bloku, který je definuje, a selektor
 * toho bloku (":root" / ":root.dark") — v index.css je víc pravidel `:root`.
 */
function grafVBloku(kolikaty: number): { selektor: string; hodnoty: string[] } {
  let od = -1;
  for (let i = 0; i <= kolikaty; i++) od = css.indexOf('--graf-1:', od + 1);
  expect(od).toBeGreaterThanOrEqual(0);
  const zacatek = css.lastIndexOf('\n:root', od);
  const blok = css.slice(zacatek, css.indexOf('\n}', od));
  return {
    selektor: blok.slice(1, blok.indexOf('{')).trim(),
    hodnoty: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
      const m = blok.match(new RegExp(`--graf-${i}:\\s*([0-9 ]+);`));
      return m ? m[1].trim() : '';
    }),
  };
}

describe('barvy grafů', () => {
  it('hexNaTrojici převádí na tvar proměnných v index.css', () => {
    expect(hexNaTrojici('#257de0')).toBe('37 125 224');
    expect(hexNaTrojici('#00b894')).toBe('0 184 148');
    expect(hexNaTrojici('#ffffff')).toBe('255 255 255');
  });

  it('řada má osm barev v ověřeném pořadí — světlá i tmavá', () => {
    expect(RADA_SVETLA).toEqual(['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']);
    expect(RADA_TMAVA).toEqual(['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']);
  });

  it('proměnné ve světlém režimu (:root) jsou tatáž řada', () => {
    expect(grafVBloku(0)).toEqual({ selektor: ':root', hodnoty: RADA_SVETLA.map(hexNaTrojici) });
  });

  it('proměnné v tmavém režimu (:root.dark) jsou tmavá řada', () => {
    expect(grafVBloku(1)).toEqual({ selektor: ':root.dark', hodnoty: RADA_TMAVA.map(hexNaTrojici) });
    // A nikde jinde už řada definovaná není (třetí blok by znamenal třetí pravdu).
    expect(css.split('--graf-1:').length - 1).toBe(2);
  });

  it('hlavní barva grafů už není hnědá z tlačítek (ta splývala s ovládáním)', () => {
    expect(RADA_SVETLA[0]).not.toBe('#b3730a');
    expect(RADA_SVETLA).not.toContain('#b3730a');
  });
});
