// Podíl vybraných odběratelů na výstavu a na odběru všech odběratelů (majitel 14. 12. 2026:
// „loni se stočilo 100 l do lahví, Radek z toho 10 l, i jednotlivý obaly i sudy" a „naklikat víc odběratelů").
// Vymyšlená data: odběratelé Alfa, Beta, nepřiřazené jméno; obaly sudy 50 a 30 l, lahve 1 a 0,5 l.
import { describe, expect, it } from 'vitest';
import type { Obal, VyrobniRadek } from './statistika';
import type { ObjednavkaOdberatele, PolozkaOdberatele } from './statistikaOdberatele';
import {
  formatLitru, formatPodilu, moznostiObdobi, najdiObdobi, podilOdberatelu, popisRozsahuDat, prvniDenDat, vychoziObdobi,
  type VstupPodilu,
} from './podilOdberatele';

const bezNbsp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

const OBALY: Obal[] = [
  { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 },
  { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 },
  { id: 'l1', label: '1l', kind: 'bottle', volume_l: '1' },
  { id: 'l05', label: '0.5l', kind: 'bottle', volume_l: 0.5 },
];
const MAPA_OBALU = new Map(OBALY.map((o) => [o.id, o]));
const PIVA = new Map([['b12', '12° Světlá'], ['b11', '11° Světlá']]);

const obj = (id: string, place_name: string | null, delivery_date: string | null, order_date: string, status = 'nova'): ObjednavkaOdberatele => ({ id, place_name, delivery_date, order_date, status });
const pol = (order_id: string, package_id: string | null, quantity: number | string | null, beer_id: string | null = 'b12'): PolozkaOdberatele => ({ order_id, package_id, quantity, beer_id });
const vyr = (entry_date: string, package_id: string, quantity: number, beer_id: string | null = 'b12'): VyrobniRadek => ({ entry_date, package_id, quantity, beer_id } as VyrobniRadek);

// Objednávky (přiřazená jména): Alfa v roce 2025 = 3× 30l, 1× 50l, 20× 1l (160 l); Beta = 4× 30l + 40× 0,5l (140 l).
const OBJEDNAVKY: ObjednavkaOdberatele[] = [
  obj('o1', 'Alfa', '2025-03-01', '2025-02-27'),
  obj('o2', 'Alfa', '2025-12-31', '2025-12-20'), // poslední den roku — patří do roku
  obj('o3', 'Beta', '2025-06-10', '2025-06-08'),
  obj('o4', 'Alfa', '2024-12-31', '2024-12-20'), // loňský rok — mimo
  obj('o5', 'Alfa', '2025-04-01', '2025-03-30', 'storno'), // storno se nepočítá
  obj('o7', 'Alfa', null, '2025-07-01'), // bez závozu: den objednávky
  obj('o8', 'Alfa', '2026-01-05', '2026-01-02'), // příští rok — mimo
];
const POLOZKY: PolozkaOdberatele[] = [
  pol('o1', 'k30', 2), pol('o1', 'l1', 20, 'b11'),
  pol('o2', 'k50', 1),
  pol('o3', 'k30', 4), pol('o3', 'l05', 40, 'b11'),
  pol('o4', 'k30', 10),
  pol('o5', 'k50', 5),
  pol('o7', 'k30', 1),
  pol('o8', 'k50', 3),
];
// Nepřiřazené jméno ze starých tabulek: jen do „všech odběratelů", ne do žádného vybraného.
const VSECHNY_OBJEDNAVKY = [...OBJEDNAVKY, obj('o6', 'Neznámé jméno', '2025-05-05', '2025-05-05')];
const VSECHNY_POLOZKY = [...POLOZKY, pol('o6', 'k30', 1)];

// Stáčení 2025: sudy 3000 + 1000 + 300 = 4300 l (výstav), lahve 500 + 100 = 600 l (součást výstavu).
const SUDY: VyrobniRadek[] = [
  vyr('2025-02-01', 'k30', 100), vyr('2025-05-01', 'k50', 20), vyr('2025-06-01', 'k30', 10, 'b11'),
  vyr('2024-12-30', 'k30', 999), vyr('2026-01-01', 'k30', 999), // mimo rok
];
const LAHVE: VyrobniRadek[] = [vyr('2025-03-03', 'l1', 500, 'b11'), vyr('2025-04-04', 'l05', 200, 'b11')];

const vstup = (d: Partial<VstupPodilu> = {}): VstupPodilu => ({
  nazvy: ['Alfa'],
  srovnani: 'vystav',
  od: '2025-01-01',
  do: '2025-12-31',
  obaly: MAPA_OBALU,
  piva: PIVA,
  objednavky: OBJEDNAVKY,
  polozky: POLOZKY,
  vsechnyObjednavky: VSECHNY_OBJEDNAVKY,
  vsechnyPolozky: VSECHNY_POLOZKY,
  sudy: SUDY,
  lahve: LAHVE,
  ...d,
});
const radek = (r: ReturnType<typeof podilOdberatelu>['obaly'], klic: string) => r.find((x) => x.klic === klic)!;

