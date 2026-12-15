// Úschova nepoužívaných částí (15. 12. 2026, archiv/): stránky, které z appky odešly, se nedají otevřít
// a starý odkaz nebo záznam „naposledy otevřená stránka“ vede na Domů, ne na prázdnou obrazovku.
// Hlídá se, že seznam odpovídá typu `Page` v Layout.tsx — stránka, která z `Page` zmizela a není v seznamu,
// by po aktualizaci ukázala prázdno (a stránka, která v `Page` je a je v seznamu, by se nedala otevřít).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ODSTRANENE_STRANKY, jeStrankaSkryta, smiBytDlazdici } from './skryteModuly';

const KOREN = resolve(__dirname, '../..');

/** Stránky, které 15. 12. 2026 odešly do úschovy a přestaly být v `Page` (Layout.tsx). */
const ODEBRANE_Z_PAGE = [
  'obchod', 'bible', 'exkurze', 'kniha_jizd', 'haccp', 'sanitation_log', 'sanitace_lahve', 'sanitace_kegy',
  'sanitace_vycepy', 'checklists', 'sklo_promo', 'calendar', 'feedback',
];

/** Id stránek z `export type Page = '…' | '…';` v Layout.tsx. */
function stranky(): string[] {
  const zdroj = readFileSync(join(KOREN, 'src/components/Layout.tsx'), 'utf8');
  const shoda = /export type Page =([^;]*);/.exec(zdroj);
  expect(shoda).not.toBeNull();
  return [...(shoda as RegExpExecArray)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

describe('stránky odstraněné do úschovy', () => {
  it('každá stránka, která z Page odešla, je v seznamu odstraněných (starý odkaz vede na Domů)', () => {
    for (const id of ODEBRANE_Z_PAGE) expect(jeStrankaSkryta(id), id).toBe(true);
  });

  it('seznam obsahuje jen ty stránky, které z Page odešly (žádná živá stránka v něm není)', () => {
    const zive = stranky();
    expect(zive.length).toBeGreaterThan(30);
    for (const id of ODSTRANENE_STRANKY) {
      expect(zive, `${id} je v Page i v seznamu odstraněných`).not.toContain(id);
      expect(ODEBRANE_Z_PAGE, `${id} není v seznamu odebraných z Page`).toContain(id);
    }
  });

  it('žádná odstraněná stránka není v Page ani v seznamu dvakrát', () => {
    const zive = stranky();
    for (const id of ODEBRANE_Z_PAGE) expect(zive, id).not.toContain(id);
    expect(new Set(ODSTRANENE_STRANKY).size).toBe(ODSTRANENE_STRANKY.length);
  });

  it('živé stránky se neschovávají (plocha a vyhledávání je dál nabízejí)', () => {
    for (const id of ['home', 'orders', 'kegging', 'stock', 'cellar', 'zavoz', 'whatsapp']) {
      expect(jeStrankaSkryta(id), id).toBe(false);
    }
    expect(smiBytDlazdici('orders')).toBe(true);
  });

  it('odstraněná stránka nemá dlaždici na ploše ani ve vyhledávání', () => {
    for (const id of ODEBRANE_Z_PAGE) expect(smiBytDlazdici(id), id).toBe(false);
  });
});
