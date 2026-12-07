// ↩️ Vrácení na sklad u jednotlivých řádků výdeje (lib/vraceniRadku.ts) — čistá logika.
// Na čem u skladu záleží: znaménko každého řádku zvlášť, poznámka s předponou jen u vrácení,
// a ptát se před uložením jen u směsi. Obrazovku (ProdejnaScreen.vraceniRadku.test.tsx) to jen volá.
import { describe, it, expect } from 'vitest';
import {
  PREDPONA_VRACENI, hlaskaSmesi, jeKZapisu, jeSmes, nastavVsem, nazevUlozeni, otazkaSmeru, poznamkaZapisu, prepniRadek,
  rozdelSmery, smerUlozeni, souhrnPruhu, textUlozeni, vraci, vsechnyVraci, znamenko, type RadekVydeje,
} from './vraceniRadku';

const r = (beerId: string, pkgId: string, qty: string, vrat?: boolean): RadekVydeje => ({ beerId, pkgId, qty, ...(vrat === undefined ? {} : { vrat }) });

describe('znaménko a poznámka jednoho řádku', () => {
  it('výdej je kladné číslo, vrácení záporný protizápis', () => {
    expect(znamenko(12, false)).toBe(12);
    expect(znamenko(12, true)).toBe(-12);
  });

  it('vrací se jen s výslovným „true" — chybějící pole ze starého konceptu znamená fasování', () => {
    expect(vraci({ vrat: true })).toBe(true);
    expect(vraci({ vrat: false })).toBe(false);
    expect(vraci({})).toBe(false);
    expect(vraci({ vrat: undefined })).toBe(false);
  });

  it('poznámka: vrácení nese předponu, s poznámkou člověka za pomlčkou; výdej jen poznámku, nebo null', () => {
    expect(PREDPONA_VRACENI).toBe('Vráceno na sklad');
    expect(poznamkaZapisu('', true)).toBe('Vráceno na sklad');
    expect(poznamkaZapisu('z tabulky', true)).toBe('Vráceno na sklad — z tabulky');
    expect(poznamkaZapisu('', false)).toBeNull();
    expect(poznamkaZapisu('z tabulky', false)).toBe('z tabulky');
  });

  it('řádek k zapsání má pivo, obal i kladný počet', () => {
    expect(jeKZapisu(r('b', 'p', '5'))).toBe(true);
    expect(jeKZapisu(r('', 'p', '5'))).toBe(false);
    expect(jeKZapisu(r('b', '', '5'))).toBe(false);
    expect(jeKZapisu(r('b', 'p', '0'))).toBe(false);
    expect(jeKZapisu(r('b', 'p', ''))).toBe(false);
    expect(jeKZapisu(r('b', 'p', 'abc'))).toBe(false);
  });
});

describe('přepínání řádků', () => {
  const radky = [r('a', 'p', '1'), r('b', 'p', '2', true), r('c', 'p', '3', false)];

  it('přepne jen jeden řádek a původní pole nechá být', () => {
    const nove = prepniRadek(radky, 0);
    expect(nove.map(vraci)).toEqual([true, true, false]);
    expect(radky.map(vraci)).toEqual([false, true, false]);
    expect(prepniRadek(nove, 1).map(vraci)).toEqual([true, false, false]);
    expect(prepniRadek(radky, 2).map(vraci)).toEqual([false, true, true]);
  });

  it('neexistující pozice nic nemění', () => {
    expect(prepniRadek(radky, 7).map(vraci)).toEqual([false, true, false]);
    expect(prepniRadek(radky, -1).map(vraci)).toEqual([false, true, false]);
  });

  it('přepnutí nesahá na ostatní pole řádku', () => {
    const s = [{ ...r('a', 'p', '4'), who: 'Pavel', datum: '2026-10-12' }];
    expect(prepniRadek(s, 0)[0]).toEqual({ beerId: 'a', pkgId: 'p', qty: '4', who: 'Pavel', datum: '2026-10-12', vrat: true });
  });

  it('zkratka „vrať všechno" nastaví všem totéž, i prázdným řádkům (nové dostanou stejný směr)', () => {
    expect(nastavVsem(radky, true).map(vraci)).toEqual([true, true, true]);
    expect(nastavVsem(radky, false).map(vraci)).toEqual([false, false, false]);
    expect(nastavVsem([], true)).toEqual([]);
    expect(radky.map(vraci)).toEqual([false, true, false]);
  });
});

describe('vrací se všechny řádky?', () => {
  it('počítají se jen řádky, které se zapíšou (prázdné a bez piva ne)', () => {
    const radky = [r('a', 'p', '5', true), r('', '', '', false), r('b', 'p', '0', false), r('', 'p', '3', false)];
    expect(vsechnyVraci(radky, false)).toBe(true);
  });

  it('jediný fasovaný řádek stačí, aby „vše" neplatilo', () => {
    expect(vsechnyVraci([r('a', 'p', '5', true), r('b', 'p', '2', false)], true)).toBe(false);
    expect(vsechnyVraci([r('a', 'p', '5', true), r('b', 'p', '2')], true)).toBe(false);
  });

  it('bez jediného řádku k zapsání platí výchozí — zaškrtnuto napřed znamená „další řádky se vracejí"', () => {
    expect(vsechnyVraci([], true)).toBe(true);
    expect(vsechnyVraci([], false)).toBe(false);
    expect(vsechnyVraci([r('a', 'p', '', true)], true)).toBe(true);
    expect(vsechnyVraci([r('a', 'p', '', true)], false)).toBe(false);
  });
});

