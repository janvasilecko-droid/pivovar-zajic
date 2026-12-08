import { describe, it, expect } from 'vitest';
import {
  kusy, mnozstviLahve, nastavLahve, mnozstviSudu, nastavSud, sudyDavky, odhadLahviZeSudu,
  sudyNaDavku, rychleHodnoty, poradiLahvi, jeKompaktni, KOMPAKTNI_POD_PX, rozdelNaSkupiny, kamPosunoutObaly,
  type KonceptLahve, type MeraRolovani,
} from './krokoveZadavani';

const prazdny = (): KonceptLahve => ({
  pkgId: '', qty: '', pkg2Id: '', qty2: '', pkg3Id: '', qty3: '', pkg4Id: '', qty4: '',
  kegPkgId: 'k50', kegQty: '', keg2PkgId: '', keg2Qty: '',
});

describe('kusy', () => {
  it('bere jen celá kladná čísla', () => {
    expect(kusy('12')).toBe(12);
    expect(kusy('')).toBe(0);
    expect(kusy('-3')).toBe(0);
    expect(kusy('abc')).toBe(0);
    expect(kusy(2.7)).toBe(2);
  });
});

describe('lahve → sloty', () => {
  it('nový obal jde do prvního volného slotu', () => {
    let d = nastavLahve(prazdny(), 'b1', 137);
    d = nastavLahve(d, 'b05', 40);
    expect(d).toMatchObject({ pkgId: 'b1', qty: '137', pkg2Id: 'b05', qty2: '40' });
    expect(mnozstviLahve(d, 'b1')).toBe(137);
    expect(mnozstviLahve(d, 'b05')).toBe(40);
    expect(mnozstviLahve(d, 'b033')).toBe(0);
  });

  it('stejný obal přepíše svůj slot, nezabírá nový', () => {
    let d = nastavLahve(prazdny(), 'b1', 10);
    d = nastavLahve(d, 'b1', 25);
    expect(d.qty).toBe('25');
    expect(d.pkg2Id).toBe('');
  });

  it('nula slot uvolní a další obal ho znovu použije', () => {
    let d = nastavLahve(nastavLahve(prazdny(), 'b1', 10), 'b15', 5);
    d = nastavLahve(d, 'b1', 0);
    expect(d).toMatchObject({ pkgId: '', qty: '', pkg2Id: 'b15', qty2: '5' });
    d = nastavLahve(d, 'b033', 20);
    expect(d).toMatchObject({ pkgId: 'b033', qty: '20' });
  });

  it('slot s obalem, ale bez počtu (starý rozepsaný zápis) se znovu využije', () => {
    const d = nastavLahve({ ...prazdny(), pkgId: 'b1', qty: '' }, 'b15', 7);
    expect(d).toMatchObject({ pkgId: 'b15', qty: '7' });
  });

  it('nula u obalu, který tam není, nic nemění', () => {
    const d = prazdny();
    expect(nastavLahve(d, 'b1', 0)).toBe(d);
  });
});

describe('sudy → sloty', () => {
  it('předvolená padesátka bez počtu se při jiné velikosti přepíše', () => {
    const d = nastavSud(prazdny(), 'k30', 4);
    expect(d).toMatchObject({ kegPkgId: 'k30', kegQty: '4', keg2PkgId: '', keg2Qty: '' });
  });

  it('padesátka se zadá do prvního slotu a ponechá si předvolbu', () => {
    const d = nastavSud(prazdny(), 'k50', 3);
    expect(d).toMatchObject({ kegPkgId: 'k50', kegQty: '3' });
    expect(mnozstviSudu(d, 'k50')).toBe(3);
  });

  it('druhá velikost jde do druhého slotu', () => {
    const d = nastavSud(nastavSud(prazdny(), 'k50', 1), 'k20', 1);
    expect(d).toMatchObject({ kegPkgId: 'k50', kegQty: '1', keg2PkgId: 'k20', keg2Qty: '1' });
    expect(sudyDavky(d)).toEqual([{ pkgId: 'k50', qty: 1 }, { pkgId: 'k20', qty: 1 }]);
  });

  it('třetí velikost se nepřijme (datový model unese dvě)', () => {
    const dve = nastavSud(nastavSud(prazdny(), 'k50', 1), 'k20', 1);
    expect(nastavSud(dve, 'k30', 2)).toBe(dve);
  });

  it('smazání prvního slotu přesune druhý na první', () => {
    const dve = nastavSud(nastavSud(prazdny(), 'k50', 1), 'k20', 2);
    const d = nastavSud(dve, 'k50', 0);
    expect(d).toMatchObject({ kegPkgId: 'k20', kegQty: '2', keg2PkgId: '', keg2Qty: '' });
  });

  it('smazání druhého slotu ho vyprázdní včetně obalu', () => {
    const dve = nastavSud(nastavSud(prazdny(), 'k50', 1), 'k20', 2);
    const d = nastavSud(dve, 'k20', 0);
    expect(d).toMatchObject({ kegPkgId: 'k50', kegQty: '1', keg2PkgId: '', keg2Qty: '' });
  });

  it('bez zadaných sudů je seznam dávek prázdný', () => {
    expect(sudyDavky(prazdny())).toEqual([]);
  });
});

