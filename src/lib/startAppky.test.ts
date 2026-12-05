// Pojistka startu appky: okna otevíraná klepnutím, přihlašovací obrazovka a těžké knihovny se
// nesmí vrátit do toho, co se stahuje při spuštění (scripts/lib/startAppky.mjs, úklid 5. 12. 2026).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
// @ts-expect-error — skript sestavení je čistý JavaScript bez typů
import { coNepatriDoStartu, NEPATRI_DO_STARTU, KNIHOVNY_MIMO_START } from '../../scripts/lib/startAppky.mjs';

type Kus = { cesta: string; obsah: string };
const SEZNAM = [
  { co: 'okno poznámek', znak: 'Moje poznámky' },
  { co: 'hledání', znak: 'Co hledáš?' },
];
const start = (...obsahy: string[]): Kus[] => obsahy.map((obsah, i) => ({ cesta: `/assets/index-${i}.js`, obsah }));
const jine = (...obsahy: string[]): Kus[] => obsahy.map((obsah, i) => ({ cesta: `/assets/okno-${i}.js`, obsah }));

describe('coNepatriDoStartu', () => {
  it('okna mimo start a start bez nich: v pořádku', () => {
    expect(coNepatriDoStartu(start('plocha a dlaždice'), jine('…title:"Moje poznámky"…', '…placeholder:"Co hledáš?"…'), SEZNAM, [])).toEqual([]);
  });

  it('okno, které se vrátilo do startu, ohlásí i s kusem, ve kterém je', () => {
    const nalezy = coNepatriDoStartu(start('plocha', 'plocha a k tomu title:"Moje poznámky"'), jine('placeholder:"Co hledáš?"'), SEZNAM, []);
    expect(nalezy).toHaveLength(1);
    expect(nalezy[0]).toContain('okno poznámek');
    expect(nalezy[0]).toContain('/assets/index-1.js');
    expect(nalezy[0]).not.toContain('index-0.js');
  });

  it('okno ve startu se hlásí, i když je zároveň v jiném kusu', () => {
    const nalezy = coNepatriDoStartu(start('title:"Moje poznámky"'), jine('title:"Moje poznámky"', 'Co hledáš?'), SEZNAM, []);
    expect(nalezy).toHaveLength(1);
    expect(nalezy[0]).toContain('vrátilo');
  });

  it('text, který není v žádném kusu, ohlásí — jinak by pojistka hlídala nic', () => {
    const nalezy = coNepatriDoStartu(start('plocha'), jine('title:"Moje poznámky"'), SEZNAM, []);
    expect(nalezy).toHaveLength(1);
    expect(nalezy[0]).toContain('hledání');
    expect(nalezy[0]).toContain('Co hledáš?');
    expect(nalezy[0]).toContain('scripts/lib/startAppky.mjs');
  });

  it('každé okno se posuzuje zvlášť — dva nálezy, dvě hlášky', () => {
    expect(coNepatriDoStartu(start('Moje poznámky a Co hledáš?'), jine('nic'), SEZNAM, [])).toHaveLength(2);
  });

  it('knihovna ve startu se pozná podle jména kusu', () => {
    const kusy: Kus[] = [{ cesta: '/assets/index-abc.js', obsah: '' }, { cesta: '/assets/vendor-charts-DB6mZU61.js', obsah: '' }];
    const nalezy = coNepatriDoStartu(kusy, [], [], KNIHOVNY_MIMO_START);
    expect(nalezy).toHaveLength(1);
    expect(nalezy[0]).toContain('grafy');
    expect(nalezy[0]).toContain('vendor-charts-DB6mZU61.js');
  });

  it('knihovny, které ve startu být mají, nevadí', () => {
    const kusy: Kus[] = ['index-a.js', 'vendor-react-nTFMxn2k.js', 'vendor-supabase-Duwyych-.js', 'vendor-icons-CV32pWMG.js']
      .map((j) => ({ cesta: `/assets/${j}`, obsah: '' }));
    expect(coNepatriDoStartu(kusy, [], [], KNIHOVNY_MIMO_START)).toEqual([]);
  });

  it('Excel a PDF se poznají i s tečkou ve jméně (xlsx.min-…, pdf.worker.min-…)', () => {
    for (const jmeno of ['xlsx.min-Bxa-Cb7E.js', 'pdf-D6Q7l7gG.js', 'pdf.worker.min-OGYDhRwp.js']) {
      expect(coNepatriDoStartu([{ cesta: `/assets/${jmeno}`, obsah: '' }], [], [], KNIHOVNY_MIMO_START), jmeno).toHaveLength(1);
    }
  });
});

describe('seznam hlídaných oken', () => {
  it('hlídá poznámky, hledání, přihlášení a měsíční úklid', () => {
    const vse = NEPATRI_DO_STARTU.map((p: { co: string }) => p.co).join(' | ');
    for (const soubor of ['HomeNotesModal.tsx', 'QuickSearchModal.tsx', 'AuthScreen.tsx', 'MonthlyCleanupWarning.tsx']) {
      expect(vse).toContain(soubor);
    }
  });

  it('každý hlídaný text je opravdu ve zdrojovém souboru, který pojistka jmenuje', () => {
    // Kdyby se text v okně změnil, pojistka nad sestavenou appkou by spadla až při nasazení —
    // tenhle test to řekne už tady.
    for (const { co, znak } of NEPATRI_DO_STARTU as { co: string; znak: string }[]) {
      const cesta = co.match(/\((src\/[^)]+)\)/)?.[1];
      expect(cesta, co).toBeTruthy();
      expect(readFileSync(resolve(process.cwd(), cesta!), 'utf8'), `${cesta} neobsahuje „${znak}"`).toContain(znak);
    }
  });

  it('žádné z hlídaných oken neimportuje start napřímo (App, Layout, HomeScreen)', () => {
    const startSoubory = ['src/App.tsx', 'src/components/Layout.tsx', 'src/screens/HomeScreen.tsx', 'src/main.tsx'];
    for (const { co } of NEPATRI_DO_STARTU as { co: string }[]) {
      const jmeno = co.match(/\/(\w+)\.tsx\)/)?.[1];
      expect(jmeno, co).toBeTruthy();
      for (const s of startSoubory) {
        const zdroj = readFileSync(resolve(process.cwd(), s), 'utf8');
        expect(zdroj, `${s} importuje ${jmeno} napřímo`).not.toMatch(new RegExp(`^import [^\\n]*from '[^']*/${jmeno}'`, 'm'));
      }
    }
  });
});
