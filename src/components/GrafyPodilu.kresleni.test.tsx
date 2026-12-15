// Grafy podílu odběratelů — skutečné vykreslení sloupců (14. 12. 2026). V ostatních testech recharts bez rozměrů nic
// nekreslí, a tak se jednou stalo, že popisky nad sloupci grafu „Podíl vybraných po měsících" zmizely úplně a žádný test
// si nevšiml (měsíc bez odběru nemá sloupec a pořadí popisků se posune; recharts navíc nepředá do kreslící funkce řádek
// dat). Tady má graf pevnou velikost, takže se opravdu nakreslí a čte se text, který v SVG je. Vymyšlená data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cloneElement, useEffect, type ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

// Šířka, kterou „naměřil“ ResponsiveContainer (v prohlížeči přes ResizeObserver a `onResize`). null = nenaměřeno: graf se
// nakreslí na 360 px, ale popisky o šířce plátna nevědí a nic nevynechávají (jako v ostatních testech).
const plato = vi.hoisted(() => ({ sirka: null as number | null }));

vi.mock('recharts', async (importOriginal) => {
  const mod = await importOriginal<typeof import('recharts')>();
  return {
    ...mod,
    ResponsiveContainer: ({ children, onResize }: { children: ReactElement; onResize?: (sirka: number, vyska: number) => void }) => {
      useEffect(() => { if (plato.sirka !== null) onResize?.(plato.sirka, 220); });
      return cloneElement(children, { width: plato.sirka ?? 360, height: 220 });
    },
  };
});

import GrafyPodilu from './GrafyPodilu';
import { barvyGrafu } from './StatistikaVystav';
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

// Popisky sousedních měsíců se nesmí dotýkat (revize 14. 12. 2026: na telefonu se „62 %“ a „57 %“ u posledního ukončeného
// a běžícího měsíce překrývaly o dva pixely, u delšího období ležely přes sebe). Plátno se tu „naměří“ jako v prohlížeči.
const polohyPopisku = (kontejner: HTMLElement) => Array.from(kontejner.querySelectorAll('[data-testid="graf-mesice"] .recharts-label-list text'))
  .map((t) => ({ text: t.textContent ?? '', x: Number(t.getAttribute('x')) }));
const dotykajiSe = (a: { text: string; x: number }, b: { text: string; x: number }) => Math.abs(a.x - b.x) < (sirkaTextu(a.text, 10) + sirkaTextu(b.text, 10)) / 2 + 3;

