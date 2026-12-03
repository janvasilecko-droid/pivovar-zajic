// Odběratelé ze starých tabulek → odběratelé v appce. Jména i katalog jsou VYMYŠLENÁ
// (jen stejné druhy zápisů jako v tabulkách: zkratky, překlepy, víc odběratelů na řádku).
import { describe, expect, it } from 'vitest';
import {
  navrhOdberatele, osa, prirazovacOdberatelu, skupinyJmen, vysledekOdberatele,
  type MistoKatalogu, type Navrh,
} from './archivOdberatele';

const K: MistoKatalogu[] = [
  { id: 'p-rad', name: 'Radek' },
  { id: 'p-mal', name: 'Malešice' },
  { id: 'p-mat', name: 'Maletejovice' },
  { id: 'p-man', name: 'Maneo' },
  { id: 'p-hos', name: 'Hospoda Na Kopci' },
  { id: 'p-dad', name: 'Duck and Dog' },
  { id: 'p-dal', name: 'Dadali' },
  { id: 'p-cbs', name: 'Craft beer spot' },
  { id: 'p-ziz', name: 'Zizkov' },
  { id: 'p-kio', name: 'Kiosek' },
  { id: 'p-luk1', name: 'Lukáš Červenka' },
  { id: 'p-luk2', name: 'lukas vezenska sluzba' },
  { id: 'p-sklad', name: 'Sklad' },
  { id: 'p-res', name: 'Restaurace' },
  { id: 'p-mira', name: 'mira' },
  { id: 'p-sedm', name: '7 stupnu Karlin' },
  { id: 'p-chm', name: 'CHmeloun' },
];
const ZKRATKY = [{ wrong_name: 'sklad', correct_name: 'Radek', place_id: 'p-rad' }];
const kdo = (n: Navrh) => (n.druh === 'jiste' || n.druh === 'navrh' ? `${n.druh}:${n.place.name}` : n.druh === 'vice' ? `vice:${n.kandidati.map((k) => k.place.name).join('|')}` : 'nic');

describe('osa (překlep s prohozenými písmeny za 1)', () => {
  it('prohození, vynechání, přidání a záměna jsou po jedné', () => {
    expect(osa('maeno', 'maneo')).toBe(1);
    expect(osa('mneo', 'maneo')).toBe(1);
    expect(osa('restauraace', 'restaurace')).toBe(1);
    expect(osa('eadek', 'radek')).toBe(1);
    expect(osa('nemec', 'nemci')).toBe(2);
    expect(osa('', 'abc')).toBe(3);
  });
});

