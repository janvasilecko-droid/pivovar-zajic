// Odběratelé z tabulek — databáze je napodobená, data vymyšlená.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  volani: [] as { fn: string; args: Record<string, unknown> }[],
  odpovedi: [] as { data: unknown; error: unknown }[],
  tabulky: {} as Record<string, { data: unknown; error: unknown }>,
  dotazy: [] as unknown[][],
}));

vi.mock('./supabase', () => ({
  supabase: {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.volani.push({ fn, args });
      return db.odpovedi.shift() ?? { data: (args.p_zmeny as unknown[]).length, error: null };
    },
    from: (t: string) => ({ select: (s: string) => { db.dotazy.push([t, s]); return Promise.resolve(db.tabulky[t] ?? { data: [], error: null }); } }),
  },
  // Po stránkách: .eq(…) u archivu, .order(…) u rozhodnutí a naučených zkratek.
  fetchAllRows: (t: string, s: string) => ({
    eq: (k: string, v: unknown) => { db.dotazy.push([t, s, k, v]); return Promise.resolve(db.tabulky[t] ?? { data: [], error: null }); },
    order: (k: string) => { db.dotazy.push([t, s, 'order', k]); return Promise.resolve(db.tabulky[t] ?? { data: [], error: null }); },
  }),
}));

import {
  DAVKA_ODBERATELU, MIGRACE_ODBERATELU, chybiMigraceOdberatelu, hlaskaChybyOdberatelu, nactiKatalogOdberatelu,
  nactiPodkladyOdberatelu, nactiRozhodnutiOdberatelu, ulozRozhodnutiOdberatelu, type ZmenaOdberatele,
} from './archivOdberateleData';

beforeEach(() => {
  db.volani = []; db.odpovedi = []; db.tabulky = {}; db.dotazy = [];
});

describe('chyby a hlášky', () => {
  it('chybějící migrace se pozná podle kódu i textu', () => {
    expect(chybiMigraceOdberatelu({ code: 'PGRST205', message: 'x' })).toBe(true);
    expect(chybiMigraceOdberatelu({ code: '42883', message: 'x' })).toBe(true);
    expect(chybiMigraceOdberatelu({ message: 'Could not find the function public.archiv_odberatele_uloz(p_zmeny) in the schema cache' })).toBe(true);
    expect(chybiMigraceOdberatelu({ code: '23503', message: 'foreign key' })).toBe(false);
    expect(chybiMigraceOdberatelu(null)).toBe(false);
  });

  it('srozumitelné hlášky', () => {
    expect(hlaskaChybyOdberatelu({ code: 'PGRST205' })).toContain(MIGRACE_ODBERATELU);
    expect(hlaskaChybyOdberatelu({ message: 'Prirazovat smi jen spravce' })).toBe('Přiřazovat odběratele smí jen správce.');
    expect(hlaskaChybyOdberatelu({ message: 'Authentication required' })).toMatch(/Nejsi přihlášený/);
    expect(hlaskaChybyOdberatelu({ code: '23503', message: 'fk' })).toMatch(/z appky zmizel/);
    expect(hlaskaChybyOdberatelu({ message: 'Failed to fetch' })).toBe('Uložení se nepovedlo (Failed to fetch) — nic se nezměnilo, zkus to znovu.');
  });
});

