// Stáčení lahví: den zápisu (majitel 14. 12. 2026, pondělí) — stejná pojistka jako u KEGů (Kegging.denZapisu.test.tsx).
// Zápis na den, který teprve bude (středa tohoto týdne místo minulé), se před uložením zeptá; Sklad počítá jen do dneška.
// Potvrzovací okno bez ToastHostu padá na window.confirm, takže se odpověď zadává přes jeho spy.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import BottlingScreen from './BottlingScreen';

const h = vi.hoisted(() => ({
  DB: {
    bottling: [],
    beers: [{ id: 'beer-12', name: '12° Světlá', is_active: true, sort_order: 1 }],
    packages: [
      { id: 'pkg-15', label: 'PET 1,5 l', kind: 'bottle', volume_l: 1.5, sort_order: 1 },
      { id: 'pkg-05', label: 'PET 0,5 l', kind: 'bottle', volume_l: 0.5, sort_order: 2 },
      { id: 'keg-50', label: 'KEG 50l', kind: 'keg', volume_l: 50, sort_order: 3 },
    ],
    orders: [], order_items: [], inventory: [], fasovani: [], fasovani_private: [],
    writeoffs: [], kegging: [], keg_prefuk: [], zavoz_deductions: [], bottling_plans: [],
  } as Record<string, any[]>,
  vlozeno: [] as any[],
}));

vi.mock('../lib/supabase', () => {
  function makeQuery(table: string) {
    const data = h.DB[table] ?? [];
    const q: any = Promise.resolve({ data, error: null });
    q.select = vi.fn(() => q);
    q.order = vi.fn(() => q);
    q.eq = vi.fn(() => q);
    q.in = vi.fn(() => q);
    q.limit = vi.fn(() => q);
    q.maybeSingle = vi.fn().mockResolvedValue({ data: data[0] ?? null, error: null });
    q.insert = vi.fn((payload: any) => {
      h.vlozeno.push(...(Array.isArray(payload) ? payload : [payload]).map((r: any) => ({ ...r, __tabulka: table })));
      const v: any = Promise.resolve({ data: [], error: null });
      v.select = vi.fn(() => v);
      return v;
    });
    q.update = vi.fn(() => q);
    return q;
  }
  return {
    supabase: { from: vi.fn((t: string) => makeQuery(t)) },
    fetchAllRows: vi.fn((t: string) => makeQuery(t)),
    useRealtime: vi.fn(),
    beerBg: vi.fn(() => '#f59e0b'),
    beerText: vi.fn(() => '#000'),
    beerName: vi.fn((b: any) => b?.name ?? ''),
    pkgBg: vi.fn(() => '#ef4444'),
    pkgText: vi.fn(() => '#fff'),
    formatPackageLabel: vi.fn((l: string) => l),
  };
});
vi.mock('../lib/sdilenaData', () => ({
  nactiSdilenouTabulku: vi.fn(async (t: string) => ({ data: h.DB[t] ?? [], error: null })),
}));
vi.mock('../lib/auth', () => ({ useAuth: vi.fn(() => ({ profile: { role: 'admin', display_name: 'Test' } })) }));
vi.mock('../lib/checklistData', () => ({ synchronizuj: vi.fn().mockResolvedValue(undefined), ulozStav: vi.fn() }));
vi.mock('../lib/bottleSanitation', () => ({ autoLogBottleSanitationFromChecklist: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../components/BottlingChecklistModal', () => ({
  BottlingChecklistModal: () => null,
  DEFAULT_ITEMS: [],
  isStartChecklistCompleteForDate: vi.fn(() => true),
  isMonthlyChecklistCompleteForDate: vi.fn(() => true),
  MONTHLY_CATEGORY: '4. Měsíční údržba (1x měsíčně)',
}));
vi.mock('../components/VoiceRecorder', () => ({ VoiceRecorder: () => null }));
vi.mock('../components/ImportBottlingFromImage', () => ({ ImportBottlingFromImage: () => null }));
vi.mock('../components/ImportStaceniLahviExcel', () => ({ default: () => null }));
vi.mock('../lib/orderParser', () => ({
  parseFreeTextEntries: vi.fn(() => []),
  loadAliasMap: vi.fn().mockResolvedValue({}),
  emptyAliasMap: vi.fn(() => ({})),
}));
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<any>()),
  businessDateISO: () => '2026-12-14',
}));
vi.mock('../components/WeeklyOrderSummaryCard', () => ({
  isoWeekKey: vi.fn(() => '2026-51'),
  weekRange: vi.fn(() => ({ start: new Date('2026-12-14T00:00:00Z'), end: new Date('2026-12-20T00:00:00Z'), label: '14. 12. – 20. 12.' })),
  shiftWeek: vi.fn((k: string) => k),
}));

