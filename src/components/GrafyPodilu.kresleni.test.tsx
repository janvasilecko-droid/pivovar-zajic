// Grafy podílu odběratelů — skutečné vykreslení sloupců (14. 12. 2026). V ostatních testech recharts bez rozměrů nic
// nekreslí, a tak se jednou stalo, že popisky nad sloupci grafu „Podíl vybraných po měsících" zmizely úplně a žádný test
// si nevšiml (měsíc bez odběru nemá sloupec a pořadí popisků se posune; recharts navíc nepředá do kreslící funkce řádek
// dat). Tady má graf pevnou velikost, takže se opravdu nakreslí a čte se text, který v SVG je. Vymyšlená data.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cloneElement, type ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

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
import { sirkaTextu } from '../lib/sirkaTextu';

const OBALY = new Map<string, Obal>([
  ['k30', { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 }],
  ['l1', { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 }],
]);
const obj = (id: string, place_name: string, den: string): ObjednavkaOdberatele => ({ id, place_name, delivery_date: den, order_date: den, status: 'nova' });
const pol = (order_id: string, quantity: number, package_id = 'k30'): PolozkaOdberatele => ({ order_id, package_id, quantity, beer_id: 'b12' });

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

// Popisky za sloupci žebříčku čtou stejné zaokrouhlení jako tabulky (jedno zaokrouhlení, ne dvě za sebou).
const popiskyZebricku = (kontejner: HTMLElement) => Array.from(kontejner.querySelectorAll('[data-testid="graf-zebricek"] .recharts-label-list text'))
  .map((t) => (t.textContent ?? '').split(NBSP).join(' '));

describe('GrafyPodilu — popisky žebříčku (skutečně nakreslené)', () => {
  it('podíl se zaokrouhluje jednou: 10,48 % je „10 %“ (ne „11 %“ po dvojím zaokrouhlení přes 10,5) a sedí s tabulkou', () => {
    // Alfa 1 048 l lahví, Beta 8 952 l lahví → dohromady 10 000 l; Alfa 10,48 %, Beta 89,52 %
    const objednavky = [obj('a', 'Alfa', '2025-05-05'), obj('b', 'Beta', '2025-05-06')];
    const polozky = [pol('a', 1048, 'l1'), pol('b', 8952, 'l1')];
    const { container } = render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: [] })} dnes="2026-12-14" />);
    expect(popiskyZebricku(container)).toEqual(['90 %', '10 %']);
    const alfa = (screen.getByTestId('graf-zebricek-radek-Alfa').textContent ?? '').split(NBSP).join(' ');
    expect(alfa).toContain('10 %');
    expect(alfa).not.toContain('11 %');
  });

  it('Sudy × lahve: popisek má každý řádek — „jen sudy“, „1,6 % lahve“, „jen lahve“ (nic se nezdvojí)', () => {
    // Alfa jen sudy (2× 30 l), Beta 60 l sudů + 1 l lahví (1,6 % lahví), Gama jen lahve (50 l)
    const objednavky = [obj('a', 'Alfa', '2025-05-05'), obj('b', 'Beta', '2025-05-06'), obj('g', 'Gama', '2025-05-07')];
    const polozky = [pol('a', 3), pol('b', 2), pol('b', 1, 'l1'), pol('g', 50, 'l1')];
    const { container } = render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: [] })} dnes="2026-12-14" />);
    fireEvent.click(screen.getByRole('button', { name: 'Sudy × lahve' }));
    const texty = Array.from(container.querySelectorAll('[data-testid="graf-zebricek"] .recharts-label-list text')).map((t) => (t.textContent ?? '').split(NBSP).join(' '));
    expect(texty.slice().sort()).toEqual(['1,6 % lahve', 'jen lahve', 'jen sudy']);
  });

  it('řádka sloučených odběratelů má na ose krátký název s počtem („Ostatní (2)“), ne uříznuté „Ostatní odběratel…“', () => {
    const objednavky: ObjednavkaOdberatele[] = [];
    const polozky: PolozkaOdberatele[] = [];
    for (let i = 1; i <= 12; i++) {
      objednavky.push(obj(`x${i}`, `Odb${String(i).padStart(2, '0')}`, '2025-05-05'));
      polozky.push(pol(`x${i}`, (13 - i) * 10, 'l1'));
    }
    const { container } = render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: [] })} dnes="2026-12-14" />);
    const osa = Array.from(container.querySelectorAll('[data-testid="graf-zebricek"] svg text')).map((t) => t.textContent ?? '');
    expect(osa).toContain('Ostatní (2)');
    expect(osa.some((t) => t.includes('odběratel…'))).toBe(false);
  });

  it('žebříček ukáže všechny vybrané, i když jich mimo deset největších je víc než deset (zvýrazněné sloupce = vybraní)', () => {
    const objednavky: ObjednavkaOdberatele[] = [];
    const polozky: PolozkaOdberatele[] = [];
    for (let i = 1; i <= 24; i++) {
      objednavky.push(obj(`d${i}`, `Odb${String(i).padStart(2, '0')}`, '2025-05-05'));
      polozky.push(pol(`d${i}`, (25 - i) * 10, 'l1'));
    }
    const vybrani = Array.from({ length: 14 }, (_, k) => `Odb${String(k + 11).padStart(2, '0')}`);
    render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani })} dnes="2026-12-14" />);
    // 10 největších + 14 vybraných = 24 řádků, žádné „Ostatní“; v tabulce jsou vybraní označeni kroužkem
    expect(screen.queryByTestId('graf-zebricek-radek-ostatni')).toBeNull();
    const oznaceni = screen.getAllByText(/●/);
    expect(oznaceni.length).toBe(14);
  });
});

