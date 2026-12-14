// Den zápisu výdeje (2. 12. 2026: „dej tam možnost rovnou změnit datum, ať můžu
// fasování napsat zpětně") — jak se o dni mluví vůči dnešku a kdy se appka
// před uložením zeptá.
import { describe, expect, it } from 'vitest';
import { dnesNeboDen, dnyDopredu, dotazZapisuDopredu, dovetekDne, dovetekDnu, kratkyPopisDne, otazkaDnuDopredu, popisDne } from './denZapisu';

const DNES = '2026-12-02'; // středa

describe('popisDne — den slovy a vztah k dnešku', () => {
  it('dnešek', () => {
    expect(popisDne('2026-12-02', DNES)).toEqual({ vztah: 'dnes', dniZpet: 0, text: 'středa 2. 12.', kdy: 'dnes' });
  });

  it('zpětně: včera, předevčírem, před N dny', () => {
    expect(popisDne('2026-12-01', DNES)).toEqual({ vztah: 'zpetne', dniZpet: 1, text: 'úterý 1. 12.', kdy: 'včera' });
    expect(popisDne('2026-11-30', DNES)).toEqual({ vztah: 'zpetne', dniZpet: 2, text: 'pondělí 30. 11.', kdy: 'předevčírem' });
    expect(popisDne('2026-11-29', DNES)).toMatchObject({ vztah: 'zpetne', dniZpet: 3, text: 'neděle 29. 11.', kdy: 'před 3 dny' });
    expect(popisDne('2026-11-25', DNES)).toMatchObject({ dniZpet: 7, text: 'středa 25. 11.', kdy: 'před 7 dny' });
  });

  it('dopředu: zítra, za 2–4 dny, za 5 a víc dní', () => {
    expect(popisDne('2026-12-03', DNES)).toEqual({ vztah: 'dopredu', dniZpet: -1, text: 'čtvrtek 3. 12.', kdy: 'zítra' });
    expect(popisDne('2026-12-04', DNES)).toMatchObject({ vztah: 'dopredu', dniZpet: -2, kdy: 'za 2 dny' });
    expect(popisDne('2026-12-06', DNES)).toMatchObject({ dniZpet: -4, text: 'neděle 6. 12.', kdy: 'za 4 dny' });
    expect(popisDne('2026-12-07', DNES)).toMatchObject({ dniZpet: -5, kdy: 'za 5 dní' });
  });

  it('všech sedm dnů v týdnu má správné jméno', () => {
    const tyden = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
    expect(tyden.map((d) => popisDne(d, DNES)?.text.split(' ')[0]))
      .toEqual(['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle']);
  });

  it('jiný rok je v textu vidět — přehmat o rok se nesmí schovat za stejné datum', () => {
    expect(popisDne('2025-12-02', DNES)).toMatchObject({ vztah: 'zpetne', dniZpet: 365, text: 'úterý 2. 12. 2025' });
    expect(popisDne('2027-01-01', DNES)).toMatchObject({ vztah: 'dopredu', dniZpet: -30, text: 'pátek 1. 1. 2027', kdy: 'za 30 dní' });
    // Letošní rok se nepíše.
    expect(popisDne('2026-01-05', DNES)?.text).toBe('pondělí 5. 1.');
  });

  it('rozdíl dnů nerozhodí změna času (poslední říjnová neděle má 25 hodin)', () => {
    expect(popisDne('2026-10-24', '2026-10-26')).toMatchObject({ dniZpet: 2, kdy: 'předevčírem' });
    expect(popisDne('2026-03-28', '2026-03-30')).toMatchObject({ dniZpet: 2, kdy: 'předevčírem' });
  });

  it('neplatné datum se nehádá', () => {
    expect(popisDne('', DNES)).toBeNull();
    expect(popisDne(null, DNES)).toBeNull();
    expect(popisDne('2026-02-31', DNES)).toBeNull();
    expect(popisDne('2. 12. 2026', DNES)).toBeNull();
    expect(popisDne('2026-12-01', 'dnes')).toBeNull();
  });
});

