// Statistika se staršími daty z tabulek (do 30. 6. 2026, majitel 2. 12. 2026):
// Výstav, Po pivech a Prodejna dostanou archiv vedle dat appky. Data jsou vymyšlená.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RadekArchivuDb } from '../lib/archivStatistiky';

const tabulky = vi.hoisted(() => ({} as Record<string, unknown[]>));
const archiv = vi.hoisted(() => ({ radky: [] as RadekArchivuDb[], nacteni: 0 }));
const props = vi.hoisted(() => ({
  vystav: null as null | Record<string, any>, piva: null as null | Record<string, any>, prodejna: null as null | Record<string, any>,
  odberatele: null as null | Record<string, any>,
  trendy: null as null | Record<string, any>,
}));
const auth = vi.hoisted(() => ({ stav: {} as Record<string, unknown> }));

vi.mock('../lib/auth', () => ({ useAuth: () => auth.stav }));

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
    // Po stránkách se tu čtou jen naučené zkratky a rozhodnutí o odběratelích z tabulek; ostatní prázdné jako dřív.
    fetchAllRows: (t: string) => {
      const data = ['place_aliases', 'archiv_odberatele'].includes(t) ? (tabulky[`db_${t}`] ?? []) : [];
      return { order: () => Promise.resolve({ data, error: null }), then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) };
    },
    useRealtime: () => {},
  };
});
vi.mock('../lib/archivStatistiky', async (orig) => ({
  ...(await orig<object>()),
  nactiArchivStatistik: async () => { archiv.nacteni += 1; return archiv.radky; },
}));
vi.mock('../components/StatistikaVystav', async (orig) => ({
  ...(await orig<object>()),
  default: (p: Record<string, any>) => { props.vystav = p; return <div data-testid="vystav" />; },
}));
vi.mock('../components/StatistikaPoPivech', () => ({ default: (p: Record<string, any>) => { props.piva = p; return <div data-testid="popivech" />; } }));
vi.mock('../components/StatistikaProdejny', () => ({ default: (p: Record<string, any>) => { props.prodejna = p; return <div data-testid="prodejna" />; } }));
vi.mock('../components/StatistikaTrzby', () => ({ default: () => null }));
vi.mock('../components/StatistikaTanku', () => ({ default: () => null }));
vi.mock('../components/StatistikaMalychSudu', () => ({ default: () => null }));
vi.mock('../components/StatistikaTrendy', () => ({ default: (p: Record<string, any>) => { props.trendy = p; return null; } }));
vi.mock('../components/StatistikaOdberatelu', () => ({ default: (p: Record<string, any>) => { props.odberatele = p; return <div data-testid="odberatele" />; } }));
// Okno přiřazení: jen náhrada, která po „uložení" řekne, že se něco změnilo.
vi.mock('../components/ArchivOdberateleOkno', () => ({
  default: ({ onClose }: { onClose: (zmeneno: boolean) => void }) => (
    <div data-testid="okno-odberatelu"><button type="button" onClick={() => onClose(true)}>Uložit a zavřít</button></div>
  ),
}));

import History from './History';

const r = (o: Partial<RadekArchivuDb>): RadekArchivuDb => ({
  zdroj: 'keg', den: '2026-03-03', pivo: '12° Světlá', beer_id: 'b12', limonada: false, odberatel_text: null,
  druh_obalu: 'keg', objem_l: 50, kusu: 2, ...o,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-02T10:00:00+01:00'));
  props.vystav = null; props.piva = null; props.prodejna = null; props.odberatele = null; props.trendy = null;
  auth.stav = {};
  archiv.nacteni = 0;
  tabulky.db_places = [];
  tabulky.db_place_aliases = [];
  tabulky.db_archiv_odberatele = [];
  tabulky.db_beers = [
    { id: 'b12', name: '12° Světlá', is_active: true, sort_order: 1 },
    { id: 'bsa', name: 'Summer Ale', is_active: false, sort_order: 5 },
    { id: 'bgr', name: 'Grep', is_active: false, sort_order: 9 },
  ];
  tabulky.db_packages = [
    { id: 'k50', label: '50l', kind: 'keg', volume_l: 50, sort_order: 1 },
    { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1, sort_order: 2 },
  ];
  tabulky.kegging = [{ entry_date: '2026-11-10', beer_id: 'b12', package_id: 'k50', quantity: 3 }];
  tabulky.bottling = [];
  tabulky.fasovani_private = [{ entry_date: '2026-11-20', beer_id: 'b12', package_id: 'l1', quantity: 12 }];
  archiv.radky = [
    r({}),
    r({ zdroj: 'rezani', pivo: 'Summer Ale', beer_id: 'bsa', kusu: 1 }),
    r({ pivo: 'IPL', beer_id: null, den: '2025-01-28' }),
    r({ zdroj: 'lahve', druh_obalu: 'bottle', objem_l: 1, kusu: 30 }),
    r({ zdroj: 'prodejna', druh_obalu: 'bottle', objem_l: 1, kusu: 8 }),
    r({ zdroj: 'prodejna', pivo: 'Grep', beer_id: 'bgr', limonada: true, druh_obalu: 'bottle', objem_l: 1, kusu: 4 }),
    r({ zdroj: 'objednavky', odberatel_text: 'Maneo', den: '2026-02-10' }),
    r({ zdroj: 'objednavky', odberatel_text: 'Lokálka', den: '2026-06-28' }),
  ];
});

