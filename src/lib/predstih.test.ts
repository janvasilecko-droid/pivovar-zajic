import { describe, it, expect, vi, afterEach } from 'vitest';
import { smiSePredstih, nactiVPredstihu, OBRAZOVKY_V_PREDSTIHU, OKNA_V_PREDSTIHU } from './predstih';

function pripojeni(hodnoty: { saveData?: boolean; effectiveType?: string } | undefined) {
  Object.defineProperty(navigator, 'connection', { value: hodnoty, configurable: true });
}

describe('přednačtení obrazovek', () => {
  afterEach(() => { pripojeni(undefined); vi.unstubAllGlobals(); });

  describe('kdy se smí stahovat něco, o co si nikdo neřekl', () => {
    it('na běžném připojení ano', () => {
      pripojeni({ effectiveType: '4g' });
      expect(smiSePredstih()).toBe(true);
    });

    it('se ZAPNUTÝM SPOŘIČEM DAT ne', () => {
      // Stahovat někomu 400 kB, o které si neřekl, když má zapnutý spořič,
      // je drzost — a v pivovaru se jezdí na datech.
      pripojeni({ saveData: true, effectiveType: '4g' });
      expect(smiSePredstih()).toBe(false);
    });

    it('na pomalém připojení ne', () => {
      // Přednačítání by konkurovalo tomu, na co se člověk zrovna dívá.
      pripojeni({ effectiveType: '2g' });
      expect(smiSePredstih()).toBe(false);
      pripojeni({ effectiveType: 'slow-2g' });
      expect(smiSePredstih()).toBe(false);
    });

    it('když to prohlížeč neumí říct, chová se jako dřív', () => {
      pripojeni(undefined);
      expect(smiSePredstih()).toBe(true);
    });
  });

  it('stáhne kusy po jednom', async () => {
    pripojeni({ effectiveType: '4g' });
    const poradi: string[] = [];
    const n = await nactiVPredstihu(
      [
        async () => { poradi.push('a'); },
        async () => { poradi.push('b'); },
      ],
      { odklad: 0, mezi: 0 }
    );
    expect(n).toBe(2);
    expect(poradi).toEqual(['a', 'b']);
  });

  it('na spořiči dat nestáhne NIC', async () => {
    pripojeni({ saveData: true });
    const nacti = vi.fn(async () => {});
    expect(await nactiVPredstihu([nacti], { odklad: 0, mezi: 0 })).toBe(0);
    expect(nacti).not.toHaveBeenCalled();
  });

  it('selhání jednoho kusu nezastaví ostatní', async () => {
    // Je to zrychlení, ne funkce — když se to nepovede, obrazovka se stáhne
    // později jako dřív a uživatel o ničem neví.
    pripojeni({ effectiveType: '4g' });
    const druhy = vi.fn(async () => {});
    const n = await nactiVPredstihu(
      [async () => { throw new Error('síť'); }, druhy],
      { odklad: 0, mezi: 0 }
    );
    expect(druhy).toHaveBeenCalled();
    expect(n).toBe(1);
  });

  it('Objednávky jsou první — nejtěžší kus a klepne se na něj nejdřív', () => {
    expect(OBRAZOVKY_V_PREDSTIHU.length).toBeGreaterThanOrEqual(4);
    expect(String(OBRAZOVKY_V_PREDSTIHU[0])).toContain('OrdersTabbed');
  });

  it('přednačítají se jen obrazovky, které App.tsx opravdu má', async () => {
    // Kdyby se obrazovka přejmenovala, přednačítání by tiše stahovalo nic
    // (import spadne a chyba se polkne) — a nikdo by si toho nevšiml.
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const app = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    for (const nacti of OBRAZOVKY_V_PREDSTIHU) {
      const cesta = String(nacti).match(/screens\/(\w+)/)?.[1];
      expect(cesta, String(nacti)).toBeTruthy();
      expect(app, `App.tsx nemá lazy import ./screens/${cesta}`).toContain(`./screens/${cesta}`);
    }
  });

  it('bez vlastního seznamu se přednačítají obrazovky a po nich okna z plochy', async () => {
    // Výchozí seznam se tu nepouští naostro (stáhl by skutečné obrazovky) — hlídá se zápis.
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const zdroj = readFileSync(resolve(process.cwd(), 'src/lib/predstih.ts'), 'utf8');
    expect(zdroj).toMatch(/seznam: \(\(\) => Promise<unknown>\)\[\] = \[\.\.\.OBRAZOVKY_V_PREDSTIHU, \.\.\.OKNA_V_PREDSTIHU\],/);
  });

  it('okna z plochy se přednačítají jen ta, která plocha opravdu načítá až při otevření', async () => {
    // Stejná pojistka jako u obrazovek: přejmenované okno by se tiše nestahovalo. A okno, které by
    // plocha importovala napřímo, je ve startu — přednačítat ho nemá smysl a do startu nepatří.
    const { readFileSync, existsSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const plocha = readFileSync(resolve(process.cwd(), 'src/screens/HomeScreen.tsx'), 'utf8');
    expect(OKNA_V_PREDSTIHU.length).toBeGreaterThanOrEqual(2);
    for (const nacti of OKNA_V_PREDSTIHU) {
      const jmeno = String(nacti).match(/components\/(\w+)/)?.[1];
      expect(jmeno, String(nacti)).toBeTruthy();
      expect(existsSync(resolve(process.cwd(), `src/components/${jmeno}.tsx`)), `chybí src/components/${jmeno}.tsx`).toBe(true);
      expect(plocha, `HomeScreen.tsx nenačítá ${jmeno} až při otevření`).toContain(`import('../components/${jmeno}')`);
      expect(plocha, `HomeScreen.tsx importuje ${jmeno} napřímo`).not.toMatch(new RegExp(`^import [^\\n]*from '\\.\\./components/${jmeno}'`, 'm'));
    }
  });
});