describe('navrhOdberatele', () => {
  it('jistě jen stejné jméno (bez háčků a velkých písmen) nebo naučená zkratka — zkratka má přednost', () => {
    expect(kdo(navrhOdberatele('MALEŠICE', K))).toBe('jiste:Malešice');
    expect(kdo(navrhOdberatele('malesice', K))).toBe('jiste:Malešice');
    // „sklad" je ve zkratkách → Radek, i když v katalogu je starý odběratel „Sklad".
    expect(navrhOdberatele('Sklad', K, ZKRATKY)).toMatchObject({ druh: 'jiste', place: { id: 'p-rad' }, duvod: 'naucena_zkratka' });
    expect(navrhOdberatele('Sklad', K, [])).toMatchObject({ druh: 'jiste', place: { id: 'p-sklad' }, duvod: 'stejne_jmeno' });
    // Zkratka s neplatným id se najde podle jména.
    expect(kdo(navrhOdberatele('sklad', K, [{ wrong_name: 'Sklad', correct_name: 'Radek', place_id: 'smazane' }]))).toBe('jiste:Radek');
  });

  it('překlepy celého jména jsou návrh (k potvrzení), ne jistota', () => {
    expect(navrhOdberatele('eadek', K)).toMatchObject({ druh: 'navrh', place: { name: 'Radek' }, duvod: 'preklep' });
    expect(kdo(navrhOdberatele('maelsice', K))).toBe('navrh:Malešice');
    expect(kdo(navrhOdberatele('malesiec', K))).toBe('navrh:Malešice'); // „Maletejovice" má jen podobný začátek
    expect(kdo(navrhOdberatele('maeno', K))).toBe('navrh:Maneo');
    expect(kdo(navrhOdberatele('mneo', K))).toBe('navrh:Maneo');
    expect(kdo(navrhOdberatele('chemoun', K))).toBe('navrh:CHmeloun');
  });

  it('krátká slova bez překlepů: „mila" není „mira"', () => {
    expect(kdo(navrhOdberatele('mila', K))).toBe('nic');
    expect(kdo(navrhOdberatele('Míla Novák', K))).toBe('nic');
  });

  it('zkratka z prvních písmen (i s překlepem), slova slepená bez mezery', () => {
    expect(navrhOdberatele('DaD', K)).toMatchObject({ druh: 'navrh', place: { name: 'Duck and Dog' }, duvod: 'pismena' });
    expect(kdo(navrhOdberatele('DaaD', K))).toBe('navrh:Duck and Dog');
    expect(kdo(navrhOdberatele('CBS', K))).toBe('navrh:Craft beer spot');
    expect(kdo(navrhOdberatele('beerspot', K))).toBe('navrh:Craft beer spot');
    expect(kdo(navrhOdberatele('7stupnu', K))).toBe('navrh:7 stupnu Karlin');
  });

  it('slovo ze jména a začátek slova („radek winter", „hospoda u lipy", „rest")', () => {
    expect(kdo(navrhOdberatele('radek winter', K))).toBe('navrh:Radek');
    expect(navrhOdberatele('Duck nad Dog', K)).toMatchObject({ druh: 'navrh', place: { name: 'Duck and Dog' } });
    expect(navrhOdberatele('rest', K)).toMatchObject({ druh: 'navrh', place: { name: 'Restaurace' }, duvod: 'zacatek' });
    expect(navrhOdberatele('restoska', K)).toMatchObject({ druh: 'navrh', place: { name: 'Restaurace' }, duvod: 'kmen' });
  });

  it('víc odběratelů na řádku nebo dva stejně dobří kandidáti = bez návrhu, jen kandidáti', () => {
    expect(kdo(navrhOdberatele('Radek + žižkov', K))).toBe('vice:Radek|Zizkov');
    expect(kdo(navrhOdberatele('Kiosek a Radek', K))).toBe('vice:Kiosek|Radek');
    const lukas = navrhOdberatele('lukas', K);
    expect(lukas.druh).toBe('vice');
    expect(lukas.druh === 'vice' && lukas.kandidati.map((k) => k.place.id).sort()).toEqual(['p-luk1', 'p-luk2']);
  });

  it('bez shody nic; prázdné jméno nic', () => {
    expect(kdo(navrhOdberatele('Trilobit', K))).toBe('nic');
    expect(kdo(navrhOdberatele('', K))).toBe('nic');
    expect(kdo(navrhOdberatele(null, K))).toBe('nic');
  });

  it('vlastní jména (bývalí odběratelé) jde přidat do katalogu návrhů', () => {
    const s = [...K, { id: 'vlastni:Trilobit', name: 'Trilobit' }];
    expect(kdo(navrhOdberatele('Trilobiti', s))).toBe('navrh:Trilobit');
  });
});

describe('skupinyJmen', () => {
  it('sečte řádky podle jména bez háčků; ukázka je nejčastější zápis; limonády ne; seřazeno podle litrů', () => {
    const sk = skupinyJmen([
      { odberatel_text: 'Lokálka', litry: 100, den: '2025-02-01' },
      { odberatel_text: 'lokalka', litry: '50', den: '2025-01-05' },
      { odberatel_text: 'Lokálka', litry: 30, den: '2025-03-09' },
      { odberatel_text: 'Radek', litry: 500, den: '2025-04-01' },
      { odberatel_text: 'Radek', litry: 70, den: '2025-04-02', limonada: true },
      { odberatel_text: null, litry: 20, den: 'nesmysl' },
      { odberatel_text: '  ', litry: 5 },
    ]);
    expect(sk).toEqual([
      { jmenoNorm: 'radek', jmeno: 'Radek', radku: 1, litry: 500, od: '2025-04-01', do: '2025-04-01' },
      { jmenoNorm: 'lokalka', jmeno: 'Lokálka', radku: 3, litry: 180, od: '2025-01-05', do: '2025-03-09' },
      { jmenoNorm: '', jmeno: '', radku: 2, litry: 25, od: null, do: null },
    ]);
  });
});