describe('dovetekDne — co se připíše k hlášce, když den není dnešek', () => {
  it('pro dnešek nic', () => {
    expect(dovetekDne('2026-12-02', DNES)).toBe('');
  });

  it('zpětně a dopředu s dnem slovy', () => {
    expect(dovetekDne('2026-11-25', DNES)).toBe('zpětně: středa 25. 11.');
    expect(dovetekDne('2026-12-05', DNES)).toBe('dopředu: sobota 5. 12.');
  });

  it('neplatné datum nic nepřipisuje', () => {
    expect(dovetekDne('', DNES)).toBe('');
  });
});

describe('dovetekDnu — hláška o víc řádcích najednou', () => {
  it('všechny řádky na jeden zpětný den: dovětek s tím dnem', () => {
    expect(dovetekDnu(['2026-11-30', '2026-11-30', '2026-11-30'], DNES)).toBe('zpětně: pondělí 30. 11.');
  });

  it('všechny řádky na dnešek: nic', () => {
    expect(dovetekDnu([DNES, DNES], DNES)).toBe('');
  });

  it('řádky z víc dnů (fotka tabulky): žádný dovětek — jeden den by o ostatních lhal', () => {
    expect(dovetekDnu(['2026-11-30', '2026-12-01'], DNES)).toBe('');
    expect(dovetekDnu(['2026-11-30', DNES], DNES)).toBe('');
  });

  it('nic k zápisu: nic', () => {
    expect(dovetekDnu([], DNES)).toBe('');
  });
});

describe('dnyDopredu — které dny zápisu teprve budou', () => {
  it('dnešek a minulost ne, budoucnost ano — vzestupně a každý den jednou', () => {
    expect(dnyDopredu(['2026-12-02', '2026-12-01', '2025-12-31'], DNES)).toEqual([]);
    expect(dnyDopredu(['2026-12-30', '2026-12-02', '2026-12-03', '2026-12-30'], DNES)).toEqual(['2026-12-03', '2026-12-30']);
  });

  it('příští rok je dopředu, i když má „menší" den a měsíc', () => {
    expect(dnyDopredu(['2027-01-01'], DNES)).toEqual(['2027-01-01']);
  });

  it('neplatné dny se přeskočí', () => {
    expect(dnyDopredu(['', null, undefined, '2026-13-01', '2026-12-09'], DNES)).toEqual(['2026-12-09']);
    expect(dnyDopredu(['2026-12-09'], '')).toEqual([]);
  });
});

describe('otazkaDnuDopredu', () => {
  it('jeden den: řekne který a za jak dlouho', () => {
    const otazka = otazkaDnuDopredu(['2026-12-30'], DNES);
    expect(otazka).toContain('Den středa 30. 12. (za 28 dní) teprve bude.');
    expect(otazka).toContain('Opravdu zapsat dopředu?');
  });

  it('víc dnů (řádky z fotky): vyjmenuje všechny', () => {
    const otazka = otazkaDnuDopredu(['2026-12-03', '2027-01-01'], DNES);
    expect(otazka).toContain('Tyhle dny teprve budou: čtvrtek 3. 12. (zítra), pátek 1. 1. 2027 (za 30 dní).');
  });

  it('výdej: věta zůstává, jaká byla (Fasování, Prodejna, Odpis)', () => {
    expect(otazkaDnuDopredu(['2026-12-30'], DNES)).toContain('Výdej se zapisuje, až když se stal — nejde o přehmat v datu?');
    expect(otazkaDnuDopredu(['2026-12-30'], DNES, 'vydej')).toBe(otazkaDnuDopredu(['2026-12-30'], DNES));
  });

  it('stáčení: věta o stáčení a následek pro Sklad', () => {
    const otazka = otazkaDnuDopredu(['2026-12-30'], DNES, 'staceni');
    expect(otazka).toContain('Stáčení se zapisuje, až když proběhlo');
    expect(otazka).toContain('Sklad ho započítá až v ten den.');
    expect(otazka).not.toContain('Výdej');
    expect(otazka.endsWith('Opravdu zapsat dopředu?')).toBe(true);
  });
});