describe('podilOdberatelu — z celého výstavu', () => {
  const v = podilOdberatelu(vstup());

  it('Celkem: odběr (sudy i lahve) ku výstavu = stočeným sudům; lahve nejsou k sudům navíc', () => {
    expect(v.odberatelL).toBe(60 + 20 + 50 + 30); // o1 (30l×2 + 1l×20), o2 (50l), o7 (30l)
    expect(v.celekL).toBe(4300);
    expect(v.podil).toBeCloseTo(160 / 4300, 6);
    expect(radek(v.obaly, 'celkem')).toMatchObject({ odberatelL: 160, celekL: 4300, soucet: true, odberatelKs: null, celekKs: null });
  });

  it('Sudy: jednotlivé velikosti od největší, kusy i litry odběratele a výstavu, podíl', () => {
    expect(v.obaly.map((r) => r.klic)).toEqual(['celkem', 'sudy', 'k50', 'k30', 'lahve', 'l1', 'l05']);
    expect(radek(v.obaly, 'sudy')).toMatchObject({ odberatelL: 140, odberatelKs: 4, celekL: 4300, celekKs: 130, soucet: true, skupina: 'sudy' });
    expect(radek(v.obaly, 'k50')).toMatchObject({ odberatelL: 50, odberatelKs: 1, celekL: 1000, celekKs: 20, soucet: false });
    expect(radek(v.obaly, 'k50').podil).toBeCloseTo(0.05, 6);
    expect(radek(v.obaly, 'k30')).toMatchObject({ odberatelL: 90, odberatelKs: 3, celekL: 3300, celekKs: 110 });
  });

  it('Lahve: příklad z přání — stočilo se X l do lahví, odběratel z toho Y l', () => {
    expect(radek(v.obaly, 'lahve')).toMatchObject({ odberatelL: 20, odberatelKs: 20, celekL: 600, celekKs: 700, skupina: 'lahve' });
    expect(radek(v.obaly, 'l1')).toMatchObject({ odberatelL: 20, odberatelKs: 20, celekL: 500, celekKs: 500 });
    expect(radek(v.obaly, 'l1').podil).toBeCloseTo(0.04, 6);
  });

  it('obal, který odběratel nebere, ale stáčel se, je v řádcích s nulou a nulovým podílem', () => {
    expect(radek(v.obaly, 'l05')).toMatchObject({ odberatelL: 0, odberatelKs: 0, celekL: 100, celekKs: 200, podil: 0 });
  });

  it('piva: celek jsou jen sudy (lahve jsou jejich část), odběr ze všech obalů', () => {
    expect(v.piva.map((r) => r.nazev)).toEqual(['Celkem', '12° Světlá', '11° Světlá']);
    expect(v.piva.find((r) => r.nazev === '12° Světlá')).toMatchObject({ odberatelL: 140, celekL: 4000, odberatelKs: null });
    expect(v.piva.find((r) => r.nazev === '11° Světlá')).toMatchObject({ odberatelL: 20, celekL: 300 });
  });
});

describe('podilOdberatelu — z odběru všech odběratelů', () => {
  const v = podilOdberatelu(vstup({ srovnani: 'odberatele' }));

  it('celek = všechny objednávky v období, i nepřiřazené jméno; sudy a lahve se sčítají', () => {
    // Alfa 160 + Beta (4× 30l = 120, 40× 0,5l = 20) + nepřiřazené jméno (30l = 30) = 330
    expect(v.celekL).toBe(330);
    expect(v.odberatelL).toBe(160);
    expect(v.podil).toBeCloseTo(160 / 330, 6);
  });

  it('po obalech: celek jsou odběry všech, kusy sedí', () => {
    expect(radek(v.obaly, 'k30')).toMatchObject({ odberatelKs: 3, celekKs: 3 + 4 + 1, odberatelL: 90, celekL: 240 });
    expect(radek(v.obaly, 'l05')).toMatchObject({ odberatelL: 0, celekL: 20, celekKs: 40 });
    expect(radek(v.obaly, 'sudy')).toMatchObject({ odberatelL: 140, celekL: 290 });
    expect(radek(v.obaly, 'lahve')).toMatchObject({ odberatelL: 20, celekL: 40 });
  });

  it('bez „všech objednávek" se celek bere z objednávek vybraných (stará volání)', () => {
    const bez = podilOdberatelu(vstup({ srovnani: 'odberatele', vsechnyObjednavky: undefined, vsechnyPolozky: undefined }));
    expect(bez.celekL).toBe(300); // bez nepřiřazeného jména
  });
});