describe('GrafyPodilu — popisky grafu po měsících se nepřekrývají (skutečně nakreslené)', () => {
  afterEach(() => { plato.sirka = null; });

  it('na telefonu (360 px, dvanáct měsíců) se popisek běžícího měsíce vynechá, když by se dotýkal posledního ukončeného', () => {
    plato.sirka = 360;
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2025-07-15" />);
    // nejvyšší (březen, 100 %) a poslední ukončený (červen, 44 %) zůstanou; červenec (50 %) běží a leží hned vedle června
    expect(popisky(container).sort()).toEqual(['100 %', '44 %']);
    const polohy = polohyPopisku(container);
    expect(polohy.length).toBe(2);
    expect(dotykajiSe(polohy[0], polohy[1])).toBe(false);
  });

  it('bez změřené šířky plátna se nic nevynechává (jako dřív)', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2025-07-15" />);
    expect(popisky(container).sort()).toEqual(['100 %', '44 %', '50 %']);
  });

  it('na širokém plátně (počítač) mají popisek všechny tři měsíce a žádné dva se nedotýkají', () => {
    plato.sirka = 900;
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2025-07-15" />);
    expect(popisky(container).sort()).toEqual(['100 %', '44 %', '50 %']);
    const polohy = polohyPopisku(container);
    for (let i = 0; i < polohy.length; i++) for (let j = i + 1; j < polohy.length; j++) expect(dotykajiSe(polohy[i], polohy[j])).toBe(false);
  });

  it('dva roky měsíců na telefonu: žádné dva popisky se nedotýkají', () => {
    plato.sirka = 360;
    const { container } = render(<GrafyPodilu vstup={vstup({ od: '2024-01-01', do: '2025-12-31' })} dnes="2025-07-15" />);
    const polohy = polohyPopisku(container);
    expect(polohy.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < polohy.length; i++) for (let j = i + 1; j < polohy.length; j++) expect(dotykajiSe(polohy[i], polohy[j])).toBe(false);
  });

  it('vynechaný popisek nic neubere z čísel: hodnota měsíce je dál v tabulce „Čísla po měsících“', () => {
    plato.sirka = 360;
    render(<GrafyPodilu vstup={vstup()} dnes="2025-07-15" />);
    expect(screen.getByTestId('graf-mesic-2025-07').textContent).toContain('50 %');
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
    const oznaceni = Array.from(screen.getByTestId('graf-zebricek-tabulka').querySelectorAll('tbody [aria-hidden="true"]')).filter((e) => e.textContent?.includes('●'));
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
      // osa je široká 118 px; z ní 2 px mezera ticku a 4 px odsazení textu od sloupců → řádek smí mít nejvýš 112 px
      // (komponenta si navíc nechává 4 px rezervu proti zaokrouhlení, takže skutečně nejvýš 108 px)
      for (const t of r) expect(sirkaTextu(t, 11)).toBeLessThanOrEqual(112);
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

describe('GrafyPodilu — čitelnost sloupců a přístupnost grafů (skutečně nakreslené)', () => {
  const sloupce = (kontejner: HTMLElement, karta: string) => Array.from(kontejner.querySelectorAll(`[data-testid="${karta}"] .recharts-bar-rectangle path`));

  it('šedé sloupce žebříčku mají obrys (výplň sama proti kartě nestačí), zvýrazněný modrý ho nemá', () => {
    // Alfa vybraný (modrý), Beta a Gama šedé
    const objednavky = [obj('a', 'Alfa', '2025-05-05'), obj('b', 'Beta', '2025-05-06'), obj('g', 'Gama', '2025-05-07')];
    const polozky = [pol('a', 30, 'l1'), pol('b', 20, 'l1'), pol('g', 10, 'l1')];
    const { container } = render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: ['Alfa'] })} dnes="2026-12-14" />);
    const cesty = sloupce(container, 'graf-zebricek');
    expect(cesty.length).toBe(3);
    expect(Number(cesty[0].getAttribute('stroke-width') ?? 0)).toBe(0);
    for (const c of cesty.slice(1)) {
      expect(c.getAttribute('stroke')).toBeTruthy();
      expect(Number(c.getAttribute('stroke-width'))).toBeGreaterThan(0);
    }
  });

  it('vybraný odběratel má ve sloupcích žebříčku barvu „Vybraní“ z legendy, ostatní jinou', () => {
    // Alfa 30 l, Beta 20 l, Gama 10 l → sloupce od největšího; vybraná je prostřední (Beta)
    const objednavky = [obj('a', 'Alfa', '2025-05-05'), obj('b', 'Beta', '2025-05-06'), obj('g', 'Gama', '2025-05-07')];
    const polozky = [pol('a', 30, 'l1'), pol('b', 20, 'l1'), pol('g', 10, 'l1')];
    const { container } = render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: ['Beta'] })} dnes="2026-12-14" />);
    const barvy = sloupce(container, 'graf-zebricek').map((c) => c.getAttribute('fill'));
    expect(barvy.length).toBe(3);
    const vybrana = barvyGrafu().RADA[0];
    expect(barvy[1]).toBe(vybrana);
    expect(barvy[0]).not.toBe(vybrana);
    expect(barvy[2]).not.toBe(vybrana);
    // totéž říká legenda: první barva je „Vybraní“
    const jakoStyl = (barva: string) => { const e = document.createElement('i'); e.style.backgroundColor = barva; return e.style.backgroundColor; };
    const vzorek = screen.getByTestId('graf-legenda').querySelector('li span') as HTMLElement;
    expect(screen.getByTestId('graf-legenda').textContent).toContain('Vybraní');
    expect(vzorek.style.backgroundColor).toBe(jakoStyl(vybrana));
  });

  it('měsíc, který ještě běží, je světlejší a má čárkovaný obrys v plné barvě; ukončené měsíce ne', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2025-07-15" />);
    const cesty = sloupce(container, 'graf-mesice');
    const carkovane = cesty.filter((c) => c.getAttribute('stroke-dasharray'));
    expect(carkovane.length).toBe(1); // červenec
    expect(carkovane[0].getAttribute('fill-opacity')).toBe('0.45');
    expect(cesty.filter((c) => !c.getAttribute('stroke-dasharray')).every((c) => !c.getAttribute('stroke') || Number(c.getAttribute('stroke-width') ?? 0) === 0)).toBe(true);
    const { container: kontejner2 } = render(<GrafyPodilu vstup={vstup()} dnes="2026-12-14" />);
    expect(sloupce(kontejner2, 'graf-mesice').filter((c) => c.getAttribute('stroke-dasharray')).length).toBe(0);
  });

  it('každý graf má v SVG název a popis, který odkáže na tabulku s čísly (čtečka je ohlásí)', () => {
    const { container } = render(<GrafyPodilu vstup={vstup()} dnes="2026-12-14" />);
    const grafy = Array.from(container.querySelectorAll('svg.recharts-surface[role="application"]')); // bez ikonek skryté legendy
    expect(grafy.length).toBe(2);
    for (const g of grafy) {
      expect((g.querySelector('title')?.textContent ?? '').length).toBeGreaterThan(10);
      expect(g.querySelector('desc')?.textContent ?? '').toMatch(/tabulce/);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Sudy × lahve' }));
    const sudyLahve = container.querySelector('[data-testid="graf-zebricek"] svg.recharts-surface[role="application"]');
    expect(sudyLahve?.querySelector('title')?.textContent).toMatch(/sudů a lahví/);
  });

  it('legenda mluví stejnými slovy jako osa: agregovaný řádek je „Ostatní (N)“ a v legendě „Ostatní (součet)“', () => {
    const objednavky: ObjednavkaOdberatele[] = [];
    const polozky: PolozkaOdberatele[] = [];
    for (let i = 1; i <= 12; i++) {
      objednavky.push(obj(`y${i}`, `Odb${String(i).padStart(2, '0')}`, '2025-05-05'));
      polozky.push(pol(`y${i}`, (13 - i) * 10, 'l1'));
    }
    const { container } = render(<GrafyPodilu vstup={vstup({ objednavky, polozky, vybrani: [] })} dnes="2026-12-14" />);
    const osa = Array.from(container.querySelectorAll('[data-testid="graf-zebricek"] .recharts-yAxis-tick-labels text')).map((t) => t.textContent ?? '');
    expect(osa).toContain('Ostatní (2)');
    expect((screen.getByTestId('graf-legenda').textContent ?? '')).toContain('Ostatní (součet)');
  });
});