describe('směry uložení', () => {
  const smes = [r('a', 'p', '20'), r('b', 'p', '12', true), r('c', 'p', '5', false), r('', '', '', true)];

  it('rozdělí na fasování a vrácení; prázdné řádky vynechá', () => {
    const s = rozdelSmery(smes);
    expect(s.vydej.map((x) => x.beerId)).toEqual(['a', 'c']);
    expect(s.vraceni.map((x) => x.beerId)).toEqual(['b']);
  });

  it('směs je jen tehdy, když jsou oba směry', () => {
    expect(jeSmes(rozdelSmery(smes))).toBe(true);
    expect(jeSmes(rozdelSmery([r('a', 'p', '1'), r('b', 'p', '1')]))).toBe(false);
    expect(jeSmes(rozdelSmery([r('a', 'p', '1', true)]))).toBe(false);
    expect(jeSmes(rozdelSmery([]))).toBe(false);
  });

  it('směr uložení pro nápis tlačítka: samé fasování, samé vrácení, směs', () => {
    expect(smerUlozeni(rozdelSmery([r('a', 'p', '1')]))).toBe('vydej');
    expect(smerUlozeni(rozdelSmery([]))).toBe('vydej');
    expect(smerUlozeni(rozdelSmery([r('a', 'p', '1', true), r('b', 'p', '2', true)]))).toBe('vraceni');
    expect(smerUlozeni(rozdelSmery(smes))).toBe('smes');
  });

  it('nápis tlačítka říká, co se uloží; jméno úkonu je totéž bez šipky', () => {
    expect(textUlozeni('vydej')).toBe('Uložit fasování');
    expect(textUlozeni('vraceni')).toBe('↩ Vrátit na sklad');
    expect(textUlozeni('smes')).toBe('Uložit fasování i vrácení');
    expect(nazevUlozeni('vydej')).toBe('Uložit fasování');
    expect(nazevUlozeni('vraceni')).toBe('Vrátit na sklad');
    expect(nazevUlozeni('smes')).toBe('Uložit fasování i vrácení');
  });
});

describe('věty pro člověka', () => {
  it('pruh bez vrácení i se samými vrácenými zůstává „Zatím zapsáno" jako dosud', () => {
    expect(souhrnPruhu({ kusu: 20, litru: 10, vraceneKusu: 0, vraceneLitru: 0 })).toBe('Zatím zapsáno 20 ks · 10 L');
    expect(souhrnPruhu({ kusu: 12, litru: 12, vraceneKusu: 12, vraceneLitru: 12 })).toBe('Zatím zapsáno 12 ks · 12 L');
    expect(souhrnPruhu({ kusu: 0, litru: 0, vraceneKusu: 0, vraceneLitru: 0 })).toBeNull();
  });

  it('pruh se směsí řekne zvlášť, kolik se fasuje a kolik vrací (i s litry)', () => {
    expect(souhrnPruhu({ kusu: 32, litru: 22, vraceneKusu: 12, vraceneLitru: 12 })).toBe('Fasuje se 20 ks (10 L) · vrací se 12 ks (12 L)');
    // Plovoucí čárka: 0,1 + 0,2 − 0,2 se nesmí ukázat jako 0,09999.
    expect(souhrnPruhu({ kusu: 3, litru: 0.1 + 0.2 + 0.5, vraceneKusu: 1, vraceneLitru: 0.5 })).toBe('Fasuje se 2 ks (0,3 L) · vrací se 1 ks (0,5 L)');
  });

  it('otázka před uložením směsi vypíše obě skupiny zvlášť a řekne, co se stane se skladem', () => {
    const text = otazkaSmeru(['12° Světlá · 0,5 l × 20 ks', '10° Desítka · 30l × 2 ks'], ['12° Světlá · 1 l × 12 ks']);
    expect(text).toBe([
      'V jednom uložení se fasuje i vrací na sklad. Zkontroluj, že to sedí:',
      '',
      'FASUJE SE (ze skladu ubude):',
      '• 12° Světlá · 0,5 l × 20 ks',
      '• 10° Desítka · 30l × 2 ks',
      '',
      'VRACÍ SE NA SKLAD (na sklad přibude):',
      '• 12° Světlá · 1 l × 12 ks',
      '',
      'Uložit takhle?',
    ].join('\n'));
  });

  it('hláška po uložení směsi: správný tvar slova „řádek" a obě čísla', () => {
    expect(hlaskaSmesi(2, 20, 12)).toBe('Uloženo 2 řádky — fasováno 20 ks, vráceno 12 ks');
    expect(hlaskaSmesi(4, 7, 1)).toBe('Uloženo 4 řádky — fasováno 7 ks, vráceno 1 ks');
    expect(hlaskaSmesi(5, 30, 2)).toBe('Uloženo 5 řádků — fasováno 30 ks, vráceno 2 ks');
    expect(hlaskaSmesi(11, 30, 2)).toBe('Uloženo 11 řádků — fasováno 30 ks, vráceno 2 ks');
  });
});
