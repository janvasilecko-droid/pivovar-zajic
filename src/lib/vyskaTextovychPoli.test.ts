// 📝 Pojistka: výšku víceřádkového pole drží `rows`, ne `min-h-[…]`.
//
// Na telefonu (do 640 px) platí v src/index.css pravidlo pro `.input` mimo @layer
// (`py-2.5 text-sm font-bold min-h-[44px]`), takže přebije i utility zapsané přímo
// u pole: `min-h-[90px]` u `<textarea className="input …">` se tiše nepoužije a pole
// má dva řádky (62 px) — změřeno v prohlížeči 29. 11. 2026. Totéž dělají volby hustoty
// zobrazení (`html.density-* .input { min-height: … !important }`). 2. 12. 2026 se to
// opravilo u posledních deseti polí (bible, Objednávky → Text).
//
// Počet řádků (`rows`) určí výšku pole sám (řádek 20 px + 22 px odsazení a rámeček:
// 3 → 82 px, 4 → 102, 5 → 122, 6 → 142) a pravidlo na něj nesahá. Pravidlo v index.css
// se kvůli tomu neměnit — drží dotykovou výšku 44 px u jednořádkových polí.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function zdrojoveSoubory(dir: string): string[] {
  const out: string[] = [];
  for (const jmeno of readdirSync(dir)) {
    const cesta = join(dir, jmeno);
    if (statSync(cesta).isDirectory()) { out.push(...zdrojoveSoubory(cesta)); continue; }
    if (!/\.tsx$/.test(jmeno) || /\.test\.tsx$/.test(jmeno)) continue;
    out.push(cesta);
  }
  return out;
}

/** Atribut třídy — stejné tvary jako ve scripts/zkontroluj-tridy.mjs. */
const TRIDA = /class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\}|\{"([^"]*)"\}|\{'([^']*)'\})/g;

/** Každé `<textarea …` až po `/>` nebo `</textarea>` (i přes víc řádků) a jestli má `.input` s `min-h-…`. */
function textovaPole(zdroj: string): { radek: number; minVyska: string | null }[] {
  const out: { radek: number; minVyska: string | null }[] = [];
  for (const m of zdroj.matchAll(/<textarea\b/g)) {
    const zbytek = zdroj.slice(m.index);
    const konce = [zbytek.indexOf('/>'), zbytek.indexOf('</textarea>')].filter((i) => i >= 0);
    const znacka = zbytek.slice(0, konce.length ? Math.min(...konce) : undefined);
    const tridy = [...znacka.matchAll(TRIDA)].flatMap((t) => (t[1] ?? t[2] ?? t[3] ?? t[4] ?? t[5] ?? '').split(/[\s`'"]+/));
    const minVyska = tridy.includes('input') ? tridy.find((t) => /(^|:)!?min-h-/.test(t)) ?? null : null;
    out.push({ radek: zdroj.slice(0, m.index).split('\n').length, minVyska });
  }
  return out;
}

describe('víceřádková pole s třídou .input', () => {
  it('detektor: pozná min-h u .input i přes víc řádků, pole bez .input nechá být', () => {
    const vzor = [
      '<textarea className="input w-full min-h-[90px] normal-case" maxLength={4000} />',
      '<textarea className="input w-full normal-case" rows={4} />',
      '<textarea className="w-full min-h-[90px] border" />',
      '<textarea\n  value={x}\n  onChange={(e) => setX(e.target.value)}\n  className="input w-full font-mono text-sm min-h-[120px]"\n/>',
    ].join('\n');
    expect(textovaPole(vzor)).toEqual([
      { radek: 1, minVyska: 'min-h-[90px]' },
      { radek: 2, minVyska: null },
      { radek: 3, minVyska: null },
      { radek: 4, minVyska: 'min-h-[120px]' },
    ]);
  });

  it('žádné nemá min-h-[…] — výšku drží rows (min-h na telefonu přebije pravidlo z index.css)', () => {
    const nalezy: string[] = [];
    let pocet = 0;
    for (const soubor of zdrojoveSoubory('src')) {
      for (const p of textovaPole(readFileSync(soubor, 'utf8'))) {
        pocet++;
        if (p.minVyska) nalezy.push(`${soubor.replace(/\\/g, '/')}:${p.radek} → ${p.minVyska} (nahraď atributem rows)`);
      }
    }
    // Předpoklad testu: prohledávání opravdu textová pole najde — jinak by test nic nedokazoval.
    expect(pocet).toBeGreaterThan(20);
    expect(nalezy).toEqual([]);
  });
});
