// Zápisy po dnešku, které Sklad nepočítá (majitel 14. 12. 2026: šest záznamů stáčení KEG s budoucí středou).
// Dnes je v testech pondělí 14. 12. 2026.
import { describe, expect, it } from 'vitest';
import { budouciZapisy, mistaKOprave } from './budouciZapisy';
import type { Movement, MovementKind } from './stockLedger';

const DNES = '2026-12-14';
const pohyb = (kind: MovementKind, date: string, qty: number, beer = 'b12', pkg = 'k30'): Movement => ({ kind, date, qty, beer_id: beer, package_id: pkg });

describe('budouciZapisy', () => {
  it('nic po dnešku → nic', () => {
    expect(budouciZapisy([], DNES)).toEqual([]);
    expect(budouciZapisy([pohyb('kegovani', '2026-12-09', 63), pohyb('kegovani', DNES, 5)], DNES)).toEqual([]);
  });

  it('dnešek není budoucnost, zítřek už ano', () => {
    expect(budouciZapisy([pohyb('kegovani', '2026-12-14', 5)], DNES)).toEqual([]);
    expect(budouciZapisy([pohyb('kegovani', '2026-12-15', 5)], DNES)).toEqual([
      { den: '2026-12-15', text: 'út 15. 12. (zítra)', polozky: [{ druh: 'keg', kusu: 5 }] },
    ]);
  });

  it('situace majitele: šest záznamů KEG na středu 16. 12. = 63 sudů, jeden den', () => {
    const zapisy = [
      pohyb('kegovani', '2026-12-16', 39, 'b12', 'k30'), pohyb('kegovani', '2026-12-16', 1, 'bTm', 'k50'),
      pohyb('kegovani', '2026-12-16', 14, 'b11', 'k30'), pohyb('kegovani', '2026-12-16', 4, 'b11', 'k20'),
      pohyb('kegovani', '2026-12-16', 2, 'b11', 'k15'), pohyb('kegovani', '2026-12-16', 3, 'b11', 'k10'),
    ];
    expect(budouciZapisy(zapisy, DNES)).toEqual([
      { den: '2026-12-16', text: 'st 16. 12. (za 2 dny)', polozky: [{ druh: 'keg', kusu: 63 }] },
    ]);
  });

  it('závoz, akce, dorovnání (konec měsíce) a inventura mají budoucí den právem — nepočítají se', () => {
    const pohyby = [
      pohyb('zavoz', '2026-12-17', -10), pohyb('akce', '2026-12-19', -4),
      pohyb('dorovnani', '2026-12-31', 3), pohyb('inventura', '2026-12-31', 40),
    ];
    expect(budouciZapisy(pohyby, DNES)).toEqual([]);
  });

  it('lahve: sud spotřebovaný na lahve (sud_na_lahve) se nepočítá, jen stočené lahve', () => {
    const pohyby = [pohyb('staceni', '2026-12-16', 120, 'b12', 'l1'), pohyb('sud_na_lahve', '2026-12-16', -3, 'b12', 'k50')];
    expect(budouciZapisy(pohyby, DNES)).toEqual([
      { den: '2026-12-16', text: 'st 16. 12. (za 2 dny)', polozky: [{ druh: 'lahve', kusu: 120 }] },
    ]);
  });

  it('fasování a prodejna se sčítají dohromady; vrácení (záporný řádek) se počítá v absolutní hodnotě', () => {
    const pohyby = [pohyb('fasovani', '2026-12-18', -12), pohyb('prodejna', '2026-12-18', -8), pohyb('fasovani', '2026-12-18', 5)];
    expect(budouciZapisy(pohyby, DNES)[0].polozky).toEqual([{ druh: 'fasovani', kusu: 25 }]);
  });

  it('přefuk má dva pohyby (ze sudu a do sudu) — počítá se jeden', () => {
    const pohyby = [pohyb('prefuk_z', '2026-12-16', -2, 'b12', 'k50'), pohyb('prefuk_do', '2026-12-16', 3, 'b12', 'k30')];
    expect(budouciZapisy(pohyby, DNES)[0].polozky).toEqual([{ druh: 'prefuk', kusu: 2 }]);
  });

  it('víc dnů vzestupně, víc druhů v pevném pořadí', () => {
    const pohyby = [
      pohyb('odpis', '2026-12-20', -1), pohyb('kegovani', '2026-12-20', 4), pohyb('staceni', '2026-12-16', 30),
      pohyb('fasovani', '2026-12-16', -6), pohyb('kegovani', '2026-12-16', 2),
    ];
    const dny = budouciZapisy(pohyby, DNES);
    expect(dny.map((d) => d.den)).toEqual(['2026-12-16', '2026-12-20']);
    expect(dny[0].polozky.map((p) => p.druh)).toEqual(['keg', 'lahve', 'fasovani']);
    expect(dny[1].polozky.map((p) => p.druh)).toEqual(['keg', 'odpis']);
    expect(dny[1].text).toBe('ne 20. 12. (za 6 dní)');
  });

  it('neplatné datum, prázdné datum, nulové a nečíselné množství i neplatné „dnes" se přeskočí', () => {
    expect(budouciZapisy([
      { ...pohyb('kegovani', '2026-12-16', 5), date: '' },
      pohyb('kegovani', '2026-02-31', 5),
      pohyb('kegovani', '2026-12-16', 0),
      pohyb('kegovani', '2026-12-16', Number.NaN),
    ], DNES)).toEqual([]);
    expect(budouciZapisy([pohyb('kegovani', '2026-12-16', 5)], '')).toEqual([]);
  });

  it('přes rok: leden příštího roku je po dnešku', () => {
    expect(budouciZapisy([pohyb('kegovani', '2027-01-04', 7)], '2026-12-30')[0].text).toBe('po 4. 1. 2027 (za 5 dní)');
  });
});

describe('mistaKOprave — kam jít den opravit', () => {
  const dny = (...druhy: Movement['kind'][]) => budouciZapisy(druhy.map((k) => pohyb(k, '2026-12-16', 1)), DNES);

  it('KEG → Stáčení KEG, Přehled; lahve → Stáčení lahví, Přehled', () => {
    expect(mistaKOprave(dny('kegovani'))).toEqual([{ stranka: 'kegging', zalozka: 'prehled', popisek: 'Stáčení KEG' }]);
    expect(mistaKOprave(dny('staceni'))).toEqual([{ stranka: 'bottling', zalozka: 'prehled', popisek: 'Stáčení lahví' }]);
  });

  it('fasování a odpis jsou jedno místo (Fasování), přefuk jde do záložky Přefuk — každé místo jednou', () => {
    expect(mistaKOprave(dny('fasovani', 'odpis'))).toEqual([{ stranka: 'prodejna', popisek: 'Fasování' }]);
    expect(mistaKOprave(dny('odpis'))).toEqual([{ stranka: 'prodejna', popisek: 'Odpis' }]);
    expect(mistaKOprave(dny('prefuk_z'))).toEqual([{ stranka: 'kegging', zalozka: 'prefuk', popisek: 'Přefuk' }]);
  });

  it('bez zápisů po dnešku žádné místo', () => {
    expect(mistaKOprave([])).toEqual([]);
  });
});
