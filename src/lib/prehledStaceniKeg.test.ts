// Přehled stáčení KEG jako tabulka (17. 10. 2026: „udělej takhle i přehled stáčení KEG").
import { describe, expect, it } from 'vitest';
import { davkyStaceni, dnyStaceni } from './prehledStaceni';
import { bunkaDavky, kusyDavky, kusyDne, kusyZaznamu, sloupceKeg, souctyDne, souctyDneOdberatele, sudyOdberateleDavky, zaznamyBezSloupce, zdrojAVytrata, type ZaznamKeg } from './prehledStaceniKeg';

const OBJEM: Record<string, number> = { k50: 50, k30: 30, k20: 20, k15: 15, k5: 5, bez: 0 };
const z = (id: string, datum: string, beer: string, pkg: string, ks: number, zdroj?: number | null): ZaznamKeg => ({
  id, entry_date: datum, beer_id: beer, beer_name: beer, package_id: pkg, quantity: ks, source_volume_l: zdroj ?? null,
});
const dny = (zaznamy: ZaznamKeg[]) => dnyStaceni(davkyStaceni(zaznamy, (p) => OBJEM[p ?? ''] ?? 0));

describe('sloupceKeg', () => {
  it('základní 50 a 30 jsou vždy; ostatní jen když v nich něco je, od největšího', () => {
    expect(sloupceKeg(dny([z('1', '2026-10-12', 'sv', 'k30', 2)]))).toEqual([50, 30]);
    expect(sloupceKeg(dny([z('1', '2026-10-12', 'sv', 'k15', 1), z('2', '2026-10-12', 'sv', 'k50', 1)]))).toEqual([50, 30, 15]);
  });

  it('sud mimo katalog sloupců dostane vlastní sloupec; nulový počet sloupec nevytvoří', () => {
    expect(sloupceKeg(dny([z('1', '2026-10-12', 'sv', 'k5', 3)]))).toEqual([50, 30, 5]);
    expect(sloupceKeg(dny([z('1', '2026-10-12', 'sv', 'k20', 0)]))).toEqual([50, 30]);
  });
});

describe('bunkaDavky a součty', () => {
  const d = dny([z('1', '2026-10-12', 'sv', 'k50', 2), z('2', '2026-10-12', 'sv', 'k30', 1), z('3', '2026-10-12', 'sv', 'k30', 3), z('4', '2026-10-12', 'tm', 'k30', 4)]);

  it('kusy se v buňce sečtou přes záznamy téhož obalu a zachovají se záznamy', () => {
    const sv = d[0].davky.find((x) => x.beerId === 'sv')!;
    expect(bunkaDavky(sv, 30)).toMatchObject({ ks: 4 });
    expect(bunkaDavky(sv, 30).zaznamy.map((x) => x.id)).toEqual(['2', '3']);
    expect(bunkaDavky(sv, 50).ks).toBe(2);
    expect(bunkaDavky(sv, 20)).toEqual({ ks: 0, odberatele: 0, zaznamy: [] });
  });

  it('součty dne po sloupcích', () => {
    expect(souctyDne(d[0], [50, 30, 20])).toEqual([2, 8, 0]);
  });

  it('obal mimo sloupce se najde', () => {
    const dd = dny([z('1', '2026-10-12', 'sv', 'bez', 2), z('2', '2026-10-12', 'sv', 'k30', 1)]);
    expect(zaznamyBezSloupce(dd[0].davky[0], [50, 30]).map((x) => x.id)).toEqual(['1']);
  });
});

describe('zdrojAVytrata', () => {
  it('výtrata z litrů z tanku: 2×50 + 1×30 = 130 l ze 140 l = 7,1 %', () => {
    const dd = dny([z('1', '2026-10-12', 'sv', 'k50', 2, 100), z('2', '2026-10-12', 'sv', 'k30', 1, 40)]);
    expect(zdrojAVytrata(dd[0].davky[0])).toEqual({ zdrojL: 140, vytrata: 7.1 });
  });

  it('chybí-li objem z tanku u jediného záznamu, výtrata se nepočítá', () => {
    const dd = dny([z('1', '2026-10-12', 'sv', 'k50', 2, 100), z('2', '2026-10-12', 'sv', 'k30', 1, null)]);
    expect(zdrojAVytrata(dd[0].davky[0])).toEqual({ zdrojL: 0, vytrata: null });
  });

  it('bez záznamů s kusy nic; text v objemu se bere jako číslo', () => {
    expect(zdrojAVytrata(dny([z('1', '2026-10-12', 'sv', 'k50', 0, 50)])[0].davky[0])).toEqual({ zdrojL: 0, vytrata: null });
    const text = { ...z('1', '2026-10-12', 'sv', 'k50', 2), source_volume_l: '104.5' };
    expect(zdrojAVytrata(dny([text])[0].davky[0]).zdrojL).toBe(104.5);
  });
});

