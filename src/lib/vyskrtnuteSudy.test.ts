// Vyškrtnutí malých sudů (2. 12. 2026: „Tlačítko Vyškrtnout od teď").
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Volani = { tabulka: string; akce: string; data?: unknown; filtr?: [string, unknown] };
const h = vi.hoisted(() => ({
  volani: [] as Volani[],
  chybaZapisu: null as null | { code?: string; message: string },
  chybaUpravy: null as null | { code?: string; message: string },
  chybaMazaniRadku: null as null | { code?: string; message: string },
  chybaVraceni: null as null | { code?: string; message: string },
  chybaRpc: null as null | { message: string },
  rpc: [] as { fn: string; par: unknown }[],
}));

vi.mock('./supabase', () => ({
  supabase: {
    from: (tabulka: string) => ({
      insert: (data: unknown) => {
        h.volani.push({ tabulka, akce: 'insert', data });
        const vysledek = h.chybaZapisu ? { data: null, error: h.chybaZapisu } : { data: { id: 'zaznam-1' }, error: null };
        return { select: () => ({ single: async () => vysledek }) };
      },
      update: (data: unknown) => ({
        eq: async (k: string, v: unknown) => {
          h.volani.push({ tabulka, akce: 'update', data, filtr: [k, v] });
          return { error: h.chybaUpravy };
        },
      }),
      delete: () => ({
        eq: async (k: string, v: unknown) => {
          h.volani.push({ tabulka, akce: 'delete', filtr: [k, v] });
          return { error: tabulka === 'order_items' ? h.chybaMazaniRadku : h.chybaVraceni };
        },
      }),
    }),
    rpc: async (fn: string, par: unknown) => { h.rpc.push({ fn, par }); return { error: h.chybaRpc }; },
    auth: { getUser: async () => ({ data: { user: { email: 'test@pivovar.cz' } } }) },
  },
}));
vi.mock('./objednavkaAudit', () => ({ zapisZmenuPolozky: vi.fn(async () => {}) }));

import { HLASKA_MIGRACE, denObjednavky, jeChybejiciTabulka, popisVyskrtnuti, vyskrtniMaleSudy, zkontrolujVyskrtnuti, type VyskrtnutiVstup } from './vyskrtnuteSudy';

const vstup = (o: Partial<VyskrtnutiVstup> = {}): VyskrtnutiVstup => ({
  order: { id: 'obj-1', place_name: 'Radek', delivery_date: '2026-12-03', order_date: '2026-12-01', status: 'nova', is_delivered: false },
  item: { id: 'pol-1', beer_id: 'b12', beer_name: '12° Světlá', package_id: 'k15', package_label: '15l', quantity: 3 },
  objemL: 15,
  kusu: 2,
  ...o,
});

beforeEach(() => {
  h.volani = [];
  h.rpc = [];
  h.chybaZapisu = null;
  h.chybaUpravy = null;
  h.chybaMazaniRadku = null;
  h.chybaVraceni = null;
  h.chybaRpc = null;
});

describe('kontroly', () => {
  it('den objednávky: den závozu, jinak den objednání', () => {
    expect(denObjednavky({ delivery_date: '2026-12-03', order_date: '2026-12-01' })).toBe('2026-12-03');
    expect(denObjednavky({ delivery_date: null, order_date: '2026-12-01T10:00:00' })).toBe('2026-12-01');
  });

  it('nevyškrtává se ze zrušené ani odjeté objednávky, víc kusů než na řádku ani nula', () => {
    expect(zkontrolujVyskrtnuti(vstup())).toBeNull();
    expect(zkontrolujVyskrtnuti(vstup({ order: { ...vstup().order, status: 'storno' } }))).toMatch(/zrušená/);
    expect(zkontrolujVyskrtnuti(vstup({ order: { ...vstup().order, is_delivered: true } }))).toMatch(/odjela/);
    expect(zkontrolujVyskrtnuti(vstup({ order: { ...vstup().order, status: 'vyrizeno_zavoz' } }))).toMatch(/odjela/);
    expect(zkontrolujVyskrtnuti(vstup({ kusu: 4 }))).toBe('Na řádku je jen 3 ks.');
    expect(zkontrolujVyskrtnuti(vstup({ kusu: 0 }))).toMatch(/Zadej/);
    expect(zkontrolujVyskrtnuti(vstup({ kusu: 1.5 }))).toMatch(/Zadej/);
    expect(zkontrolujVyskrtnuti(vstup({ order: { ...vstup().order, delivery_date: null, order_date: null } }))).toMatch(/datum/);
  });

  it('chybějící tabulka (migrace neběžela) se pozná podle kódu i textu', () => {
    expect(jeChybejiciTabulka({ code: '42P01', message: 'x' })).toBe(true);
    expect(jeChybejiciTabulka({ code: 'PGRST205', message: 'x' })).toBe(true);
    expect(jeChybejiciTabulka({ message: "Could not find the table 'public.male_sudy_vyskrtnute' in the schema cache" })).toBe(true);
    expect(jeChybejiciTabulka({ code: '23514', message: 'violates check constraint' })).toBe(false);
    expect(jeChybejiciTabulka(null)).toBe(false);
  });

  it('popis do otázky', () => {
    expect(popisVyskrtnuti(vstup())).toBe('2× 15 l 12° Světlá');
  });
});