describe('vysledekOdberatele a prirazovacOdberatelu', () => {
  const R = (o: Partial<{ jmeno_norm: string; place_id: string | null; vlastni_jmeno: string | null; neuvedeny: boolean }>) =>
    ({ jmeno_norm: 'x', place_id: null, vlastni_jmeno: null, neuvedeny: false, ...o });

  it('rozhodnutí správce má přednost: odběratel z katalogu, vlastní jméno, bez odběratele', () => {
    const jiste: Navrh = { druh: 'jiste', place: K[0], duvod: 'stejne_jmeno' };
    expect(vysledekOdberatele('radek', jiste, R({ place_id: 'p-ziz' }), K)).toEqual({ stav: 'prirazeno', nazev: 'Zizkov', placeId: 'p-ziz', jak: 'rozhodnuti' });
    expect(vysledekOdberatele('trilobit', { druh: 'nic' }, R({ vlastni_jmeno: ' Trilobit ' }), K)).toEqual({ stav: 'prirazeno', nazev: 'Trilobit', placeId: null, jak: 'rozhodnuti' });
    expect(vysledekOdberatele('winter ale', { druh: 'nic' }, R({ neuvedeny: true }), K)).toEqual({ stav: 'neuvedeny', jak: 'rozhodnuti' });
  });

  it('bez rozhodnutí: jistě = přiřazeno, prázdné jméno = neuvedený, jinak nepřiřazeno; smazaný odběratel = jako bez rozhodnutí', () => {
    const jiste: Navrh = { druh: 'jiste', place: K[0], duvod: 'stejne_jmeno' };
    expect(vysledekOdberatele('radek', jiste, undefined, K)).toEqual({ stav: 'prirazeno', nazev: 'Radek', placeId: 'p-rad', jak: 'jiste' });
    expect(vysledekOdberatele('', { druh: 'nic' }, undefined, K)).toEqual({ stav: 'neuvedeny', jak: 'bez_jmena' });
    expect(vysledekOdberatele('eadek', { druh: 'navrh', place: K[0], duvod: 'preklep' }, undefined, K)).toEqual({ stav: 'neprirazeno' });
    expect(vysledekOdberatele('radek', jiste, R({ place_id: 'smazany' }), K)).toEqual({ stav: 'prirazeno', nazev: 'Radek', placeId: 'p-rad', jak: 'jiste' });
  });

  it('přiřazovač podle jména z tabulky (bez háčků) — rozhodnutí, jistota, návrh se nepočítá', () => {
    const prirad = prirazovacOdberatelu(K, ZKRATKY, [
      { jmeno_norm: 'eadek', place_id: 'p-rad', vlastni_jmeno: null, neuvedeny: false },
      { jmeno_norm: 'trilobit', place_id: null, vlastni_jmeno: 'Trilobit', neuvedeny: false },
    ]);
    expect(prirad('Eadek')).toMatchObject({ stav: 'prirazeno', nazev: 'Radek', jak: 'rozhodnuti' });
    expect(prirad('Sklad')).toMatchObject({ stav: 'prirazeno', nazev: 'Radek', jak: 'jiste' });
    expect(prirad('TRILOBIT')).toMatchObject({ stav: 'prirazeno', nazev: 'Trilobit' });
    expect(prirad('maeno')).toEqual({ stav: 'neprirazeno' });
    expect(prirad(null)).toEqual({ stav: 'neuvedeny', jak: 'bez_jmena' });
    // Stejný výsledek i podruhé (z paměti).
    expect(prirad('maeno')).toEqual({ stav: 'neprirazeno' });
  });
});
