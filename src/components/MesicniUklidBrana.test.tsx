// @vitest-environment jsdom
// Brána okna „Měsíční úklid": okno se stáhne, až když je ho potřeba (úklid startu 5. 12. 2026).
// Nesmí se ale stát, že se kvůli tomu úklid nepřipomene nebo že dlaždice na ploše nic neotevře.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MesicniUklidBrana } from './MesicniUklidBrana';
import { cleanupMonthKey, otevriMesicniUklid, OTEVRIT_MESICNI_UKLID_EVENT } from '../lib/monthlyCleanup';

let posledniTyden = true;
vi.mock('../lib/monthlyCleanup', async () => {
  const skutecne = await vi.importActual<typeof import('../lib/monthlyCleanup')>('../lib/monthlyCleanup');
  return { ...skutecne, isLastWeekOfMonth: () => posledniTyden };
});
// Odložení „na konec týdne" se od pátku připomíná samo — test nesmí záviset na dni, kdy běží.
// Úterý 1. 12. 2026 leží v posledním týdnu listopadu (pondělí 30. 11. až neděle 6. 12.).
const UTERY = new Date(2026, 11, 1, 9, 0);
const PATEK = new Date(2026, 11, 4, 9, 0);

// Místo skutečného okna jednoduchá náhrada: pozná se na ní, že se „stáhla" a co dostala.
const stav = vi.hoisted(() => ({ stazeno: 0, pripojeno: 0 }));
vi.mock('./MonthlyCleanupWarning', async () => {
  stav.stazeno += 1;
  const { useEffect } = await import('react');
  return {
    MonthlyCleanupWarning: (p: { otevritSChecklistem?: boolean; onOpenMonthlyChecklist?: () => void; onOpenKegMonthlyChecklist?: () => void }) => {
      useEffect(() => { stav.pripojeno += 1; }, []);
      return (
        <div data-testid="okno" data-checklist={p.otevritSChecklistem ? 'ano' : 'ne'}>
          <button type="button" onClick={p.onOpenMonthlyChecklist}>lahve</button>
          <button type="button" onClick={p.onOpenKegMonthlyChecklist}>keg</button>
        </div>
      );
    },
  };
});

const KLIC = () => 'monthly_cleanup_dismiss_' + cleanupMonthKey();

describe('MesicniUklidBrana', () => {
  beforeEach(() => {
    posledniTyden = true;
    localStorage.clear();
    stav.pripojeno = 0;
    // Jen hodiny — časovače musí běžet, čeká na ně hledání okna na obrazovce.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(UTERY);
  });
  afterEach(() => { vi.useRealTimers(); });

  // ⚠️ Musí zůstat PRVNÍ: jakmile se okno jednou stáhne, drží si ho testovací prostředí v paměti
  // a počítadlo stažení by už neřeklo nic.
  it('mimo poslední týden měsíce se okno vůbec nestahuje a nic se nekreslí', async () => {
    posledniTyden = false;
    const { container } = render(<MesicniUklidBrana />);
    await act(async () => { await Promise.resolve(); });
    expect(stav.stazeno).toBe(0);
    expect(container.innerHTML).toBe('');
  });

  it('hotový nebo podruhé odložený úklid okno při spuštění nestahuje', async () => {
    for (const faze of ['done', 'friday', 'week_start']) {
      localStorage.setItem(KLIC(), faze);
      const { container, unmount } = render(<MesicniUklidBrana />);
      await act(async () => { await Promise.resolve(); });
      expect(container.innerHTML, faze).toBe('');
      unmount();
    }
    expect(stav.stazeno).toBe(0);
    expect(stav.pripojeno).toBe(0);
  });

  it('když je okna potřeba, stáhne se (počítadlo stažení opravdu měří)', async () => {
    render(<MesicniUklidBrana />);
    await screen.findByTestId('okno');
    expect(stav.stazeno).toBe(1);
  });

  it('odložené „na konec týdne" se od pátku stáhne a ukáže znovu', async () => {
    localStorage.setItem(KLIC(), 'week_start');
    vi.setSystemTime(PATEK);
    render(<MesicniUklidBrana />);
    expect((await screen.findByTestId('okno')).getAttribute('data-checklist')).toBe('ne');
  });

  it('v posledním týdnu se okno stáhne a ukáže samo — bez rozbaleného checklistu', async () => {
    render(<MesicniUklidBrana />);
    const okno = await screen.findByTestId('okno');
    expect(okno.getAttribute('data-checklist')).toBe('ne');
  });

  it('odložené okno vyvolá dlaždice „Měsíční úklid" — připojí se rovnou s checklistem', async () => {
    localStorage.setItem(KLIC(), 'friday');
    const { container } = render(<MesicniUklidBrana />);
    expect(container.innerHTML).toBe('');
    act(() => otevriMesicniUklid());
    const okno = await screen.findByTestId('okno');
    expect(okno.getAttribute('data-checklist')).toBe('ano');
  });

  it('dlaždice otevře okno i mimo poslední týden (okno o to bylo požádáno výslovně)', async () => {
    posledniTyden = false;
    render(<MesicniUklidBrana />);
    act(() => otevriMesicniUklid());
    expect((await screen.findByTestId('okno')).getAttribute('data-checklist')).toBe('ano');
  });

  it('okno se připojí jen jednou — další klepnutí na dlaždici si obslouží samo', async () => {
    render(<MesicniUklidBrana />);
    await screen.findByTestId('okno');
    act(() => otevriMesicniUklid());
    act(() => otevriMesicniUklid());
    expect(screen.getAllByTestId('okno')).toHaveLength(1);
    expect(stav.pripojeno).toBe(1);
  });

  it('tlačítka okna vedou tam, kam je App pošle', async () => {
    const lahve = vi.fn();
    const keg = vi.fn();
    render(<MesicniUklidBrana onOpenMonthlyChecklist={lahve} onOpenKegMonthlyChecklist={keg} />);
    await screen.findByTestId('okno');
    screen.getByText('lahve').click();
    screen.getByText('keg').click();
    expect(lahve).toHaveBeenCalledTimes(1);
    expect(keg).toHaveBeenCalledTimes(1);
  });

  it('po odpojení brána na dlaždici neposlouchá (posluchač po sobě uklidí)', async () => {
    localStorage.setItem(KLIC(), 'friday');
    const pridat = vi.spyOn(window, 'addEventListener');
    const odebrat = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<MesicniUklidBrana />);
    const posluchac = pridat.mock.calls.find(([typ]) => typ === OTEVRIT_MESICNI_UKLID_EVENT)?.[1];
    expect(posluchac).toBeTruthy();
    unmount();
    expect(odebrat).toHaveBeenCalledWith(OTEVRIT_MESICNI_UKLID_EVENT, posluchac);
    act(() => otevriMesicniUklid());
    expect(screen.queryByTestId('okno')).toBeNull();
    pridat.mockRestore();
    odebrat.mockRestore();
  });
});
