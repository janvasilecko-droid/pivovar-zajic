// Naučené zkratky odběratelů („špatně napsané jméno → odběratel").
//
// Z provozu 2. 12. 2026: zprávu „Ted mi pisa Mila z Lokalky, ze vy chtel
// 7x50l 12sv" od Petra Bednáře appka přiřadila odběrateli „petr". Majitel ho
// v okně přepnul na „Lokálka Říčany" — a appka se v 8:14 naučila zkratku
// „petr → Lokálka Říčany" (do databáze i do paměti telefonu). Zkratky se
// zkoušejí jako první a volně („obsahuje"), takže by od té chvíle cokoli se
// jménem Petr, i jeho vlastní „pro mě beru…", nabízela jako Lokálku.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  radky: [] as { id: string; wrong_name: string; place_id: string | null; correct_name: string; hit_count: number }[],
  nacteniSelze: false,
  dalsiId: 1,
}));

vi.mock('./supabase', () => {
  const tabulka = () => {
    const filtry: Record<string, unknown> = {};
    let akce: 'select' | 'update' | 'delete' = 'select';
    let zmena: Record<string, unknown> = {};
    const vyber = () => db.radky.filter((r) => Object.entries(filtry).every(([k, v]) => (r as any)[k] === v));
    const proved = () => {
      if (akce === 'update') vyber().forEach((r) => Object.assign(r, zmena));
      if (akce === 'delete') { const pryc = new Set(vyber().map((r) => r.id)); db.radky = db.radky.filter((r) => !pryc.has(r.id)); }
      return Promise.resolve({ data: null, error: null });
    };
    const q: any = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtry[k] = v; return q; },
      maybeSingle: () => Promise.resolve({ data: vyber()[0] ?? null, error: null }),
      insert: (r: any) => { db.radky.push({ id: `a${db.dalsiId++}`, ...r }); return Promise.resolve({ data: null, error: null }); },
      update: (r: any) => { akce = 'update'; zmena = r; return q; },
      delete: () => { akce = 'delete'; return q; },
      then: (ok: any, ko: any) => proved().then(ok, ko),
    };
    return q;
  };
  return {
    supabase: { from: vi.fn(() => tabulka()) },
    fetchAllRows: vi.fn(() => {
      const q: any = {
        not: () => q,
        order: () => q,
        then: (ok: any, ko: any) => (db.nacteniSelze
          ? Promise.resolve({ data: null, error: { message: 'bez spojení' } })
          : Promise.resolve({ data: db.radky.filter((r) => r.place_id).map((r) => ({ wrong_name: r.wrong_name, place_id: r.place_id })), error: null })
        ).then(ok, ko),
      };
      return q;
    }),
  };
});

import { smiSeNaucitZkratkuOdberatele, procistiMistniZkratky, savePlaceAlias, loadPlaceAliasMap, deletePlaceAlias } from './orderParser';

const PLACES = [
  { id: 'p-petr', name: 'petr' },
  { id: 'p-mor', name: 'Petr moravcik prodejna' },
  { id: 'p-lok', name: 'Lokálka Říčany' },
  { id: 'p-vild', name: 'Vildštejn, Skalná' },
  { id: 'p-radek', name: 'Radek' },
  { id: 'p-sklad', name: 'Sklad' },
  { id: 'p-mal', name: 'Malešice' },
];
const KLIC = 'user_learned_place_aliases';
const pamet = (): Record<string, string> => JSON.parse(localStorage.getItem(KLIC) ?? '{}');

beforeEach(() => {
  localStorage.clear();
  db.radky = [];
  db.nacteniSelze = false;
  db.dalsiId = 1;
});

