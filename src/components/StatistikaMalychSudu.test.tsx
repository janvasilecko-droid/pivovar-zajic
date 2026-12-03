// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatistikaMalychSudu from './StatistikaMalychSudu';

const obaly = [{ id: 'k20', kind: 'keg', volume_l: 20 }, { id: 'k50', kind: 'keg', volume_l: 50 }];
const piva = [{ id: 'b10', name: '10° Desítka' }];

describe('Statistika malých sudů', () => {
  it('ukáže kusy, obsah a odběratele', () => {
    render(
      <StatistikaMalychSudu
        orders={[{ id: 'o1', place_name: 'Radek', delivery_date: '2026-10-20', status: 'nova', is_delivered: true }]}
        orderItems={[{ order_id: 'o1', beer_id: 'b10', package_id: 'k20', quantity: 3 }, { order_id: 'o1', beer_id: 'b10', package_id: 'k50', quantity: 9 }]}
        obaly={obaly}
        piva={piva}
        dnes="2026-10-20"
      />,
    );
    expect(screen.getByText('Radek')).toBeTruthy();
    expect(screen.getAllByText('10° Desítka').length).toBeGreaterThan(0);
    expect(screen.getByText(/3 ks · 60 l/)).toBeTruthy();
    // velký sud (50 l) se do malých nepočítá
    expect(screen.queryByText(/9 ks/)).toBeNull();
  });
  // 27. 11. 2026: „DaD … jen se počítá objem, ale ne obaly.“
  it('odběratel s vlastními sudy (Duck and Dog): u jména jen „vlastní sudy · litry“, do počtu sudů nejde, vysvětlivka je', () => {
    render(
      <StatistikaMalychSudu
        orders={[
          { id: 'o1', place_name: 'Radek', delivery_date: '2026-10-20', status: 'nova', is_delivered: true },
          { id: 'o2', place_name: 'Duck and Dog', delivery_date: '2026-10-20', status: 'nova', is_delivered: true },
        ]}
        orderItems={[{ order_id: 'o1', beer_id: 'b10', package_id: 'k20', quantity: 3 }, { order_id: 'o2', beer_id: 'b10', package_id: 'k20', quantity: 4 }]}
        obaly={obaly}
        piva={piva}
        dnes="2026-10-20"
      />,
    );
    expect(screen.getByText(/3 ks · 60 l/)).toBeTruthy();                       // Radek
    expect(screen.getByTestId('sudy-vlastni').textContent).toBe('vlastní sudy · 80 l');
    expect(screen.queryByText(/4 ks/)).toBeNull();                                // DaD není v počtu sudů
    expect(screen.getByTestId('sudy-vlastni-poznamka').textContent).toMatch(/jejich sudy ne/);
    // Dlaždice nahoře (od 2. 12. 2026 Objednáno / Stočeno / Odesláno): Objednáno 3 a Odesláno 3 (jen Radek),
    // litry pod Objednáno 140 (všechno — i pivo v sudech DaD).
    const dlazdice = (popisek: string) => screen.getAllByText(popisek).find((e) => e.tagName === 'DIV')?.nextElementSibling?.textContent;
    expect(dlazdice('Objednáno')).toBe('3');
    expect(dlazdice('Odesláno')).toBe('3');
    expect(screen.getByText('140 l')).toBeTruthy();
  });
  it('období jen s Duck and Dog: žádné „prázdné“ hlášení, ukáže litry', () => {
    render(
      <StatistikaMalychSudu
        orders={[{ id: 'o2', place_name: 'Duck and Dog', delivery_date: '2026-10-20', status: 'nova', is_delivered: true }]}
        orderItems={[{ order_id: 'o2', beer_id: 'b10', package_id: 'k20', quantity: 4 }]}
        obaly={obaly}
        piva={piva}
        dnes="2026-10-20"
      />,
    );
    expect(screen.queryByText(/žádné malé sudy/)).toBeNull();
    expect(screen.getByTestId('sudy-vlastni').textContent).toBe('vlastní sudy · 80 l');
  });
  it('bez malých sudů ukáže prázdný stav', () => {
    render(<StatistikaMalychSudu orders={[]} orderItems={[]} obaly={obaly} piva={piva} dnes="2026-10-20" />);
    expect(screen.getByText(/žádné malé sudy/)).toBeTruthy();
  });

  // 3. 12. 2026: „Jaktože je stočeno víc než objednáno o tolik" — sudy odběratelů s vlastními sudy zvlášť.
  it('dlaždice „Do sudů odběratelů": jejich objednané sudy, po odběratelích a velikostech; věta s počtem označených řádků stáčení', () => {
    render(
      <StatistikaMalychSudu
        orders={[
          { id: 'o1', place_name: 'Radek', delivery_date: '2026-10-20', status: 'nova', is_delivered: true },
          { id: 'o2', place_name: 'Duck and Dog', delivery_date: '2026-10-20', status: 'nova', is_delivered: true },
          { id: 'o3', place_name: 'MARTIN', delivery_date: '2026-10-21', status: 'nova', is_delivered: false },
        ]}
        orderItems={[
          { order_id: 'o1', beer_id: 'b10', package_id: 'k20', quantity: 3 },
          { order_id: 'o2', beer_id: 'b10', package_id: 'k20', quantity: 4 },
          { order_id: 'o3', beer_id: 'b10', package_id: 'k20', quantity: 2 },
        ]}
        obaly={obaly}
        piva={piva}
        dnes="2026-10-22"
        stoceni={[
          { entry_date: '2026-10-19', package_id: 'k20', quantity: 9 },
          { entry_date: '2026-10-19', package_id: 'k20', quantity: 1, note: 'do sudů odběratele (Duck and Dog)' },
        ]}
      />,
    );
    const dlazdice = screen.getByTestId('male-sudy-odberatele');
    expect(dlazdice.textContent).toContain('Do sudů odběratelů6');
    expect(dlazdice.textContent).toContain('objednali odběratelé s vlastními sudy: Duck and Dog 4, MARTIN 2 · 20 l: 6');
    expect(screen.getByTestId('male-sudy-odberatele-veta').textContent).toContain('V tomhle období je označený 1 sud (ve stočeném nejsou).');
    // Objednáno jen naše (Radek 3), stočeno bez označeného řádku (9).
    const cislo = (popisek: string) => screen.getAllByText(popisek).find((e) => e.tagName === 'DIV')?.nextElementSibling?.textContent;
    expect(cislo('Objednáno')).toBe('3');
    expect(cislo('Stočeno')).toBe('9');
  });

  it('věta o označených: tvary podle počtu; bez sudů odběratelů a bez označených řádků se dlaždice neukáže', () => {
    const vykresli = (oznaceno: number, sDaD = true) => render(
      <StatistikaMalychSudu
        orders={[{ id: 'o1', place_name: 'Radek', delivery_date: '2026-10-20', status: 'nova' }, ...(sDaD ? [{ id: 'o2', place_name: 'Duck and Dog', delivery_date: '2026-10-20', status: 'nova' }] : [])]}
        orderItems={[{ order_id: 'o1', beer_id: 'b10', package_id: 'k20', quantity: 3 }, ...(sDaD ? [{ order_id: 'o2', beer_id: 'b10', package_id: 'k20', quantity: 9 }] : [])]}
        obaly={obaly} piva={piva} dnes="2026-10-22"
        stoceni={oznaceno ? [{ entry_date: '2026-10-19', package_id: 'k20', quantity: oznaceno, note: 'do sudů odběratele (Duck and Dog)' }] : []}
      />,
    );
    const veta = () => screen.getByTestId('male-sudy-odberatele-veta').textContent;
    let r = vykresli(0);
    expect(veta()).toContain('V tomhle období zatím není označený žádný (ve stočeném nejsou).');
    r.unmount();
    r = vykresli(3);
    expect(veta()).toContain('jsou označené 3 sudy');
    r.unmount();
    r = vykresli(7);
    expect(veta()).toContain('je označených 7 sudů');
    r.unmount();
    r = vykresli(5);
    expect(veta()).toContain('je označených 5 sudů');
    r.unmount();
    // Označený řádek bez objednávky odběratele v období: dlaždice ukáže 0 a větu.
    r = vykresli(2, false);
    expect(screen.getByTestId('male-sudy-odberatele').textContent).toContain('Do sudů odběratelů0');
    r.unmount();
    vykresli(0, false);
    expect(screen.queryByTestId('male-sudy-odberatele')).toBeNull();
  });
});
