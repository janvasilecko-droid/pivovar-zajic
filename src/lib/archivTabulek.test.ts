// Čtení starých tabulek z Disku (majitel 2. 12. 2026). Tabulky v testech jsou
// VYMYŠLENÉ — jen stejný tvar (hlavička, sloupce), žádná skutečná čísla.
import { describe, expect, it } from 'vitest';
import {
  MEZ_ARCHIVU, NEUVEDENE_PIVO, davky, najdiPivoVTextu, prectiTabulku, prirazeniPiva, radkyProDb,
  rozpoznejTvar, serialNaIso, souhrnTabulky,
} from './archivTabulek';

/** „2025-03-03" → pořadové číslo dne Excelu (systém 1900). */
const s = (iso: string) => (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000;
const prazdne = (n: number) => Array.from({ length: n }, () => [] as unknown[]);

// Stáčení KEG: seznam piv nahoře, hlavička na řádku 14 a velikosti pod ní.
const hlavickaKeg = () => [
  ['druh piva', 'Desítka'], [null, '12 Světlá'], ...prazdne(11),
  ['Datum', 'Druh piva', 'Stočené množství', null, null, null, null, 'Tank č.', 'množství hl'],
  [null, 'Druh piva', '50 l', '30 l ', '20 l ', '15 l ', '10 l '],
];
// Řezání: nadpis, prázdný sloupec mezi 30 l a 20 l.
const hlavickaRezani = () => [
  ['druh piva', 'Jantar'], ...prazdne(11),
  ['Řezání a jiné chuje'],
  ['Datum', 'Druh piva', 'Stočené množství', null, null, null, null, null, 'Tank č.', 'množství hl'],
  [null, null, '50 l', '30 l ', null, '20 l ', '15 l ', '10 l '],
];
// Stáčení lahví: „Z sudů" (spotřeba) a „Stočeno lahví" (výsledek), poznámka v P.
const hlavickaLahve = () => [
  [null, 'Desítka'], ...prazdne(15),
  [null, null, 'Z sudů', null, null, null, null, 'Stočeno lahví', null, null, null, 'Spotřeba hl', 'Stočeno hl', 'Výtrata hl', 'Výtrata %'],
  ['Datum', 'Druh piva', '50 l', '30 l ', '20 l ', '15 l ', '10 l ', '1,5l', '1,0l', '0,5l', '0,33l', null, null, null, null, 'pozn.'],
];
const hlavickaVydej = (nadpis: string) => [
  ['piva vařená', null, 'Desítka'], ...prazdne(15),
  [nadpis, null, null, 'Sudy', null, null, null, null, 'Lahve', null, null, null, 'sudy hl', 'lahve hl', 'celkem hl'],
  ['Datum', 'Odběratel', 'Druh piva', '50 l', '30 l ', '20 l ', '15 l ', '10 l ', '1,5l', '1,0l', '0,5l', '0,33l'],
];

describe('rozpoznejTvar', () => {
  it('Stáčení KEG: velikosti pod hlavičkou, poznámky za „množství hl"', () => {
    const t = rozpoznejTvar(hlavickaKeg())!;
    expect(t.zdroj).toBe('keg');
    expect([t.sloupecData, t.sloupecPiva, t.sloupecOdberatele, t.poznamkyOd, t.prvniDatovy]).toEqual([0, 1, null, 9, 15]);
    expect(t.vystup.map((o) => [o.sloupec, o.objemL, o.druh])).toEqual([[2, 50, 'keg'], [3, 30, 'keg'], [4, 20, 'keg'], [5, 15, 'keg'], [6, 10, 'keg']]);
    expect(t.zeSudu).toEqual([]);
  });

  it('Řezání: podle nadpisu; prázdný sloupec mezi velikostmi nevadí', () => {
    const t = rozpoznejTvar(hlavickaRezani())!;
    expect(t.zdroj).toBe('rezani');
    expect(t.vystup.map((o) => [o.sloupec, o.objemL])).toEqual([[2, 50], [3, 30], [5, 20], [6, 15], [7, 10]]);
    expect(t.poznamkyOd).toBe(10);
  });

  it('Stáčení lahví: sudy „Z sudů" jsou spotřeba, výsledek jsou lahve; poznámka od „pozn."', () => {
    const t = rozpoznejTvar(hlavickaLahve())!;
    expect(t.zdroj).toBe('lahve');
    expect(t.vystup.map((o) => [o.sloupec, o.objemL, o.druh])).toEqual([[7, 1.5, 'bottle'], [8, 1, 'bottle'], [9, 0.5, 'bottle'], [10, 0.33, 'bottle']]);
    expect(t.zeSudu.map((o) => o.objemL)).toEqual([50, 30, 20, 15, 10]);
    expect([t.poznamkyOd, t.prvniDatovy]).toEqual([15, 18]);
  });

  it('Prodejna a objednávky podle nadpisu; sudy i lahve jsou výsledek', () => {
    const p = rozpoznejTvar(hlavickaVydej('Fasování prodejna'))!;
    expect(p.zdroj).toBe('prodejna');
    expect([p.sloupecOdberatele, p.sloupecPiva, p.poznamkyOd]).toEqual([1, 2, 15]);
    expect(p.vystup.map((o) => o.druh)).toEqual(['keg', 'keg', 'keg', 'keg', 'keg', 'bottle', 'bottle', 'bottle', 'bottle']);
    expect(rozpoznejTvar(hlavickaVydej('Výdej objednávky Whatsapp'))!.zdroj).toBe('objednavky');
    // Bez nadpisu appka nehádá — druh vybere člověk.
    expect(rozpoznejTvar(hlavickaVydej(''))!.zdroj).toBeNull();
  });

  it('bez hlavičky s „Datum" a „Druh piva" tvar nesedí', () => {
    expect(rozpoznejTvar([['Jméno', 'Telefon'], ['Pepa', '123']])).toBeNull();
    expect(rozpoznejTvar([['Datum', 'Pivo', '50 l']])).toBeNull();
    expect(() => prectiTabulku([['nic']])).toThrow(/hlavičku/);
    expect(() => prectiTabulku(hlavickaVydej(''))).toThrow(/vyber ji ručně/);
    expect(prectiTabulku(hlavickaVydej(''), { zdroj: 'objednavky' }).zdroj).toBe('objednavky');
  });
});

describe('prectiTabulku — Stáčení KEG', () => {
  const tabulka = () => [
    ...hlavickaKeg(),
    [null, '12 Světlá', 2], // před prvním datem
    [s('2026-06-01'), '12 Světlá', 13, 14, null, null, null, 6, 10.7],
    [null, 'Desítka', null, 6, 1, 2, 3, 'Zapíš!', 2.6],
    [null, '11° sv.ležák', null, null, null, null, null, 'Zapíš!', 0], // bez kusů
    [s('2026-06-15'), null, 4, null, null, null, null, null, null, '8°'],
    [null, null, 1, null, null, null, null, 'Zapíš!', null, 'Tutti'],
    [null, 'Ležák Ignác', 1],
    [s('2026-06-30'), '12° Světlá', 1],
    [s('2026-07-06'), '12° Světlá', 9], // po 30. 6. → appka
    [null, 'Desítka', 9],
  ];

  it('datum výš platí dál, kusy × objem, jen do 30. 6. 2026', () => {
    const v = prectiTabulku(tabulka());
    expect(v.zdroj).toBe('keg');
    expect(v.radky.map((r) => [r.radek, r.den, r.pivo, r.objemL, r.kusu, r.litry])).toEqual([
      [17, '2026-06-01', '12° Světlá', 50, 13, 650],
      [17, '2026-06-01', '12° Světlá', 30, 14, 420],
      [18, '2026-06-01', '10° Desítka', 30, 6, 180],
      [18, '2026-06-01', '10° Desítka', 20, 1, 20],
      [18, '2026-06-01', '10° Desítka', 15, 2, 30],
      [18, '2026-06-01', '10° Desítka', 10, 3, 30],
      [20, '2026-06-15', 'Osma', 50, 4, 200],
      [21, '2026-06-15', NEUVEDENE_PIVO, 50, 1, 50],
      [22, '2026-06-15', 'Ležák Ignác', 50, 1, 50],
      [23, '2026-06-30', '12° Světlá', 50, 1, 50],
    ]);
    expect(v.poMezi).toBe(2);
    expect([v.od, v.do]).toEqual(['2026-06-01', MEZ_ARCHIVU]);
    expect(v.radky.every((r) => r.odberatelText === null && !r.limonada && r.druhObalu === 'keg')).toBe(true);
  });

  it('řádky po 30. 6. se přečtou zvlášť (jen k porovnání s appkou) a sporná místa u nich nejsou', () => {
    const v = prectiTabulku(tabulka());
    expect(v.poMeziRadky.map((r) => [r.radek, r.den, r.pivo, r.objemL, r.kusu, r.litry])).toEqual([
      [24, '2026-07-06', '12° Světlá', 50, 9, 450],
      [25, '2026-07-06', '10° Desítka', 50, 9, 450],
    ]);
    expect(v.radky.some((r) => r.den > MEZ_ARCHIVU)).toBe(false);
    const sp = prectiTabulku([
      ...hlavickaKeg(),
      [s('2026-06-29'), 'Pivo z Marsu', 1],
      [s('2026-07-02'), 'Pivo z Venuše', 2],
      [null, null, 1, null, null, null, null, null, null, 'Tutti'],
      [null, null, 1],
    ]);
    expect(sp.sporne.map((x) => [x.radek, x.druh])).toEqual([[16, 'nezname_pivo']]);
    expect(sp.poMeziRadky.map((r) => [r.radek, r.pivo, r.kusu])).toEqual([[17, 'Pivo z Venuše', 2], [18, NEUVEDENE_PIVO, 1], [19, NEUVEDENE_PIVO, 1]]);
    expect([sp.poMezi, sp.radky.length, sp.od, sp.do]).toEqual([3, 1, '2026-06-29', '2026-06-29']);
  });

  it('sporná místa s čísly řádků: před prvním datem, pivo z poznámky, neuvedené, neznámé', () => {
    const v = prectiTabulku(tabulka());
    expect(v.sporne.map((x) => [x.radek, x.druh, x.text])).toEqual([
      [16, 'bez_data', 'nad řádkem ještě není žádné datum'],
      [20, 'pivo_odjinud', 'Osma — z poznámky „8°"'],
      [21, 'neuvedene_pivo', 'poznámka „Tutti"'],
      [22, 'nezname_pivo', '„Ležák Ignác"'],
    ]);
    // „Zapíš!" ve sloupci tanku není poznámka ani pivo.
    expect(v.radky.find((r) => r.radek === 21)!.pivoText).toBe('Tutti');
    expect(v.radky.find((r) => r.radek === 20)!.pivoText).toBe('8°');
  });
});

describe('prectiTabulku — objednávky a prodejna', () => {
  const tabulka = () => [
    ...hlavickaVydej('Výdej objednávky Whatsapp'),
    [s('2025-03-24'), 'Lokálka', '12 Světlá', 2, 1],
    [null, null, 'Jantar', null, null, null, null, null, null, 6], // pokračování objednávky výš
    [null, 'Radek', 'Desítka', null, -1], // vratka, týž den
    [null, null, null, null, 2, null, null, null, null, null, null, null, null, null, null, 'limo citron'],
    [null, 'radek citron', null, null, 1],
    [null, 'vojta HSD', null, null, null, null, null, null, null, 5],
    [26.3, 'Restaurace', '12 Světlá', 1], // „26.3" napsané jako číslo
    [null, null, 'Desítka', null, null, null, null, null, null, '/8'],
    ['zelené ', null, '12 Tmavá', null, null, null, null, null, 4],
    [s('2025-09-23'), null, '11 Summer Ale', null, 1], // nový den bez odběratele
    ['31.9', 'Maneo', 'Jantar', null, 1],
  ];

  it('datum na každém řádku, odběratel jen u prvního řádku objednávky: prázdný patří k objednávce nad ním', () => {
    const v = prectiTabulku([
      ...hlavickaVydej('Výdej objednávky Whatsapp'),
      [s('2025-01-07'), 'Lokálka', '12 Světlá', 10],
      [s('2025-01-07'), null, '13 Hazy Bunny', null, 1], // stejné datum znovu = tatáž objednávka
      [s('2025-01-07'), 'Kvelb', 'Desítka', null, 4],
      [s('2025-01-07'), null, '12 Světlá', null, 1, null, null, null, null, 12],
      [s('2025-01-13'), 'Radek', '12 Světlá', null, 15],
      [s('2025-01-13'), null, 'Jantar', 8],
      [s('2025-01-14'), null, 'Desítka', 1], // jiný den bez odběratele = neuvedený
    ]);
    expect(v.radky.map((r) => [r.radek, r.den, r.odberatelText, r.pivo, r.objemL])).toEqual([
      [19, '2025-01-07', 'Lokálka', '12° Světlá', 50],
      [20, '2025-01-07', 'Lokálka', '13 Hazy Bunny', 30],
      [21, '2025-01-07', 'Kvelb', '10° Desítka', 30],
      [22, '2025-01-07', 'Kvelb', '12° Světlá', 30],
      [22, '2025-01-07', 'Kvelb', '12° Světlá', 1],
      [23, '2025-01-13', 'Radek', '12° Světlá', 30],
      [24, '2025-01-13', 'Radek', 'Jantar', 50],
      [25, '2025-01-14', null, '10° Desítka', 50],
    ]);
    expect(v.sporne).toEqual([]);
  });

  it('odběratel výš platí pro řádky bez data i bez odběratele; nový den bez odběratele = neuvedený', () => {
    const v = prectiTabulku(tabulka());
    expect(v.radky.map((r) => [r.radek, r.den, r.odberatelText, r.pivo, r.druhObalu, r.objemL, r.kusu])).toEqual([
      [19, '2025-03-24', 'Lokálka', '12° Světlá', 'keg', 50, 2],
      [19, '2025-03-24', 'Lokálka', '12° Světlá', 'keg', 30, 1],
      [20, '2025-03-24', 'Lokálka', 'Jantar', 'bottle', 1, 6],
      [21, '2025-03-24', 'Radek', '10° Desítka', 'keg', 30, -1],
      [22, '2025-03-24', 'Radek', 'Citron', 'keg', 30, 2],
      [23, '2025-03-24', 'radek citron', 'Citron', 'keg', 30, 1],
      [24, '2025-03-24', 'vojta HSD', 'Hazy Spring Day', 'bottle', 1, 5],
      [25, '2025-03-26', 'Restaurace', '12° Světlá', 'keg', 50, 1],
      [27, '2025-03-26', 'Restaurace', '12° Tmavá', 'bottle', 1.5, 4],
      [28, '2025-09-23', null, 'Summer Ale', 'keg', 30, 1],
      [29, '2025-09-30', 'Maneo', 'Jantar', 'keg', 30, 1],
    ]);
    expect(v.radky.filter((r) => r.limonada).map((r) => r.radek)).toEqual([22, 23]);
  });

  it('datum jako text, text ve sloupci data, buňka bez čísla — jen ukázat', () => {
    const v = prectiTabulku(tabulka());
    const sporne = v.sporne.map((x) => [x.radek, x.druh, x.text]);
    expect(sporne).toContainEqual([25, 'datum_text', '„26.3" — počítám 26. 3. 2025']);
    expect(sporne).toContainEqual([26, 'neplatne_cislo', '„/8" u 1 l']);
    expect(sporne).toContainEqual([27, 'text_v_datu', '„zelené" — platí 26. 3. 2025']);
    expect(sporne).toContainEqual([29, 'datum_text', '„31.9" — takový den v měsíci není, počítám 30. 9. 2025 (měsíc platí)']);
    // Pivo z poznámky má přednost před odběratelem; z odběratele se bere, jen když poznámka nic neřekne.
    expect(sporne).toContainEqual([22, 'pivo_odjinud', 'Citron — z poznámky „limo citron"']);
    expect(sporne).toContainEqual([23, 'pivo_odjinud', 'Citron — z odběratele „radek citron"']);
    expect(sporne).toContainEqual([24, 'pivo_odjinud', 'Hazy Spring Day — z odběratele „vojta HSD"']);
    // Řádek „/8" nemá jiné kusy → nic se nezapsalo.
    expect(v.radky.some((r) => r.radek === 26)).toBe(false);
  });

  it('rok k „den.měsíc" bez roku je ten nejbližší k datu výš (přes Nový rok)', () => {
    const v = prectiTabulku([
      ...hlavickaVydej('Fasování prodejna'),
      [s('2025-12-29'), null, 'Desítka', null, null, null, null, null, null, 1],
      ['2.1', null, 'Desítka', null, null, null, null, null, null, 1],
    ]);
    expect(v.zdroj).toBe('prodejna');
    expect(v.radky.map((r) => r.den)).toEqual(['2025-12-29', '2026-01-02']);
    // Text „2.1" bez data výš rok neurčí.
    const bez = prectiTabulku([...hlavickaVydej('Fasování prodejna'), ['2.1', null, 'Desítka', null, 1]]);
    expect(bez.radky).toEqual([]);
    expect(bez.sporne.map((x) => x.druh)).toEqual(['datum_text', 'bez_data']);
  });
});

describe('prectiTabulku — překlep v roce a dlouhé mezery', () => {
  it('datum o rok vedle se ukáže a počítá se, jak je napsané; mezera kvůli němu se nehlásí', () => {
    const v = prectiTabulku([
      ...hlavickaKeg(),
      [s('2024-12-02'), 'Desítka', 1],
      [s('2024-12-09'), 'Desítka', 1],
      [s('2024-12-16'), 'Desítka', 1],
      [null, 'Desítka', 1],
      [s('2025-12-31'), 'Desítka', 1],
      [null, 'Desítka', 1],
      [s('2025-01-06'), 'Desítka', 1],
    ]);
    expect(v.sporne.map((x) => [x.radek, x.druh, x.text])).toEqual([[20, 'rok', '31. 12. 2025 mezi daty kolem 9. 12. 2024']]);
    expect(v.radky.filter((r) => r.den === '2025-12-31').map((r) => r.radek)).toEqual([20, 21]);
  });

  it('chybějící měsíc: pod jedním datem víc řádků a nejbližší pozdější datum až za víc než 3 týdny', () => {
    const v = prectiTabulku([
      ...hlavickaKeg(),
      [s('2026-04-21'), 'Desítka', 1],
      [s('2026-04-28'), 'Desítka', 1],
      [null, 'Jantar', 1],
      [null, '12 Světlá', 1],
      [s('2026-06-01'), 'Desítka', 1],
      [null, 'Desítka', 1],
    ]);
    expect(v.sporne.map((x) => [x.radek, x.druh, x.text])).toEqual([[17, 'mezera', 'pod datem 28. 4. 2026 jsou 3 řádky, další datum až 1. 6. 2026']]);
  });

  it('datum napsané textem patří do sledu dat: řádky pod ním jsou jeho a je to „další datum"', () => {
    const v = prectiTabulku([
      ...hlavickaKeg(),
      [s('2026-04-21'), 'Desítka', 1],
      [s('2026-04-28'), 'Desítka', 1],
      [null, 'Jantar', 1],
      ['5.5', 'Desítka', 1], // týden po 28. 4. → u 28. 4. mezera není
      [null, 'Jantar', 1],
      ['10.6', 'Desítka', 1], // přes 3 týdny po 5. 5. → mezera u 5. 5., další datum je tohle
      [s('2026-06-16'), 'Desítka', 1],
    ]);
    expect(v.sporne.map((x) => [x.radek, x.druh, x.text])).toEqual([
      [19, 'datum_text', '„5.5" — počítám 5. 5. 2026'],
      [19, 'mezera', 'pod datem 5. 5. 2026 jsou 2 řádky, další datum až 10. 6. 2026'],
      [21, 'datum_text', '„10.6" — počítám 10. 6. 2026'],
    ]);
    expect(v.radky.map((r) => r.den)).toEqual(['2026-04-21', '2026-04-28', '2026-04-28', '2026-05-05', '2026-05-05', '2026-06-10', '2026-06-16']);
  });

  it('datum napsané textem není překlep v roce, ani když je daleko (rok má podle data výš)', () => {
    const v = prectiTabulku([
      ...hlavickaKeg(),
      [s('2025-01-06'), 'Desítka', 1],
      [s('2025-01-13'), 'Desítka', 1],
      [s('2025-01-20'), 'Desítka', 1],
      ['15.7', 'Desítka', 1], // půl roku po lednu — jen „datum jako text", ne „překlep v roce?"
    ]);
    expect(v.sporne.map((x) => [x.radek, x.druh])).toEqual([[19, 'datum_text']]);
    expect(v.radky[3].den).toBe('2025-07-15');
  });

  it('data na přeskáčku, jeden řádek pod datem nebo konec tabulky mezeru nehlásí', () => {
    const v = prectiTabulku([
      ...hlavickaKeg(),
      [s('2026-04-29'), 'Desítka', 1],
      [null, 'Jantar', 1],
      [s('2026-05-26'), 'Desítka', 1],
      [s('2026-05-04'), 'Desítka', 1], // dřív než řádek nad ním — nejbližší pozdější po 29. 4. je 4. 5.
      [s('2026-06-28'), 'Desítka', 1], // jediný řádek pod datem, pak už nic
      [s('2026-08-11'), 'Desítka', 1],
    ]);
    expect(v.sporne).toEqual([]);
    expect(v.poMezi).toBe(1);
  });
});

describe('prectiTabulku — Stáčení lahví', () => {
  it('výsledek jsou jen lahve; víc lahví než o 20 % proti sudům se ukáže', () => {
    const v = prectiTabulku([
      ...hlavickaLahve(),
      [s('2025-05-05'), '12 Světlá', 1, null, null, null, null, 10, 30, null, null, 0.5, 0.45],
      [null, 'Jantar', 1, null, null, null, null, null, 56, null, null], // 56 l z 50 l — v rezervě
      [null, 'Desítka', 1, null, null, null, null, null, 61], // 61 l z 50 l — víc než 20 %
      [null, null, null, null, null, null, null, null, 6, null, null, null, null, null, null, 'zbytek z akce'],
      [null, null, 1, null, null, null, null, null, 40, null, null, null, null, null, null, 'vosma'],
      [null, null, null, null, null, null, null, null, null, 20, null, null, null, null, null, 'kiwi'],
    ]);
    expect(v.zdroj).toBe('lahve');
    expect(v.radky.map((r) => [r.radek, r.pivo, r.druhObalu, r.objemL, r.kusu, r.limonada])).toEqual([
      [19, '12° Světlá', 'bottle', 1.5, 10, false],
      [19, '12° Světlá', 'bottle', 1, 30, false],
      [20, 'Jantar', 'bottle', 1, 56, false],
      [21, '10° Desítka', 'bottle', 1, 61, false],
      [22, NEUVEDENE_PIVO, 'bottle', 1, 6, false],
      [23, 'Osma', 'bottle', 1, 40, false],
      [24, 'Kiwi', 'bottle', 0.5, 20, true],
    ]);
    expect(v.sporne.map((x) => [x.radek, x.druh])).toEqual([
      [21, 'vic_lahvi'], [22, 'neuvedene_pivo'], [23, 'pivo_odjinud'], [24, 'pivo_odjinud'],
    ]);
    expect(v.sporne[0].text).toBe('61 l v lahvích, ze sudů jen 50 l');
  });

  it('po 30. 6. stejné řádky bez sporných míst — jdou jen do porovnání s appkou', () => {
    const v = prectiTabulku([
      ...hlavickaLahve(),
      [s('2026-07-06'), 'Desítka', 1, null, null, null, null, null, 61],
      [null, null, null, null, null, null, null, null, 6, null, null, null, null, null, null, 'zbytek z akce'],
      [null, null, 1, null, null, null, null, null, 40, null, null, null, null, null, null, 'vosma'],
    ]);
    expect(v.sporne).toEqual([]);
    expect(v.radky).toEqual([]);
    expect(v.poMeziRadky.map((r) => [r.radek, r.pivo, r.objemL, r.kusu])).toEqual([
      [19, '10° Desítka', 1, 61], [20, NEUVEDENE_PIVO, 1, 6], [21, 'Osma', 1, 40],
    ]);
  });
});

describe('souhrnTabulky', () => {
  it('litry bez limonád po měsících, piva podle litrů (limonády na konci), počty sporů', () => {
    const v = prectiTabulku([
      ...hlavickaVydej('Fasování prodejna'),
      [s('2025-01-27'), null, '12 Světlá', null, null, null, null, null, null, 10],
      [null, null, 'Desítka', null, null, null, null, null, null, 4],
      [s('2025-02-03'), null, '12 Světlá', null, null, null, null, null, 2],
      [null, null, null, null, null, null, null, null, null, null, 20, null, null, null, null, 'grep'],
    ]);
    const sh = souhrnTabulky(v);
    expect(sh).toEqual({
      radku: 4,
      litry: 17,
      limonadyLitry: 10,
      poMesicich: [{ mesic: '2025-01', litry: 14 }, { mesic: '2025-02', litry: 3 }],
      podlePiv: [
        { pivo: '12° Světlá', litry: 13, limonada: false },
        { pivo: '10° Desítka', litry: 4, limonada: false },
        { pivo: 'Grep', litry: 10, limonada: true },
      ],
      sporu: { pivo_odjinud: 1 },
    });
  });
});

describe('piva — schválené přiřazení', () => {
  it.each([
    ['12 Světlá', '12° Světlá'], ['12° Světlá', '12° Světlá'], ['Desítka', '10° Desítka'], ['10° Desítka', '10° Desítka'],
    ['12 Tmavá', '12° Tmavá'], ['11 Summer Ale', 'Summer Ale'], ['Summer Ale', 'Summer Ale'], ['11° sv.ležák', '11° Světlá'],
    ['11° Světlá', '11° Světlá'], ['Jantar', 'Jantar'], ['hazy spring day', 'Hazy Spring Day'], ['HSD', 'Hazy Spring Day'],
    ['8°', 'Osma'], ['8', 'Osma'], ['vosma', 'Osma'], ['vosna', 'Osma'], ['winter ale', 'winter'], ['witer', 'winter'],
    ['13 Hazy Bunny', '13 Hazy Bunny'], ['*ipl', 'IPL'], ['I.P.L', 'IPL'], ['IPL odročeno více kvůli chmelu', 'IPL'],
    ['Vanocni', 'Vánoční'], ['desítka????', '10° Desítka'],
  ])('„%s" → %s', (text, pivo) => {
    expect(prirazeniPiva(text)).toEqual({ pivo, limonada: false });
  });

  it.each([
    ['limo citrón ', 'Citron'], ['limi.citron', 'Citron'], ['citro', 'Citron'], ['citrón z akce', 'Citron'],
    ['limo grep', 'Grep'], ['višeň ', 'Višeň'], ['viseni', 'Višeň'], ['kiwi', 'Kiwi'], ['Limo', 'Limonáda'],
  ])('limonáda „%s" → %s (zvlášť)', (text, pivo) => {
    expect(prirazeniPiva(text)).toEqual({ pivo, limonada: true });
  });

  it('neznámé texty nic nepřiřadí (Tutti, mix, chmelina, zelený, 0, prázdno)', () => {
    for (const t of ['Tutti', 'Oxlej mix', 'mix', 'chmelina', 'zeleny', 'Radek', '0', '', null, 18]) expect(prirazeniPiva(t)).toBeNull();
  });

  it('pivo v delším textu: delší úsek a zleva; jméno odběratele samo pivo není', () => {
    expect(najdiPivoVTextu('radek citron limo')).toEqual({ pivo: 'Citron', limonada: true });
    expect(najdiPivoVTextu('1x30 limo grep')).toEqual({ pivo: 'Grep', limonada: true });
    expect(najdiPivoVTextu('jitka od martina winter')).toEqual({ pivo: 'winter', limonada: false });
    expect(najdiPivoVTextu('lokálka+kiosek')).toBeNull();
    expect(najdiPivoVTextu('Petr moravcik prodejna')).toBeNull();
  });
});

describe('radkyProDb, davky, serialNaIso', () => {
  it('pivo z katalogu (i neaktivní, jméno bez ohledu na mezery a háčky) dostane id; vlastní jména ne', () => {
    const v = prectiTabulku([
      ...hlavickaVydej('Výdej objednávky Whatsapp'),
      [s('2025-02-03'), 'Seeberg', 'Grep', 1],
      [null, null, '13 Hazy Bunny', 1],
      [null, null, 'Summer Ale', 1],
    ]);
    const db = radkyProDb(v.radky, [
      { id: 'g', name: 'Grep ' }, { id: 's', name: 'Summer Ale' }, { id: 'x', name: null },
    ]);
    expect(db.map((r) => [r.pivo, r.beer_id, r.limonada, r.odberatel_text, r.druh_obalu, r.objem_l, r.kusu])).toEqual([
      ['Grep', 'g', true, 'Seeberg', 'keg', 50, 1],
      ['13 Hazy Bunny', null, false, 'Seeberg', 'keg', 50, 1],
      ['Summer Ale', 's', false, 'Seeberg', 'keg', 50, 1],
    ]);
    expect(db[0]).toMatchObject({ den: '2025-02-03', radek: 19, pivo_text: 'Grep' });
  });

  it('dávky po 1000; pořadové číslo dne → datum (1900 i 1904)', () => {
    expect(davky(Array.from({ length: 2500 }, (_, i) => i)).map((d) => d.length)).toEqual([1000, 1000, 500]);
    expect(davky([])).toEqual([]);
    expect(serialNaIso(s('2025-01-01'))).toBe('2025-01-01');
    expect(serialNaIso(s('2026-06-30') + 0.75)).toBe('2026-06-30'); // čas v buňce den nemění
    expect(serialNaIso(s('2025-01-01') - 1462, true)).toBe('2025-01-01');
    expect(serialNaIso(0)).toBeNull();
    expect(serialNaIso(Number.NaN)).toBeNull();
  });
});
