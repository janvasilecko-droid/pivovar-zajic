// Z provozu 28. 9. 2026: „dej možnost do závozu dát tam zaškrtávací pole
// přidat přehled na plochu."
//
// 1. 12. 2026, majitel: „Proč mi zmizelo co naložit?" Okno Nakládka z plochy
// zmizelo; uložené rozložení vypadalo přesně jako po odškrtnutí pole v Rozvozu
// (dlaždice pryč, po ní dva prázdné řádky nahoře, mezi schovanými není).
// Při hledání se ukázaly tři věci, které tu teď hlídají testy:
//   • zaškrtnutí zpátky by přeskládalo celou první stránku,
//   • odškrtnutí nechalo na ploše díru,
//   • odškrtnout šlo jedním klepnutím vedle „Skrýt zavezené", bez potvrzení
//     a bez stopy, kdy se to stalo.
//
// Rozložení je JEDNO pro telefon (9 sloupců) i počítač (18) a požadavek
// provede zařízení, které otevře plochu první. Proto se po odškrtnutí jen
// zavírají řádky, které zůstaly prázdné — stránka se neskládá znovu podle
// šířky obrazovky (to by na počítači rozházelo plochu srovnanou na telefonu).
import { describe, it, expect, vi } from 'vitest';
import {
  jeNakladkaNaPlose, pouzijPozadavekNakladky, zmenaNakladkyNaPlose, prepniPrehledNakladky,
  ensurePositions, vyrovnejStranku, GRID_COLS_MOBILE, GRID_COLS_DESKTOP, type HomeLayout,
} from './homeLayout';

const COLS = GRID_COLS_MOBILE;

const plocha = (pages: string[][], overrides: Record<string, unknown> = { cellar: { w: 1, h: 1, x: 3, y: 0 } }, hidden: string[] = ['nakladka']): HomeLayout => ({
  pages, overrides, groups: {}, tileOpacity: 1, tileGap: 8,
  dock: [], hidden, fixedColors: {},
} as unknown as HomeLayout);

/**
 * Plocha srovnaná ručně, jak ji měl majitel 1. 12. 2026: dlaždice začínají až
 * na třetím řádku (nahoře zůstaly dva volné po nakládce) a pořadí v `pages`
 * NESEDÍ s tím, jak leží na obrazovce.
 */
const rucneSrovnana = (): HomeLayout => plocha(
  [['orders_zavoz', 'cellar', 'notes', 'prodejna', 'history', 'bible'], ['bottling_needs'], []],
  {
    history: { w: 1, h: 1, x: 0, y: 2 },
    cellar: { w: 1, h: 1, x: 3, y: 2 },
    bible: { w: 1, h: 1, x: 6, y: 2 },
    notes: { w: 1, h: 2, x: 0, y: 3 },
    prodejna: { w: 1, h: 1, x: 3, y: 3 },
    orders_zavoz: { w: 1, h: 1, x: 3, y: 5 },
    bottling_needs: { w: 1, h: 1, x: 3, y: 4 },
  },
  [],
);

const pozice = (l: HomeLayout, ids: string[]) => Object.fromEntries(ids.map((id) => {
  const o = (l.overrides as Record<string, { x?: number; y?: number }>)[id];
  return [id, `${o?.x},${o?.y}`];
}));
const OSTATNI = ['history', 'cellar', 'bible', 'notes', 'prodejna', 'orders_zavoz'];

/** Jak plochu kreslí HomeScreen mimo úpravu: nakládka je okno, její stránka se srovná. */
function kreslena(l: HomeLayout): HomeLayout {
  let v = l;
  l.pages.forEach((p, i) => {
    if (!p.includes('nakladka' as never)) return;
    v = vyrovnejStranku({ ...v, pages: v.pages.map((x, j) => (j === i ? x.filter((id) => id !== 'nakladka') : x)) } as HomeLayout, i, COLS);
  });
  return v;
}