describe('podilOdberatelu — víc odběratelů najednou', () => {
  const v = podilOdberatelu(vstup({ nazvy: ['Alfa', 'Beta'], srovnani: 'odberatele' }));

  it('součet vybraných a každý zvlášť, od největšího odběru', () => {
    expect(v.odberatelL).toBe(300);
    expect(v.poOdberatelich.map((o) => [o.nazev, o.litry])).toEqual([['Alfa', 160], ['Beta', 140]]);
    expect(v.poOdberatelich[0].podil).toBeCloseTo(160 / 330, 6);
    expect(v.poOdberatelich[1].podil).toBeCloseTo(140 / 330, 6);
    expect(v.podil).toBeCloseTo(300 / 330, 6);
  });

  it('vybraný, který v období nic neodebral, je v seznamu s nulou (výběr se nemění potichu)', () => {
    const r = podilOdberatelu(vstup({ nazvy: ['Alfa', 'Gama'] }));
    expect(r.poOdberatelich.find((o) => o.nazev === 'Gama')).toMatchObject({ litry: 0, podil: 0 });
  });

  it('nikdo vybraný = nula, bez odběru', () => {
    const r = podilOdberatelu(vstup({ nazvy: [] }));
    expect(r.maOdber).toBe(false);
    expect(r.odberatelL).toBe(0);
    expect(r.poOdberatelich).toEqual([]);
  });
});

describe('podilOdberatelu — období a pravidla počítání', () => {
  it('období je včetně obou krajů: poslední den roku patří do roku, první den dalšího ne', () => {
    const r = podilOdberatelu(vstup({ od: '2025-12-31', do: '2025-12-31', srovnani: 'odberatele' }));
    expect(r.odberatelL).toBe(50); // jen o2
    // o8 má závoz 5. 1. 2026 (3× 50l): den před koncem období není v něm, v poslední den období je
    expect(podilOdberatelu(vstup({ od: '2026-01-01', do: '2026-01-04', srovnani: 'odberatele' })).odberatelL).toBe(0);
    expect(podilOdberatelu(vstup({ od: '2026-01-05', do: '2026-01-05', srovnani: 'odberatele' })).odberatelL).toBe(150);
  });

  it('den závozu rozhoduje, bez závozu den objednávky; storno se nepočítá', () => {
    // o7 nemá závoz → 2025-07-01 (30 l); o5 je storno (250 l) a v součtu není
    const r = podilOdberatelu(vstup({ od: '2025-07-01', do: '2025-07-01', srovnani: 'odberatele' }));
    expect(r.odberatelL).toBe(30);
    const duben = podilOdberatelu(vstup({ od: '2025-04-01', do: '2025-04-01', srovnani: 'odberatele' }));
    expect(duben.odberatelL).toBe(0);
  });

  it('nic nebo nesmysl v položkách: neznámý obal, bez obalu, nulové a textové množství', () => {
    const r = podilOdberatelu(vstup({
      od: '2025-03-01', do: '2025-03-01',
      polozky: [pol('o1', 'k30', '2'), pol('o1', 'nezname', 5), pol('o1', null, 3), pol('o1', 'k50', 0), pol('o1', 'l1', null)],
      srovnani: 'odberatele',
    }));
    expect(r.odberatelL).toBe(60); // jen „2" × 30 l
    expect(radek(r.obaly, 'k30')).toMatchObject({ odberatelKs: 2 });
  });

  it('PET a jiný druh než sud patří mezi lahve (jako ve Výstavu „Lahve a PET“)', () => {
    const pet: Obal = { id: 'pet15', label: 'PET 1,5l', kind: 'pet', volume_l: 1.5 };
    const r = podilOdberatelu(vstup({
      od: '2025-03-01', do: '2025-03-01', srovnani: 'odberatele',
      obaly: new Map([...MAPA_OBALU, ['pet15', pet]]),
      polozky: [pol('o1', 'pet15', 10)],
      vsechnyObjednavky: undefined, vsechnyPolozky: undefined,
    }));
    expect(radek(r.obaly, 'lahve')).toMatchObject({ odberatelL: 15, odberatelKs: 10 });
    expect(radek(r.obaly, 'pet15')).toMatchObject({ skupina: 'lahve', odberatelL: 15, soucet: false });
  });

  it('bez dat stáčení je podíl z výstavu „není z čeho počítat" (null), ne nula', () => {
    const r = podilOdberatelu(vstup({ sudy: [], lahve: [] }));
    expect(r.celekL).toBe(0);
    expect(r.podil).toBeNull();
    expect(r.maCelek).toBe(false);
    expect(r.maOdber).toBe(true);
    expect(radek(r.obaly, 'celkem').podil).toBeNull();
  });

  it('podíl nad 100 % se nezastřihuje (rozvážely se zásoby z dřívějška)', () => {
    const r = podilOdberatelu(vstup({ sudy: [vyr('2025-02-01', 'k30', 1)] }));
    expect(r.podil).toBeGreaterThan(1);
  });

  it('piva bez id: název z položky se neztratí, archivní pivo se pozná z id', () => {
    const r = podilOdberatelu(vstup({
      od: '2025-03-01', do: '2025-03-01', srovnani: 'odberatele',
      polozky: [pol('o1', 'k30', 1, null), pol('o1', 'k30', 1, 'archiv:Stará speciálka')],
      vsechnyObjednavky: undefined, vsechnyPolozky: undefined,
      piva: new Map(),
    }));
    expect(r.piva.map((x) => x.nazev).sort()).toEqual(['Celkem', 'Stará speciálka', '— bez piva —'].sort());
  });
});

