// @vitest-environment jsdom
// Statistika malých sudů: stočeno, vyškrtnuto (nebyl sud) a zrušeno červeně (2. 12. 2026:
// „…kolik jich mohlo být objednaných, kdybychom měli malých obalů víc").
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import StatistikaMalychSudu from './StatistikaMalychSudu';

const obaly = [{ id: 'k20', kind: 'keg', volume_l: 20 }, { id: 'k15', kind: 'keg', volume_l: 15 }];
const piva = [{ id: 'b12', name: '12° Světlá' }];

function vykresli(vyskrtnute: Parameters<typeof StatistikaMalychSudu>[0]['vyskrtnute']) {
  return render(
    <StatistikaMalychSudu
      orders={[
        { id: 'o1', place_name: 'Radek', delivery_date: '2026-12-03', status: 'nova', is_delivered: true },
        { id: 'o2', place_name: 'Maneo', delivery_date: '2026-12-04', status: 'storno' },
      ]}
      orderItems={[
        { order_id: 'o1', beer_id: 'b12', package_id: 'k15', quantity: 1 },
        { order_id: 'o2', beer_id: 'b12', package_id: 'k20', quantity: 2 },
      ]}
      obaly={obaly}
      piva={piva}
      dnes="2026-12-10"
      stoceni={[{ entry_date: '2026-12-02', package_id: 'k15', quantity: 4 }]}
      vyskrtnute={vyskrtnute}
    />,
  );
}
const dlazdice = (skupina: HTMLElement, popisek: string) =>
  within(skupina).getByText(popisek).nextElementSibling?.textContent;

describe('Statistika malých sudů — co chybělo', () => {
  it('objednáno / stočeno / odesláno a červeně vyškrtnuto, zrušeno; mohlo být = objednáno + vyškrtnuto + zrušeno', () => {
    vykresli([{ den: '2026-12-03', package_id: 'k15', objem_l: 15, kusu: 2, place_name: 'Radek', beer_name: '12° Světlá' }]);
    const souhrn = screen.getByTestId('male-sudy-souhrn');
    expect(dlazdice(souhrn, 'Objednáno')).toBe('1');
    expect(dlazdice(souhrn, 'Stočeno')).toBe('4');
    expect(dlazdice(souhrn, 'Odesláno')).toBe('1');
    const chybelo = screen.getByTestId('male-sudy-chybelo');
    expect(dlazdice(chybelo, 'Vyškrtnuto')).toBe('2');
    expect(dlazdice(chybelo, 'Zrušeno')).toBe('2');
    expect(dlazdice(chybelo, 'Mohlo být')).toBe('5');
    const seznam = screen.getByTestId('male-sudy-vyskrtnute-zrusene');
    expect(seznam.textContent).toMatch(/Radek.*×2 · vyškrtnuto \(nebyl sud\)/);
    expect(seznam.textContent).toMatch(/Maneo.*×2 · zrušená objednávka/);
    const radky = within(screen.getByTestId('male-sudy-po-velikostech')).getAllByRole('row').map((r) => r.textContent);
    expect(radky).toContain('20 l000–2');
    expect(radky).toContain('15 l1412–');
    expect(screen.queryByText(/až správce spustí migraci/)).toBeNull();
  });

  it('tabulka vyškrtnutých je, jen zatím prázdná: žádná hláška o migraci', () => {
    vykresli([]);
    expect(screen.queryByText(/až správce spustí migraci/)).toBeNull();
    expect(dlazdice(screen.getByTestId('male-sudy-chybelo'), 'Vyškrtnuto')).toBe('0');
  });

  it('bez migrace (tabulka vyškrtnutých není) řekne, kde ji spustit; zrušené počítá dál', () => {
    vykresli(null);
    expect(screen.getByText(/až správce spustí migraci: Audit → Databázové migrace/)).toBeTruthy();
    expect(dlazdice(screen.getByTestId('male-sudy-chybelo'), 'Zrušeno')).toBe('2');
  });
});
