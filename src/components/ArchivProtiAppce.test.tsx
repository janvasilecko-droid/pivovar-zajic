// Okno nahrání → „Po 30. 6. 2026: tabulka × appka" (majitel 3. 12. 2026).
// Řádky tabulky i zápisy appky jsou VYMYŠLENÉ; načítání z appky je napodobené.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { RadekArchivu } from '../lib/archivTabulek';
import type { RadekAppky } from '../lib/archivProtiAppce';

vi.mock('../lib/archivProtiAppceData', () => ({
  nactiAppkuProPorovnani: async () => ({ chyba: 'v testu se z appky nečte' }),
}));

import ArchivProtiAppce from './ArchivProtiAppce';

const ex = (den: string, pivo: string, objemL: number, kusu: number): RadekArchivu => ({
  zdroj: 'prodejna', den, radek: 20, pivo, pivoText: null, limonada: false, odberatelText: null, druhObalu: objemL >= 5 ? 'keg' : 'bottle', objemL, kusu, litry: kusu * objemL,
});
const ap = (den: string, pivo: string, objemL: number, kusu: number): RadekAppky => ({ den, pivo, druh: objemL >= 5 ? 'keg' : 'bottle', objemL, kusu });
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Řádek tabulky měsíců: buňky oddělené mezerou (textContent je slepí). */
const bunky = (tr: HTMLElement) => [...tr.querySelectorAll('td')].map((td) => text(td as HTMLElement)).join(' ');

afterEach(cleanup);

const EXCEL = [
  ex('2026-06-28', 'Desítka', 1, 99), // archiv, do porovnání nepatří
  ex('2026-07-03', 'Desítka', 1, 12),
  ex('2026-08-05', '12° Světlá', 0.5, 20),
  ex('2026-08-14', 'Desítka', 1, 6),
];

