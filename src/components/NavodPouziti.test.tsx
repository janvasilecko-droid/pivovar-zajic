/**
 * 📖 Návod k použití — hlídač, aby nezastaral.
 *
 * Návod, který popisuje appku z loňska, je horší než žádný: člověk podle něj
 * hledá tlačítko, které tam není, a přestane mu věřit. Tenhle test proto
 * kontroluje, že každá obrazovka z menu je v návodu opravdu zmíněná — když
 * nějaká přibude, test spadne a připomene, že se má popsat.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NavodPouziti, NAVOD_ODDILY } from './NavodPouziti';
import { NAV, EXTRA_NAV } from './Layout';
import { APP_VERSION } from '../lib/version';

/** Celý text návodu jako jeden řetězec, bez diakritiky a malými písmeny. */
const bezDiakritiky = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const CELY_TEXT = bezDiakritiky(
  NAVOD_ODDILY.flatMap((o) => [o.nazev, o.kCemu, ...o.body.flatMap((b) => [b.co, b.jak, ...(b.klepni ?? []).flatMap((k) => [k.co, k.kde])])]).join(' · ')
);

describe('návod k použití', () => {
  // Obrazovky, které se v menu jmenují jinak, než jak se o nich mluví
  // v návodu (a byly by tedy falešně hlášené jako chybějící).
  const JINAK_POJMENOVANE: Record<string, string> = {
    navod: 'dlazdice info',
    dashboard: 'sklad',
    history: 'statistika',
    orders_zavoz: 'rozvoz',
    depozitar: 'odberatel',
    app_settings: 'nastaveni',
    zaloha: 'zalohu',
    signout: 'nastaveni',
    keg_timer: 'stoceni sudu',
    stopwatch: 'stopky',
    reminders: 'pripominky',
    vycepy: 'vycepy',
    places: 'odberatele',
    beers: 'piva',
    packages: 'obaly',
    pricelist: 'cenik',
    users: 'uzivatele',
    export_excel: 'excelu',
    writeoffs: 'odpis',
    akce: 'akce',
    timer: 'casovac',
    vehicles: 'vozovy park',
    inventory: 'inventura',
    cellar: 'sklep',
    kegging: 'keg',
    bottling: 'lahv',
    orders: 'objednavky',
    // Zkratky přímo na záložky Objednávek (viz EXTRA_NAV v Layout.tsx) —
    // stejná obrazovka jako `orders`, jen jiný vstupní bod, popis navíc
    // netřeba.
    orders_entry: 'objednavky',
    orders_detail: 'objednavky',
    fasovani: 'fasovani',
    prodejna: 'prodejna',
  };

  it('popisuje KAŽDOU obrazovku z menu', () => {
    const chybi: string[] = [];
    for (const polozka of [...NAV, ...EXTRA_NAV]) {
      const hledane = JINAK_POJMENOVANE[polozka.id] ?? bezDiakritiky(polozka.label);
      if (!CELY_TEXT.includes(bezDiakritiky(hledane))) {
        chybi.push(`${polozka.id} (${polozka.label})`);
      }
    }
    expect(chybi, 'tyhle obrazovky nejsou v návodu popsané').toEqual([]);
  });

  it('u každé funkce je napsané NEJEN co to je, ale i jak se to dělá', () => {
    // Návod, který jen vyjmenuje názvy obrazovek, nikomu nepomůže.
    const bezPostupu = NAVOD_ODDILY.flatMap((o) =>
      o.body.filter((b) => b.jak.trim().length < 30).map((b) => `${o.nazev} → ${b.co}`)
    );
    expect(bezPostupu).toEqual([]);
  });

  it('vykreslí rozcestník a oddíl se otevře až na klepnutí', () => {
    // Na telefonu se souvislý text přes patnáct obrazovek neroluje.
    render(<NavodPouziti />);
    expect(screen.getByText('Stáčení KEG')).toBeTruthy();
    expect(screen.queryByText('Odškrtávátko v PLÁNU stáčení nezapisuje')).toBeNull();

    fireEvent.click(screen.getByText('Stáčení KEG'));
    expect(screen.getByText('Odškrtávátko v PLÁNU stáčení nezapisuje')).toBeTruthy();
  });

  it('otevřený oddíl se dá zase zavřít', () => {
    render(<NavodPouziti />);
    // „Začínáme“ je otevřené od začátku a ve slovníku ikon má taky „Objednávky“ —
    // nejdřív ho zavřeme, ať je nadpis oddílu jediný.
    fireEvent.click(screen.getByText('Začínáme — první spuštění'));
    const nadpis = screen.getByText('Objednávky');
    fireEvent.click(nadpis);
    expect(screen.getByText('Duplicita')).toBeTruthy();
    fireEvent.click(nadpis);
    expect(screen.queryByText('Duplicita')).toBeNull();
  });

  describe('oddíl „O aplikaci"', () => {
    const oAplikaci = NAVOD_ODDILY.find((o) => o.klic === 'oaplikaci');

    it('v návodu je', () => {
      expect(oAplikaci, 'oddíl „O aplikaci" chybí').toBeTruthy();
    });

    it('ukazuje SKUTEČNOU verzi, ne napsanou napevno', () => {
      // Napevno napsaná verze je horší než žádná: vypadá jako údaj a lže.
      const verze = oAplikaci!.body.find((b) => b.co === 'Verze');
      expect(verze).toBeTruthy();
      expect(verze!.jak).toContain(APP_VERSION);
    });

    it('řekne, kam hlásit chybu, a kde jsou data', () => {
      // To jsou dvě otázky, na které se u appky ptá každý nový člověk.
      const text = oAplikaci!.body.map((b) => `${b.co} ${b.jak}`).join(' ');
      expect(text).toContain('správci');
      expect(text.toLowerCase()).toContain('databáz');
      expect(text.toLowerCase()).toContain('zálo');
    });
  });

  describe('oddíl „Začínáme"', () => {
    const zaciname = NAVOD_ODDILY.find((o) => o.klic === 'zaciname');

    it('je první a otevřený hned po otevření návodu', () => {
      expect(NAVOD_ODDILY[0].klic).toBe('zaciname');
      render(<NavodPouziti />);
      expect(screen.getByText('1. Otevři odkaz z e-mailu')).toBeTruthy();
      expect(screen.getByText('Co která ikona znamená')).toBeTruthy();
    });

    it('vede člověka od odkazu přes instalaci a přihlášení k odpočtům', () => {
      const text = bezDiakritiky(zaciname!.body.map((b) => `${b.co} ${b.jak} ${(b.klepni ?? []).map((k) => `${k.co} ${k.kde}`).join(' ')}`).join(' '));
      for (const slovo of ['odkaz', 'google play', 'pridat na plochu', 'zalozte si sve heslo', 'zapomnel', 'casovac', 'odecist ted', 'zelena tecka']) {
        expect(text, slovo).toContain(slovo);
      }
    });

    it('instalace a první přihlášení jsou po krocích s ikonou: co přesně klepnout a kde to najdu', () => {
      const kroky = zaciname!.body.filter((b) => b.klepni);
      expect(kroky.length).toBeGreaterThanOrEqual(4); // Android, iPhone, první přihlášení, plocha
      for (const b of kroky) {
        for (const k of b.klepni!) {
          expect(k.co.length, `${b.co} → ${k.co}`).toBeGreaterThan(5);
          expect(k.kde.length, `${b.co} → ${k.co}`).toBeGreaterThan(10);
        }
      }
      const android = zaciname!.body.find((b) => b.co.includes('Android'))!;
      expect(android.klepni!.map((k) => k.co).join(' ')).toMatch(/tři svislé tečky.*Nainstalovat aplikaci.*Nainstalovat/);
      const iphone = zaciname!.body.find((b) => b.co.includes('iPhone'))!;
      expect(iphone.klepni!.map((k) => k.co).join(' ')).toMatch(/Sdílet.*Přidat na plochu.*Přidat/);
    });

    it('v otevřeném oddílu se kroky kreslí jako číslovaný seznam s ikonami', () => {
      render(<NavodPouziti />);
      expect(screen.getAllByLabelText('Kam klepnout').length).toBeGreaterThanOrEqual(4);
    });

    it('slovník ikon pokrývá spodní lištu, lupu a Info', () => {
      const nazvy = zaciname!.ikony!.map((i) => i.nazev);
      for (const n of ['Domů', 'Lahve', 'Sklad', 'Objednávky', 'Fasování', 'KEG', 'Lupa', 'Info']) expect(nazvy).toContain(n);
      // Každá ikona má vysvětlení, ne jen jméno.
      expect(zaciname!.ikony!.filter((i) => i.vyznam.trim().length < 15)).toEqual([]);
    });
  });

  describe('oddíl „Auta“', () => {
    const auta = NAVOD_ODDILY.find((o) => o.klic === 'auta')!;

    it('popisuje vozový park a historii tras — záložky, které na obrazovce opravdu jsou', () => {
      const nazvy = auta.body.map((b) => b.co);
      expect(nazvy).toContain('Vozový park');
      expect(nazvy).toContain('Historie tras');
    });
  });

  describe('věci v úschově (složka archiv/) už v návodu nejsou', () => {
    // Obchod, Pivovarská bible s AI sládkem, Exkurze, Kniha jízd, sanitační deníky
    // a další nepoužívané funkce šly 15. 12. 2026 z appky do archiv/. Návod, který by
    // je dál popisoval, posílá lidi hledat dlaždice, které tam nejsou.
    it('žádný oddíl o odstraněné části appky', () => {
      const klice = NAVOD_ODDILY.map((o) => o.klic);
      for (const klic of ['obchod', 'bible', 'sanitace', 'exkurze', 'kniha_jizd']) {
        expect(klice, klic).not.toContain(klic);
      }
    });

    it('v textu nejsou odkazy na odstraněné obrazovky', () => {
      for (const vyraz of ['kniha jizd', 'knihy jizd', 'pivovarska bible', 'ai sladek', 'sanitacni denik', 'exkurz', 'zpetne vazby', 'zpetna vazba', 'check-list']) {
        expect(CELY_TEXT, vyraz).not.toContain(vyraz);
      }
    });
  });
});
