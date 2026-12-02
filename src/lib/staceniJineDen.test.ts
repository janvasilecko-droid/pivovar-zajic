// „Jiné" (zápis na jiný den) ve stáčení KEG i lahví — majitel 2. 12. 2026.
// Obrazovky stáčení se kvůli jednomu tlačítku nerenderují (desítky tabulek);
// hlídá se, že přepínač dne dostává datum zápisu a jeho změnu.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const zdroj = (cesta: string) => readFileSync(new URL(cesta, import.meta.url), 'utf8');

describe('přepínač dne ve stáčení dostává datum zápisu („Jiné")', () => {
  for (const soubor of ['../screens/Kegging.tsx', '../screens/BottlingScreen.tsx']) {
    it(soubor.replace('../screens/', ''), () => {
      const t = zdroj(soubor);
      const od = t.indexOf('<PrepinacDne');
      expect(od).toBeGreaterThan(-1);
      const blok = t.slice(od, t.indexOf('/>', od));
      expect(blok).toContain('datum={{ den: date, dnes: businessDateISO(), zmen: setDate, uzamceno: jeMesicUzamcen(inventoryRows, date) }}');
    });
  }
});