describe('přehled nakládky na ploše', () => {
  it('přidat = na první stránku, přes celou šířku, ne schovaná', () => {
    const po = pouzijPozadavekNakladky(plocha([['orders_zavoz', 'cellar'], []]), 'pridat');
    expect(po.pages[0]).toEqual(['nakladka', 'orders_zavoz', 'cellar']);
    expect(po.pages[1]).toEqual([]);
    expect(po.overrides.nakladka).toMatchObject({ w: 3, h: 2 });
    expect(po.hidden).not.toContain('nakladka');
    // Místo si najde až ensurePositions — starou pozici si nenese.
    expect(po.overrides.nakladka?.x).toBeUndefined();
    expect(po.overrides.nakladka?.y).toBeUndefined();
  });

  it('přidat NEPŘESKLÁDÁ ostatní dlaždice — zůstanou přesně tam, kde byly', () => {
    const pred = rucneSrovnana();
    const po = ensurePositions(pouzijPozadavekNakladky(pred, 'pridat'), COLS);
    expect(pozice(po, OSTATNI)).toEqual(pozice(pred, OSTATNI));
    // Druhá stránka se nedotkne vůbec.
    expect(po.pages[1]).toEqual(['bottling_needs']);
    expect(pozice(po, ['bottling_needs'])).toEqual(pozice(pred, ['bottling_needs']));
  });

  it('přidat: dlaždice sedne do prvního volného místa — tady do dvou volných řádků nahoře', () => {
    const po = ensurePositions(pouzijPozadavekNakladky(rucneSrovnana(), 'pridat'), COLS);
    expect(po.overrides.nakladka).toMatchObject({ x: 0, y: 0, w: 3, h: 2 });
  });

  it('přidat: když nahoře místo není, jde pod ostatní a nic neodsune', () => {
    const pred = plocha([['cellar', 'history', 'bible']], {
      cellar: { w: 1, h: 1, x: 0, y: 0 }, history: { w: 1, h: 1, x: 3, y: 0 }, bible: { w: 1, h: 1, x: 6, y: 1 },
    }, []);
    const po = ensurePositions(pouzijPozadavekNakladky(pred, 'pridat'), COLS);
    expect(pozice(po, ['cellar', 'history', 'bible'])).toEqual(pozice(pred, ['cellar', 'history', 'bible']));
    expect(po.overrides.nakladka).toMatchObject({ x: 0, y: 2 });
  });

  it('po přidání se plocha kreslí stejně jako před ním (okno je nad dlaždicemi, ne mezi nimi)', () => {
    // Ruční rozmístění bez děr: co člověk viděl před zaškrtnutím, vidí i po něm.
    const pred = plocha([['bible', 'cellar', 'history']], {
      history: { w: 1, h: 1, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 3, y: 0 }, bible: { w: 1, h: 1, x: 6, y: 0 },
    }, []);
    const po = kreslena(ensurePositions(pouzijPozadavekNakladky(pred, 'pridat'), COLS));
    expect(pozice(po, ['history', 'cellar', 'bible'])).toEqual({ history: '0,0', cellar: '3,0', bible: '6,0' });
  });

  it('přidat podruhé ji nezdvojí a s ničím nehne', () => {
    const uz = plocha([['cellar', 'nakladka']], { cellar: { w: 1, h: 1, x: 3, y: 0 }, nakladka: { w: 3, h: 2, x: 0, y: 1, color: '#ffe3e3' } }, []);
    const po = pouzijPozadavekNakladky(uz, 'pridat');
    expect(po.pages.flat().filter((id) => id === 'nakladka')).toHaveLength(1);
    expect(po).toBe(uz);
  });

  it('přidat na jiné stránce umístěnou dlaždici nechá, kde je', () => {
    const uz = plocha([['cellar'], ['nakladka']], { cellar: { w: 1, h: 1, x: 3, y: 0 }, nakladka: { w: 3, h: 2, x: 0, y: 0 } }, []);
    expect(pouzijPozadavekNakladky(uz, 'pridat').pages).toEqual([['cellar'], ['nakladka']]);
  });

  it('přidat si nechá barvu, kterou dlaždice měla; bez ní dostane výchozí', () => {
    const sBarvou = pouzijPozadavekNakladky(plocha([['cellar']], { nakladka: { w: 1, h: 1, x: 6, y: 9, color: '#ffe3e3' } }, []), 'pridat');
    expect(sBarvou.overrides.nakladka).toMatchObject({ color: '#ffe3e3', w: 3, h: 2 });
    expect(sBarvou.overrides.nakladka?.x).toBeUndefined();
    const bez = pouzijPozadavekNakladky(plocha([['cellar']], {}, []), 'pridat');
    expect(typeof bez.overrides.nakladka?.color).toBe('string');
  });

  it('přidat na úplně prázdnou plochu založí první stránku', () => {
    const po = pouzijPozadavekNakladky(plocha([], {}, []), 'pridat');
    expect(po.pages).toEqual([['nakladka']]);
  });

  it('odebrat ji z plochy sundá, ale neschová (jde zase přidat)', () => {
    const po = pouzijPozadavekNakladky(plocha([['nakladka', 'cellar']], undefined, []), 'odebrat');
    expect(po.pages[0]).toEqual(['cellar']);
    expect(po.hidden).not.toContain('nakladka');
  });

  it('odebrat: řádky, které zabírala jen nakládka, se zavřou — po odškrtnutí nezůstane díra', () => {
    const sOknem = ensurePositions(pouzijPozadavekNakladky(rucneSrovnana(), 'pridat'), COLS);
    const po = pouzijPozadavekNakladky(sOknem, 'odebrat');
    expect(po.pages.flat()).not.toContain('nakladka');
    // Všechno o dva řádky výš; sloupce a ručně udělané mezery zůstávají
    // (1. 12. 2026 po odškrtnutí zůstaly nad dlaždicemi dva prázdné řádky).
    expect(pozice(po, OSTATNI)).toEqual({
      history: '0,0', cellar: '3,0', bible: '6,0', notes: '0,1', prodejna: '3,1', orders_zavoz: '3,3',
    });
    // Pořadí ve stránce se nemění, druhá stránka taky ne.
    expect(po.pages[0]).toEqual(rucneSrovnana().pages[0]);
    expect(pozice(po, ['bottling_needs'])).toEqual({ bottling_needs: '3,4' });
  });

  it('odebrat provedené na počítači nerozhází plochu srovnanou na telefonu', () => {
    const naTelefonu = ensurePositions(pouzijPozadavekNakladky(rucneSrovnana(), 'pridat'), GRID_COLS_MOBILE);
    // Plochu teď otevře počítač (18 sloupců) a požadavek „odebrat" provede on.
    const naPocitaci = ensurePositions(
      pouzijPozadavekNakladky(ensurePositions(naTelefonu, GRID_COLS_DESKTOP), 'odebrat'), GRID_COLS_DESKTOP,
    );
    // Zpátky na telefonu: dlaždice jsou tam, kam je člověk dal — jen o dva řádky výš.
    const zpet = ensurePositions(naPocitaci, GRID_COLS_MOBILE);
    expect(pozice(zpet, OSTATNI)).toEqual({
      history: '0,0', cellar: '3,0', bible: '6,0', notes: '0,1', prodejna: '3,1', orders_zavoz: '3,3',
    });
  });

  it('odebrat: stojí-li vedle nakládky v řádku jiná dlaždice, nehýbe se nic', () => {
    // Počítač: nakládka zabírá levou půlku, vedle ní jsou dlaždice.
    const pred = plocha([['nakladka', 'cellar', 'history', 'bible']], {
      nakladka: { w: 3, h: 2, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 9, y: 0 },
      history: { w: 1, h: 1, x: 12, y: 1 }, bible: { w: 1, h: 1, x: 0, y: 2 },
    }, []);
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(po.pages[0]).toEqual(['cellar', 'history', 'bible']);
    expect(pozice(po, ['cellar', 'history', 'bible'])).toEqual({ cellar: '9,0', history: '12,1', bible: '0,2' });
  });

  it('odebrat: zavře jen ten řádek, který zůstal úplně prázdný', () => {
    // Nakládka na řádcích 0–1; v řádku 1 vedle ní stojí Sklep → zavře se jen řádek 0.
    const pred = plocha([['nakladka', 'cellar', 'history', 'bible']], {
      nakladka: { w: 3, h: 2, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 9, y: 1 },
      history: { w: 1, h: 1, x: 0, y: 2 }, bible: { w: 1, h: 1, x: 3, y: 4 },
    }, []);
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(pozice(po, ['cellar', 'history', 'bible'])).toEqual({ cellar: '9,0', history: '0,1', bible: '3,3' });
  });

  it('odebrat: vyšší dlaždice, která do řádku nakládky zasahuje shora, ho drží obsazený', () => {
    // Poznámky (výška 2) leží na řádcích 0–1, nakládka na 1–2 → prázdný zůstane jen řádek 2.
    const pred = plocha([['notes', 'nakladka', 'cellar']], {
      notes: { w: 1, h: 2, x: 9, y: 0 }, nakladka: { w: 3, h: 2, x: 0, y: 1 }, cellar: { w: 1, h: 1, x: 0, y: 3 },
    }, []);
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(pozice(po, ['notes', 'cellar'])).toEqual({ notes: '9,0', cellar: '0,2' });
  });

  it('odebrat: dlaždice nad nakládkou se nehýbou a mezery jinde na stránce zůstávají', () => {
    // Řádek 5 je prázdný schválně (mezera mezi skupinami dlaždic) — ten se nezavírá.
    const pred = plocha([['history', 'nakladka', 'cellar', 'bible']], {
      history: { w: 1, h: 1, x: 0, y: 0 }, nakladka: { w: 3, h: 2, x: 0, y: 1 },
      cellar: { w: 1, h: 1, x: 3, y: 3 }, bible: { w: 1, h: 1, x: 6, y: 6 },
    }, []);
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(pozice(po, ['history', 'cellar', 'bible'])).toEqual({ history: '0,0', cellar: '3,1', bible: '6,4' });
  });

  it('odebrat: nakládka zmenšená na jeden řádek zavře jen ten jeden', () => {
    const pred = plocha([['nakladka', 'cellar']], {
      nakladka: { w: 3, h: 1, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 3, y: 2 },
    }, []);
    expect(pozice(pouzijPozadavekNakladky(pred, 'odebrat'), ['cellar'])).toEqual({ cellar: '3,1' });
  });

  it('odebrat: dlaždice bez uložené výšky se počítá jako jeden řádek', () => {
    // Sklep (bez výšky) stojí v řádku 0 vedle nakládky (řádky 0–1) → zavře se jen řádek 1.
    const vedle = plocha([['nakladka', 'cellar', 'history']], {
      nakladka: { w: 3, h: 2, x: 0, y: 0 }, cellar: { w: 1, x: 9, y: 0 }, history: { w: 1, h: 1, x: 0, y: 2 },
    }, []);
    expect(pozice(pouzijPozadavekNakladky(vedle, 'odebrat'), ['cellar', 'history'])).toEqual({ cellar: '9,0', history: '0,1' });
    // Totéž u nakládky samotné: bez výšky zabírá jen svůj jeden řádek.
    const sama = plocha([['nakladka', 'cellar']], { nakladka: { w: 3, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 0, y: 3 } }, []);
    expect(pozice(pouzijPozadavekNakladky(sama, 'odebrat'), ['cellar'])).toEqual({ cellar: '0,2' });
  });

  it('odebrat: poškozená výška 0 se bere jako jeden řádek', () => {
    const vedle = plocha([['nakladka', 'cellar', 'history']], {
      nakladka: { w: 3, h: 1, x: 0, y: 0 }, cellar: { w: 1, h: 0, x: 9, y: 0 }, history: { w: 1, h: 1, x: 0, y: 1 },
    }, []);
    expect(pozice(pouzijPozadavekNakladky(vedle, 'odebrat'), ['cellar', 'history'])).toEqual({ cellar: '9,0', history: '0,1' });
    const sama = plocha([['nakladka', 'cellar']], { nakladka: { w: 3, h: 0, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 0, y: 1 } }, []);
    expect(pozice(pouzijPozadavekNakladky(sama, 'odebrat'), ['cellar'])).toEqual({ cellar: '0,0' });
  });

  it('odebrat se dotkne jen stránky, na které dlaždice byla', () => {
    const dveStranky = plocha([['cellar'], ['nakladka', 'history']], {
      cellar: { w: 1, h: 1, x: 6, y: 4 }, nakladka: { w: 3, h: 2, x: 0, y: 0 }, history: { w: 1, h: 1, x: 3, y: 5 },
    }, []);
    const po = pouzijPozadavekNakladky(dveStranky, 'odebrat');
    expect(pozice(po, ['cellar'])).toEqual({ cellar: '6,4' });
    expect(pozice(po, ['history'])).toEqual({ history: '3,3' });
  });

  it('odebrat, když na ploše není, nezmění nic — ani nezavře prázdné řádky po dřívějším odebrání', () => {
    // Stav majitele 1. 12. 2026: dlaždice z plochy pryč, její stará pozice
    // v rozložení zůstala a nad dlaždicemi jsou dva prázdné řádky. Data se
    // sama neopravují — plochu si srovná člověk.
    const pred = rucneSrovnana();
    (pred.overrides as Record<string, unknown>).nakladka = { w: 3, h: 2, x: 0, y: 0, color: '#ffe3e3' };
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(po.pages).toEqual(pred.pages);
    expect(po.overrides).toEqual(pred.overrides);
  });

  it('odebrat: když některá dlaždice na stránce nemá pozici, neposouvá se nic (nehádat)', () => {
    const pred = plocha([['nakladka', 'cellar', 'history']], {
      nakladka: { w: 3, h: 2, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 0, y: 2 }, history: { w: 1, h: 1 },
    }, []);
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(po.pages[0]).toEqual(['cellar', 'history']);
    expect(pozice(po, ['cellar'])).toEqual({ cellar: '0,2' });
  });

  it('odebrat: když pozici nemá sama nakládka, neposouvá se nic', () => {
    const pred = plocha([['nakladka', 'cellar']], { nakladka: { w: 3, h: 2 }, cellar: { w: 1, h: 1, x: 0, y: 2 } }, []);
    const po = pouzijPozadavekNakladky(pred, 'odebrat');
    expect(po.pages[0]).toEqual(['cellar']);
    expect(pozice(po, ['cellar'])).toEqual({ cellar: '0,2' });
  });

  it('tam a zpátky: zaškrtnout → odškrtnout vrátí plochu přesně, jak byla', () => {
    // Plocha bez volného místa nahoře: nakládka si sedne pod dlaždice a po
    // odškrtnutí po ní nezůstane nic.
    const pred = plocha([['bible', 'cellar', 'history'], ['bottling_needs']], {
      history: { w: 1, h: 1, x: 0, y: 0 }, cellar: { w: 1, h: 1, x: 3, y: 0 }, bible: { w: 1, h: 2, x: 6, y: 0 },
      bottling_needs: { w: 1, h: 1, x: 3, y: 4 },
    }, []);
    const sOknem = ensurePositions(pouzijPozadavekNakladky(pred, 'pridat'), COLS);
    expect(sOknem.overrides.nakladka).toMatchObject({ x: 0, y: 2 });
    const po = pouzijPozadavekNakladky(sOknem, 'odebrat');
    expect(po.pages).toEqual(pred.pages);
    const vsechny = ['history', 'cellar', 'bible', 'bottling_needs'];
    expect(pozice(po, vsechny)).toEqual(pozice(pred, vsechny));
  });

  it('tam a zpátky dvakrát: podruhé už se nehne nic', () => {
    const jednou = pouzijPozadavekNakladky(ensurePositions(pouzijPozadavekNakladky(rucneSrovnana(), 'pridat'), COLS), 'odebrat');
    const podruhe = pouzijPozadavekNakladky(ensurePositions(pouzijPozadavekNakladky(jednou, 'pridat'), COLS), 'odebrat');
    expect(pozice(podruhe, OSTATNI)).toEqual(pozice(jednou, OSTATNI));
    expect(podruhe.pages).toEqual(jednou.pages);
  });

  it('zaškrtávátko v Rozvozu ukazuje stav plochy i čekající požadavek', () => {
    expect(jeNakladkaNaPlose({ pages: [['nakladka']] })).toBe(true);
    expect(jeNakladkaNaPlose({ pages: [['cellar']] })).toBe(false);
    expect(jeNakladkaNaPlose({ pages: [['cellar']], nakladkaPozadavek: 'pridat' })).toBe(true);
    expect(jeNakladkaNaPlose({ pages: [['nakladka']], nakladkaPozadavek: 'odebrat' })).toBe(false);
    expect(jeNakladkaNaPlose(null)).toBe(false);
  });
});