describe('smiSeNaucitZkratkuOdberatele', () => {
  it('jméno, které samo znamená JINÉHO odběratele, se jako zkratka neučí', () => {
    // 2. 12. 2026: „petr" je skutečný odběratel — oprava na Lokálku platí jen pro tu zprávu.
    expect(smiSeNaucitZkratkuOdberatele('petr', 'p-lok', PLACES)).toBe(false);
    // Jméno odesílatele, které katalog přiřadí Petrovi.
    expect(smiSeNaucitZkratkuOdberatele('Petr Bednář', 'p-lok', PLACES)).toBe(false);
    expect(smiSeNaucitZkratkuOdberatele('Malešice', 'p-lok', PLACES)).toBe(false);
    expect(smiSeNaucitZkratkuOdberatele('malesice', 'p-petr', PLACES)).toBe(false);
  });

  it('jméno, které katalog nezná, se naučit smí', () => {
    expect(smiSeNaucitZkratkuOdberatele('Míla', 'p-lok', PLACES)).toBe(true);
    expect(smiSeNaucitZkratkuOdberatele('u Tondy na zahradě', 'p-mal', PLACES)).toBe(true);
  });

  it('jméno, které znamená téhož odběratele, se naučit smí', () => {
    expect(smiSeNaucitZkratkuOdberatele('vildstejn', 'p-vild', PLACES)).toBe(true);
    expect(smiSeNaucitZkratkuOdberatele('Míla z Lokálky', 'p-lok', PLACES)).toBe(true);
    expect(smiSeNaucitZkratkuOdberatele('petr', 'p-petr', PLACES)).toBe(true);
  });

  it('bez katalogu se nerozhoduje (chová se jako dřív)', () => {
    expect(smiSeNaucitZkratkuOdberatele('petr', 'p-lok', null)).toBe(true);
    expect(smiSeNaucitZkratkuOdberatele('petr', 'p-lok', [])).toBe(true);
  });
});

describe('savePlaceAlias — učení z opravy odběratele', () => {
  it('„petr → Lokálka Říčany" se neuloží do databáze ani do paměti telefonu', async () => {
    await savePlaceAlias('petr', 'p-lok', 'Lokálka Říčany', PLACES);
    expect(db.radky).toEqual([]);
    expect(pamet()).toEqual({});
  });

  it('skutečný překlep se uloží jako dřív — do obojího', async () => {
    await savePlaceAlias('Míla z Lokálky', 'p-lok', 'Lokálka Říčany', PLACES);
    expect(db.radky).toMatchObject([{ wrong_name: 'mila z lokalky', place_id: 'p-lok', correct_name: 'Lokálka Říčany', hit_count: 1 }]);
    expect(pamet()).toEqual({ 'mila z lokalky': 'p-lok' });
  });

  it('podruhé jen zvedne počet použití', async () => {
    await savePlaceAlias('Míla z Lokálky', 'p-lok', 'Lokálka Říčany', PLACES);
    await savePlaceAlias('Míla z Lokálky', 'p-lok', 'Lokálka Říčany', PLACES);
    expect(db.radky).toHaveLength(1);
    expect(db.radky[0].hit_count).toBe(2);
  });
});

describe('procistiMistniZkratky — paměť telefonu', () => {
  it('zahodí zkratku na cizího odběratele, která v databázi není', () => {
    const cista = procistiMistniZkratky({ petr: 'p-lok', 'mila z lokalky': 'p-lok', vildstejn: 'p-vild' }, new Set(), PLACES);
    expect(cista).toEqual({ 'mila z lokalky': 'p-lok', vildstejn: 'p-vild' });
  });

  it('co v databázi je, nechává — tam o zkratce rozhoduje člověk (Sklad → Radek)', () => {
    const mistni = { petr: 'p-lok', sklad: 'p-radek' };
    expect(procistiMistniZkratky(mistni, new Set(['petr', 'sklad']), PLACES)).toEqual(mistni);
    expect(procistiMistniZkratky(mistni, new Set(['sklad']), PLACES)).toEqual({ sklad: 'p-radek' });
  });
});

