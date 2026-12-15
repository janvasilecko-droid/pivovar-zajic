// Které měsíce dostanou popisek hodnoty a aby se popisky nepřekrývaly (revize 14. 12. 2026: na telefonu 360 px se popisky „62 %“
// posledního ukončeného a „57 %“ běžícího měsíce dotýkaly, u delšího období ležely přes sebe). Vymyšlená data.
import { describe, expect, it } from 'vitest';
import { indexyPopiskuBezPrekryvu } from './popiskyMesicu';
import { sirkaTextu } from './sirkaTextu';
import { indexyPopisku } from '../components/StatistikaVystav';

const PEVNA = String.fromCharCode(160);
/** Popisek jako v grafu: podíl a pevná mezera před „%“; měsíc bez odběru popisek nemá. */
const textZ = (hodnoty: number[]) => (i: number): string | undefined => (hodnoty[i] > 0 ? `${hodnoty[i]}${PEVNA}%` : undefined);
const vse = (n: number) => Array.from({ length: n }, () => true);
const razene = (s: Set<number>) => [...s].sort((a, b) => a - b);

describe('indexyPopiskuBezPrekryvu', () => {
  it('bez znalosti odstupu sloupců platí pravidlo z Výstavu: nejvyšší, poslední ukončený a běžící měsíc', () => {
    const pripady: Array<{ h: number[]; p: boolean[]; bezi: number }> = [
      { h: [20, 100, 30, 25, 40, 35, 45, 50, 30, 55, 62, 57], p: vse(12), bezi: 11 },
      { h: [10, 40, 30, 20], p: vse(4), bezi: 3 },
      { h: [10, 20, 100], p: vse(3), bezi: -1 },
      { h: [5, 7, 9, 8, 6], p: [false, false, true, true, true], bezi: 4 },
      { h: [30], p: [true], bezi: 0 },
    ];
    for (const { h, p, bezi } of pripady) {
      expect(razene(indexyPopiskuBezPrekryvu(h, p, bezi, textZ(h), null))).toEqual(razene(indexyPopisku(h, p, bezi)));
    }
  });

  it('na úzkém grafu se sousední popisky nedotýkají: běžící měsíc se vynechá, nejvyšší a poslední ukončený zůstanou', () => {
    const h = [20, 100, 30, 25, 40, 35, 45, 50, 30, 55, 62, 57];
    // sloupec 23 px: „62 %“ a „57 %“ jsou po ~24 px, takže leží přes sebe
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(12), 11, textZ(h), 23))).toEqual([1, 10]);
  });

  it('na širokém grafu mají popisek všechny tři', () => {
    const h = [20, 100, 30, 25, 40, 35, 45, 50, 30, 55, 62, 57];
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(12), 11, textZ(h), 60))).toEqual([1, 10, 11]);
  });

  it('nejvyšší a poslední ukončený měsíc vedle sebe: zůstane nejvyšší, běžící taky, když je dost daleko', () => {
    const h = [10, 20, 100, 90, 57];
    // nejvyšší (2) a poslední ukončený (3) se dotýkají → vypadne poslední ukončený; běžící (4) je od nejvyššího o dva sloupce
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(5), 4, textZ(h), 23))).toEqual([2, 4]);
  });

  it('měsíc bez popisku (bez odběru) nikomu nebrání a sám popisek nedostane', () => {
    const h = [30, 100, 40, 62, 0];
    // běžící měsíc nemá odběr → bez popisku; poslední ukončený (3) tím pádem zůstane
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(5), 4, textZ(h), 23))).toEqual([1, 3]);
    // poslední ukončený měsíc bez odběru: popisek nemá, a běžící (3) ho tedy má
    const g = [30, 100, 0, 57];
    expect(razene(indexyPopiskuBezPrekryvu(g, vse(4), 3, textZ(g), 23))).toEqual([1, 3]);
  });

  it('měsíc, který je nejvyšší i poslední ukončený, má popisek jednou', () => {
    const h = [10, 20, 100];
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(3), -1, textZ(h), 23))).toEqual([2]);
  });

  it('prázdná data nedají žádný popisek', () => {
    expect(indexyPopiskuBezPrekryvu([], [], -1, () => undefined, 23).size).toBe(0);
    expect(indexyPopiskuBezPrekryvu([0, 0], [true, true], 1, () => undefined, 23).size).toBe(0);
  });

  it('hranici určuje šířka obou textů: o půl pixelu těsněji se dotýkají, o půl pixelu volněji ne', () => {
    const h = [100, 5];
    const text = textZ(h);
    const prah = (sirkaTextu(text(0) ?? '', 10) + sirkaTextu(text(1) ?? '', 10)) / 2 + 3;
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(2), 1, text, prah - 0.5))).toEqual([0]);
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(2), 1, text, prah + 0.5))).toEqual([0, 1]);
  });

  it('pevná mezera v popisku se počítá jako mezera, ne jako široký neznámý znak (stejný výsledek s obyčejnou mezerou)', () => {
    const h = [20, 100, 30, 25, 40, 35, 45, 50, 30, 55, 62, 57];
    const obycejna = (i: number) => (h[i] > 0 ? `${h[i]} %` : undefined);
    for (const odstup of [20, 23, 25, 27, 30, 40]) {
      expect(razene(indexyPopiskuBezPrekryvu(h, vse(12), 11, textZ(h), odstup))).toEqual(razene(indexyPopiskuBezPrekryvu(h, vse(12), 11, obycejna, odstup)));
    }
  });

  it('s menším písmem se vejde víc: při 8 px a odstupu 23 px mají popisek všechny tři', () => {
    const h = [20, 100, 30, 25, 40, 35, 45, 50, 30, 55, 62, 57];
    expect(razene(indexyPopiskuBezPrekryvu(h, vse(12), 11, textZ(h), 23, 8))).toEqual([1, 10, 11]);
  });
});