describe('řez ve výtratě', () => {
  it('řádek řezu nemá výtratu (nese jen podíl jednoho tanku)', () => {
    const r = { ...z('1', '2026-10-19', 'sv', 'k30', 7, 30), source_volume_l: 105, note: 'Řez: Tank 6 50 % + Tank 7 50 %' };
    expect(zdrojAVytrata(dny([r])[0].davky[0])).toEqual({ zdrojL: 0, vytrata: null });
  });
});

// Majitel 27. a 29. 11. 2026: sudy odběratele (Duck and Dog) se do počtu stočených sudů nepočítají, jen objem.
describe('sudy odběratele — do kusů ne, do litrů ano', () => {
  const DAD = 'do sudů odběratele (Duck and Dog)';
  const s = (id: string, pkg: string, ks: number, note: string | null, beer = 'sv'): ZaznamKeg => ({ ...z(id, '2026-11-30', beer, pkg, ks), note });
  const d = dny([
    s('1', 'k30', 16, null),
    s('2', 'k30', 13, DAD),
    s('3', 'k50', 3, `Řez: Tank 4 50 % + Tank 7 50 %; ${DAD}`),
    s('4', 'k50', 18, 'Proplach cest: NaOH 2% (20 minut)'),
    s('5', 'k20', 4, 'do sudů odběratele'),
    s('6', 'k30', 5, null, 'tm'),
  ]);
  const sv = d[0].davky.find((x) => x.beerId === 'sv')!;

  it('buňka dělí kusy: naše zvlášť, odběratelovy zvlášť; záznamy zůstávají všechny', () => {
    expect(bunkaDavky(sv, 30)).toMatchObject({ ks: 16, odberatele: 13 });
    expect(bunkaDavky(sv, 30).zaznamy.map((x) => x.id)).toEqual(['1', '2']);
    expect(bunkaDavky(sv, 50)).toMatchObject({ ks: 18, odberatele: 3 });
    // Buňka jen se sudy odběratele: mezi našimi nula.
    expect(bunkaDavky(sv, 20)).toMatchObject({ ks: 0, odberatele: 4 });
  });

  it('součty dne po sloupcích: naše a odběratelovy zvlášť', () => {
    expect(souctyDne(d[0], [50, 30, 20])).toEqual([18, 21, 0]);
    expect(souctyDneOdberatele(d[0], [50, 30, 20])).toEqual([3, 13, 4]);
  });

  it('kusy dávky a dne; litry se nedělí — počítá se celý objem', () => {
    expect(kusyDavky(sv)).toEqual({ ks: 34, odberatele: 20 });
    expect(kusyDne(d[0])).toEqual({ ks: 39, odberatele: 20 });
    // 16×30 + 13×30 + 3×50 + 18×50 + 4×20 = 2 000 l u světlé, + 5×30 u tmavé.
    expect(sv.celkemL).toBe(2000);
    expect(d[0].celkemL).toBe(2150);
  });

  it('sloupec vznikne i tam, kde jsou jen sudy odběratele', () => {
    expect(sloupceKeg(d)).toEqual([50, 30, 20]);
  });

  it('popis sudů odběratele v dávce: od největšího, jména jednou', () => {
    expect(sudyOdberateleDavky(sv)).toEqual({ text: '3× 50 L, 13× 30 L, 4× 20 L', odberatele: ['Duck and Dog'] });
    expect(sudyOdberateleDavky(d[0].davky.find((x) => x.beerId === 'tm')!)).toBeNull();
  });

  it('obal mimo katalog a značka beze jména', () => {
    const dd = dny([s('1', 'bez', 2, 'do sudů odběratele')]);
    expect(sudyOdberateleDavky(dd[0].davky[0])).toEqual({ text: '2× obal mimo katalog', odberatele: [] });
  });

  it('bez značky se nic nemění: všechno jsou sudy pivovaru', () => {
    expect(kusyZaznamu([s('1', 'k30', 16, null), s('2', 'k30', 4, 'nalil jsem to do sudů odběratele a dva do našich')])).toEqual({ ks: 20, odberatele: 0 });
    expect(kusyZaznamu([])).toEqual({ ks: 0, odberatele: 0 });
  });
});