describe('loadPlaceAliasMap — úklid paměti telefonu', () => {
  it('po smazání zkratky v databázi ji s katalogem zahodí i z paměti telefonu', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ petr: 'p-lok', 'mila z lokalky': 'p-lok' }));
    db.radky = [{ id: 'a1', wrong_name: 'mila z lokalky', place_id: 'p-lok', correct_name: 'Lokálka Říčany', hit_count: 1 }];
    const mapa = await loadPlaceAliasMap(PLACES);
    expect([...mapa.entries()]).toEqual([['mila z lokalky', 'p-lok']]);
    expect(pamet()).toEqual({ 'mila z lokalky': 'p-lok' });
  });

  it('dokud zkratka v databázi je, platí dál (maže ji člověk, ne appka)', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ petr: 'p-lok' }));
    db.radky = [{ id: 'a1', wrong_name: 'petr', place_id: 'p-lok', correct_name: 'Lokálka Říčany', hit_count: 1 }];
    const mapa = await loadPlaceAliasMap(PLACES);
    expect(mapa.get('petr')).toBe('p-lok');
    expect(pamet()).toEqual({ petr: 'p-lok' });
  });

  it('bez katalogu se v paměti nic nemění', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ petr: 'p-lok' }));
    const mapa = await loadPlaceAliasMap();
    expect(mapa.get('petr')).toBe('p-lok');
    expect(pamet()).toEqual({ petr: 'p-lok' });
  });

  it('když se databáze nenačte, v paměti se nic nemění (nejde poznat, co v ní je)', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ petr: 'p-lok' }));
    db.nacteniSelze = true;
    const mapa = await loadPlaceAliasMap(PLACES);
    expect(mapa.get('petr')).toBe('p-lok');
    expect(pamet()).toEqual({ petr: 'p-lok' });
  });

  it('zkratky z databáze mají přednost před pamětí telefonu', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ vildstejn: 'p-mal' }));
    db.radky = [{ id: 'a1', wrong_name: 'vildstejn', place_id: 'p-vild', correct_name: 'Vildštejn, Skalná', hit_count: 3 }];
    expect((await loadPlaceAliasMap(PLACES)).get('vildstejn')).toBe('p-vild');
  });
});

describe('deletePlaceAlias', () => {
  it('smaže zkratku z databáze i z paměti tohohle zařízení', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ petr: 'p-lok', vildstejn: 'p-vild' }));
    db.radky = [
      { id: 'a1', wrong_name: 'petr', place_id: 'p-lok', correct_name: 'Lokálka Říčany', hit_count: 1 },
      { id: 'a2', wrong_name: 'vildstejn', place_id: 'p-vild', correct_name: 'Vildštejn, Skalná', hit_count: 1 },
    ];
    await deletePlaceAlias('a1', 'petr');
    expect(db.radky.map((r) => r.wrong_name)).toEqual(['vildstejn']);
    expect(pamet()).toEqual({ vildstejn: 'p-vild' });
  });

  it('bez jména zkratky smaže jen databázi (starší volání)', async () => {
    localStorage.setItem(KLIC, JSON.stringify({ petr: 'p-lok' }));
    db.radky = [{ id: 'a1', wrong_name: 'petr', place_id: 'p-lok', correct_name: 'Lokálka Říčany', hit_count: 1 }];
    await deletePlaceAlias('a1');
    expect(db.radky).toEqual([]);
    expect(pamet()).toEqual({ petr: 'p-lok' });
  });
});

describe('zapojení v obrazovkách', () => {
  // Obrazovky se tu nespouštějí celé; hlídá se, že katalog odběratelů opravdu
  // předávají — bez něj pojistka ani úklid nepoznají, co je jiný odběratel.
  const zdroj = async (cesta: string) => (await import('node:fs')).readFileSync(new URL(cesta, import.meta.url), 'utf8');

  it('okno kontroly zprávy, původní zpráva u objednávky i čtení fotky předávají katalog učení zkratky', async () => {
    expect(await zdroj('../components/WhatsAppOrderReviewModal.tsx')).toContain('savePlaceAlias(origPlaceName, placeId, finalPlaceName, props.places)');
    expect(await zdroj('../components/objednavky/WhatsAppOriginalBlock.tsx')).toContain('savePlaceAlias(jmeno, placeId, resolvedName, places)');
    expect(await zdroj('../components/ImportFromImage.tsx')).toContain('savePlaceAlias(name, id, undefined, places)');
  });

  it('Objednávky, čtení fotky i „Přečíst znovu" načítají zkratky s katalogem (úklid paměti telefonu)', async () => {
    expect(await zdroj('../screens/Orders.tsx')).toContain('loadPlaceAliasMap(mamOdberatele ? places : null)');
    expect(await zdroj('../components/ImportFromImage.tsx')).toContain('loadPlaceAliasMap(places)');
    expect(await zdroj('./whatsappParser.ts')).toContain('placeAliasMapOverride ?? await loadPlaceAliasMap(places)');
  });

  it('smazání v „Naučení odběratelé" maže zkratku i z paměti zařízení', async () => {
    expect(await zdroj('../screens/Catalogs.tsx')).toContain('deletePlaceAlias(id, aliasy.find((a) => a.id === id)?.wrong_name)');
  });
});
