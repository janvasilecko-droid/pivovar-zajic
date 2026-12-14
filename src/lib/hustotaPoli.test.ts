// Hustota zobrazení (Nastavení → Vzhled → XS / S) nesmí přebít vodorovné odsazení polí, která si ho nastavila sama.
// 14. 12. 2026: majitel má hustotu S a lupa v hledání odběratelů se kreslila přes první písmena — pravidla hustoty
// nastavovala `padding-left` s !important a vyšší specifičností než `!pl-9` u pole. Stejná chyba se už jednou opravila u
// mobilního pravidla (`px-3` jen pro pole bez vlastního odsazení); hustota XS a S ji měla dál, a to u všech polí s ikonou.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync('src/index.css', 'utf8');

/** Pravidla nejvyšší úrovně (bez vnoření) jako dvojice výběr + deklarace. */
function pravidla(): { vyber: string; deklarace: string }[] {
  const out: { vyber: string; deklarace: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(CSS)) !== null) out.push({ vyber: m[1].trim(), deklarace: m[2] });
  return out;
}

for (const hustota of ['xs', 'compact'] as const) {
  describe(`hustota ${hustota}: odsazení polí`, () => {
    const pole = pravidla().filter((p) => p.vyber.includes(`html.density-${hustota} .input`));
    const sVlastnim = (v: string) => v.includes('[class*="pl-"]');

    it('pravidlo pro všechna pole nenastavuje vodorovné odsazení (to patří jen polím bez vlastního)', () => {
      const vsechna = pole.filter((p) => !sVlastnim(p.vyber));
      expect(vsechna.length).toBeGreaterThan(0);
      for (const p of vsechna) {
        expect(p.deklarace, p.vyber.slice(0, 80)).not.toMatch(/padding-(left|right)/);
        expect(p.deklarace).toMatch(/padding-top/); // svislé odsazení a výška hustoty zůstávají pro všechna pole
        expect(p.deklarace).toMatch(/min-height/);
      }
    });

    it('vodorovné odsazení hustoty dostanou jen pole bez px- / pl- / pr- ve třídách', () => {
      const bez = pole.filter((p) => sVlastnim(p.vyber));
      expect(bez.length).toBe(1);
      const p = bez[0];
      for (const trida of ['px-', 'pl-', 'pr-']) expect(p.vyber).toContain(`:not([class*="${trida}"])`);
      expect(p.vyber).toContain('select:not(');
      expect(p.vyber).toContain('.input:not(');
      expect(p.deklarace).toMatch(/padding-left:\s*[\d.]+rem\s*!important/);
      expect(p.deklarace).toMatch(/padding-right:\s*[\d.]+rem\s*!important/);
    });
  });
}

describe('mobilní pravidlo polí', () => {
  it('px-3 dostanou jen pole bez vlastního vodorovného odsazení (jako dřív)', () => {
    // Pravidlo je uvnitř @layer, takže se hledá v celém textu, ne mezi pravidly nejvyšší úrovně.
    expect(CSS).toContain('.input:not([class*="px-"]):not([class*="pl-"]):not([class*="pr-"]),');
    expect(CSS).toMatch(/@apply px-3;/);
  });
});
