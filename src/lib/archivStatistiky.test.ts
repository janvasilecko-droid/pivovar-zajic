// Archiv starých tabulek → řádky Statistiky. Data jsou vymyšlená.
import { describe, expect, it } from 'vitest';
import { archivProStatistiky, pivaSArchivem, type RadekArchivuDb } from './archivStatistiky';
import { prirazovacOdberatelu } from './archivOdberatele';

const PIVA = [
  { id: 'b12', name: '12° Světlá' },
  { id: 'bsa', name: 'Summer Ale' }, // neaktivní
  { id: 'bgr', name: 'Grep ' },
  { id: 'bosma', name: 'Osma' },
];
const OBALY = [
  { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 },
  { id: 'k30', label: '30l', kind: 'keg', volume_l: '30' },
  { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 },
];
const r = (o: Partial<RadekArchivuDb>): RadekArchivuDb => ({
  zdroj: 'keg', den: '2025-05-05', pivo: '12° Světlá', beer_id: 'b12', limonada: false, odberatel_text: null,
  druh_obalu: 'keg', objem_l: 50, kusu: 2, ...o,
});

describe('archivProStatistiky', () => {
  it('KEG + Řezání do výstavu, lahve zvlášť; obaly a piva z katalogu', () => {
    const a = archivProStatistiky([
      r({}),
      r({ zdroj: 'rezani', pivo: 'Osma', beer_id: null, objem_l: '30', kusu: '3' }),
      r({ zdroj: 'lahve', druh_obalu: 'bottle', objem_l: 1, kusu: 40 }),
    ], { piva: PIVA, obaly: OBALY });
    expect(a.sudy).toEqual([
      { entry_date: '2025-05-05', beer_id: 'b12', package_id: 'k50', quantity: 2 },
      { entry_date: '2025-05-05', beer_id: 'bosma', package_id: 'k30', quantity: 3 },
    ]);
    expect(a.lahve).toEqual([{ entry_date: '2025-05-05', beer_id: 'b12', package_id: 'l1', quantity: 40 }]);
    expect([a.od, a.do]).toEqual(['2025-05-05', '2025-05-05']);
    expect([...a.pivaVArchivu].sort()).toEqual(['b12', 'bosma']);
    expect(a.pivaNavic).toEqual([]);
    expect(a.obalyNavic).toEqual([]);
  });

  it('limonády nikdy do výstavu ani lahví; v prodejně zvlášť; objednávky jen bez limonád', () => {
    const a = archivProStatistiky([
      r({ pivo: 'Grep', beer_id: 'bgr', limonada: true }),
      r({ zdroj: 'lahve', pivo: 'Kiwi', beer_id: null, limonada: true, druh_obalu: 'bottle', objem_l: 1 }),
      r({ zdroj: 'prodejna', druh_obalu: 'bottle', objem_l: 1, kusu: 10 }),
      r({ zdroj: 'prodejna', pivo: 'Grep', beer_id: null, limonada: true, druh_obalu: 'bottle', objem_l: 1, kusu: 4 }),
      r({ zdroj: 'objednavky', odberatel_text: 'Lokálka', kusu: -1 }),
      r({ zdroj: 'objednavky', odberatel_text: 'Radek', pivo: 'Grep', limonada: true }),
    ], { piva: PIVA, obaly: OBALY });
    expect(a.sudy).toEqual([]);
    expect(a.lahve).toEqual([]);
    expect(a.prodejna).toEqual([{ entry_date: '2025-05-05', beer_id: 'b12', package_id: 'l1', quantity: 10, beer_name: '12° Světlá' }]);
    // Limonáda bez id z katalogu dostane id podle jména („Grep " v katalogu s mezerou).
    expect(a.prodejnaLimonady).toEqual([{ entry_date: '2025-05-05', beer_id: 'bgr', package_id: 'l1', quantity: 4, beer_name: 'Grep' }]);
    // Bez přiřazovače (starší volání) je každé napsané jméno nepřiřazené.
    expect(a.objednavky).toEqual([{
      id: 'archiv:obj:4', place_name: 'Lokálka', delivery_date: '2025-05-05', order_date: '2025-05-05', status: 'archiv',
      prirazeni: 'neprirazeno', jmeno_tabulky: 'Lokálka',
    }]);
    expect(a.polozkyObjednavek).toEqual([{ order_id: 'archiv:obj:4', beer_id: 'b12', package_id: 'k50', quantity: -1 }]);
    // Limonády se nedostanou ani do seznamů piv (Výstav a Po pivech by měly prázdnou volbu).
    expect(a.pivaVArchivu.has('bgr')).toBe(false);
    expect(a.pivaNavic).toEqual([]);
    expect(a.pivaNavicProdejna).toEqual([]);
  });

  it('odběratel objednávky z tabulky: přiřazený má jméno z appky, „bez odběratele" žádné, nepřiřazený jméno z tabulky', () => {
    const katalog = [{ id: 'p-rad', name: 'Radek' }, { id: 'p-lok', name: 'Lokálka Říčany' }];
    const rozhodnuti = [
      { jmeno_norm: 'lokal', jmeno: 'Lokal', place_id: 'p-lok', vlastni_jmeno: null, neuvedeny: false },
      { jmeno_norm: 'akce', jmeno: 'Akce', place_id: null, vlastni_jmeno: null, neuvedeny: true },
      { jmeno_norm: 'stara hospoda', jmeno: 'Stará hospoda', place_id: null, vlastni_jmeno: 'Stará hospoda (zavřená)', neuvedeny: false },
    ];
    const o = (odberatel_text: string | null) => r({ zdroj: 'objednavky', odberatel_text });
    const a = archivProStatistiky(
      [o('RADEK '), o('Lokal'), o('akce'), o('Stará hospoda'), o('Trilobit'), o(null), o('  ')],
      { piva: PIVA, obaly: OBALY, odberatel: prirazovacOdberatelu(katalog, [], rozhodnuti) },
    );
    expect(a.objednavky.map((x) => [x.prirazeni, x.place_name, x.jmeno_tabulky])).toEqual([
      ['prirazeno', 'Radek', 'RADEK '], // stejné jméno jako v katalogu
      ['prirazeno', 'Lokálka Říčany', 'Lokal'], // rozhodnutí správce
      ['neuvedeny', null, 'akce'],
      ['prirazeno', 'Stará hospoda (zavřená)', 'Stará hospoda'], // vlastní jméno (v appce není)
      ['neprirazeno', 'Trilobit', 'Trilobit'],
      ['neuvedeny', null, null], // prázdná buňka
      ['neuvedeny', null, '  '],
    ]);
    // Položky drží id objednávky (žebříček je spáruje).
    expect(a.polozkyObjednavek.map((p) => p.order_id)).toEqual(a.objednavky.map((x) => x.id));
    // Bez přiřazovače: prázdná buňka je „bez odběratele", napsané jméno čeká na přiřazení.
    const bez = archivProStatistiky([o(null), o('  '), o('Trilobit')], { piva: PIVA, obaly: OBALY });
    expect(bez.objednavky.map((x) => [x.prirazeni, x.place_name])).toEqual([['neuvedeny', null], ['neuvedeny', null], ['neprirazeno', 'Trilobit']]);
  });

  it('pivo mimo katalog jen z prodejny je v seznamu prodejny, ne Výstavu', () => {
    const a = archivProStatistiky([
      r({ zdroj: 'prodejna', pivo: 'Vánoční', beer_id: null, druh_obalu: 'bottle', objem_l: 1, kusu: 5 }),
      r({ zdroj: 'prodejna', pivo: 'Summer Ale', beer_id: 'bsa', druh_obalu: 'bottle', objem_l: 1, kusu: 5 }),
    ], { piva: PIVA, obaly: OBALY });
    expect(a.pivaNavicProdejna).toEqual([{ id: 'archiv:Vánoční', name: 'Vánoční' }]);
    expect(a.pivaNavic).toEqual([]);
    expect(a.pivaVArchivu.size).toBe(0);
    expect(a.prodejna.map((z) => z.beer_id)).toEqual(['archiv:Vánoční', 'bsa']);
  });

  it('pivo a obal mimo katalog dostanou archivní id a jméno; nic po 30. 6. 2026 ani nulové kusy', () => {
    const a = archivProStatistiky([
      r({ pivo: 'IPL', beer_id: null }),
      r({ pivo: '13 Hazy Bunny', beer_id: '00000000-smazane-pivo' }),
      r({ pivo: 'IPL', beer_id: null, druh_obalu: 'keg', objem_l: 25 }),
      r({ den: '2026-07-01' }),
      r({ den: 'nesmysl' }),
      r({ kusu: 0 }),
      r({ objem_l: 0 }),
    ], { piva: PIVA, obaly: OBALY });
    expect(a.sudy.map((x) => [x.beer_id, x.package_id])).toEqual([
      ['archiv:IPL', 'k50'], ['archiv:13 Hazy Bunny', 'k50'], ['archiv:IPL', 'archiv:keg:25'],
    ]);
    expect(a.pivaNavic).toEqual([{ id: 'archiv:13 Hazy Bunny', name: '13 Hazy Bunny' }, { id: 'archiv:IPL', name: 'IPL' }]);
    expect(a.obalyNavic).toEqual([{ id: 'archiv:keg:25', label: '25l', kind: 'keg', volume_l: 25 }]);
    expect(a.do).toBe('2025-05-05');
  });
});

describe('pivaSArchivem', () => {
  it('aktivní napřed (barvy beze změny), pak neaktivní s daty v archivu, pak archivní mimo katalog', () => {
    const a = archivProStatistiky([
      r({ pivo: 'Summer Ale', beer_id: 'bsa' }),
      r({ pivo: 'IPL', beer_id: null }),
    ], { piva: PIVA, obaly: OBALY });
    const aktivni = [{ id: 'b12', name: '12° Světlá' }, { id: 'bosma', name: 'Osma' }];
    expect(pivaSArchivem(aktivni, PIVA, a).map((p) => p.id)).toEqual(['b12', 'bosma', 'bsa', 'archiv:IPL']);
    // Neaktivní pivo bez dat v archivu se nepřidá.
    expect(pivaSArchivem(aktivni, PIVA, a).some((p) => p.id === 'bgr')).toBe(false);
  });
});
