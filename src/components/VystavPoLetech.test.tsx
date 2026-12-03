// Výstav → porovnání let: sudy a lahve zvlášť — data jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import VystavPoLetech from './VystavPoLetech';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = [{ id: 'k50', label: '50l', kind: 'keg', volume_l: 50 }, { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 }];
const SUDY = [
  { entry_date: '2024-11-04', beer_id: 'b12', package_id: 'k50', quantity: 2 },
  { entry_date: '2025-05-05', beer_id: 'b12', package_id: 'k50', quantity: 10 },
  { entry_date: '2026-05-05', beer_id: 'b12', package_id: 'k50', quantity: 12 },
];
const LAHVE = [
  { entry_date: '2024-11-20', beer_id: 'b12', package_id: 'l1', quantity: 50 },
  { entry_date: '2025-06-06', beer_id: 'b12', package_id: 'l1', quantity: 100 },
  { entry_date: '2026-06-06', beer_id: 'b12', package_id: 'l1', quantity: 150 },
];
const radky = () => within(screen.getByTestId('porovnani-let-tabulka')).getAllByRole('row').map((r) => r.textContent);

describe('VystavPoLetech', () => {
  it('výstav ze sudů po letech; přepnutí na lahve počítá jen lahve (každé s vlastním začátkem zápisů)', () => {
    render(<VystavPoLetech sudy={SUDY} lahve={LAHVE} obaly={OBALY} dnes="2026-12-03" sArchivem />);
    expect(radky()).toEqual(['RokCelkemDo 3. 12.Proti loňsku', '2026zatím6 hl6 hl+20 %', '20255 hl5 hl–', '2024od 4. 11.1 hl1 hl–']);
    expect(screen.getByTestId('porovnani-let-poznamka').textContent).toContain('Do 30. 6. 2026 ze starých tabulek z Disku');
    fireEvent.click(screen.getByRole('button', { name: 'Do lahví' }));
    expect(radky()).toEqual(['RokCelkemDo 3. 12.Proti loňsku', '2026zatím1,5 hl1,5 hl+50 %', '20251 hl1 hl–', '2024od 20. 11.0,5 hl0,5 hl–']);
  });
});