describe('období k výběru', () => {
  const DNES = '2026-12-14';

  it('každý rok s daty, letos do dneška, loni a starší celé; 12 měsíců a celé období', () => {
    const m = moznostiObdobi(DNES, '2024-11-04');
    expect(m.map((x) => [x.id, x.popis, x.od, x.do])).toEqual([
      ['rok:2026', 'Letos (2026)', '2026-01-01', '2026-12-14'],
      ['rok:2025', 'Loni (2025)', '2025-01-01', '2025-12-31'],
      ['rok:2024', 'Rok 2024', '2024-01-01', '2024-12-31'],
      ['12m', 'Posledních 12 měsíců', '2026-01-01', '2026-12-14'],
      ['vse', 'Celé období', '2024-11-04', '2026-12-14'],
    ]);
  });

  it('12 měsíců začíná prvním dnem měsíce před jedenácti měsíci', () => {
    const m = moznostiObdobi('2026-03-10', '2025-01-01');
    expect(m.find((x) => x.id === '12m')).toMatchObject({ od: '2025-04-01', do: '2026-03-10' });
  });

  it('bez dat jen letos, 12 měsíců a celé období', () => {
    expect(moznostiObdobi(DNES, null).map((x) => x.id)).toEqual(['rok:2026', '12m', 'vse']);
  });

  it('uložené období, které už není (nebo je nesmysl), se nahradí letoškem', () => {
    const m = moznostiObdobi(DNES, '2025-03-01');
    expect(najdiObdobi('rok:2025', m, DNES).popis).toBe('Loni (2025)');
    expect(najdiObdobi('rok:2019', m, DNES).id).toBe(vychoziObdobi(DNES));
    expect(najdiObdobi(null, m, DNES).id).toBe('rok:2026');
  });

  it('první den dat: nejstarší z objednávek (bez storna) a zápisů; nesmysly se přeskočí', () => {
    expect(prvniDenDat(OBJEDNAVKY, SUDY, LAHVE)).toBe('2024-12-30'); // nejstarší je zápis stáčení; o4 je až 31. 12. 2024
    expect(prvniDenDat([obj('x', 'A', '2025-05-01', '2025-05-01', 'storno')], [])).toBeNull();
    expect(prvniDenDat([], [{ entry_date: 'nesmysl' }])).toBeNull();
  });

  it('popis rozsahu: jeden rok se píše jednou, přes víc let celý', () => {
    expect(popisRozsahuDat('2026-01-01', '2026-12-14')).toBe('1. 1. – 14. 12. 2026');
    expect(popisRozsahuDat('2024-11-04', '2026-12-14')).toBe('4. 11. 2024 – 14. 12. 2026');
  });
});

describe('texty čísel', () => {
  it('litry: celé, s oddělením tisíců; pod deset litrů na desetiny', () => {
    expect(bezNbsp(formatLitru(1234))).toBe('1 234 l');
    expect(bezNbsp(formatLitru(0))).toBe('0 l');
    expect(bezNbsp(formatLitru(0.33))).toBe('0,3 l');
    expect(bezNbsp(formatLitru(154800))).toBe('154 800 l');
    expect(bezNbsp(formatLitru(99.6))).toBe('100 l');
  });

  it('číslo a jednotka se nerozdělí na dva řádky (pevná mezera před „l“)', () => {
    expect(formatLitru(1234)).toContain('\u00a0l');
    expect(formatLitru(1234).endsWith('\u00a0l')).toBe(true);
  });

  it('podíl: celá procenta, pod 10 % desetiny, pod 1 % „<1 %", není z čeho = „—"', () => {
    expect(formatPodilu(0.1234)).toBe('12 %');
    expect(formatPodilu(0.024)).toBe('2,4 %');
    expect(formatPodilu(0.004)).toBe('<1 %');
    expect(formatPodilu(0)).toBe('0 %');
    expect(formatPodilu(1.12)).toBe('112 %');
    expect(formatPodilu(null)).toBe('—');
    expect(formatPodilu(Number.NaN)).toBe('—');
  });
});