describe('ulozRozhodnutiOdberatelu', () => {
  const zmena = (i: number): ZmenaOdberatele => ({ jmeno_norm: `jmeno ${i}`, jmeno: `Jméno ${i}`, neuvedeny: true });

  it('pošle po dávkách 500 a sečte uložená jména; prázdný seznam nic neposílá', async () => {
    const v = await ulozRozhodnutiOdberatelu(Array.from({ length: DAVKA_ODBERATELU + 20 }, (_, i) => zmena(i)));
    expect(v).toEqual({ ok: true, pocet: DAVKA_ODBERATELU + 20 });
    expect(db.volani.map((c) => [c.fn, (c.args.p_zmeny as unknown[]).length])).toEqual([
      ['archiv_odberatele_uloz', DAVKA_ODBERATELU], ['archiv_odberatele_uloz', 20],
    ]);
    expect(await ulozRozhodnutiOdberatelu([])).toEqual({ ok: true, pocet: 0 });
    expect(db.volani).toHaveLength(2);
  });

  it('chyba druhé dávky: řekne, kolik se uložilo; chybějící migrace se pozná', async () => {
    db.odpovedi = [{ data: DAVKA_ODBERATELU, error: null }, { data: null, error: { message: 'Failed to fetch' } }];
    const v = await ulozRozhodnutiOdberatelu(Array.from({ length: DAVKA_ODBERATELU + 1 }, (_, i) => zmena(i)));
    expect(v).toEqual({ ok: false, chybiMigrace: false, chyba: `Uložení se nepovedlo (Failed to fetch) — nic se nezměnilo, zkus to znovu. (Uloženo už ${DAVKA_ODBERATELU} jmen.)` });
    db.odpovedi = [{ data: null, error: { code: 'PGRST202', message: 'x' } }];
    expect(await ulozRozhodnutiOdberatelu([zmena(1)])).toMatchObject({ ok: false, chybiMigrace: true });
  });
});

describe('načtení', () => {
  it('podklady: katalog bez prázdných jmen, zkratky, rozhodnutí a řádky objednávek z archivu', async () => {
    db.tabulky = {
      places: { data: [{ id: 'p1', name: ' Radek ' }, { id: 'p2', name: '' }, { id: 'p3', name: null }], error: null },
      place_aliases: { data: [{ wrong_name: 'sklad', correct_name: 'Radek', place_id: 'p1' }], error: null },
      archiv_odberatele: { data: [{ jmeno_norm: 'eadek', place_id: 'p1', vlastni_jmeno: null, neuvedeny: false }], error: null },
      archiv_tabulek: { data: [{ odberatel_text: 'eadek', litry: 50, den: '2025-01-07', limonada: false }], error: null },
    };
    const p = await nactiPodkladyOdberatelu();
    expect(p.katalog).toEqual([{ id: 'p1', name: 'Radek' }]);
    expect(p.zkratky).toHaveLength(1);
    expect(p.rozhodnuti.map((r) => r.jmeno_norm)).toEqual(['eadek']);
    expect(p.radky).toHaveLength(1);
    expect([p.chybiMigrace, p.chyba]).toEqual([false, null]);
    // Z archivu jen objednávky; rozhodnutí i naučené zkratky po stránkách (jinak by server nad 1000 řádků tiše ořezal).
    expect(db.dotazy).toContainEqual(['archiv_tabulek', 'odberatel_text,litry,den,limonada', 'zdroj', 'objednavky']);
    expect(db.dotazy).toContainEqual(['archiv_odberatele', 'jmeno_norm,jmeno,place_id,vlastni_jmeno,neuvedeny,nastavil_jmeno,updated_at', 'order', 'jmeno_norm']);
    expect(db.dotazy).toContainEqual(['place_aliases', 'wrong_name,correct_name,place_id', 'order', 'wrong_name']);
  });

  it('bez migrace: rozhodnutí prázdná, okno to řekne; chyba archivu se ukáže', async () => {
    db.tabulky = {
      archiv_odberatele: { data: null, error: { code: 'PGRST205', message: 'x' } },
      archiv_tabulek: { data: null, error: { message: 'timeout' } },
    };
    const p = await nactiPodkladyOdberatelu();
    expect(p.chybiMigrace).toBe(true);
    expect(p.rozhodnuti).toEqual([]);
    expect(p.chyba).toBe('Archiv tabulek se nenačetl (timeout).');
    expect(await nactiRozhodnutiOdberatelu()).toEqual({ rozhodnuti: [], chybiMigrace: true });
  });

  it('katalog bez signálu: prázdný, nic nespadne', async () => {
    db.tabulky = { places: { data: null, error: { message: 'offline' } } };
    expect(await nactiKatalogOdberatelu()).toEqual({ katalog: [], zkratky: [] });
  });
});
