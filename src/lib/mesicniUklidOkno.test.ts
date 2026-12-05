// Kdy se okno „Měsíční úklid" ukáže samo. Ptá se na to brána ve startu appky i okno samo —
// kdyby se pravidlo rozbilo, brána okno nestáhne a úklid se nepřipomene vůbec.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { jePatekNeboPozdeji, maSeUkazatMesicniUklid } from './mesicniUklidOkno';

let posledniTyden = true;
vi.mock('./monthlyCleanup', async () => {
  const skutecne = await vi.importActual<typeof import('./monthlyCleanup')>('./monthlyCleanup');
  return { ...skutecne, isLastWeekOfMonth: () => posledniTyden };
});

const MESIC = '2026-11';
const KLIC = 'monthly_cleanup_dismiss_' + MESIC;
// Poslední týden listopadu 2026: pondělí 30. 11. až neděle 6. 12.
const DNY = {
  pondeli: new Date(2026, 10, 30, 9, 0), utery: new Date(2026, 11, 1, 9, 0), streda: new Date(2026, 11, 2, 9, 0),
  ctvrtek: new Date(2026, 11, 3, 9, 0), patek: new Date(2026, 11, 4, 9, 0), sobota: new Date(2026, 11, 5, 9, 0),
  nedele: new Date(2026, 11, 6, 9, 0),
};

describe('jePatekNeboPozdeji', () => {
  it('pondělí až čtvrtek ne, pátek až neděle ano', () => {
    expect([DNY.pondeli, DNY.utery, DNY.streda, DNY.ctvrtek].map((d) => jePatekNeboPozdeji(d))).toEqual([false, false, false, false]);
    expect([DNY.patek, DNY.sobota, DNY.nedele].map((d) => jePatekNeboPozdeji(d))).toEqual([true, true, true]);
  });
});

describe('maSeUkazatMesicniUklid', () => {
  beforeEach(() => {
    posledniTyden = true;
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(DNY.utery);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('mimo poslední týden měsíce nikdy — ani když nic odložené není', () => {
    posledniTyden = false;
    expect(maSeUkazatMesicniUklid(MESIC)).toBe(false);
  });

  it('v posledním týdnu, dokud na okno nikdo nesáhl, ano', () => {
    expect(maSeUkazatMesicniUklid(MESIC)).toBe(true);
  });

  it('hotový úklid se nepřipomíná', () => {
    localStorage.setItem(KLIC, 'done');
    expect(maSeUkazatMesicniUklid(MESIC)).toBe(false);
    vi.setSystemTime(DNY.patek);
    expect(maSeUkazatMesicniUklid(MESIC)).toBe(false);
  });

  it('odložené „na konec týdne" mlčí do čtvrtka a od pátku se připomene znovu', () => {
    localStorage.setItem(KLIC, 'week_start');
    for (const den of [DNY.pondeli, DNY.utery, DNY.streda, DNY.ctvrtek]) {
      vi.setSystemTime(den);
      expect(maSeUkazatMesicniUklid(MESIC), String(den)).toBe(false);
    }
    for (const den of [DNY.patek, DNY.sobota, DNY.nedele]) {
      vi.setSystemTime(den);
      expect(maSeUkazatMesicniUklid(MESIC), String(den)).toBe(true);
    }
  });

  it('odložené podruhé (v pátek a později) už mlčí do dalšího měsíce', () => {
    localStorage.setItem(KLIC, 'friday');
    for (const den of [DNY.utery, DNY.patek, DNY.nedele]) {
      vi.setSystemTime(den);
      expect(maSeUkazatMesicniUklid(MESIC), String(den)).toBe(false);
    }
  });

  it('stav jiného měsíce se nepočítá', () => {
    localStorage.setItem('monthly_cleanup_dismiss_2026-10', 'done');
    expect(maSeUkazatMesicniUklid(MESIC)).toBe(true);
  });
});
