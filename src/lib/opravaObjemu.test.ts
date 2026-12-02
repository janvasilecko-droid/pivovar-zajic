// Ruční oprava objemu tanku a výtrata z ní (majitel 2. 12. 2026: „U sklepa dej
// možnost ručně opravit objem. Ty pak z toho můžeš počítat výtraty.").
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rpc: [] as { fn: string; par: Record<string, unknown> }[],
  odpoved: { data: null as unknown, error: null as null | { code?: string; message: string } },
}));

vi.mock('./supabase', () => ({
  supabase: {
    rpc: async (fn: string, par: Record<string, unknown>) => { h.rpc.push({ fn, par }); return h.odpoved; },
  },
}));

import {
  cekajiciOdecty, jeChybejiciMigrace, kdyCesky, opravObjemTanku, opravyCyklu, opravyPodle, popisRozdilu, popisSouhrnuCyklu,
  souhrnOprav, vytrataOpravy, zkontrolujSkutecnyObjem, HLASKA_MIGRACE, type OpravaObjemu,
} from './opravaObjemu';
import { KLIC_ULOZISTE } from './tankFronta';

const oprava = (pred: number | string, po: number | string, extra: Partial<OpravaObjemu> = {}): OpravaObjemu => ({
  id: `o-${pred}-${po}`, tank_id: 't3', tank_label: 'Tank 3', beer_id: 'b12', beer_name: '12° Světlá',
  cyklus_od: '2026-11-20T07:00:00+00:00', pocatek_l: 3700, objem_pred_l: pred, objem_po_l: po,
  poznamka: null, provedl_jmeno: 'Honza', created_at: '2026-12-02T13:05:00+00:00', ...extra,
});

beforeEach(() => {
  h.rpc = [];
  h.odpoved = { data: null, error: null };
});

describe('vytrataOpravy', () => {
  it('před − po: méně v tanku je výtrata, víc je záporná výtrata (navíc); čísla i jako text', () => {
    expect(vytrataOpravy(oprava(412, 350))).toBe(62);
    expect(vytrataOpravy(oprava('350', '365.3'))).toBe(-15.3);
    expect(vytrataOpravy(oprava(100.04, 100))).toBe(0);
  });
});

describe('zkontrolujSkutecnyObjem', () => {
  it('prázdné, nečíslo a záporné neprojde', () => {
    expect(zkontrolujSkutecnyObjem('', 7500)).toEqual({ ok: false, chyba: 'Napiš, kolik litrů v tanku skutečně je.' });
    expect(zkontrolujSkutecnyObjem('  ', 7500).ok).toBe(false);
    expect(zkontrolujSkutecnyObjem('abc', 7500)).toEqual({ ok: false, chyba: 'Tohle není počet litrů.' });
    expect(zkontrolujSkutecnyObjem('-1', 7500)).toEqual({ ok: false, chyba: 'Objem nemůže být záporný.' });
  });

  it('víc než kapacita nádoby neprojde; nula a kapacita ano; zaokrouhlí na desetinu', () => {
    expect(zkontrolujSkutecnyObjem('7500.1', 7500)).toEqual({ ok: false, chyba: 'Do tanku se vejde jen 7 500 l.' });
    expect(zkontrolujSkutecnyObjem('7500', 7500)).toEqual({ ok: true, litry: 7500 });
    expect(zkontrolujSkutecnyObjem('0', 7500)).toEqual({ ok: true, litry: 0 });
    expect(zkontrolujSkutecnyObjem('350.26', 7500)).toEqual({ ok: true, litry: 350.3 });
  });

  it('bez známé kapacity platí strop databáze', () => {
    expect(zkontrolujSkutecnyObjem('100000', null)).toEqual({ ok: true, litry: 100000 });
    expect(zkontrolujSkutecnyObjem('100001', null)).toEqual({ ok: false, chyba: 'Tolik se do tanku nevejde.' });
  });
});

