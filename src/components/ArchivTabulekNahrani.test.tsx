// Okno „Starší data do statistik" (majitel 2. 12. 2026). Tabulky jsou vymyšlené;
// čtení souborů a databáze jsou napodobené.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { VysledekTabulky, ZdrojArchivu } from '../lib/archivTabulek';
import type { StavArchivu, VysledekUlozeni } from '../lib/archivNahrani';

const h = vi.hoisted(() => ({
  stav: { nahrani: [], chybiMigrace: false, chyba: null } as StavArchivu,
  cteni: new Map<string, VysledekTabulky | Error>(),
  ulozeni: [] as { zdroj: ZdrojArchivu; soubor: string; radku: number }[],
  vysledkyUlozeni: [] as VysledekUlozeni[],
  vybranyDruh: [] as (ZdrojArchivu | null | undefined)[],
  porovnani: [] as [ZdrojArchivu, string, string][],
}));

vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => Promise.resolve({ data: [{ id: 'b12', name: '12° Světlá' }], error: null }) }) },
}));
// Porovnání řádků po 30. 6. s appkou: jen zaznamená, co by se z appky četlo.
vi.mock('../lib/archivProtiAppceData', () => ({
  nactiAppkuProPorovnani: async (zdroj: ZdrojArchivu, od: string, doKdy: string) => {
    h.porovnani.push([zdroj, od, doKdy]);
    return { radky: [] };
  },
}));
vi.mock('../lib/archivNahrani', () => ({
  MIGRACE_ARCHIVU: '20261231530000_archiv_tabulek.sql',
  nactiStavArchivu: async () => h.stav,
  // Soubor se pozná podle velikosti bajtů (napodobené čtení).
  prectiSesit: async (bajty: Uint8Array, zdroj?: ZdrojArchivu | null) => {
    h.vybranyDruh.push(zdroj);
    const v = h.cteni.get(String(bajty.length));
    if (!v) throw new Error('neznámý soubor');
    if (v instanceof Error) throw v;
    return { list: 'List1', vysledek: zdroj ? { ...v, zdroj } : v };
  },
  ulozTabulku: async (p: { zdroj: ZdrojArchivu; soubor: string; vysledek: VysledekTabulky }, prubeh?: (a: number, b: number) => void) => {
    h.ulozeni.push({ zdroj: p.zdroj, soubor: p.soubor, radku: p.vysledek.radky.length });
    prubeh?.(1, 1);
    return h.vysledkyUlozeni.shift() ?? { ok: true, radku: p.vysledek.radky.length, litry: 100 };
  },
}));

import ArchivTabulekNahrani from './ArchivTabulekNahrani';

const vysledek = (zdroj: ZdrojArchivu, radku: number, extra: Partial<VysledekTabulky> = {}): VysledekTabulky => ({
  zdroj,
  radky: Array.from({ length: radku }, (_, i) => ({
    zdroj, den: '2025-05-05', radek: 19 + i, pivo: '12° Světlá', pivoText: '12 Světlá', limonada: false,
    odberatelText: null, druhObalu: 'keg' as const, objemL: 50, kusu: 2, litry: 100,
  })),
  poMezi: 0,
  poMeziRadky: [],
  sporne: [],
  od: '2025-05-05',
  do: '2025-05-05',
  ...extra,
});
/** Soubor s danou velikostí (podle ní ho pozná napodobené čtení). */
const soubor = (nazev: string, velikost: number) => ({ name: nazev, size: velikost, arrayBuffer: async () => new ArrayBuffer(velikost) });
const vyberSoubory = (...s: ReturnType<typeof soubor>[]) =>
  fireEvent.change(screen.getByLabelText('Vybrat soubory .xlsx'), { target: { files: s } });

beforeEach(() => {
  h.stav = { nahrani: [], chybiMigrace: false, chyba: null };
  h.cteni = new Map();
  h.ulozeni = [];
  h.vysledkyUlozeni = [];
  h.vybranyDruh = [];
  h.porovnani = [];
});

