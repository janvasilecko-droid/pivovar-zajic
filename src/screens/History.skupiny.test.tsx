// Statistika → Odběratelé: skupiny závozu a celek pro „Podíl z celku" (majitel 14. 12. 2026:
// „musíš přiřadit, jak jsou v objednávkách — pro Radka jde i Jona, Sklad…"). Data jsou vymyšlená.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { RadekArchivuDb } from '../lib/archivStatistiky';

const tabulky = vi.hoisted(() => ({} as Record<string, unknown[]>));
const archiv = vi.hoisted(() => ({ radky: [] as RadekArchivuDb[] }));
const props = vi.hoisted(() => ({ odberatele: null as null | Record<string, any> }));

vi.mock('../lib/auth', () => ({ useAuth: () => ({}) }));
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: async (t: string) => ({ data: tabulky[t] ?? [], error: null }),
}));
vi.mock('../lib/supabase', () => {
  const dotaz = (data: unknown[]) => {
    const api: any = {
      eq: (k: string, v: unknown) => dotaz(data.filter((r) => (r as Record<string, unknown>)[k] === v)),
      order: () => api,
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok),
    };
    return api;
  };
  return {
    supabase: { from: (t: string) => ({ select: () => dotaz(tabulky[`db_${t}`] ?? []) }) },
    fetchAllRows: (t: string) => {
      const data = ['place_aliases', 'archiv_odberatele'].includes(t) ? (tabulky[`db_${t}`] ?? []) : [];
      return { order: () => Promise.resolve({ data, error: null }), then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) };
    },
    useRealtime: () => {},
  };
});
vi.mock('../lib/archivStatistiky', async (orig) => ({
  ...(await orig<object>()),
  nactiArchivStatistik: async () => archiv.radky,
}));
vi.mock('../components/StatistikaVystav', async (orig) => ({ ...(await orig<object>()), default: () => <div data-testid="vystav" /> }));
vi.mock('../components/StatistikaOdberatelu', () => ({ default: (p: Record<string, any>) => { props.odberatele = p; return <div data-testid="odberatele" />; } }));

import History from './History';

const r = (o: Partial<RadekArchivuDb>): RadekArchivuDb => ({
  zdroj: 'keg', den: '2026-03-03', pivo: '12° Světlá', beer_id: 'b12', limonada: false, odberatel_text: null,
  druh_obalu: 'keg', objem_l: 50, kusu: 2, ...o,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-02T10:00:00+01:00'));
  props.odberatele = null;
  tabulky.db_beers = [{ id: 'b12', name: '12° Světlá', is_active: true, sort_order: 1 }];
  tabulky.db_packages = [
    { id: 'k50', label: '50l', kind: 'keg', volume_l: 50, sort_order: 1 },
    { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1, sort_order: 2 },
  ];
  // Katalog míst: Radek je hlavní odběratel, Jona a Dadali mají skupinu závozu „Radek"; Samotář žádnou.
  tabulky.db_places = [
    { id: 'p-radek', name: 'Radek', delivery_group: null },
    { id: 'p-jona', name: 'Jona', delivery_group: 'Radek' },
    { id: 'p-dadali', name: 'Dadali', delivery_group: 'Radek' },
    { id: 'p-sam', name: 'Samotář', delivery_group: null },
  ];
  tabulky.db_place_aliases = [];
  tabulky.db_archiv_odberatele = [];
  tabulky.kegging = [{ entry_date: '2026-11-10', beer_id: 'b12', package_id: 'k50', quantity: 3 }];
  tabulky.bottling = [{ entry_date: '2026-11-11', beer_id: 'b12', package_id: 'l1', quantity: 60 }];
  tabulky.orders = [
    { id: 'a1', place_name: 'Radek', delivery_date: '2026-11-05', order_date: '2026-11-01', status: 'nova' },
    { id: 'a2', place_name: 'Jona', delivery_date: '2026-11-06', order_date: '2026-11-02', status: 'nova' },
    { id: 'a3', place_name: 'Jona', delivery_date: '2026-11-12', order_date: '2026-11-02', status: 'storno' },
    { id: 'a4', place_name: 'Samotář', delivery_date: '2026-11-07', order_date: '2026-11-03', status: 'nova' },
  ];
  tabulky.order_items = [
    { id: 'i1', order_id: 'a1', beer_id: 'b12', package_id: 'k50', quantity: 2 },
    { id: 'i2', order_id: 'a2', beer_id: 'b12', package_id: 'k50', quantity: 1 },
    { id: 'i3', order_id: 'a3', beer_id: 'b12', package_id: 'k50', quantity: 9 },
    { id: 'i4', order_id: 'a4', beer_id: 'b12', package_id: 'l1', quantity: 5 },
  ];
  archiv.radky = [
    r({ zdroj: 'objednavky', odberatel_text: 'Dadali', den: '2026-02-10' }),
    r({ zdroj: 'objednavky', odberatel_text: 'Nikdo Neznámý', den: '2026-02-11' }),
  ];
});

describe('Statistika → Odběratelé: skupiny závozu a celek', () => {
  it('Jona a Dadali (skupina závozu Radek) se počítají pod Radka, i ze starých tabulek; Samotář zůstává', async () => {
    render(<History initialSubTab="odberatele" />);
    await waitFor(() => expect(props.odberatele?.orders?.length).toBe(5));
    // Pořadí: archiv (Dadali), pak appka (Radek, Jona, Jona-storno, Samotář)
    expect(props.odberatele!.orders.map((o: any) => [o.id, o.place_name])).toEqual([
      ['archiv:obj:0', 'Radek'], ['a1', 'Radek'], ['a2', 'Radek'], ['a3', 'Radek'], ['a4', 'Samotář'],
    ]);
    expect([...props.odberatele!.sloucena.entries()]).toEqual([['Radek', ['Dadali', 'Jona']]]);
  });

  it('celek pro podíl: všechny objednávky i s nepřiřazeným jménem, zápisy stáčení z appky i tabulek, počet nepřiřazených jmen', async () => {
    render(<History initialSubTab="odberatele" />);
    await waitFor(() => expect(props.odberatele?.celek?.objednavky?.length).toBe(6));
    const celek = props.odberatele!.celek;
    // Všech šest objednávek (Nikdo Neznámý je jen v celku), jména nepřepsaná — celek jménem nerozlišuje
    expect(celek.objednavky.map((o: any) => o.place_name)).toEqual(['Dadali', 'Nikdo Neznámý', 'Radek', 'Jona', 'Jona', 'Samotář']);
    expect(celek.polozky.length).toBe(6);
    expect(celek.sudy.map((x: any) => [x.entry_date, x.quantity])).toEqual([['2026-11-10', 3]]);
    expect(celek.lahve.map((x: any) => [x.entry_date, x.quantity])).toEqual([['2026-11-11', 60]]);
    expect(celek.neprirazenych).toBe(1);
  });

  it('bez skupin v katalogu (stará databáze) se nic nesloučí', async () => {
    tabulky.db_places = [{ id: 'p-radek', name: 'Radek' }, { id: 'p-jona', name: 'Jona' }, { id: 'p-dadali', name: 'Dadali' }];
    render(<History initialSubTab="odberatele" />);
    await waitFor(() => expect(props.odberatele?.orders?.length).toBe(5));
    expect(props.odberatele!.orders.map((o: any) => o.place_name)).toEqual(['Dadali', 'Radek', 'Jona', 'Jona', 'Samotář']);
    expect(props.odberatele!.sloucena.size).toBe(0);
  });
});