describe('GrafyPodilu — obrys popisků měsíců', () => {
  it('popisky nad sloupci mají obrys v barvě karty (čára průměru je nepřeškrtne)', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2026-12-14" />);
    const texty = Array.from(container.querySelectorAll('[data-testid="graf-mesice"] .recharts-label-list text'));
    expect(texty.length).toBeGreaterThan(0);
    for (const t of texty) {
      expect(t.getAttribute('paint-order')).toBe('stroke');
      expect(Number(t.getAttribute('stroke-width'))).toBeGreaterThan(0);
    }
  });
});

describe('GrafyPodilu — jména odběratelů u osy (skutečně nakreslená)', () => {
  const JMENA = ['Restaurace a penzion U Zlatého Lva', 'Lokálka Říčany', 'HOSPODA NA VÝHLEDECH SPOLEK PŘÁTEL PIVA', 'WWWWWWWWWWWWWWWWWWWWWWWW'];
  const osa = (kontejner: HTMLElement) => Array.from(kontejner.querySelectorAll('[data-testid="graf-zebricek"] .recharts-yAxis-tick-labels text')).map((t) => {
    const tspany = Array.from(t.querySelectorAll('tspan'));
    return tspany.length > 0 ? tspany.map((r) => r.textContent ?? '') : [t.textContent ?? ''];
  });
  const vykresliJmena = () => {
    const objednavky = JMENA.map((j, i) => obj(`j${i}`, j, '2025-05-05'));
    const polozky = JMENA.map((_, i) => pol(`j${i}`, (JMENA.length - i) * 10, 'l1'));
    return render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: [] })} dnes="2026-12-14" />);
  };

  it('dlouhé jméno se zalomí na dva řádky (podle šířky písma), krátké zůstane na jednom a žádný řádek není širší než osa', () => {
    const { container } = vykresliJmena();
    const radky = osa(container);
    expect(radky.length).toBe(JMENA.length);
    const podleJmena = (zacatek: string) => radky.find((r) => r[0].startsWith(zacatek))!;
    expect(podleJmena('Restaurace')).toEqual(['Restaurace a', expect.stringMatching(/^penzion U Zlat/)]);
    expect(podleJmena('Lokálka')).toEqual(['Lokálka Říčany']);
    for (const r of radky) {
      expect(r.length).toBeLessThanOrEqual(2);
      // osa je široká 118 px, od ní odsazení 4 px od sloupců → řádek smí mít nejvýš 114 px
      for (const t of r) expect(sirkaTextu(t, 11)).toBeLessThanOrEqual(114);
    }
  });

  it('jedno dlouhé slovo velkých písmen se zkrátí „…“ a vejde se; jméno zkrácené v grafu je celé v tabulce pod ním', () => {
    const { container } = vykresliJmena();
    const siroke = osa(container).find((r) => r[0].startsWith('WWW'))!;
    expect(siroke.length).toBe(1);
    expect(siroke[0].endsWith('…')).toBe(true);
    for (const j of JMENA) expect(screen.getByTestId('graf-zebricek-tabulka').textContent).toContain(j);
  });
});
