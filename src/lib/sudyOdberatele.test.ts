import { describe, expect, it } from 'vitest';
import {
  ZNACKA_SUDY_ODBERATELE,
  bezZnackySuduOdberatele,
  jeDoSuduOdberatele,
  jeZnackaOdberatele,
  odberatelZeZnacky,
  oznacDoSuduOdberatele,
  popisSuduOdberatele,
  rozdelKusyPodleSudu,
  znackaSuduOdberatele,
} from './sudyOdberatele';

describe('značka „do sudů odběratele“ v poznámce řádku stáčení', () => {
  it('pozná přesnou značku — samotnou, se jménem i za jinou poznámkou', () => {
    expect(jeDoSuduOdberatele('do sudů odběratele')).toBe(true);
    expect(jeDoSuduOdberatele('do sudů odběratele (Duck and Dog)')).toBe(true);
    expect(jeDoSuduOdberatele('Řez: Tank 4 50 % + Tank 7 50 %; do sudů odběratele (Duck and Dog)')).toBe(true);
    expect(jeDoSuduOdberatele('Proplach cest: NaOH 2% (20 minut) | Vystříkat klapky | do sudů odběratele')).toBe(true);
    expect(jeDoSuduOdberatele('ranní várka · do sudů odběratele (Duck and Dog)')).toBe(true);
    // Poznámka na víc řádků: značka na vlastním řádku.
    expect(jeDoSuduOdberatele('ranní várka\ndo sudů odběratele (Duck and Dog)')).toBe(true);
  });

  it('snese velká písmena, mezery navíc a zápis bez háčků', () => {
    expect(jeDoSuduOdberatele('  Do sudů odběratele  ')).toBe(true);
    expect(jeDoSuduOdberatele('DO SUDŮ ODBĚRATELE (Duck and Dog)')).toBe(true);
    expect(jeDoSuduOdberatele('do sudu odberatele')).toBe(true);
    expect(jeDoSuduOdberatele('poznámka;do   sudů   odběratele( Duck and Dog )')).toBe(true);
  });

  it('prázdná nebo obyčejná poznámka značkou není', () => {
    expect(jeDoSuduOdberatele(null)).toBe(false);
    expect(jeDoSuduOdberatele(undefined)).toBe(false);
    expect(jeDoSuduOdberatele('')).toBe(false);
    expect(jeDoSuduOdberatele('Proplach cest: NaOH 2% (20 minut) | Vystříkat klapky Persterilem 0,2%')).toBe(false);
    expect(jeDoSuduOdberatele('Řez: Tank 7 50 % + sudy ze skladu 50 % (60 l) · pivo řezu: 11° Světlá, sudy: 10° Desítka')).toBe(false);
    expect(jeDoSuduOdberatele('Doplněno z inventury týdne 2026-11-16 — 30l z Tank 4 (přebytek 2 ks)')).toBe(false);
    expect(jeDoSuduOdberatele('[mimo-sklad]')).toBe(false);
  });

  it('volný text nevykládá — značka musí být samostatná část poznámky', () => {
    // Nehádat: věta, která značku jen obsahuje, řádek neoznačí.
    expect(jeDoSuduOdberatele('nalil jsem to do sudů odběratele a dva do našich')).toBe(false);
    expect(jeDoSuduOdberatele('ne do sudů odběratele')).toBe(false);
    expect(jeDoSuduOdberatele('do jejich sudů')).toBe(false);
    expect(jeDoSuduOdberatele('do sudů odběratele (Duck and Dog) zítra')).toBe(false);
    expect(jeDoSuduOdberatele('sudy odběratele')).toBe(false);
  });

  it('vrátí jméno odběratele ze značky', () => {
    expect(odberatelZeZnacky('do sudů odběratele (Duck and Dog)')).toBe('Duck and Dog');
    expect(odberatelZeZnacky('Řez: A 50 % + B 50 %; do sudů odběratele ( Hospoda U Lípy )')).toBe('Hospoda U Lípy');
    expect(odberatelZeZnacky('do sudů odběratele')).toBeNull();
    expect(odberatelZeZnacky('do sudů odběratele ()')).toBeNull();
    expect(odberatelZeZnacky('obyčejná poznámka (Duck and Dog)')).toBeNull();
    expect(odberatelZeZnacky(null)).toBeNull();
  });

  it('složí značku se jménem i bez něj', () => {
    expect(znackaSuduOdberatele('Duck and Dog')).toBe('do sudů odběratele (Duck and Dog)');
    expect(znackaSuduOdberatele()).toBe(ZNACKA_SUDY_ODBERATELE);
    expect(znackaSuduOdberatele('   ')).toBe(ZNACKA_SUDY_ODBERATELE);
  });

  it('jméno, které by značku rozbilo, očistí — značka se pak pořád pozná a jméno se přečte zpátky', () => {
    const znacka = znackaSuduOdberatele('Hospoda (terasa); zadní | vchod · sklad\nPraha');
    expect(znacka).toBe('do sudů odběratele (Hospoda terasa zadní vchod sklad Praha)');
    expect(jeDoSuduOdberatele(znacka)).toBe(true);
    expect(odberatelZeZnacky(znacka)).toBe('Hospoda terasa zadní vchod sklad Praha');
    // Dlouhé jméno se zkrátí na 60 znaků.
    const dlouhe = znackaSuduOdberatele('A'.repeat(100));
    expect(odberatelZeZnacky(dlouhe)).toHaveLength(60);
    expect(jeDoSuduOdberatele(dlouhe)).toBe(true);
  });
});