describe('ArchivTabulekNahrani', () => {
  it('ukáže, co je v archivu, a u nenahraných „zatím nenahráno"', async () => {
    h.stav = {
      nahrani: [{ zdroj: 'keg', soubor: 'keg.xlsx', radku: 921, nahral: 'Majitel', kdy: '2026-12-02T20:00:00Z', litry: 248735, od: '2024-11-04', do: '2026-06-28' }],
      chybiMigrace: false, chyba: null,
    };
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    const stav = await screen.findByTestId('archiv-stav');
    await waitFor(() => expect(stav.textContent).toContain('921 řádků'));
    expect(stav.textContent?.replace(/\s/g, ' ')).toContain('2 487,4 hl'); // tisíce s nezlomitelnou mezerou
    expect(stav.textContent).toContain('(Majitel)');
    expect(within(stav).getAllByText('zatím nenahráno')).toHaveLength(4);
  });

  it('přečte soubory, ukáže souhrn a sporná místa, uloží všechny po sobě', async () => {
    h.cteni.set('11', vysledek('keg', 3, {
      poMezi: 2,
      sporne: [{ radek: 196, druh: 'rok', text: '31. 12. 2025 mezi daty kolem 29. 12. 2024' }, { radek: 21, druh: 'neuvedene_pivo', text: 'poznámka „Tutti"' }],
    }));
    h.cteni.set('22', vysledek('lahve', 1));
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    await screen.findByText('Co je v archivu');
    vyberSoubory(soubor('keg.xlsx', 11), soubor('lahve.xlsx', 22));
    const karty = await screen.findAllByTestId('archiv-soubor');
    expect(karty).toHaveLength(2);
    expect(within(karty[0]).getByTestId('archiv-souhrn-souboru').textContent).toBe('3 řádky · 5. 5. 2025 – 5. 5. 2025 · 3 hl');
    expect(karty[0].textContent).toContain('Po 30. 6. 2026: 2 řádky — ty jsou v appce, sem nejdou.');
    const sporna = within(karty[0]).getByTestId('archiv-sporna');
    expect(sporna.textContent).toContain('Sporná místa (2)');
    expect(sporna.textContent).toContain('Překlep v roce? (1)');
    expect(sporna.textContent).toContain('ř. 196 — 31. 12. 2025 mezi daty kolem 29. 12. 2024');
    expect((within(karty[0]).getByLabelText('Která tabulka') as HTMLSelectElement).value).toBe('keg');

    fireEvent.click(screen.getByRole('button', { name: 'Uložit do statistik (2 tabulky)' }));
    expect(await screen.findByTestId('archiv-hotovo')).toHaveProperty('textContent', ' Uloženo: Stáčení KEG, Stáčení lahví — 4 řádky. Statistiky je ukážou po otevření (Statistika).');
    expect(h.ulozeni).toEqual([{ zdroj: 'keg', soubor: 'keg.xlsx', radku: 3 }, { zdroj: 'lahve', soubor: 'lahve.xlsx', radku: 1 }]);
    expect(screen.queryAllByTestId('archiv-soubor')).toHaveLength(0);
  });

  it('nepoznaná tabulka: druh se vybere ručně a soubor se přečte znovu s ním', async () => {
    h.cteni.set('33', vysledek('keg', 1, { zdroj: null as unknown as ZdrojArchivu }));
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    await screen.findByText('Co je v archivu');
    vyberSoubory(soubor('x.xlsx', 33));
    const karta = await screen.findByTestId('archiv-soubor');
    const vyber = within(karta).getByLabelText('Která tabulka') as HTMLSelectElement;
    expect(vyber.value).toBe('');
    expect((screen.getByRole('button', { name: /Uložit do statistik/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(vyber, { target: { value: 'objednavky' } });
    await waitFor(() => expect(h.vybranyDruh).toContain('objednavky'));
    await waitFor(() => expect((screen.getByLabelText('Která tabulka') as HTMLSelectElement).value).toBe('objednavky'));
    expect((screen.getByRole('button', { name: /Uložit do statistik/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('řádky po 30. 6.: porovnání tabulka × appka u souboru; jiný druh tabulky = porovnat s jinými zápisy', async () => {
    const po = (den: string) => ({
      zdroj: 'prodejna' as const, den, radek: 40, pivo: '12° Světlá', pivoText: null, limonada: false, odberatelText: null,
      druhObalu: 'bottle' as const, objemL: 1, kusu: 3, litry: 3,
    });
    h.cteni.set('44', vysledek('prodejna', 1, { poMezi: 2, poMeziRadky: [po('2026-07-02'), po('2026-08-20')] }));
    h.cteni.set('45', vysledek('lahve', 1));
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    await screen.findByText('Co je v archivu');
    vyberSoubory(soubor('prodejna.xlsx', 44), soubor('lahve.xlsx', 45));
    const karty = await screen.findAllByTestId('archiv-soubor');
    const porovnani = within(karty[0]).getByTestId('archiv-proti-appce');
    await waitFor(() => expect(within(porovnani).getAllByTestId('archiv-proti-appce-mesic')).toHaveLength(2));
    expect(within(porovnani).getByTestId('archiv-proti-appce-souhrn').textContent).toBe(' — liší se 2 z 2 měsíců');
    expect(h.porovnani).toEqual([['prodejna', '2026-07-01', '2026-08-20']]);
    expect(within(karty[1]).queryByTestId('archiv-proti-appce')).toBeNull();
    fireEvent.change(within(karty[0]).getByLabelText('Která tabulka'), { target: { value: 'keg' } });
    await waitFor(() => expect(h.porovnani[h.porovnani.length - 1]).toEqual(['keg', '2026-07-01', '2026-08-20']));
  });

  it('dvakrát stejná tabulka, nečitelný soubor nebo chybějící migrace — uložit nejde', async () => {
    h.cteni.set('11', vysledek('keg', 1));
    h.cteni.set('12', vysledek('keg', 2));
    h.cteni.set('13', new Error('Appka v souboru nenašla hlavičku.'));
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    await screen.findByText('Co je v archivu');
    vyberSoubory(soubor('a.xlsx', 11), soubor('b.xlsx', 12));
    expect(await screen.findAllByTestId('archiv-duplicita')).toHaveLength(2);
    const ulozit = () => screen.getByRole('button', { name: /Uložit do statistik/ }) as HTMLButtonElement;
    expect(ulozit().disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat b.xlsx' }));
    await waitFor(() => expect(ulozit().disabled).toBe(false));
    vyberSoubory(soubor('c.xlsx', 13));
    expect((await screen.findByTestId('archiv-chyba-souboru')).textContent).toBe('Appka v souboru nenašla hlavičku.');
    expect(ulozit().disabled).toBe(true);
  });

  it('bez migrace řekne, kterou spustit, a uložit nepustí', async () => {
    h.stav = { nahrani: [], chybiMigrace: true, chyba: null };
    h.cteni.set('11', vysledek('keg', 1));
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    expect((await screen.findByTestId('archiv-migrace')).textContent).toContain('20261231530000_archiv_tabulek.sql');
    vyberSoubory(soubor('keg.xlsx', 11));
    await screen.findByTestId('archiv-soubor');
    expect((screen.getByRole('button', { name: /Uložit do statistik/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('chyba při ukládání: řekne u které tabulky, co už je uložené, a soubory nechá', async () => {
    h.cteni.set('11', vysledek('keg', 1));
    h.cteni.set('22', vysledek('rezani', 1));
    h.vysledkyUlozeni = [{ ok: true, radku: 1, litry: 100 }, { ok: false, chyba: 'Uložení se nepovedlo (Failed to fetch).', chybiMigrace: false }];
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    await screen.findByText('Co je v archivu');
    vyberSoubory(soubor('keg.xlsx', 11), soubor('rez.xlsx', 22));
    await screen.findAllByTestId('archiv-soubor');
    fireEvent.click(screen.getByRole('button', { name: 'Uložit do statistik (2 tabulky)' }));
    expect((await screen.findByTestId('archiv-chyba')).textContent).toBe('Řezání: Uložení se nepovedlo (Failed to fetch). (Uloženo už: Stáčení KEG.)');
    expect(screen.getAllByTestId('archiv-soubor')).toHaveLength(2);
    expect(screen.queryByTestId('archiv-hotovo')).toBeNull();
  });

  it('moc velký soubor se nečte', async () => {
    render(<ArchivTabulekNahrani open onClose={() => {}} />);
    await screen.findByText('Co je v archivu');
    vyberSoubory(soubor('velky.xlsx', 11 * 1024 * 1024));
    expect((await screen.findByTestId('archiv-chyba-souboru')).textContent).toBe('Soubor je moc velký (max 10 MB).');
    expect(h.vybranyDruh).toEqual([]);
  });
});
