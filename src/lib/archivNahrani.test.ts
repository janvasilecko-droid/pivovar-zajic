// Nahrání starých tabulek do archivu: čtení .xlsx a uložení po dávkách.
// Tabulky jsou VYMYŠLENÉ; databáze je napodobená.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx-js-style';

const db = vi.hoisted(() => ({
  volani: [] as { fn: string; args: Record<string, unknown> }[],
  odpovedi: {} as Record<string, { data: unknown; error: unknown }[]>,
  stav: { data: [] as unknown[], error: null as unknown },
  dotazy: [] as unknown[][],
}));

vi.mock('./supabase', () => ({
  supabase: {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.volani.push({ fn, args });
      const fronta = db.odpovedi[fn];
      return fronta && fronta.length ? fronta.shift() : { data: null, error: null };
    },
    from: (t: string) => ({
      select: (s: string) => ({
        eq: (k: string, v: unknown) => {
          db.dotazy.push([t, s, k, v]);
          return Promise.resolve(db.stav);
        },
      }),
    }),
  },
}));

import {
  DAVKA_ARCHIVU, MIGRACE_ARCHIVU, chybiMigraceArchivu, hlaskaChybyArchivu, nactiStavArchivu, prectiSesit, ulozTabulku,
} from './archivNahrani';
import type { RadekArchivu, VysledekTabulky } from './archivTabulek';

const serial = (iso: string) => (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000;
const hlavickaKeg = [
  ['Datum', 'Druh piva', 'Stočené množství', null, null, null, null, 'Tank č.', 'množství hl'],
  [null, 'Druh piva', '50 l', '30 l ', '20 l ', '15 l ', '10 l '],
];

function sesit(listy: { nazev: string; aoa: unknown[][]; origin?: string }[], volby: { system1904?: boolean } = {}): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const l of listy) {
    const ws = XLSX.utils.aoa_to_sheet([]);
    XLSX.utils.sheet_add_aoa(ws, l.aoa, { origin: l.origin ?? 'A1' });
    // Jako skutečný soubor z Excelu: rozsah listu začíná první vyplněnou buňkou (např. B3), ne v A1.
    if (l.origin) {
      const zacatek = XLSX.utils.decode_cell(l.origin);
      ws['!ref'] = XLSX.utils.encode_range({ s: zacatek, e: XLSX.utils.decode_range(ws['!ref'] as string).e });
    }
    XLSX.utils.book_append_sheet(wb, ws, l.nazev);
  }
  // Excel na Macu (starší sešity) počítá dny od 1. 1. 1904.
  if (volby.system1904) wb.Workbook = { WBProps: { date1904: true } };
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

beforeEach(() => {
  db.volani = [];
  db.odpovedi = {};
  db.stav = { data: [], error: null };
  db.dotazy = [];
});

describe('prectiSesit', () => {
  it('přečte list, který sedí (první list bez hlavičky přeskočí); datum jako číslo dne', async () => {
    const bajty = sesit([
      { nazev: 'Poznámky', aoa: [['Jen poznámky'], ['nic']] },
      { nazev: 'List1', aoa: [...hlavickaKeg, [serial('2025-05-05'), '12 Světlá', 2], [null, 'Desítka', null, 1]] },
    ]);
    const { list, vysledek } = await prectiSesit(bajty);
    expect(list).toBe('List1');
    expect(vysledek.zdroj).toBe('keg');
    expect(vysledek.radky.map((r) => [r.radek, r.den, r.pivo, r.objemL, r.kusu])).toEqual([
      [3, '2025-05-05', '12° Světlá', 50, 2],
      [4, '2025-05-05', '10° Desítka', 30, 1],
    ]);
  });

  it('data, která nezačínají v A1, mají pořád čísla řádků jako v Excelu', async () => {
    const bajty = sesit([{ nazev: 'List1', origin: 'B3', aoa: [...hlavickaKeg, [serial('2025-05-05'), 'Jantar', 1]] }]);
    const { vysledek } = await prectiSesit(bajty);
    expect(vysledek.radky.map((r) => [r.radek, r.pivo])).toEqual([[5, 'Jantar']]);
  });

  it('sešit s kalendářem od 1904 (Excel na Macu): datum se neposune o 4 roky', async () => {
    const den1904 = serial('2025-05-05') - 1462; // stejný den v systému 1904
    const bajty = sesit([{ nazev: 'List1', aoa: [...hlavickaKeg, [den1904, 'Jantar', 1]] }], { system1904: true });
    const { vysledek } = await prectiSesit(bajty);
    expect(vysledek.radky.map((r) => r.den)).toEqual(['2025-05-05']);
  });

  it('ručně vybraný druh má přednost; soubor bez hlavičky řekne proč', async () => {
    const bajty = sesit([{ nazev: 'List1', aoa: [...hlavickaKeg, [serial('2025-05-05'), 'Jantar', 1]] }]);
    expect((await prectiSesit(bajty, 'rezani')).vysledek.zdroj).toBe('rezani');
    await expect(prectiSesit(sesit([{ nazev: 'A', aoa: [['nic']] }]))).rejects.toThrow(/hlavičku/);
  });
});