const KLIC = 'rozepsane_staceni_lahve';
const otevri = () => render(<BottlingScreen setPage={vi.fn()} initialSubTab="zapis" />);
const dnyZapisu = () => h.vlozeno.filter((r) => r.__tabulka === 'bottling').map((r) => [r.entry_date, r.package_id, Number(r.quantity)]);
/** Rozepsaných 30 × PET 1,5 l ze 1 sudu 50 l na zadaný den (jako po „Zavřít a nechat rozepsané"). */
const rozepsano = (den: string) => localStorage.setItem(KLIC, JSON.stringify({
  entryRows: [{ beerId: 'beer-12', pkgId: 'pkg-15', qty: '30', kegPkgId: 'keg-50', kegQty: '1' }], date: den, note: '', ulozeno: '2026-12-14T08:00:00.000Z',
}));
const ulozit = () => fireEvent.click(screen.getByRole('button', { name: 'Uložit stáčení lahví' }));
const dobehloUlozeni = () => waitFor(() => expect(screen.queryByText(/Zápis stáčení/)).toBeNull());

describe('Stáčení lahví — den zápisu', { timeout: 15_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    h.vlozeno.length = 0;
    h.DB.bottling = [];
    vi.clearAllMocks();
  });

  it('dnešek: nic se neptá a uloží se na dnešek', async () => {
    const potvrzeni = vi.spyOn(window, 'confirm').mockReturnValue(true);
    rozepsano('2026-12-14');
    otevri();
    await screen.findByText(/Zápis stáčení \(1,5 l: 30\)/);
    ulozit();
    await waitFor(() => expect(h.vlozeno.length).toBeGreaterThan(0));
    expect(dnyZapisu()).toEqual([['2026-12-14', 'pkg-15', 30]]);
    expect(potvrzeni).not.toHaveBeenCalled();
    await dobehloUlozeni();
  });

  it('minulá středa: nic se neptá a uloží se přesně na 9. 12.', async () => {
    const potvrzeni = vi.spyOn(window, 'confirm').mockReturnValue(true);
    rozepsano('2026-12-09');
    otevri();
    await screen.findByText(/Zápis stáčení \(1,5 l: 30\)/);
    ulozit();
    await waitFor(() => expect(h.vlozeno.length).toBeGreaterThan(0));
    expect(dnyZapisu()).toEqual([['2026-12-09', 'pkg-15', 30]]);
    expect(potvrzeni).not.toHaveBeenCalled();
    await dobehloUlozeni();
  });

  it('středa tohoto týdne: zeptá se; „Změnit den" nic neuloží a rozepsané zůstane', async () => {
    const potvrzeni = vi.spyOn(window, 'confirm').mockReturnValue(false);
    rozepsano('2026-12-16');
    otevri();
    await screen.findByText(/Zápis stáčení \(1,5 l: 30\)/);
    ulozit();
    await waitFor(() => expect(potvrzeni).toHaveBeenCalledTimes(1));
    const otazka = String(potvrzeni.mock.calls[0][0]);
    expect(otazka).toContain('Den středa 16. 12. (za 2 dny) teprve bude.');
    expect(otazka).toContain('Sklad ho započítá až v ten den.');
    expect(h.vlozeno).toEqual([]);
    expect(screen.getByText(/Zápis stáčení \(1,5 l: 30\)/)).toBeTruthy();
    expect(localStorage.getItem(KLIC)).not.toBeNull();
  });

  it('po potvrzení „Ano, zapsat dopředu" se uloží přesně na vybraný budoucí den', async () => {
    const potvrzeni = vi.spyOn(window, 'confirm').mockReturnValue(true);
    rozepsano('2026-12-16');
    otevri();
    await screen.findByText(/Zápis stáčení \(1,5 l: 30\)/);
    ulozit();
    await waitFor(() => expect(h.vlozeno.length).toBeGreaterThan(0));
    expect(potvrzeni).toHaveBeenCalledTimes(1);
    expect(dnyZapisu()).toEqual([['2026-12-16', 'pkg-15', 30]]);
    await dobehloUlozeni();
  });

  it('uložené na jiný den je popsané dnem („st 9. 12."), ne „dnes" a ne 2026-12-09', async () => {
    h.DB.bottling = [{ id: 'b1', entry_date: '2026-12-09', created_at: '2026-12-14T08:45:00Z', beer_id: 'beer-12', package_id: 'pkg-15', quantity: 30 }];
    rozepsano('2026-12-09');
    otevri();
    await screen.findByText(/Zápis stáčení \(1,5 l: 30\)/);
    expect(await screen.findByText(/st 9\. 12\. stočeno do lahví/)).toBeTruthy();
    expect(screen.queryByText(/2026-12-09 stočeno do lahví/)).toBeNull();
  });
});