describe('čí značka to je', () => {
  it('pozná svého odběratele bez ohledu na velikost písmen, háčky a mezery', () => {
    expect(jeZnackaOdberatele('do sudů odběratele (Duck and Dog)', 'Duck and Dog')).toBe(true);
    expect(jeZnackaOdberatele('x; do sudů odběratele (Duck and Dog)', '  duck  AND dog ')).toBe(true);
    expect(jeZnackaOdberatele('do sudů odběratele (Hospoda U Lipy)', 'Hospoda U Lípy')).toBe(true);
  });

  it('jiný odběratel je jiný; jméno, které značka při zápisu očistila, se pozná zpátky', () => {
    expect(jeZnackaOdberatele('do sudů odběratele (Hospoda U Lípy)', 'Duck and Dog')).toBe(false);
    const jmeno = 'Hospoda (terasa); zadní vchod';
    expect(jeZnackaOdberatele(znackaSuduOdberatele(jmeno), jmeno)).toBe(true);
    // „&“ a „and“ je totéž jméno.
    expect(jeZnackaOdberatele('do sudů odběratele (Duck & Dog)', 'Duck and Dog')).toBe(true);
  });

  it('značka beze jména a řádek bez značky nic neříkají (null)', () => {
    expect(jeZnackaOdberatele('do sudů odběratele', 'Duck and Dog')).toBeNull();
    expect(jeZnackaOdberatele('várka 2', 'Duck and Dog')).toBeNull();
    expect(jeZnackaOdberatele(null, 'Duck and Dog')).toBeNull();
  });
});