describe('odhad lahví ze sudů', () => {
  it('3× 50 l = 150 l, po 10 % ztrátě 135 l → 135× 1 l', () => {
    expect(odhadLahviZeSudu(150, 0, 1)).toBe(135);
  });
  it('odečte litry z jiných lahví', () => {
    // 135 l − 20× 0,5 l = 125 l → 83× 1,5 l
    expect(odhadLahviZeSudu(150, 10, 1.5)).toBe(83);
  });
  it('nulu a mínus nevrací', () => {
    expect(odhadLahviZeSudu(0, 0, 1)).toBe(0);
    expect(odhadLahviZeSudu(10, 50, 1)).toBe(0);
  });
});

describe('sudy na dávku', () => {
  it('dávka s víc druhy lahví se počítá jednou', () => {
    const t = '2026-10-20T09:00:00Z';
    const rows = [
      { beer_id: 'sv12', created_at: t, entry_date: '2026-10-20', kegs_used: 3, kegs_used_package_id: 'k50' },
      { beer_id: 'sv12', created_at: t, entry_date: '2026-10-20', kegs_used: 3, kegs_used_package_id: 'k50' },
      { beer_id: 'sv12', created_at: '2026-10-21T09:00:00Z', entry_date: '2026-10-21', kegs_used: 2, kegs_used_package_id: 'k50' },
      { beer_id: 'sv12', created_at: t, entry_date: '2026-10-20', kegs_used: null, kegs_used_package_id: null },
    ];
    expect(sudyNaDavku(rows).map((r) => r.quantity)).toEqual([3, 2]);
  });

  it('dvě velikosti sudů v jedné dávce jsou dva záznamy', () => {
    const t = '2026-10-06T09:00:00Z';
    const rows = [
      { beer_id: 'd10', created_at: t, entry_date: '2026-10-06', kegs_used: 1, kegs_used_package_id: 'k50' },
      { beer_id: 'd10', created_at: t, entry_date: '2026-10-06', kegs_used: 1, kegs_used_package_id: 'k20' },
    ];
    expect(sudyNaDavku(rows)).toHaveLength(2);
  });
});

describe('rychlé hodnoty', () => {
  it('vrátí pět nejčastějších vzestupně a doplní zálohou', () => {
    const rows = [
      ...[1, 1, 1, 2, 2, 3, 5, 19].map((q) => ({ beer_id: 'sv12', package_id: 'k50', quantity: q, entry_date: '2026-10-01' })),
    ];
    expect(rychleHodnoty(rows, 'sv12', 'k50')).toEqual([1, 2, 3, 5, 19]);
    expect(rychleHodnoty([], 'sv12', 'k50', [6, 12, 18, 24])).toEqual([6, 12, 18, 24]);
  });
});

describe('pořadí lahví', () => {
  it('litr první, pak 1,5 l, 0,5 l a 0,33 l', () => {
    const obaly = [1.5, 0.33, 1, 0.5].map((v) => ({ volume_l: v }));
    expect(poradiLahvi(obaly).map((o) => o.volume_l)).toEqual([1, 1.5, 0.5, 0.33]);
  });
});

