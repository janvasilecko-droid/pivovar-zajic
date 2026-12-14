// Grafy podílu odběratelů — skutečné vykreslení sloupců (14. 12. 2026). V ostatních testech recharts bez rozměrů nic
// nekreslí, a tak se jednou stalo, že popisky nad sloupci grafu „Podíl vybraných po měsících" zmizely úplně a žádný test
// si nevšiml (měsíc bez odběru nemá sloupec a pořadí popisků se posune; recharts navíc nepředá do kreslící funkce řádek
// dat). Tady má graf pevnou velikost, takže se opravdu nakreslí a čte se text, který v SVG je. Vymyšlená data.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cloneElement, type ReactElement } from 'react';
import { render } from '@testing-library/react';

vi.mock('recharts', async (importOriginal) => {
  const mod = await importOriginal<typeof import('recharts')>();
  return {
    ...mod,
    ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 360, height: 220 }),
  };
});

import GrafyPodilu from './GrafyPodilu';
import type { Obal } from '../lib/statistika';
import type { ObjednavkaOdberatele, PolozkaOdberatele } from '../lib/statistikaOdberatele';
import type { VstupGrafu } from '../lib/podilGrafy';

const OBALY = new Map<string, Obal>([
  ['k30', { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 }],
]);
const obj = (id: string, place_name: string, den: string): ObjednavkaOdberatele => ({ id, place_name, delivery_date: den, order_date: den, status: 'nova' });
const pol = (order_id: string, quantity: number): PolozkaOdberatele => ({ order_id, package_id: 'k30', quantity, beer_id: 'b12' });

// Leden a únor bez odběru (sloupec nemají), březen: vybraný Alfa 90 l ze 90 l (100 %), duben: jen cizí odběr (0 %, sloupec
// nemá výšku), květen bez odběru, červen: Alfa 120 l ze 270 l (44 %), červenec: Alfa 30 l ze 60 l (50 %).
const OBJEDNAVKY = [
  obj('a1', 'Alfa', '2025-03-10'), obj('b1', 'Beta', '2025-04-10'),
  obj('a2', 'Alfa', '2025-06-02'), obj('b2', 'Beta', '2025-06-20'), obj('a3', 'Alfa', '2025-07-03'), obj('b3', 'Beta', '2025-07-04'),
];
const POLOZKY = [pol('a1', 3), pol('b1', 2), pol('a2', 4), pol('b2', 5), pol('a3', 1), pol('b3', 1)];

const vstup = (d: Partial<VstupGrafu> = {}): VstupGrafu => ({
  objednavky: OBJEDNAVKY, polozky: POLOZKY, obaly: OBALY, od: '2025-01-01', do: '2025-12-31', vybrani: ['Alfa'], ...d,
});

const NBSP = String.fromCharCode(160);
const popisky = (kontejner: HTMLElement) => Array.from(kontejner.querySelectorAll('[data-testid="graf-mesice"] .recharts-label-list text'))
  .map((t) => (t.textContent ?? '').split(NBSP).join(' '));

beforeEach(() => { try { localStorage.clear(); } catch { /* bez úložiště */ } });

describe('GrafyPodilu — popisky nad sloupci grafu po měsících (skutečně nakreslené)', () => {
  it('popisek má nejvyšší a poslední ukončený měsíc, i když předchozí měsíce sloupec nemají (posun pořadí)', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2026-12-14" />);
    // nejvyšší je březen (100 %), poslední ukončený měsíc s odběrem je červenec (50 %); duben (0 %) a červen (44 %) nemají popisek
    expect(popisky(container).sort()).toEqual(['100 %', '50 %']);
  });

  it('běžící měsíc má popisek taky (a poslední ukončený je ten před ním)', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2025-07-15" />);
    // běží červenec (50 %), nejvyšší ukončený je březen (100 %), poslední ukončený s odběrem je červen (44 %)
    expect(popisky(container).sort()).toEqual(['100 %', '44 %', '50 %']);
  });

  it('sloupce se kreslí jen u měsíců s nenulovým podílem (leden, únor, duben a květen sloupec nemají)', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2026-12-14" />);
    const sloupce = container.querySelectorAll('[data-testid="graf-mesice"] .recharts-bar-rectangle');
    expect(sloupce.length).toBe(3);
  });
});
