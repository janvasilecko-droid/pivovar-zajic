// Srovnání běžícího období se STEJNOU ČÁSTÍ předchozího (2. 12. 2026: „ať to
// ukazuje trend, jestli to roste nebo klesá" — dlaždice druhého v měsíci
// hlásila −90 % jen proto, že měsíc teprve začal).
import { describe, expect, it } from 'vitest';
import { predchoziKeSrovnani, predchoziRozsah, predchoziStejnaCast } from './statistika';

describe('predchoziStejnaCast', () => {
  it('týden: pondělí až dnešní den proti pondělí až témuž dni minulého týdne', () => {
    // středa 2. 12. 2026
    expect(predchoziStejnaCast('tyden', '2026-12-02')).toEqual({ od: '2026-11-23', do: '2026-11-25' });
    // pondělí: jen pondělí proti pondělí
    expect(predchoziStejnaCast('tyden', '2026-11-30')).toEqual({ od: '2026-11-23', do: '2026-11-23' });
    // neděle: celý týden proti celému týdnu
    expect(predchoziStejnaCast('tyden', '2026-12-06')).toEqual({ od: '2026-11-23', do: '2026-11-29' });
  });

  it('měsíc: 1. až dnešní den proti 1. až témuž dni minulého měsíce', () => {
    expect(predchoziStejnaCast('mesic', '2026-12-02')).toEqual({ od: '2026-11-01', do: '2026-11-02' });
    expect(predchoziStejnaCast('mesic', '2026-12-31')).toEqual({ od: '2026-11-01', do: '2026-11-30' });
    // leden se srovnává s prosincem předchozího roku
    expect(predchoziStejnaCast('mesic', '2027-01-15')).toEqual({ od: '2026-12-01', do: '2026-12-15' });
  });

  it('měsíc: delší den, než má minulý měsíc dní, bere minulý měsíc celý', () => {
    expect(predchoziStejnaCast('mesic', '2026-03-31')).toEqual({ od: '2026-02-01', do: '2026-02-28' });
    expect(predchoziStejnaCast('mesic', '2028-03-30')).toEqual({ od: '2028-02-01', do: '2028-02-29' });
  });

  it('rok: od 1. 1. k dnešku proti loňsku ke stejnému dni', () => {
    expect(predchoziStejnaCast('rok', '2026-12-02')).toEqual({ od: '2025-01-01', do: '2025-12-02' });
    expect(predchoziStejnaCast('rok', '2026-01-01')).toEqual({ od: '2025-01-01', do: '2025-01-01' });
    // 29. 2. loni neexistuje
    expect(predchoziStejnaCast('rok', '2028-02-29')).toEqual({ od: '2027-01-01', do: '2027-02-28' });
  });

  it('za celou dobu není s čím srovnávat', () => {
    expect(predchoziStejnaCast('vse', '2026-12-02')).toBeNull();
  });
});

describe('predchoziKeSrovnani', () => {
  const DNES = '2026-12-02';

  it('běžící období se srovnává se stejnou částí předchozího', () => {
    expect(predchoziKeSrovnani('mesic', DNES, DNES)).toEqual({ od: '2026-11-01', do: '2026-11-02' });
    expect(predchoziKeSrovnani('tyden', DNES, DNES)).toEqual({ od: '2026-11-23', do: '2026-11-25' });
    expect(predchoziKeSrovnani('rok', DNES, DNES)).toEqual({ od: '2025-01-01', do: '2025-12-02' });
    // jiný den téhož (běžícího) měsíce je pořád běžící měsíc
    expect(predchoziKeSrovnani('mesic', '2026-12-01', DNES)).toEqual({ od: '2026-11-01', do: '2026-11-02' });
  });

  it('ukončené období (listování šipkou do minulosti) se srovnává s celým předchozím, jako dosud', () => {
    expect(predchoziKeSrovnani('mesic', '2026-11-01', DNES)).toEqual(predchoziRozsah('mesic', '2026-11-01'));
    expect(predchoziKeSrovnani('mesic', '2026-11-01', DNES)).toEqual({ od: '2026-10-01', do: '2026-10-31' });
    expect(predchoziKeSrovnani('tyden', '2026-11-23', DNES)).toEqual({ od: '2026-11-16', do: '2026-11-22' });
    expect(predchoziKeSrovnani('rok', '2025-01-01', DNES)).toEqual({ od: '2024-01-01', do: '2024-12-31' });
  });

  it('za celou dobu: nic', () => {
    expect(predchoziKeSrovnani('vse', DNES, DNES)).toBeNull();
  });
});