// ---------------------------------------------------------------------------
// Okno na malé výšce — majitel 8. 12. 2026: „Když chci dát fasování na sklad, obchod, tak mi ta horní lišta
// s názvem piva překrývá velikost obalu." Čísla v testech jsou ZMĚŘENÁ v prohlížeči (telefon 360 px, okno
// vysoké 340 px s klávesnicí): oblast pod lištou 64–263, řada velikostí odjela na −28…112, pole 124–204.
describe('jeKompaktni', () => {
  it('neznámá, nulová nebo záporná výška okno nezhušťuje (ještě se neměřilo)', () => {
    expect(jeKompaktni(null)).toBe(false);
    expect(jeKompaktni(undefined)).toBe(false);
    expect(jeKompaktni(0)).toBe(false);
    expect(jeKompaktni(-5)).toBe(false);
    expect(jeKompaktni(Number.NaN)).toBe(false);
  });

  it('pod prahem se okno zhustí, od prahu ne', () => {
    expect(jeKompaktni(KOMPAKTNI_POD_PX - 1)).toBe(true);
    expect(jeKompaktni(KOMPAKTNI_POD_PX)).toBe(false);
    expect(jeKompaktni(340)).toBe(true);
    expect(jeKompaktni(640)).toBe(false);
    expect(jeKompaktni(844)).toBe(false);
  });
});

describe('rozdelNaSkupiny', () => {
  const o = (id: string, skupina?: string) => ({ id, skupina });

  it('Lahve a Sudy: dva úseky, každý se svým štítkem, pořadí zůstane', () => {
    const r = rozdelNaSkupiny([o('l05', 'Lahve'), o('l033', 'Lahve'), o('k50', 'Sudy'), o('k30', 'Sudy'), o('k20', 'Sudy')]);
    expect(r.map((s) => s.nazev)).toEqual(['Lahve', 'Sudy']);
    expect(r.map((s) => s.obaly.map((x) => x.id))).toEqual([['l05', 'l033'], ['k50', 'k30', 'k20']]);
  });

  it('obaly bez skupiny jsou jeden úsek bez štítku (stáčení lahví a KEG skupiny nemají)', () => {
    const r = rozdelNaSkupiny([o('k50'), o('k30'), o('k20')]);
    expect(r).toHaveLength(1);
    expect(r[0].nazev).toBeUndefined();
    expect(r[0].obaly).toHaveLength(3);
  });

  it('stejná skupina přerušená jinou vyrobí dva úseky (štítek se ukáže u obou)', () => {
    const r = rozdelNaSkupiny([o('a', 'Sudy'), o('b', 'Lahve'), o('c', 'Sudy')]);
    expect(r.map((s) => s.nazev)).toEqual(['Sudy', 'Lahve', 'Sudy']);
    const r2 = rozdelNaSkupiny([o('a', 'Sudy'), o('b'), o('c', 'Sudy')]);
    expect(r2.map((s) => s.nazev)).toEqual(['Sudy', undefined, 'Sudy']);
  });

  it('prázdný seznam nedá žádný úsek; nic se neztratí ani nezdvojí', () => {
    expect(rozdelNaSkupiny([])).toEqual([]);
    const vstup = [o('a', 'X'), o('b', 'X'), o('c'), o('d', 'Y')];
    expect(rozdelNaSkupiny(vstup).flatMap((s) => s.obaly)).toEqual(vstup);
  });
});