const radek = (i: number): RadekArchivu => ({
  zdroj: 'objednavky', den: '2025-05-05', radek: 19 + i, pivo: i % 2 ? '12° Světlá' : 'IPL', pivoText: null, limonada: false,
  odberatelText: 'Lokálka', druhObalu: 'keg', objemL: 50, kusu: 1, litry: 50,
});
const vysledek = (n: number): VysledekTabulky => ({
  zdroj: 'objednavky', radky: Array.from({ length: n }, (_, i) => radek(i)), poMezi: 3,
  // Řádky po 30. 6. jsou jen k porovnání s appkou — do databáze nesmí (počty dávek níž by nesouhlasily).
  poMeziRadky: [{ ...radek(0), den: '2026-07-06' }, { ...radek(1), den: '2026-08-03' }],
  sporne: [], od: '2025-05-05', do: '2025-05-05',
});
const KATALOG = [{ id: 'b12', name: '12° Světlá' }];

describe('ulozTabulku', () => {
  it('začne, pošle řádky po dávkách 1000 a dokončí; průběh hlásí po dávkách', async () => {
    db.odpovedi.archiv_tabulek_zacni = [{ data: 'nahrani-1', error: null }];
    db.odpovedi.archiv_tabulek_dokonci = [{ data: { stav: 'dokonceno', radku: 2500, litry: 125000 }, error: null }];
    const prubeh: [number, number][] = [];
    const v = await ulozTabulku({ zdroj: 'objednavky', soubor: 'obj.xlsx', vysledek: vysledek(2500), katalog: KATALOG }, (h, c) => prubeh.push([h, c]));
    expect(v).toEqual({ ok: true, radku: 2500, litry: 125000 });
    expect(db.volani.map((x) => x.fn)).toEqual(['archiv_tabulek_zacni', 'archiv_tabulek_pridej', 'archiv_tabulek_pridej', 'archiv_tabulek_pridej', 'archiv_tabulek_dokonci']);
    expect(DAVKA_ARCHIVU).toBe(1000);
    expect(db.volani.slice(1, 4).map((x) => (x.args.p_radky as unknown[]).length)).toEqual([1000, 1000, 500]);
    expect(db.volani.slice(1).every((x) => x.args.p_nahrani === 'nahrani-1')).toBe(true);
    expect(prubeh).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
    const zacni = db.volani[0].args;
    expect(zacni).toMatchObject({ p_zdroj: 'objednavky', p_soubor: 'obj.xlsx', p_radku: 2500 });
    expect(zacni.p_souhrn).toMatchObject({ litry: 125000, limonadyLitry: 0, od: '2025-05-05', do: '2025-05-05', poMezi: 3 });
    // Pivo z katalogu dostane id, vlastní jméno ne.
    const prvni = (db.volani[1].args.p_radky as { pivo: string; beer_id: string | null }[]).slice(0, 2);
    expect(prvni).toEqual([expect.objectContaining({ pivo: 'IPL', beer_id: null }), expect.objectContaining({ pivo: '12° Světlá', beer_id: 'b12' })]);
  });

  it('chyba uprostřed: zbytek se neposílá a nic se nedokončí (dřívější nahrání zůstává)', async () => {
    db.odpovedi.archiv_tabulek_zacni = [{ data: 'n2', error: null }];
    db.odpovedi.archiv_tabulek_pridej = [{ data: 1000, error: null }, { data: null, error: { message: 'Failed to fetch' } }];
    const v = await ulozTabulku({ zdroj: 'objednavky', soubor: 'obj.xlsx', vysledek: vysledek(2500), katalog: KATALOG });
    expect(v).toEqual({ ok: false, chybiMigrace: false, chyba: 'Uložení se nepovedlo (Failed to fetch) — dřívější nahrání zůstává. Zkus „Uložit" znovu.' });
    expect(db.volani.map((x) => x.fn)).toEqual(['archiv_tabulek_zacni', 'archiv_tabulek_pridej', 'archiv_tabulek_pridej']);
  });

  it('chybějící migrace, nesedící počet, prázdný soubor', async () => {
    db.odpovedi.archiv_tabulek_zacni = [{ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.archiv_tabulek_zacni' } }];
    const a = await ulozTabulku({ zdroj: 'keg', soubor: 'k.xlsx', vysledek: vysledek(2), katalog: [] });
    expect(a).toMatchObject({ ok: false, chybiMigrace: true });
    expect(a.ok ? '' : a.chyba).toContain(MIGRACE_ARCHIVU);

    db.odpovedi.archiv_tabulek_zacni = [{ data: 'n3', error: null }];
    db.odpovedi.archiv_tabulek_dokonci = [{ data: null, error: { code: 'P0001', message: 'Doslo 1 radku z 2 (zkus Ulozit znovu)' } }];
    const b = await ulozTabulku({ zdroj: 'keg', soubor: 'k.xlsx', vysledek: vysledek(2), katalog: [] });
    expect(b.ok ? '' : b.chyba).toBe('Do databáze došlo 1 řádků z 2 — nic se nezměnilo, dřívější nahrání zůstává. Zkus „Uložit" znovu.');

    db.volani = [];
    const c = await ulozTabulku({ zdroj: 'keg', soubor: 'k.xlsx', vysledek: vysledek(0), katalog: [] });
    expect(c).toMatchObject({ ok: false, chybiMigrace: false });
    expect(db.volani).toEqual([]);
  });
});

describe('nactiStavArchivu a hlášky', () => {
  it('jen zapnutá nahrání, se souhrnem z nahrání', async () => {
    db.stav = {
      data: [{ zdroj: 'keg', soubor: 'keg.xlsx', radku_ocekavano: 921, nahral_jmeno: 'Majitel', aktivovano_at: '2026-12-02T20:00:00Z', souhrn: { litry: 248735, od: '2024-11-04', do: '2026-06-28' } }],
      error: null,
    };
    expect(await nactiStavArchivu()).toEqual({
      nahrani: [{ zdroj: 'keg', soubor: 'keg.xlsx', radku: 921, nahral: 'Majitel', kdy: '2026-12-02T20:00:00Z', litry: 248735, od: '2024-11-04', do: '2026-06-28' }],
      chybiMigrace: false,
      chyba: null,
    });
    expect(db.dotazy[0]).toEqual(['archiv_tabulek_nahrani', 'zdroj,soubor,radku_ocekavano,nahral_jmeno,aktivovano_at,souhrn', 'stav', 'aktivni']);
  });

  it('chybějící tabulka = migrace; jiná chyba = hláška', async () => {
    db.stav = { data: null as unknown as unknown[], error: { code: 'PGRST205', message: 'Could not find the table' } };
    expect(await nactiStavArchivu()).toEqual({ nahrani: [], chybiMigrace: true, chyba: null });
    db.stav = { data: null as unknown as unknown[], error: { code: '500', message: 'boom' } };
    expect((await nactiStavArchivu()).chyba).toContain('boom');
  });

  it('srozumitelné hlášky', () => {
    expect(chybiMigraceArchivu({ code: '42883' })).toBe(true);
    expect(chybiMigraceArchivu({ message: 'relation "public.archiv_tabulek_nahrani" does not exist' })).toBe(true);
    expect(chybiMigraceArchivu({ code: '23514', message: 'violates check constraint "archiv_tabulek_den"' })).toBe(false);
    expect(chybiMigraceArchivu(null)).toBe(false);
    expect(hlaskaChybyArchivu({ message: 'Nahravat smi jen spravce' })).toBe('Nahrávat starší data smí jen správce.');
    expect(hlaskaChybyArchivu({ message: 'Authentication required' })).toContain('přihlas se znovu');
    expect(hlaskaChybyArchivu({ code: '23514', message: 'new row violates check constraint "archiv_tabulek_den"' })).toContain('Databáze řádek odmítla');
    expect(hlaskaChybyArchivu({ code: '23503', message: 'fk' })).toContain('načti soubor znovu');
  });
});