describe('vyskrtniMaleSudy', () => {
  it('nejdřív zápis, pak snížení objednávky a srovnání skladového odpočtu', async () => {
    const r = await vyskrtniMaleSudy(vstup());
    expect(r).toEqual({ ok: true, zbyva: 1 });
    expect(h.volani[0]).toMatchObject({
      tabulka: 'male_sudy_vyskrtnute', akce: 'insert',
      data: { order_id: 'obj-1', order_item_id: 'pol-1', place_name: 'Radek', beer_id: 'b12', package_id: 'k15', objem_l: 15, kusu: 2, den: '2026-12-03' },
    });
    expect(h.volani[1]).toEqual({ tabulka: 'order_items', akce: 'update', data: { quantity: 1 }, filtr: ['id', 'pol-1'] });
    expect(h.rpc).toEqual([{ fn: 'reconcile_zavoz_deduction_for_item', par: expect.objectContaining({ p_order_item_id: 'pol-1', p_quantity: 1 }) }]);
  });

  it('vyškrtnutí všech kusů řádek smaže', async () => {
    const r = await vyskrtniMaleSudy(vstup({ kusu: 3 }));
    expect(r).toEqual({ ok: true, zbyva: 0 });
    expect(h.volani[1]).toEqual({ tabulka: 'order_items', akce: 'delete', filtr: ['id', 'pol-1'] });
  });

  it('bez migrace se objednávka nemění a řekne se, kde migraci spustit', async () => {
    h.chybaZapisu = { code: 'PGRST205', message: "Could not find the table 'public.male_sudy_vyskrtnute'" };
    const r = await vyskrtniMaleSudy(vstup());
    expect(r).toEqual({ ok: false, chyba: HLASKA_MIGRACE, chybiMigrace: true });
    expect(h.volani.filter((v) => v.tabulka === 'order_items')).toHaveLength(0);
  });

  it('když objednávku snížit nejde, zapsané vyškrtnutí se vrátí', async () => {
    h.chybaUpravy = { message: 'permission denied' };
    const r = await vyskrtniMaleSudy(vstup());
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.chyba).toMatch(/Nic se nezapsalo/);
    expect(h.volani[h.volani.length - 1]).toEqual({ tabulka: 'male_sudy_vyskrtnute', akce: 'delete', filtr: ['id', 'zaznam-1'] });
  });

  it('když se nepovede ani vrácení, řekne to (statistika by jinak lhala potichu)', async () => {
    h.chybaUpravy = { message: 'permission denied' };
    h.chybaVraceni = { message: 'offline' };
    const r = await vyskrtniMaleSudy(vstup());
    expect(r.ok === false && r.chyba).toMatch(/napiš správci/);
  });

  it('odepsaný řádek (chyba odpočtu) se nesmaže a záznam se vrátí', async () => {
    h.chybaMazaniRadku = { code: '23503', message: 'update or delete on table "order_items" violates foreign key constraint on table "zavoz_deductions"' };
    const r = await vyskrtniMaleSudy(vstup({ kusu: 3 }));
    expect(r.ok === false && r.chyba).toMatch(/odepsaný ze skladu/);
    expect(h.volani[h.volani.length - 1]).toMatchObject({ tabulka: 'male_sudy_vyskrtnute', akce: 'delete' });
  });

  it('nesrovnaný skladový odpočet je varování, ne selhání (objednávka už je snížená)', async () => {
    h.chybaRpc = { message: 'timeout' };
    const r = await vyskrtniMaleSudy(vstup());
    expect(r).toEqual({ ok: true, zbyva: 1, varovani: expect.stringMatching(/odpočet se nepodařilo srovnat/) });
  });

  it('neplatné vyškrtnutí nic nezapíše', async () => {
    const r = await vyskrtniMaleSudy(vstup({ kusu: 9 }));
    expect(r.ok).toBe(false);
    expect(h.volani).toHaveLength(0);
  });
});