describe('ArchivProtiAppce', () => {
  it('bez řádků po 30. 6. se nic neukáže a z appky se nečte', () => {
    const nacti = vi.fn();
    const { container } = render(<ArchivProtiAppce zdroj="prodejna" radky={[ex('2026-06-28', 'Desítka', 1, 3)]} nacti={nacti} />);
    expect(container.innerHTML).toBe('');
    expect(nacti).not.toHaveBeenCalled();
  });

  it('načte appku za období tabulky, ukáže měsíce a kde se liší', async () => {
    let vrat!: (v: { radky: RadekAppky[] }) => void;
    const nacti = vi.fn(() => new Promise<{ radky: RadekAppky[] }>((r) => { vrat = r; }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={EXCEL} nacti={nacti} />);
    expect(nacti).toHaveBeenCalledWith('prodejna', '2026-07-01', '2026-08-14');
    const okno = screen.getByTestId('archiv-proti-appce');
    expect(within(okno).getByRole('status').textContent).toContain('Načítám zápisy z appky');
    expect(text(okno)).toContain('Tabulka má zápisy po 30. 6. do 14. 8. 2026. Porovnávají se se zápisy v appce od 1. 7. 2026 do 14. 8. 2026');
    expect(screen.queryByTestId('archiv-proti-appce-souhrn')).toBeNull();

    await act(async () => vrat({
      radky: [
        ap('2026-07-03', 'Desitka', 1, 12),
        ap('2026-08-05', '12° Světlá', 0.5, 16),
        ap('2026-08-14', 'Desítka', 1, 6),
        ap('2026-08-20', 'Desítka', 1, 50), // po posledním zápisu tabulky
      ],
    }));
    expect(within(okno).queryByRole('status')).toBeNull();
    expect(screen.getByTestId('archiv-proti-appce-souhrn').textContent).toBe(' — liší se 1 z 2 měsíců');
    const mesice = screen.getAllByTestId('archiv-proti-appce-mesic').map(bunky);
    expect(mesice).toEqual(['červenec 2026 12 l 12 l sedí', 'srpen 2026 16 l 14 l +2 l']);
    const detaily = screen.getAllByTestId('archiv-proti-appce-detail');
    expect(detaily).toHaveLength(1);
    const d = text(detaily[0]);
    expect(d).toContain('srpen 2026: kde se liší');
    expect(d).toContain('5. 8. 10 l · 8 l');
    expect(d).toContain('12° Světlá · lahev 0,5 l 20 ks · 16 ks');
    expect(d).toContain('Sedí 1 den a 1 položka.');
  });

  it('všechno sedí: souhrn to řekne a detaily nejsou', async () => {
    const nacti = vi.fn(async () => ({ radky: [ap('2026-07-03', 'Desítka', 1, 12), ap('2026-08-05', '12° Světlá', 0.5, 20), ap('2026-08-14', 'Desítka', 1, 6)] }));
    render(<ArchivProtiAppce zdroj="lahve" radky={EXCEL} nacti={nacti} />);
    expect((await screen.findByTestId('archiv-proti-appce-souhrn')).textContent).toBe(' — všechno sedí');
    expect(screen.queryAllByTestId('archiv-proti-appce-detail')).toHaveLength(0);
    expect(screen.getAllByTestId('archiv-proti-appce-mesic').map(bunky)).toEqual(['červenec 2026 12 l 12 l sedí', 'srpen 2026 16 l 16 l sedí']);
  });

  it('v tabulce méně: rozdíl s minusem; dny jen v appce s pomlčkou; počty dnů a položek česky', async () => {
    const nacti = vi.fn(async () => ({
      radky: [ap('2026-07-03', 'Desítka', 1, 12), ap('2026-07-09', 'Jantar', 1, 3), ap('2026-07-10', 'Jantar', 1, 1.5), ap('2026-08-05', '12° Světlá', 0.5, 20), ap('2026-08-14', 'Desítka', 1, 6)],
    }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={EXCEL} nacti={nacti} />);
    expect((await screen.findByTestId('archiv-proti-appce-souhrn')).textContent).toBe(' — liší se 1 z 2 měsíců');
    expect(screen.getAllByTestId('archiv-proti-appce-mesic').map(bunky)[0]).toBe('červenec 2026 12 l 16,5 l −4,5 l');
    const d = text(screen.getByTestId('archiv-proti-appce-detail'));
    expect(d).toContain('9. 7. — · 3 l');
    expect(d).toContain('10. 7. — · 1,5 l');
    expect(d).toContain('Jantar · lahev 1 l 0 ks · 4,5 ks');
    expect(d).toContain('Sedí 1 den a 1 položka.');
    expect(d).not.toContain('5. 8.');
  });

  it('skloňování: 2–4 dny a položky, 5 a víc dnů a položek, 0 dnů', async () => {
    const den = (d: number) => `2026-07-${String(d).padStart(2, '0')}`;
    const piva = ['A', 'B', 'C', 'D', 'E'];
    const excel = piva.map((p, i) => ex(den(i + 1), p, 1, 1));
    const vse = vi.fn(async () => ({ radky: [...piva.map((p, i) => ap(den(i + 1), p, 1, 1)), ap(den(5), 'F', 1, 1)] }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={excel} nacti={vse} />);
    expect(text(await screen.findByTestId('archiv-proti-appce-detail'))).toContain('Sedí 4 dny a 5 položek.');
    cleanup();
    const nic = vi.fn(async () => ({ radky: [ap(den(1), 'A', 1, 2), ap(den(2), 'B', 1, 2)] }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={excel.slice(0, 2)} nacti={nic} />);
    expect(text(await screen.findByTestId('archiv-proti-appce-detail'))).toContain('Sedí 0 dnů a 0 položek.');
    cleanup();
    const dva = vi.fn(async () => ({ radky: [ap(den(1), 'A', 1, 1), ap(den(2), 'B', 1, 1), ap(den(3), 'C', 1, 1), ap(den(4), 'D', 1, 1), ap(den(5), 'E', 1, 3)] }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={excel} nacti={dva} />);
    expect(text(await screen.findByTestId('archiv-proti-appce-detail'))).toContain('Sedí 4 dny a 4 položky.');
    cleanup();
    const pet = vi.fn(async () => ({ radky: [...piva.map((p, i) => ap(den(i + 1), p, 1, 1)), ap(den(6), 'F', 1, 1)] }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={[...excel, ex(den(6), 'G', 1, 1)]} nacti={pet} />);
    expect(text(await screen.findByTestId('archiv-proti-appce-detail'))).toContain('Sedí 6 dnů a 5 položek.'); // den 6: G v tabulce, F v appce — litry sedí, položky ne
    expect(screen.getByTestId('archiv-proti-appce-souhrn').textContent).toBe(' — liší se 1 z 1 měsíce');
  });

  it('den jen v tabulce: v appce pomlčka; litry na setiny; 2 položky', async () => {
    const nacti = vi.fn(async () => ({ radky: [ap('2026-07-03', 'Desítka', 1, 12), ap('2026-07-03', 'Ale', 1, 1)] }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={[ex('2026-07-03', 'Desítka', 1, 12), ex('2026-07-03', 'Ale', 1, 1), ex('2026-07-04', 'Jantar', 0.33, 6)]} nacti={nacti} />);
    const d = text(await screen.findByTestId('archiv-proti-appce-detail'));
    expect(d).toContain('4. 7. 1,98 l · —');
    expect(d).toContain('Sedí 1 den a 2 položky.');
    expect(screen.getAllByTestId('archiv-proti-appce-mesic').map(bunky)).toEqual(['červenec 2026 14,98 l 13 l +1,98 l']);
  });

  it('jeden měsíc: „liší se 1 z 1 měsíce"', async () => {
    const nacti = vi.fn(async () => ({ radky: [ap('2026-07-03', 'Desítka', 1, 2)] }));
    render(<ArchivProtiAppce zdroj="prodejna" radky={[ex('2026-07-03', 'Desítka', 1, 3)]} nacti={nacti} />);
    expect((await screen.findByTestId('archiv-proti-appce-souhrn')).textContent).toBe(' — liší se 1 z 1 měsíce');
  });

  it('chyba načtení: věta pro člověka, žádná čísla', async () => {
    const nacti = vi.fn(async () => ({ chyba: 'Zápisy z appky se nepodařilo načíst.' }));
    render(<ArchivProtiAppce zdroj="keg" radky={EXCEL} nacti={nacti} />);
    expect((await screen.findByTestId('archiv-proti-appce-chyba')).textContent).toBe('Zápisy z appky se nepodařilo načíst.');
    expect(screen.queryByTestId('archiv-proti-appce-souhrn')).toBeNull();
    expect(screen.queryAllByTestId('archiv-proti-appce-mesic')).toHaveLength(0);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('jiná tabulka v tomtéž okně: čísla předchozí zmizí a načítá se znovu', async () => {
    const nacti = vi.fn(async (_z: string, od: string) => ({ radky: od === '2026-07-01' ? [ap('2026-07-03', 'Desítka', 1, 12)] : [] }));
    const { rerender } = render(<ArchivProtiAppce zdroj="prodejna" radky={EXCEL} nacti={nacti} />);
    await screen.findByTestId('archiv-proti-appce-souhrn');
    let pust!: () => void;
    const pomale = vi.fn(() => new Promise<{ radky: RadekAppky[] }>((r) => { pust = () => r({ radky: [] }); }));
    rerender(<ArchivProtiAppce zdroj="keg" radky={[ex('2026-09-02', 'Osma', 50, 1)]} nacti={pomale} />);
    expect(screen.getByRole('status').textContent).toContain('Načítám zápisy z appky');
    expect(screen.queryAllByTestId('archiv-proti-appce-mesic')).toHaveLength(0);
    await act(async () => pust());
    expect(screen.getAllByTestId('archiv-proti-appce-mesic').map(bunky)).toEqual(['září 2026 50 l 0 l +50 l']);
  });

  it('jiná tabulka v tomtéž okně: načte znovu a pozdě došlá stará odpověď nic nepřepíše', async () => {
    const cekajici: ((v: { radky: RadekAppky[] }) => void)[] = [];
    const nacti = vi.fn(() => new Promise<{ radky: RadekAppky[] }>((r) => { cekajici.push(r); }));
    const { rerender } = render(<ArchivProtiAppce zdroj="prodejna" radky={EXCEL} nacti={nacti} />);
    rerender(<ArchivProtiAppce zdroj="lahve" radky={[ex('2026-09-02', 'Osma', 1, 4)]} nacti={nacti} />);
    expect(nacti).toHaveBeenLastCalledWith('lahve', '2026-09-01', '2026-09-02');
    await act(async () => cekajici[1]({ radky: [ap('2026-09-02', 'Osma', 1, 4)] }));
    await act(async () => cekajici[0]({ radky: [] }));
    expect(screen.getAllByTestId('archiv-proti-appce-mesic').map(bunky)).toEqual(['září 2026 4 l 4 l sedí']);
    expect(screen.getByTestId('archiv-proti-appce-souhrn').textContent).toBe(' — všechno sedí');
  });
});