// Majitel 14. 12. 2026 (pondělí): šest zápisů stáčení mělo středu 16. 12. místo minulé středy 9. 12.
// a appka se při uložení na nic neptala; Sklad (počítá jen do dneška) je pak neukázal.
describe('dotazZapisuDopredu — otázka před uložením', () => {
  const PONDELI = '2026-12-14';

  it('dnešek a minulé dny: nic se neptá', () => {
    expect(dotazZapisuDopredu(['2026-12-14'], PONDELI, 'staceni')).toBeNull();
    expect(dotazZapisuDopredu(['2026-12-09'], PONDELI, 'staceni')).toBeNull();
    expect(dotazZapisuDopredu(['2026-12-09', '2026-12-14', '2026-11-02'], PONDELI, 'staceni')).toBeNull();
  });

  it('středa tohoto týdne místo minulé: zeptá se a řekne, který den a za kolik', () => {
    const otazka = dotazZapisuDopredu(['2026-12-16'], PONDELI, 'staceni');
    expect(otazka).toContain('Den středa 16. 12. (za 2 dny) teprve bude.');
    expect(otazka).toContain('Sklad ho započítá až v ten den.');
  });

  it('zítřek je už dopředu', () => {
    expect(dotazZapisuDopredu(['2026-12-15'], PONDELI, 'staceni')).toContain('Den úterý 15. 12. (zítra) teprve bude.');
  });

  it('víc řádků (z fotky): jedna otázka, každý budoucí den jednou, dnešní a minulé se nepočítají', () => {
    const otazka = dotazZapisuDopredu(['2026-12-16', '2026-12-09', '2026-12-16', '2026-12-18', '2026-12-14'], PONDELI, 'staceni');
    expect(otazka).toContain('Tyhle dny teprve budou: středa 16. 12. (za 2 dny), pátek 18. 12. (za 4 dny).');
  });

  it('prázdné a neplatné dny se přeskočí; neplatné „dnes" nic nehádá', () => {
    expect(dotazZapisuDopredu(['', null, undefined, '2026-02-31'], PONDELI, 'staceni')).toBeNull();
    expect(dotazZapisuDopredu(['2026-12-16'], '', 'staceni')).toBeNull();
  });

  it('bez druhého parametru se ptá jako u výdeje', () => {
    expect(dotazZapisuDopredu(['2026-12-16'], PONDELI)).toContain('Výdej se zapisuje');
  });
});

describe('dnesNeboDen — popisek u uloženého zápisu', () => {
  it('dnešek je „dnes", jiný den krátce s dnem v týdnu', () => {
    expect(dnesNeboDen('2026-12-14', '2026-12-14')).toBe('dnes');
    expect(dnesNeboDen('2026-12-09', '2026-12-14')).toBe('st 9. 12.');
    expect(dnesNeboDen('2026-12-16', '2026-12-14')).toBe('st 16. 12.');
    expect(dnesNeboDen('2025-12-31', '2026-01-02')).toBe('st 31. 12. 2025');
  });

  it('neplatné datum se vrátí tak, jak je (nikdy prázdný popisek)', () => {
    expect(dnesNeboDen('2026-02-31', '2026-12-14')).toBe('2026-02-31');
    expect(dnesNeboDen('', '2026-12-14')).toBe('');
  });
});

// Tlačítko „Jiné" ve stáčení (2. 12. 2026) — na celé jméno dne tam není místo.
describe('kratkyPopisDne — den krátce na tlačítko', () => {
  it('zkratka dne a datum bez roku, když je letošní', () => {
    expect(kratkyPopisDne('2026-12-01', '2026-12-02')).toBe('út 1. 12.');
    expect(kratkyPopisDne('2026-11-29', '2026-12-02')).toBe('ne 29. 11.');
    expect(kratkyPopisDne('2026-12-05', '2026-12-02')).toBe('so 5. 12.');
  });

  it('jiný rok i s rokem', () => {
    expect(kratkyPopisDne('2025-12-31', '2026-01-02')).toBe('st 31. 12. 2025');
  });

  it('neplatné datum nic nehádá', () => {
    expect(kratkyPopisDne('', '2026-12-02')).toBeNull();
    expect(kratkyPopisDne('2026-02-31', '2026-12-02')).toBeNull();
    expect(kratkyPopisDne('2026-12-01', '')).toBeNull();
  });
});