describe('přepnutí „Přehled na plochu" v Rozvozu', () => {
  const TED = new Date('2026-12-01T09:29:55.000Z');

  it('zapíše požadavek i stopu, kdy se to stalo', () => {
    expect(zmenaNakladkyNaPlose(true, TED)).toEqual({ nakladkaPozadavek: 'pridat', nakladkaZmena: { co: 'pridat', kdy: '2026-12-01T09:29:55.000Z' } });
    expect(zmenaNakladkyNaPlose(false, TED)).toEqual({ nakladkaPozadavek: 'odebrat', nakladkaZmena: { co: 'odebrat', kdy: '2026-12-01T09:29:55.000Z' } });
  });

  it('zaškrtnutí projde hned, bez ptaní', async () => {
    const potvrd = vi.fn(async () => false);
    const zmena = await prepniPrehledNakladky(true, { potvrd, ted: TED });
    expect(potvrd).not.toHaveBeenCalled();
    expect(zmena?.nakladkaPozadavek).toBe('pridat');
  });

  it('odškrtnutí se napřed zeptá; po „ano" se zapíše odebrání', async () => {
    const potvrd = vi.fn(async () => true);
    const zmena = await prepniPrehledNakladky(false, { potvrd, ted: TED });
    expect(potvrd).toHaveBeenCalledTimes(1);
    expect(zmena).toEqual({ nakladkaPozadavek: 'odebrat', nakladkaZmena: { co: 'odebrat', kdy: '2026-12-01T09:29:55.000Z' } });
  });

  it('odškrtnutí omylem: po „nechat na ploše" se nezmění nic', async () => {
    const potvrd = vi.fn(async () => false);
    expect(await prepniPrehledNakladky(false, { potvrd, ted: TED })).toBeNull();
    expect(potvrd).toHaveBeenCalledTimes(1);
  });
});
