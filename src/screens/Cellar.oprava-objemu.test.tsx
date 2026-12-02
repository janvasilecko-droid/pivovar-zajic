// Sklep → ruční oprava objemu tanku a výtrata z ní (majitel 2. 12. 2026: „U sklepa
// dej možnost ručně opravit objem. Ty pak z toho můžeš počítat výtraty.").
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  DB: {} as Record<string, any[]>,
  chyby: {} as Record<string, { code?: string; message: string }>,
  chybyZapisu: {} as Record<string, { code?: string; message: string }>,
  zapsano: [] as string[],
  rpc: [] as { fn: string; par: any }[],
}));

vi.mock('../lib/supabase', async (puvodni) => {
  const skutecny = await puvodni<typeof import('../lib/supabase')>();
  type Filtr = (r: any) => boolean;
  function dotaz(tabulka: string) {
    const filtry: Filtr[] = [];
    const vysledek = () => (h.chyby[tabulka]
      ? { data: null, error: h.chyby[tabulka] }
      : { data: (h.DB[tabulka] ?? []).filter((r) => filtry.every((f) => f(r))), error: null });
    const q: any = {
      then: (ok: any, ko: any) => Promise.resolve(vysledek()).then(ok, ko),
      single: () => Promise.resolve({ data: vysledek().data?.[0] ?? null, error: null }),
      maybeSingle: () => Promise.resolve({ data: vysledek().data?.[0] ?? null, error: null }),
      eq: (k: string, v: unknown) => { filtry.push((r) => r[k] === v); return q; },
      in: (k: string, vs: unknown[]) => { filtry.push((r) => vs.includes(r[k])); return q; },
    };
    for (const m of ['select', 'order', 'limit', 'not', 'or', 'neq', 'gte', 'lte', 'gt', 'lt', 'is', 'filter']) q[m] = () => q;
    return q;
  }
  const supabase = {
    from: vi.fn((t: string) => {
      const q = dotaz(t);
      q.insert = (payload: any) => {
        h.zapsano.push(t);
        if (h.chybyZapisu[t]) return { select: () => Promise.resolve({ data: null, error: h.chybyZapisu[t] }) };
        const nove = (Array.isArray(payload) ? payload : [payload]).map((r: any, i: number) => ({ id: `nove-${t}-${i}`, ...r }));
        h.DB[t] = [...(h.DB[t] ?? []), ...nove];
        return { select: () => Promise.resolve({ data: nove, error: null }), then: (ok: any) => Promise.resolve({ data: null, error: null }).then(ok) };
      };
      q.update = () => { const u: any = { eq: () => u, then: (ok: any) => Promise.resolve({ data: null, error: null }).then(ok) }; return u; };
      return q;
    }),
    // Databáze jako funkce oprav_objem_tanku: zapíše opravu a nastaví tank.
    rpc: vi.fn(async (fn: string, par: any) => {
      h.rpc.push({ fn, par });
      if (fn !== 'oprav_objem_tanku') return { data: null, error: null };
      const tank = h.DB.cellar_tanks.find((t) => t.id === par.p_tank_id);
      h.DB.tank_opravy_objemu = [{
        id: `o-${h.rpc.length}`, tank_id: tank.id, tank_label: tank.label, beer_id: tank.current_beer_id, beer_name: tank.current_beer_name,
        cyklus_od: tank.started_at, pocatek_l: tank.initial_volume_l, objem_pred_l: tank.current_volume_l, objem_po_l: par.p_skutecny_l,
        poznamka: par.p_poznamka, provedl_jmeno: 'Test', created_at: '2026-12-02T15:00:00Z',
      }, ...(h.DB.tank_opravy_objemu ?? [])];
      tank.current_volume_l = par.p_skutecny_l;
      return { data: { stav: 'provedeno', objem_l: par.p_skutecny_l }, error: null };
    }),
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1' } } })) },
  };
  return { ...skutecny, supabase, fetchAllRows: vi.fn((t: string) => dotaz(t)), useRealtime: vi.fn() };
});
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ profile: { role: 'admin', display_name: 'Test' }, user: { id: 'u1', email: 'test@example.cz' } }),
}));
vi.mock('../lib/usePlanStaceni', () => ({
  usePlanStaceni: () => ({ data: null, chyba: false, zPameti: false, planySudy: [], planyLahve: [], nacti: async () => {}, puvodMinusu: () => [] }),
}));

