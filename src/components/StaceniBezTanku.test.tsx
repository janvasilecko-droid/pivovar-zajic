// Zadání 28. 9. 2026: stáčení, které by přečerpalo tank, se uloží bez tanku
// a na záložce „Stáčení bez tanku" se přiřadí ručně.
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const stav = vi.hoisted(() => ({ dnes: '2026-10-28' }));
vi.mock('../lib/businessDate', () => ({
  businessDateISO: () => stav.dnes,
  posunDen: (d: string, n: number) => {
    const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
  },
}));
vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../lib/toast', () => ({ chyba: vi.fn(), oznam: vi.fn(), potvrd: vi.fn() }));

import { StaceniBezTanku } from './StaceniBezTanku';

const tanks: any[] = [
  { id: 't1', label: 'Tank 1', current_beer_id: 'b12', current_beer_name: '12° Světlá', current_volume_l: 800 },
  { id: 't2', label: 'Tank 2', current_beer_id: 'b10', current_beer_name: '10° Výčepní', current_volume_l: 5000 },
];
const packages: any[] = [{ id: 'k50', label: 'KEG 50l', kind: 'keg', volume_l: 50 }];
const beers: any[] = [{ id: 'b12', name: '12° Světlá' }];

describe('StaceniBezTanku', () => {
  beforeEach(() => { stav.dnes = '2026-10-28'; });

  it('ukáže jen nedávné stáčení bez tanku a nabídne jen tank se stejným pivem', () => {
    render(
      <StaceniBezTanku
        kegging={[
          { id: 'k1', entry_date: '2026-10-27', beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k50', package_label: 'KEG 50l', quantity: 20, cellar_tank_id: null },
          { id: 'k2', entry_date: '2026-10-27', beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k50', package_label: 'KEG 50l', quantity: 5, cellar_tank_id: 't1' },
          { id: 'k3', entry_date: '2026-05-01', beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k50', package_label: 'KEG 50l', quantity: 7, cellar_tank_id: null },
        ]}
        tanks={tanks}
        beers={beers}
        packages={packages}
        onZmena={() => {}}
      />,
    );
    expect(screen.getByText('12° Světlá · KEG 50l × 20')).toBeTruthy();
    expect(screen.queryByText(/× 5$/)).toBeNull();
    expect(screen.queryByText(/× 7$/)).toBeNull();
    expect(screen.getByText(/1000 l/)).toBeTruthy();
    const select = screen.getByLabelText('Tank, ze kterého se stáčelo') as HTMLSelectElement;
    expect(select.value).toBe('t1');
    expect(select.options.length).toBe(1);
  });

  it('pivo, které není v žádném tanku, nenabídne tank s jiným pivem', () => {
    render(
      <StaceniBezTanku
        kegging={[{ id: 'k9', entry_date: '2026-10-27', beer_id: 'b11', beer_name: '10° Desítka', package_id: 'k50', package_label: 'KEG 50l', quantity: 3, cellar_tank_id: null }]}
        tanks={tanks}
        beers={beers}
        packages={packages}
        onZmena={() => {}}
      />,
    );
    expect(screen.queryByLabelText('Tank, ze kterého se stáčelo')).toBeNull();
    expect(screen.getByText('Toto pivo teď není v žádném tanku.')).toBeTruthy();
  });

  it('bez nepřiřazeného stáčení napíše, že nic nečeká', () => {
    render(<StaceniBezTanku kegging={[]} tanks={tanks} beers={beers} packages={packages} onZmena={() => {}} />);
    expect(screen.getByText(/Žádné stáčení nečeká na přiřazení k tanku/)).toBeTruthy();
  });

  // 16. 10. 2026 majitel: „limonády celkově nemají tank" — Citron tu svítil
  // a čekal na přiřazení k tanku, který pro něj neexistuje.
  it('limonáda (Citron) tank nemá, takže na přiřazení nečeká — ani když zápis nenese jméno piva', () => {
    render(
      <StaceniBezTanku
        kegging={[
          { id: 'l1', entry_date: '2026-10-27', beer_id: 'bcit', beer_name: 'Citron', package_id: 'k50', package_label: 'KEG 50l', quantity: 2, cellar_tank_id: null },
          { id: 'l2', entry_date: '2026-10-27', beer_id: 'bcit', beer_name: null, package_id: 'k50', package_label: 'KEG 50l', quantity: 3, cellar_tank_id: null },
          { id: 'k1', entry_date: '2026-10-27', beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k50', package_label: 'KEG 50l', quantity: 20, cellar_tank_id: null },
        ]}
        tanks={tanks}
        beers={[...beers, { id: 'bcit', name: 'Citron' }]}
        packages={packages}
        onZmena={() => {}}
      />,
    );
    expect(screen.getByText('12° Světlá · KEG 50l × 20')).toBeTruthy();
    expect(screen.queryByText(/Citron/)).toBeNull();
    expect(screen.getAllByLabelText('Tank, ze kterého se stáčelo')).toHaveLength(1);
  });

  it('jen limonády bez tanku → nic nečeká', () => {
    render(
      <StaceniBezTanku
        kegging={[{ id: 'l1', entry_date: '2026-10-27', beer_id: 'bcit', beer_name: 'Citron', package_id: 'k50', package_label: 'KEG 50l', quantity: 2, cellar_tank_id: null }]}
        tanks={tanks}
        beers={beers}
        packages={packages}
        onZmena={() => {}}
      />,
    );
    expect(screen.getByText(/Žádné stáčení nečeká na přiřazení k tanku/)).toBeTruthy();
  });

  it('zářijové stáčení se nenabízí — sklep začíná znovu od 1. 10. 2026 (lib/sklepOd.ts)', () => {
    render(
      <StaceniBezTanku
        kegging={[{ id: 'k8', entry_date: '2026-09-30', beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k50', package_label: 'KEG 50l', quantity: 4, cellar_tank_id: null }]}
        tanks={tanks}
        beers={beers}
        packages={packages}
        onZmena={() => {}}
      />,
    );
    expect(screen.queryByText(/× 4$/)).toBeNull();
  });
  // Majitel 2. 12. 2026: „ukazuj jen aktuální měsíc nebo měsíc předchozí,
  // starší schovej pod políčko Starší".
  const zaznam = (id: string, entry_date: string, quantity: number) =>
    ({ id, entry_date, beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k50', package_label: 'KEG 50l', quantity, cellar_tank_id: null });

  it('rovnou jen tento a minulý měsíc, starší po klepnutí na „Starší (N)", před začátkem sklepa nic', () => {
    stav.dnes = '2026-12-02';
    render(
      <StaceniBezTanku
        kegging={[zaznam('n1', '2026-11-01', 12), zaznam('o2', '2026-10-01', 14), zaznam('d1', '2026-12-01', 11), zaznam('z1', '2026-09-30', 15), zaznam('o1', '2026-10-31', 13)]}
        tanks={tanks}
        beers={beers}
        packages={packages}
        onZmena={() => {}}
      />,
    );
    expect(screen.getByText('12° Světlá · KEG 50l × 11')).toBeTruthy();
    expect(screen.getByText('12° Světlá · KEG 50l × 12')).toBeTruthy();
    expect(screen.queryByText(/× 13$/)).toBeNull();
    expect(screen.queryByText(/× 14$/)).toBeNull();
    expect(screen.getByText(/od 1\. 11\. 2026\), starší zápisy jsou pod tlačítkem Starší\./)).toBeTruthy();
    expect(screen.queryByTestId('bez-tanku-nedavne-nic')).toBeNull();

    const tlacitko = screen.getByTestId('bez-tanku-starsi');
    expect(tlacitko.textContent).toBe('Starší (2)');
    expect(tlacitko.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(tlacitko);
    expect(screen.getByText('12° Světlá · KEG 50l × 13')).toBeTruthy();
    expect(screen.getByText('12° Světlá · KEG 50l × 14')).toBeTruthy();
    expect(screen.queryByText(/× 15$/)).toBeNull();
    expect(tlacitko.textContent).toBe('Skrýt starší (2)');
    expect(tlacitko.getAttribute('aria-expanded')).toBe('true');
    // Nejnovější nahoře i ve starších.
    const poradi = screen.getAllByText(/^12° Světlá · KEG 50l × \d+$/).map((e) => e.textContent);
    expect(poradi).toEqual(['12° Světlá · KEG 50l × 11', '12° Světlá · KEG 50l × 12', '12° Světlá · KEG 50l × 13', '12° Světlá · KEG 50l × 14']);
    fireEvent.click(tlacitko);
    expect(screen.queryByText(/× 13$/)).toBeNull();
  });

  it('když za tento a minulý měsíc nic nečeká, řekne to a starší nechá pod tlačítkem', () => {
    stav.dnes = '2026-12-02';
    render(<StaceniBezTanku kegging={[zaznam('o1', '2026-10-20', 13)]} tanks={tanks} beers={beers} packages={packages} onZmena={() => {}} />);
    expect(screen.getByTestId('bez-tanku-nedavne-nic').textContent).toBe('Za tento a minulý měsíc nic nečeká.');
    expect(screen.queryByText(/× 13$/)).toBeNull();
    expect(screen.getByTestId('bez-tanku-starsi').textContent).toBe('Starší (1)');
  });

  it('bez starších žádné tlačítko „Starší"', () => {
    stav.dnes = '2026-12-02';
    render(<StaceniBezTanku kegging={[zaznam('n1', '2026-11-15', 12)]} tanks={tanks} beers={beers} packages={packages} onZmena={() => {}} />);
    expect(screen.getByText('12° Světlá · KEG 50l × 12')).toBeTruthy();
    expect(screen.queryByTestId('bez-tanku-starsi')).toBeNull();
    expect(screen.queryByText(/pod tlačítkem Starší/)).toBeNull();
  });
});
