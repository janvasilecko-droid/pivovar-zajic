// Rozvoz → pole „Přehled na plochu" (okno Nakládka na ploše).
//
// Z provozu 1. 12. 2026, majitel: „Proč mi zmizelo co naložit?" Okno Nakládka
// z plochy zmizelo a uložené rozložení vypadalo přesně jako po odškrtnutí
// tohohle pole. Pole je hned vedle „Skrýt zavezené", odškrtnout šlo jedním
// klepnutím a nikde nezůstala stopa, kdy se to stalo.
//
// Teď: odškrtnutí se napřed zeptá a se změnou se zapíše, kdy k ní došlo.
// Zaškrtnutí zůstává na jedno klepnutí.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const h = vi.hoisted(() => ({
  profil: { id: 'u1', role: 'admin', home_layout: {} as Record<string, unknown> },
  patchProfile: vi.fn(),
  queue: vi.fn(),
  potvrd: vi.fn(async (..._a: unknown[]) => true),
  oznam: vi.fn(),
}));

vi.mock('../lib/supabase', async (puvodni) => {
  const skutecny = await puvodni<typeof import('../lib/supabase')>();
  /** Dotaz, který na cokoliv odpoví prázdným seznamem. */
  const dotaz = () => {
    const q: any = {
      then: (ok: any, ko: any) => Promise.resolve({ data: [], error: null }).then(ok, ko),
      single: () => Promise.resolve({ data: null, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
    };
    for (const m of ['select', 'order', 'limit', 'not', 'or', 'neq', 'gte', 'lte', 'gt', 'lt', 'is', 'filter', 'eq', 'in', 'insert', 'update', 'delete', 'upsert', 'range']) q[m] = () => q;
    return q;
  };
  return {
    ...skutecny,
    supabase: {
      from: vi.fn(() => dotaz()),
      rpc: vi.fn(async () => ({ data: null, error: null })),
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1' } } })) },
    },
    fetchAllRows: vi.fn(() => dotaz()),
    useRealtime: vi.fn(),
  };
});
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: vi.fn(async () => ({ data: [], error: null })),
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ profile: h.profil, user: { id: 'u1', email: 'spravce@pivovar.test' }, patchProfile: h.patchProfile }),
}));
vi.mock('../lib/profileSync', () => ({ queueHomeLayoutPatch: h.queue }));
vi.mock('../lib/toast', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/toast')>()),
  potvrd: h.potvrd,
  oznam: h.oznam,
}));

import Zavoz from './Zavoz';

async function otevriRozvoz(homeLayout: Record<string, unknown>) {
  h.profil = { id: 'u1', role: 'admin', home_layout: homeLayout };
  render(<Zavoz />);
  return (await screen.findByLabelText('Přehled na plochu')) as HTMLInputElement;
}

beforeEach(() => {
  h.patchProfile.mockClear();
  h.queue.mockClear();
  h.oznam.mockClear();
  h.potvrd.mockReset();
  h.potvrd.mockResolvedValue(true);
});

describe('Rozvoz → „Přehled na plochu"', () => {
  it('pole ukazuje, jestli je okno Nakládka na ploše', async () => {
    expect((await otevriRozvoz({ pages: [['nakladka', 'cellar']] })).checked).toBe(true);
  });

  it('zaškrtnutí projde hned, bez ptaní, a zapíše i čas', async () => {
    const pole = await otevriRozvoz({ pages: [['cellar']], scene: 'white' });
    expect(pole.checked).toBe(false);
    fireEvent.click(pole);
    await waitFor(() => expect(h.queue).toHaveBeenCalledTimes(1));
    expect(h.potvrd).not.toHaveBeenCalled();
    const zmena = h.queue.mock.calls[0][0];
    expect(zmena.nakladkaPozadavek).toBe('pridat');
    expect(zmena.nakladkaZmena.co).toBe('pridat');
    expect(Number.isNaN(Date.parse(zmena.nakladkaZmena.kdy))).toBe(false);
    // Do profilu jde totéž a zbytek rozložení zůstává.
    expect(h.patchProfile).toHaveBeenCalledWith({ home_layout: { pages: [['cellar']], scene: 'white', ...zmena } });
    expect(h.oznam).toHaveBeenCalledWith('Přehled nakládky bude nahoře na ploše.');
  });

  it('odškrtnutí se napřed zeptá — a říká, co se stane a jak to vrátit', async () => {
    const pole = await otevriRozvoz({ pages: [['nakladka', 'cellar']] });
    fireEvent.click(pole);
    await waitFor(() => expect(h.potvrd).toHaveBeenCalledTimes(1));
    const [text, volby] = h.potvrd.mock.calls[0] as [string, { titulek: string; potvrdit: string; zrusit: string }];
    expect(text).toContain('zmizí z plochy');
    expect(text).toContain('Vrátíš ho zaškrtnutím tady v Rozvozu');
    expect(volby).toEqual({ titulek: 'Schovat přehled nakládky z plochy?', potvrdit: 'Ano, schovat', zrusit: 'Nechat na ploše' });
  });

  it('odškrtnutí omylem: po „Nechat na ploše" se nezapíše nic a pole zůstane zaškrtnuté', async () => {
    h.potvrd.mockResolvedValue(false);
    const pole = await otevriRozvoz({ pages: [['nakladka', 'cellar']] });
    fireEvent.click(pole);
    await waitFor(() => expect(h.potvrd).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.queue).not.toHaveBeenCalled();
    expect(h.patchProfile).not.toHaveBeenCalled();
    expect(h.oznam).not.toHaveBeenCalled();
    expect(pole.checked).toBe(true);
  });

  it('odškrtnutí po „Ano, schovat" zapíše odebrání i čas', async () => {
    const pole = await otevriRozvoz({ pages: [['nakladka', 'cellar']] });
    fireEvent.click(pole);
    await waitFor(() => expect(h.queue).toHaveBeenCalledTimes(1));
    const zmena = h.queue.mock.calls[0][0];
    expect(zmena.nakladkaPozadavek).toBe('odebrat');
    expect(zmena.nakladkaZmena.co).toBe('odebrat');
    expect(h.patchProfile).toHaveBeenCalledWith({ home_layout: { pages: [['nakladka', 'cellar']], ...zmena } });
    expect(h.oznam).toHaveBeenCalledWith('Přehled nakládky z plochy zmizí.');
  });

  it('profil načtený znovu, zatímco je dotaz otevřený, se nepřepíše starou kopií', async () => {
    let rozhodni: (ano: boolean) => void = () => {};
    h.potvrd.mockImplementation(() => new Promise<boolean>((hotovo) => { rozhodni = hotovo; }));
    h.profil = { id: 'u1', role: 'admin', home_layout: { pages: [['nakladka', 'cellar']] } };
    const { rerender } = render(<Zavoz />);
    fireEvent.click(await screen.findByLabelText('Přehled na plochu'));
    await waitFor(() => expect(h.potvrd).toHaveBeenCalledTimes(1));
    // Dotaz visí; mezitím se profil načetl znovu — na jiném zařízení přibyla poznámka.
    h.profil = { id: 'u1', role: 'admin', home_layout: { pages: [['nakladka', 'cellar']], notes: [{ id: 'n1' }] } };
    rerender(<Zavoz />);
    rozhodni(true);
    await waitFor(() => expect(h.queue).toHaveBeenCalledTimes(1));
    const zmena = h.queue.mock.calls[0][0];
    expect(h.patchProfile).toHaveBeenCalledWith({
      home_layout: { pages: [['nakladka', 'cellar']], notes: [{ id: 'n1' }], ...zmena },
    });
  });
});