import CellarScreen from './Cellar';

const START_T8 = '2026-11-20T07:00:00+00:00';
const tank = (label: string, extra: Record<string, unknown> = {}) => ({
  id: `t-${label.replace(' ', '')}`, label, capacity_l: label.startsWith('Spilka') ? 8000 : 7500, current_volume_l: 0, status: 'empty',
  current_beer_id: null, current_beer_name: null, started_at: null, initial_volume_l: null, kegging_active: false, ...extra,
});
const oprava = (id: string, pred: number, po: number, extra: Record<string, unknown> = {}) => ({
  id, tank_id: 't-Tank8', tank_label: 'Tank 8', beer_id: 'b-12', beer_name: '12° Světlý ležák', cyklus_od: START_T8, pocatek_l: 7000,
  objem_pred_l: pred, objem_po_l: po, poznamka: null, provedl_jmeno: 'Honza', created_at: '2026-11-30T10:00:00Z', ...extra,
});

beforeEach(() => {
  localStorage.clear();
  h.chyby = {};
  h.chybyZapisu = {};
  h.zapsano = [];
  h.rpc = [];
  h.DB = {
    cellar_tanks: [
      ...[1, 2, 3].map((i) => tank(`Spilka ${i}`)),
      ...[1, 2, 3, 4, 5].map((i) => tank(`Tank ${i}`)),
      // Zavřený tank v sanitaci si jméno piva nechává (endTank ho nemaže) — opravovat se ale nemá.
      tank('Tank 6', { status: 'sanitizing', current_beer_id: 'b-jan', current_beer_name: 'Jantar', current_volume_l: 0, initial_volume_l: 3500 }),
      tank('Tank 7', { status: 'emptying', current_beer_id: 'b-jan', current_beer_name: 'Jantar', current_volume_l: 1900, initial_volume_l: 3700, started_at: '2026-11-01T07:00:00+00:00' }),
      tank('Tank 8', { status: 'active', current_beer_id: 'b-12', current_beer_name: '12° Světlý ležák', current_volume_l: 4200, initial_volume_l: 7000, started_at: START_T8 }),
    ],
    beers: [
      { id: 'b-12', name: '12° Světlý ležák', beer_color: '#F59E0B', is_active: true, sort_order: 1 },
      { id: 'b-jan', name: 'Jantar', beer_color: '#540f0f', is_active: true, sort_order: 2 },
    ],
    packages: [], cellar_transfers: [], cellar_tank_cycles: [], kegging: [],
    tank_opravy_objemu: [],
  };
});

const kartaTanku = (label: string) => screen.getByText(label, { selector: 'div.font-display' }).closest('.card') as HTMLElement;
async function otevri() {
  render(<CellarScreen />);
  await screen.findAllByTestId('pivo-v-tanku');
}