describe('označení a odznačení řádku', () => {
  it('značku připíše na KONEC — začátek poznámky čtou jiná pravidla', () => {
    expect(oznacDoSuduOdberatele(null, 'Duck and Dog')).toBe('do sudů odběratele (Duck and Dog)');
    expect(oznacDoSuduOdberatele('', 'Duck and Dog')).toBe('do sudů odběratele (Duck and Dog)');
    expect(oznacDoSuduOdberatele('  ', null)).toBe('do sudů odběratele');
    const rez = oznacDoSuduOdberatele('Řez: Tank 4 50 % + Tank 7 50 %', 'Duck and Dog');
    expect(rez).toBe('Řez: Tank 4 50 % + Tank 7 50 %; do sudů odběratele (Duck and Dog)');
    expect(/^\s*Řez:/.test(rez)).toBe(true);
    const inventura = oznacDoSuduOdberatele('Doplněno z inventury týdne 2026-11-16 — 30l z Tank 4 (přebytek 2 ks)', 'Duck and Dog');
    expect(inventura.startsWith('Doplněno z inventury týdne 2026-11-16 — ')).toBe(true);
    expect(jeDoSuduOdberatele(inventura)).toBe(true);
  });

  it('podruhé nic nepřidá a jméno u existující značky nechá', () => {
    const jednou = oznacDoSuduOdberatele('várka 2', 'Duck and Dog');
    expect(oznacDoSuduOdberatele(jednou, 'Duck and Dog')).toBe(jednou);
    expect(oznacDoSuduOdberatele(jednou, 'Někdo jiný')).toBe(jednou);
    expect(oznacDoSuduOdberatele('do sudů odběratele', 'Duck and Dog')).toBe('do sudů odběratele');
  });

  it('odznačení vrátí poznámku přesně, jaká byla před označením', () => {
    for (const puvodni of [
      'Řez: Tank 4 50 % + Tank 7 50 %',
      'Řez: Tank 4 50 % + Tank 7 50 % · ranní várka',
      'Proplach cest: NaOH 2% (20 minut) | Vystříkat klapky Persterilem 0,2%',
      'várka 2; pozor na ventil',
      'Doplněno z inventury týdne 2026-11-16 — 30l z Tank 4 (přebytek 2 ks)',
    ]) {
      expect(bezZnackySuduOdberatele(oznacDoSuduOdberatele(puvodni, 'Duck and Dog'))).toBe(puvodni);
    }
    expect(bezZnackySuduOdberatele(oznacDoSuduOdberatele(null, 'Duck and Dog'))).toBeNull();
    expect(bezZnackySuduOdberatele('do sudů odběratele')).toBeNull();
  });

  it('odebere značku, i když ji někdo přepsal doprostřed nebo na začátek poznámky', () => {
    expect(bezZnackySuduOdberatele('do sudů odběratele (Duck and Dog); várka 2')).toBe('várka 2');
    expect(bezZnackySuduOdberatele('várka 2; do sudů odběratele · pozor na ventil')).toBe('várka 2; pozor na ventil');
    expect(bezZnackySuduOdberatele('a | do sudů odběratele | do sudů odběratele (X) | b')).toBe('a | b');
  });

  it('poznámku bez značky nechá být (jen ořízne mezery)', () => {
    expect(bezZnackySuduOdberatele('  várka 2; pozor  ')).toBe('várka 2; pozor');
    expect(bezZnackySuduOdberatele('nalil jsem to do sudů odběratele a dva do našich')).toBe('nalil jsem to do sudů odběratele a dva do našich');
    expect(bezZnackySuduOdberatele('')).toBeNull();
    expect(bezZnackySuduOdberatele(null)).toBeNull();
  });

  it('popisek do štítku', () => {
    expect(popisSuduOdberatele('x; do sudů odběratele (Duck and Dog)')).toBe('sudy odběratele (Duck and Dog)');
    expect(popisSuduOdberatele('do sudů odběratele')).toBe('sudy odběratele');
  });
});

describe('kusy rozdělené na sudy pivovaru a sudy odběratele', () => {
  it('označené řádky jdou stranou, ostatní mezi naše', () => {
    expect(rozdelKusyPodleSudu([
      { quantity: 16, note: null },
      { quantity: 15, note: 'do sudů odběratele (Duck and Dog)' },
      { quantity: '3', note: 'Řez: A 50 % + B 50 %; do sudů odběratele' },
      { quantity: 18, note: 'Proplach cest: NaOH 2%' },
    ])).toEqual({ nase: 34, odberatele: 18 });
  });

  it('záporné opravy z inventury se sčítají tak, jak jsou; prázdné množství je nula', () => {
    expect(rozdelKusyPodleSudu([
      { quantity: 10, note: null },
      { quantity: -2, note: 'Odečteno z inventury 2026-09 — manko' },
      { quantity: null, note: null },
      { quantity: 'x', note: 'do sudů odběratele' },
    ])).toEqual({ nase: 8, odberatele: 0 });
    expect(rozdelKusyPodleSudu([])).toEqual({ nase: 0, odberatele: 0 });
  });
});