describe('kamPosunoutObaly', () => {
  /** Okno 340 px s klávesnicí, jak ho změřil prohlížeč PŘED opravou: řada velikostí odjela pod lištu. */
  const zmereno: MeraRolovani = { oblastNahore: 64, oblastDole: 263, obalyNahore: -28, poleDole: 204, posun: 222, posunMax: 345 };

  it('když je řada vidět i pole je celé, nic se neposouvá (nesmí skákat, když není proč)', () => {
    expect(kamPosunoutObaly({ ...zmereno, obalyNahore: 70, poleDole: 250, posun: 40 })).toBeNull();
    // přesně na hraně je ještě vidět
    expect(kamPosunoutObaly({ ...zmereno, obalyNahore: 64, poleDole: 263 })).toBeNull();
  });

  it('řada schovaná pod lištou: posun, aby stála těsně pod horním okrajem (6 px mezera), pokud se pod ni vejde pole', () => {
    // oblast 64–343 (okno ~420 px), řada o 44 px výš než oblast, pole pod ní o 152 px
    const m: MeraRolovani = { oblastNahore: 64, oblastDole: 343, obalyNahore: 20, poleDole: 252, posun: 100, posunMax: 265 };
    // řadu je třeba posunout z 20 na 70 (= 64 + 6) → o 50 px dolů v obsahu = posun − 50
    expect(kamPosunoutObaly(m)).toBe(50);
  });

  it('řada nad oblastí i pole by pod ni nevešlo: má přednost pole, řada se ukáže, kolik se jí vejde', () => {
    // změřený případ z telefonu: oblast 199 px nestačí na řadu (140) i pole (80)
    // řada k hornímu okraji by dala posun 124, pole by pak skončilo na 302 > 263 → místo toho pole těsně nad dolní okraj
    expect(kamPosunoutObaly(zmereno)).toBe(169); // 222 + (204 − (263 − 6))
  });

  it('pole useknuté dole, řada vidět: posune se tak, aby se vešlo celé pole i s řadou nad ním, když to jde', () => {
    // oblast 64–343, řada na 100 (vidět), pole končí na 400 (pod okrajem)
    const m: MeraRolovani = { oblastNahore: 64, oblastDole: 343, obalyNahore: 100, poleDole: 400, posun: 0, posunMax: 200 };
    // k řadě: posun 100 − 70 = 30 → pole by skončilo na 370 > 343 → nevejde se → pole těsně nad okraj: 400 − 337 = 63
    expect(kamPosunoutObaly(m)).toBe(63);
    // oblast o něco vyšší (64–380): pole je stále useknuté o 20 px, ale po posunu řady k hornímu okraji (30 px) se vejde obojí
    expect(kamPosunoutObaly({ ...m, oblastDole: 380 })).toBe(30);
    // a když je oblast tak vysoká, že je pole celé vidět, je to „nic nedělat"
    expect(kamPosunoutObaly({ ...m, oblastDole: 443 })).toBeNull();
  });

  it('posun se nikdy nedostane mimo 0 … posunMax', () => {
    // obsah se dá odrolovat jen o 10 px, i když by řada chtěla o 50
    expect(kamPosunoutObaly({ oblastNahore: 64, oblastDole: 343, obalyNahore: 20, poleDole: 252, posun: 100, posunMax: 10 })).toBe(10);
    // posun nahoru nejníž na 0
    expect(kamPosunoutObaly({ oblastNahore: 64, oblastDole: 343, obalyNahore: 20, poleDole: 252, posun: 30, posunMax: 265 })).toBe(0);
    // záporný posunMax (obsah menší než oblast) se bere jako 0
    expect(kamPosunoutObaly({ oblastNahore: 64, oblastDole: 343, obalyNahore: 20, poleDole: 252, posun: 30, posunMax: -5 })).toBe(0);
  });

  it('na dorazu (dál se odrolovat nedá) se nic nezapisuje — obsah se nesmí klepat', () => {
    // pole je useknuté, ale oblast je už odrolovaná dolů až nadoraz (posun = posunMax)
    expect(kamPosunoutObaly({ oblastNahore: 64, oblastDole: 343, obalyNahore: 100, poleDole: 400, posun: 200, posunMax: 200 })).toBeNull();
    // a stejně nahoře: řada je useknutá, ale oblast už je odrolovaná úplně nahoru
    expect(kamPosunoutObaly({ oblastNahore: 64, oblastDole: 343, obalyNahore: 60, poleDole: 252, posun: 0, posunMax: 265 })).toBeNull();
  });

  it('výsledek je celé číslo pixelů', () => {
    const v = kamPosunoutObaly({ oblastNahore: 64.4, oblastDole: 343, obalyNahore: 20.3, poleDole: 252.2, posun: 100.5, posunMax: 265 });
    expect(Number.isInteger(v)).toBe(true);
  });
});