describe('Statistika: starší data z tabulek', () => {
  it('Výstav dostane archiv zvlášť (sudy, lahve, objednávky) a piva i z tabulek', async () => {
    render(<History />);
    await waitFor(() => expect(props.vystav?.archiv?.sudy?.length).toBe(3));
    const p = props.vystav!;
    // Data appky beze změny, archiv vedle.
    expect(p.keggingRows).toEqual([{ entry_date: '2026-11-10', beer_id: 'b12', package_id: 'k50', quantity: 3 }]);
    expect(p.archiv.sudy.map((x: any) => [x.entry_date, x.beer_id, x.quantity])).toEqual([
      ['2026-03-03', 'b12', 2], ['2026-03-03', 'bsa', 1], ['2025-01-28', 'archiv:IPL', 2],
    ]);
    expect(p.archiv.lahve).toEqual([{ entry_date: '2026-03-03', beer_id: 'b12', package_id: 'l1', quantity: 30 }]);
    expect(p.archiv.orders.map((o: any) => o.place_name)).toEqual(['Maneo', 'Lokálka']);
    // Poslední den objednávek z tabulek (pro poznámku u odběratelů) — nejpozdější, ne první řádek.
    expect(p.archiv.objednavkyDo).toBe('2026-06-28');
    // Aktivní piva napřed, neaktivní Summer Ale (má data v tabulce) a IPL z tabulky za nimi; Grep (limonáda jen v prodejně) ne.
    expect(p.piva.map((b: any) => b.id)).toEqual(['b12', 'bsa', 'archiv:IPL']);
    expect(screen.getByText(/Tady jen zápisy v appce \(od 1\. 7\. 2026\); starší tabulky z Disku jsou ve Výstavu výš\./)).toBeTruthy();
    // 📅 Porovnání let pod grafem po měsících: sudy i lahve z tabulek + appky (3. 12. 2026).
    expect(p.poMesicich.props.sudy.map((x: any) => x.entry_date)).toEqual(['2026-03-03', '2026-03-03', '2025-01-28', '2026-11-10']);
    expect(p.poMesicich.props.lahve.map((x: any) => x.quantity)).toEqual([30]);
    expect(p.poMesicich.props.sArchivem).toBe(true);
  });

  it('Žebříčky: „Piva letos proti loňsku" i se staršími daty z tabulek, odpisy dál jen z appky', async () => {
    render(<History initialSubTab="stats" />);
    await waitFor(() => expect(props.trendy?.sudyRoky?.length).toBe(4));
    expect(props.trendy!.sudy.map((x: any) => x.entry_date)).toEqual(['2026-11-10']);
    // Piva i obaly včetně těch z tabulek (IPL), ať má pivo z tabulky jméno.
    expect(props.trendy!.piva.map((b: any) => b.id)).toContain('archiv:IPL');
  });

  it('Po pivech a Prodejna dostanou tabulky i appku dohromady; limonády zvlášť', async () => {
    const { unmount } = render(<History initialSubTab="piva" />);
    await waitFor(() => expect(props.piva?.sudy?.length).toBe(4));
    expect(props.piva!.sudy.map((x: any) => x.entry_date)).toEqual(['2026-03-03', '2026-03-03', '2025-01-28', '2026-11-10']);
    expect(props.piva!.lahve.map((x: any) => x.quantity)).toEqual([30]);
    expect(props.piva!.sArchivem).toBe(true);
    unmount();
    render(<History initialSubTab="prodejna" />);
    await waitFor(() => expect(props.prodejna?.zapisy?.length).toBe(2));
    expect(props.prodejna!.zapisy.map((z: any) => [z.entry_date, z.quantity])).toEqual([['2026-03-03', 8], ['2026-11-20', 12]]);
    expect(props.prodejna!.limonady.map((z: any) => [z.entry_date, z.beer_id, z.quantity])).toEqual([['2026-03-03', 'bgr', 4]]);
    expect(props.prodejna!.sArchivem).toBe(true);
  });

  it('jen lahve z tabulek (bez sudů a objednávek): Výstav archiv dostane taky', async () => {
    archiv.radky = [r({ zdroj: 'lahve', druh_obalu: 'bottle', objem_l: 1, kusu: 30 })];
    render(<History />);
    await waitFor(() => expect(props.vystav?.archiv?.lahve?.length).toBe(1));
    expect(props.vystav!.archiv.sudy).toEqual([]);
    expect(props.vystav!.archiv.objednavkyDo).toBeNull();
    expect(screen.getByText(/Tady jen zápisy v appce/)).toBeTruthy();
  });

  it('odběratelé z tabulek: stejné jméno a rozhodnutí správce přiřadí, ostatní čekají (Výstav i záložka Odběratelé)', async () => {
    tabulky.db_places = [{ id: 'p-man', name: 'Maneo' }, { id: 'p-lok', name: 'Lokálka Říčany' }];
    tabulky.db_archiv_odberatele = [{ jmeno_norm: 'lokalka', jmeno: 'Lokálka', place_id: 'p-lok', vlastni_jmeno: null, neuvedeny: false }];
    archiv.radky = [
      ...archiv.radky,
      r({ zdroj: 'objednavky', odberatel_text: 'Trilobit', den: '2026-05-05' }),
      r({ zdroj: 'objednavky', odberatel_text: null, den: '2026-05-06' }),
    ];
    const { unmount } = render(<History />);
    await waitFor(() => expect(props.vystav?.archiv?.orders?.length).toBe(4));
    expect(props.vystav!.archiv.orders.map((o: any) => [o.prirazeni, o.place_name])).toEqual([
      ['prirazeno', 'Maneo'], ['prirazeno', 'Lokálka Říčany'], ['neprirazeno', 'Trilobit'], ['neuvedeny', null],
    ]);
    // Bez práva správce není čím přiřazovat.
    expect(props.vystav!.onPriradit).toBeUndefined();
    unmount();

    render(<History initialSubTab="odberatele" />);
    await waitFor(() => expect(props.odberatele?.orders?.length).toBe(3));
    // Záložka Odběratelé: přiřazené a „bez odběratele" z tabulek vedle appky, nepřiřazené ne.
    expect(props.odberatele!.orders.map((o: any) => o.place_name)).toEqual(['Maneo', 'Lokálka Říčany', null]);
    expect(props.odberatele!.orderItems.map((p: any) => p.order_id)).toEqual(['archiv:obj:6', 'archiv:obj:7', 'archiv:obj:8', 'archiv:obj:9']);
    expect(screen.getByTestId('odberatele-z-tabulek').textContent).toContain('Jedno jméno ještě přiřazené není — jeho objednávky tu chybí.');
    expect(screen.queryByRole('button', { name: 'Přiřadit odběratele' })).toBeNull();
  });

  it('správce: „Přiřadit odběratele" otevře okno; po uložení se Statistika načte znovu', async () => {
    auth.stav = { profile: { role: 'admin' }, user: { email: 'nekdo@example.cz' } };
    archiv.radky = [...archiv.radky, r({ zdroj: 'objednavky', odberatel_text: 'Trilobit', den: '2026-05-05' })];
    render(<History initialSubTab="odberatele" />);
    const tlacitko = await screen.findByRole('button', { name: 'Přiřadit odběratele' });
    expect(screen.getByTestId('odberatele-z-tabulek').textContent).toContain('3 jména ještě přiřazená nejsou');
    const predtim = archiv.nacteni;
    fireEvent.click(tlacitko);
    fireEvent.click(await screen.findByRole('button', { name: 'Uložit a zavřít' }));
    await waitFor(() => expect(archiv.nacteni).toBe(predtim + 1));
    expect(screen.queryByTestId('okno-odberatelu')).toBeNull();
  });

  it('bez archivu (migrace ještě neběžela) je všechno jako dřív', async () => {
    archiv.radky = [];
    const { unmount } = render(<History />);
    await waitFor(() => expect(props.vystav?.keggingRows?.length).toBe(1));
    expect(props.vystav!.archiv).toBeUndefined();
    expect(screen.getByText(/Letos v kusech/)).toBeTruthy();
    expect(screen.queryByText(/Tady jen zápisy v appce/)).toBeNull();
    unmount();
    render(<History initialSubTab="prodejna" />);
    await waitFor(() => expect(props.prodejna?.zapisy?.length).toBe(1));
    expect(props.prodejna!.sArchivem).toBe(false);
    expect(props.prodejna!.piva.map((b: any) => b.id)).toEqual(['b12', 'bsa', 'bgr']);
  });
});
