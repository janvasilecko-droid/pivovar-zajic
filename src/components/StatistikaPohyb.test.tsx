// Statistika → Žebříčky: pohyb odběratelů a sezónnost — vykreslení nad malými daty
// (výpočty hlídá lib/statistikaVyvoj.test.ts) + koncentrace v Tržbách.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatistikaPohyb from './StatistikaPohyb';
import StatistikaTrzby from './StatistikaTrzby';

const OBALY = [{ id: 'k50', label: 'KEG 50 l', kind: 'keg', volume_l: 50 }];
const o = (id: string, jm: string, den: string) => ({ id, place_name: jm, delivery_date: den, order_date: den, status: 'nova' });

describe('StatistikaPohyb', () => {
  it('s krátkou historií řekne, že srovnání nejde, a u sezónnosti, že chybí úplný rok', () => {
    render(<StatistikaPohyb orders={[o('a', 'A', '2026-06-01')]} orderItems={[]} sudy={[]} obaly={OBALY} dnes="2026-12-14" />);
    expect(screen.getByText(/Srovnání zatím nejde/)).toBeTruthy();
    expect(screen.getByText(/není žádný úplný rok/)).toBeTruthy();
  });
  it('ukáže ztraceného a nového odběratele', () => {
    const orders = [o('z', 'Starý', '2024-12-10'), o('a', 'Ztracený', '2025-05-01'), o('b', 'Nový', '2026-06-01')];
    const orderItems = [{ order_id: 'a', package_id: 'k50', quantity: 4 }, { order_id: 'b', package_id: 'k50', quantity: 2 }];
    render(<StatistikaPohyb orders={orders} orderItems={orderItems} sudy={[]} obaly={OBALY} dnes="2026-12-14" />);
    expect(screen.getByTestId('pohyb-Ztracení').textContent).toContain('Ztracený');
    expect(screen.getByTestId('pohyb-Noví').textContent).toContain('Nový');
  });
});

describe('StatistikaTrzby — koncentrace', () => {
  it('ukáže podíl největšího odběratele', () => {
    const orders = [o('a', 'Velký', '2026-12-05'), o('b', 'Malý', '2026-12-06')];
    const items = [
      { order_id: 'a', beer_id: 'b1', package_id: 'k50', quantity: 3 },
      { order_id: 'b', beer_id: 'b1', package_id: 'k50', quantity: 1 },
    ];
    const cenik = [{ beer_id: 'b1', package_id: 'k50', price_per_unit: 1000, currency: 'CZK', valid_from: null, valid_to: null }];
    render(<StatistikaTrzby orders={orders} orderItems={items} cenik={cenik} dnes="2026-12-14" />);
    expect(screen.getByTestId('koncentrace-trzby').textContent).toContain('75 %');
  });
});