describe('opravyCyklu', () => {
  const opravy = [
    oprava(412, 350, { id: 'a' }),
    oprava(350, 340, { id: 'b', cyklus_od: '2026-11-20T08:00:00+01:00' }), // tentýž okamžik jinak zapsaný
    oprava(500, 480, { id: 'c', cyklus_od: '2026-10-01T07:00:00+00:00' }), // předchozí cyklus
    oprava(300, 290, { id: 'd', tank_id: 't4' }),
    oprava(200, 190, { id: 'e', cyklus_od: null }),
  ];

  it('jen opravy téhož tanku a téhož začátku cyklu', () => {
    expect(opravyCyklu(opravy, 't3', '2026-11-20T07:00:00.000Z').map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('tank bez začátku cyklu bere jen opravy bez začátku', () => {
    expect(opravyCyklu(opravy, 't3', null).map((o) => o.id)).toEqual(['e']);
  });
});

describe('souhrnOprav', () => {
  it('výtrata a navíc zvlášť, čistá výtrata a procento z výstavu', () => {
    const s = souhrnOprav([oprava(412, 350), oprava(350, 360), oprava(360, 338)], 3700);
    expect(s).toEqual({ pocet: 3, vytrataL: 84, navicL: 10, cistaL: 74, procento: 2 });
  });

  it('bez výstavu procento není', () => {
    expect(souhrnOprav([oprava(412, 350)], null).procento).toBeNull();
    expect(souhrnOprav([oprava(412, 350)], 0).procento).toBeNull();
    expect(souhrnOprav([], 3700)).toEqual({ pocet: 0, vytrataL: 0, navicL: 0, cistaL: 0, procento: 0 });
  });
});

describe('opravyPodle — výtraty po pivech a po tancích (záložka Ztráty)', () => {
  const opravy = [
    oprava(412, 350, { id: 'a' }),                                                       // Tank 3, 12°: 62
    oprava(350, 360, { id: 'b' }),                                                       // Tank 3, 12°: −10
    oprava(500, 470, { id: 'c', tank_id: 't4', tank_label: 'Tank 4' }),                  // Tank 4, 12°: 30
    oprava(300, 200, { id: 'd', tank_id: 't4', tank_label: 'Tank 4', beer_id: 'bj', beer_name: 'Jantar' }), // Tank 4, Jantar: 100
    oprava(100, 90, { id: 'e', tank_id: null, tank_label: null, beer_id: null, beer_name: null }),          // bez tanku i piva: 10
  ];

  it('po pivech: čistá výtrata (výtrata − navíc), seřazené od největší', () => {
    expect(opravyPodle(opravy, 'pivo')).toEqual([
      { klic: 'bj', nazev: 'Jantar', pocet: 1, vytrataL: 100, navicL: 0, cistaL: 100 },
      { klic: 'b12', nazev: '12° Světlá', pocet: 3, vytrataL: 92, navicL: 10, cistaL: 82 },
      { klic: '—', nazev: '—', pocet: 1, vytrataL: 10, navicL: 0, cistaL: 10 },
    ]);
  });

  it('po tancích', () => {
    expect(opravyPodle(opravy, 'tank').map((s) => [s.nazev, s.pocet, s.cistaL])).toEqual([
      ['Tank 4', 2, 130],
      ['Tank 3', 2, 52],
      ['—', 1, 10],
    ]);
  });

  it('stejná výtrata → podle abecedy; pivo bez id podle jména', () => {
    const r = opravyPodle([
      oprava(10, 5, { id: 'x', beer_id: null, beer_name: 'Osma' }),
      oprava(10, 5, { id: 'y', beer_id: null, beer_name: 'Ale' }),
      oprava(20, 18, { id: 'z', beer_id: null, beer_name: 'Osma' }),
    ], 'pivo');
    expect(r.map((s) => [s.klic, s.cistaL])).toEqual([['Osma', 7], ['Ale', 5]]);
    expect(opravyPodle([], 'pivo')).toEqual([]);
  });
});

describe('popisy', () => {
  it('rozdíl: výtrata s procentem výstavu, navíc, beze změny', () => {
    expect(popisRozdilu(412, 350, 3700)).toBe('Výtrata 62 l (1,7 % výstavu)');
    expect(popisRozdilu(412, 350, null)).toBe('Výtrata 62 l');
    expect(popisRozdilu(350, 365.3, 3700)).toBe('V tanku je o 15,3 l víc, než ukazují zápisy');
    expect(popisRozdilu(350, 350.04, 3700)).toBe('Stejné jako v appce — není co opravit.');
  });

  it('souhrn cyklu na kartu tanku', () => {
    expect(popisSouhrnuCyklu(souhrnOprav([], 3700))).toBeNull();
    expect(popisSouhrnuCyklu(souhrnOprav([oprava(412, 350)], 3700))).toBe('Výtrata z oprav: 62 l · 1,7 %');
    expect(popisSouhrnuCyklu(souhrnOprav([oprava(412, 350)], null))).toBe('Výtrata z oprav: 62 l');
    expect(popisSouhrnuCyklu(souhrnOprav([oprava(350, 365)], 3700))).toBe('Opravy objemu: o 15 l víc než v zápisech');
  });

  it('kdy: den, měsíc a čas; rok jen u jiného roku', () => {
    const dnes = new Date(2026, 11, 2, 18, 0);
    expect(kdyCesky(new Date(2026, 11, 2, 14, 5).toISOString(), dnes)).toBe('2. 12. 14:05');
    expect(kdyCesky(new Date(2025, 0, 9, 7, 30).toISOString(), dnes)).toBe('9. 1. 2025 07:30');
    expect(kdyCesky('nesmysl', dnes)).toBe('');
  });
});

describe('cekajiciOdecty — stáčení bez signálu, které se ještě neodečetlo', () => {
  it('počítá jen odečty tohohle tanku (i vzdané)', () => {
    const data: Record<string, string> = {
      [KLIC_ULOZISTE]: JSON.stringify([
        { klic: 'k1', tankId: 't3', label: 'Tank 3', deltaL: -50, zdroj: 'staceni', pokusu: 1, vytvoreno: '', poslednePokus: null, chyba: null, vzdano: false },
        { klic: 'k2', tankId: 't3', label: 'Tank 3', deltaL: -30, zdroj: 'staceni', pokusu: 8, vytvoreno: '', poslednePokus: null, chyba: 'x', vzdano: true },
        { klic: 'k3', tankId: 't4', label: 'Tank 4', deltaL: -30, zdroj: 'staceni', pokusu: 1, vytvoreno: '', poslednePokus: null, chyba: null, vzdano: false },
      ]),
    };
    const uloziste = { getItem: (k: string) => data[k] ?? null, setItem: () => {} };
    expect(cekajiciOdecty('t3', uloziste)).toBe(2);
    expect(cekajiciOdecty('t5', uloziste)).toBe(0);
    expect(cekajiciOdecty('t3', null)).toBe(0);
  });
});

describe('jeChybejiciMigrace', () => {
  it('chybějící tabulka nebo funkce = migrace neběžela; jiné chyby ne', () => {
    expect(jeChybejiciMigrace({ code: 'PGRST202', message: 'Could not find the function public.oprav_objem_tanku' })).toBe(true);
    expect(jeChybejiciMigrace({ code: 'PGRST202', message: 'x' })).toBe(true); // podle kódu, i bez jména funkce
    expect(jeChybejiciMigrace({ code: 'PGRST205', message: 'x' })).toBe(true);
    expect(jeChybejiciMigrace({ code: '42883', message: 'x' })).toBe(true);
    expect(jeChybejiciMigrace({ code: '42P01', message: 'x' })).toBe(true);
    expect(jeChybejiciMigrace({ message: 'relation "tank_opravy_objemu" does not exist' })).toBe(true);
    expect(jeChybejiciMigrace({ message: 'Could not find the function oprav_objem_tanku in the schema cache' })).toBe(true);
    expect(jeChybejiciMigrace({ message: 'Failed to fetch' })).toBe(false);
    expect(jeChybejiciMigrace({ message: 'relation "jina_tabulka" does not exist' })).toBe(false);
    expect(jeChybejiciMigrace(null)).toBe(false);
  });
});

describe('opravObjemTanku', () => {
  const vstup = { tankId: 't3', ocekavanyL: 412, skutecnyL: 350, klic: 'klic-0001', poznamka: '  změřeno stavoznakem ' };

  it('pošle tank, co appka ukazovala, skutečnost, klíč a oříznutou poznámku', async () => {
    h.odpoved = { data: { stav: 'provedeno', objem_l: 350 }, error: null };
    expect(await opravObjemTanku(vstup)).toEqual({ ok: true, stav: 'provedeno', objemL: 350 });
    expect(h.rpc).toEqual([{ fn: 'oprav_objem_tanku', par: { p_tank_id: 't3', p_ocekavany_l: 412, p_skutecny_l: 350, p_klic: 'klic-0001', p_poznamka: 'změřeno stavoznakem' } }]);
  });

  it('prázdná poznámka jde jako null', async () => {
    h.odpoved = { data: { stav: 'provedeno', objem_l: '350.0' }, error: null };
    expect(await opravObjemTanku({ ...vstup, poznamka: '   ' })).toEqual({ ok: true, stav: 'provedeno', objemL: 350 });
    expect(h.rpc[0].par.p_poznamka).toBeNull();
  });

  it('opakovaný pokus se stejným klíčem a „není co opravit" jsou úspěch', async () => {
    h.odpoved = { data: { stav: 'jiz_provedeno' }, error: null };
    expect(await opravObjemTanku(vstup)).toEqual({ ok: true, stav: 'jiz_provedeno', objemL: null });
    h.odpoved = { data: { stav: 'nic', objem_l: 350 }, error: null };
    expect(await opravObjemTanku(vstup)).toEqual({ ok: true, stav: 'nic', objemL: 350 });
  });

  it('tank mezitím ukazuje jiné číslo → neuloženo, s novým číslem', async () => {
    h.odpoved = { data: { stav: 'zmeneno', objem_l: 362 }, error: null };
    const v = await opravObjemTanku(vstup);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.zmenenoNa).toBe(362);
    expect(v.chyba).toContain('appka teď ukazuje 362 l');
  });

  it('chybějící migrace → hláška s cestou v appce', async () => {
    h.odpoved = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.oprav_objem_tanku' } };
    expect(await opravObjemTanku(vstup)).toEqual({ ok: false, chyba: HLASKA_MIGRACE, chybiMigrace: true });
  });

  it('odmítnutí databází říká, že se nic nezměnilo; výpadek spojení radí zkusit znovu', async () => {
    h.odpoved = { data: null, error: { message: 'Nemas opravneni upravovat Sklep' } };
    expect((await opravObjemTanku(vstup)) as { chyba: string }).toMatchObject({ ok: false, chyba: 'Nemáš oprávnění upravovat Sklep. Objem tanku se nezměnil.' });
    h.odpoved = { data: null, error: { message: 'Authentication required' } };
    expect(((await opravObjemTanku(vstup)) as { chyba: string }).chyba).toContain('Přihlášení vypršelo');
    h.odpoved = { data: null, error: { message: 'Tank neexistuje' } };
    expect(((await opravObjemTanku(vstup)) as { chyba: string }).chyba).toContain('Tank v databázi není');
    h.odpoved = { data: null, error: { message: 'Skutecny objem musi byt 0 az 100000 l' } };
    expect(((await opravObjemTanku(vstup)) as { chyba: string }).chyba).toBe('Databáze opravu odmítla: Skutecny objem musi byt 0 az 100000 l. Objem tanku se nezměnil.');
    h.odpoved = { data: null, error: { message: 'Failed to fetch' } };
    expect(((await opravObjemTanku(vstup)) as { chyba: string }).chyba).toBe('Oprava se možná neuložila (Failed to fetch). Zkus „Uložit" znovu — dvakrát se nezapíše.');
  });

  it('neznámá odpověď není úspěch', async () => {
    h.odpoved = { data: { stav: 'cosi' }, error: null };
    expect((await opravObjemTanku(vstup)).ok).toBe(false);
    h.odpoved = { data: null, error: null };
    expect((await opravObjemTanku(vstup)).ok).toBe(false);
  });
});