describe('Sklep — Opravit objem', () => {
  it('tlačítko je jen u tanku s pivem v cyklu (ne u prázdného ani u zavřeného v sanitaci, i když jméno piva má)', async () => {
    await otevri();
    expect(within(kartaTanku('Tank 8')).getByTestId('opravit-objem')).toBeTruthy();
    expect(within(kartaTanku('Tank 7')).getByTestId('opravit-objem')).toBeTruthy();
    expect(within(kartaTanku('Tank 5')).queryByTestId('opravit-objem')).toBeNull();
    expect(within(kartaTanku('Tank 6')).queryByTestId('opravit-objem')).toBeNull();
  });

  it('oprava v okně: pošle, co appka ukazovala, a skutečnost; karta pak ukáže nový zbytek a výtratu', async () => {
    await otevri();
    fireEvent.click(within(kartaTanku('Tank 8')).getByTestId('opravit-objem'));
    const okno = await screen.findByTestId('oprava-objemu');
    expect(within(okno).getByTestId('oprava-appka').textContent).toBe('4 200 l');
    fireEvent.change(within(okno).getByLabelText('Skutečně v tanku v litrech'), { target: { value: '4100' } });
    expect(within(okno).getByTestId('oprava-nahled').textContent).toBe('Výtrata 100 l (1,4 % výstavu)');
    await act(async () => { fireEvent.click(within(okno).getByRole('button', { name: 'Uložit opravu' })); });
    expect(h.rpc).toHaveLength(1);
    expect(h.rpc[0].par).toMatchObject({ p_tank_id: 't-Tank8', p_ocekavany_l: 4200, p_skutecny_l: 4100 });
    await waitFor(() => expect(screen.queryByTestId('oprava-objemu')).toBeNull());
    await waitFor(() => expect(within(kartaTanku('Tank 8')).getByTestId('vytrata-oprav').textContent).toBe('Výtrata z oprav: 100 l · 1,4 %'));
    expect(within(kartaTanku('Tank 8')).getByText(/Zbývá:/).textContent).toContain('41.00 hl');
  });

  it('výtrata na kartě jen z oprav běžícího cyklu; detail je vypíše', async () => {
    h.DB.tank_opravy_objemu = [
      oprava('a', 4262, 4200, { poznamka: 'stavoznak' }),
      oprava('b', 900, 850, { cyklus_od: '2026-10-05T07:00:00+00:00' }), // předchozí cyklus Tanku 8
      oprava('c', 2000, 1900, { tank_id: 't-Tank7', tank_label: 'Tank 7', cyklus_od: '2026-11-01T07:00:00+00:00', pocatek_l: 3700, beer_name: 'Jantar' }),
    ];
    await otevri();
    expect(within(kartaTanku('Tank 8')).getByTestId('vytrata-oprav').textContent).toBe('Výtrata z oprav: 62 l · 0,9 %');
    expect(within(kartaTanku('Tank 7')).getByTestId('vytrata-oprav').textContent).toBe('Výtrata z oprav: 100 l · 2,7 %');
    expect(within(kartaTanku('Tank 8')).queryByTestId('opravy-tanku')).toBeNull();
    fireEvent.click(within(kartaTanku('Tank 8')).getByRole('button', { name: 'Detail' }));
    const detail = within(kartaTanku('Tank 8')).getByTestId('opravy-tanku');
    expect(within(detail).getAllByRole('listitem')).toHaveLength(1);
    expect(detail.textContent).toContain('4 262 l → 4 200 l · výtrata 62 l · Honza · stavoznak');
  });

  it('dokud správce nespustí migraci (tabulka chybí), Sklep funguje jako dřív', async () => {
    h.chyby.tank_opravy_objemu = { code: 'PGRST205', message: "Could not find the table 'public.tank_opravy_objemu' in the schema cache" };
    await otevri();
    expect(screen.queryByText(/Sklep se nepodařilo načíst/)).toBeNull();
    expect(screen.queryByTestId('vytrata-oprav')).toBeNull();
    expect(within(kartaTanku('Tank 8')).getByTestId('opravit-objem')).toBeTruthy();
  });

  it('chybějící tabulka oprav se nehlásí jako chyba načtení ani u prázdného sklepa', async () => {
    // Hláška „Sklep se nepodařilo načíst" se ukazuje jen bez tanků — tak se to tu nastaví:
    // tanky žádné a založit je nejde (zápis odmítnut).
    h.DB.cellar_tanks = [];
    h.chybyZapisu.cellar_tanks = { message: 'new row violates row-level security policy' };
    h.chyby.tank_opravy_objemu = { code: 'PGRST205', message: "Could not find the table 'public.tank_opravy_objemu' in the schema cache" };
    render(<CellarScreen />);
    await waitFor(() => expect(h.zapsano).toContain('cellar_tanks'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.queryByText(/Sklep se nepodařilo načíst/)).toBeNull();
  });

  it('kontrola: skutečná chyba načtení tanků se u prázdného sklepa ukáže', async () => {
    h.DB.cellar_tanks = [];
    h.chyby.cellar_tanks = { message: 'Failed to fetch' };
    h.chybyZapisu.cellar_tanks = { message: 'Failed to fetch' };
    render(<CellarScreen />);
    expect(await screen.findByText(/Sklep se nepodařilo načíst: Failed to fetch/)).toBeTruthy();
  });

  it('záložka Ztráty ukáže výtraty z oprav', async () => {
    h.DB.tank_opravy_objemu = [oprava('a', 4262, 4200), oprava('c', 2000, 1900, { tank_id: 't-Tank7', tank_label: 'Tank 7', beer_id: 'b-jan', beer_name: 'Jantar' })];
    await otevri();
    fireEvent.click(screen.getByRole('button', { name: /Ztráty při stáčení/ }));
    const prehled = await screen.findByTestId('opravy-objemu');
    expect(within(prehled).getByTestId('opravy-souhrn').textContent).toBe('Celkem výtrata 1,62 hl · 2 opravy');
  });
});
