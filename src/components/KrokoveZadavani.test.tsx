import { useState } from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import { DnesUlozeno, KrokoveZadavani, type KrokDef } from './KrokoveZadavani';
import type { DnesPolozka } from '../lib/dnesUlozeno';
import { mnozstviLahve, mnozstviSudu, nastavLahve, nastavSud, type KonceptLahve } from '../lib/krokoveZadavani';
import type { Beer } from '../lib/supabase';

const beer = { id: 'sv12', name: '12° Světlá', degree: 12, beer_color: '#F59E0B' } as unknown as Beer;
const prazdny: KonceptLahve = {
  pkgId: '', qty: '', pkg2Id: '', qty2: '', pkg3Id: '', qty3: '', pkg4Id: '', qty4: '',
  kegPkgId: 'k50', kegQty: '', keg2PkgId: '', keg2Qty: '',
};

/** Dva kroky jako u Lahví: sudy (až dvě velikosti), pak lahve. */
function Lahve({ onZavrit, zacatek = prazdny, sleduj, dnes, onUpravit }: {
  onZavrit: (d: KonceptLahve) => void;
  zacatek?: KonceptLahve;
  sleduj?: (d: KonceptLahve) => void;
  dnes?: DnesPolozka[];
  onUpravit?: (p: DnesPolozka) => void;
}) {
  const [d, setD] = useState(zacatek);
  sleduj?.(d);
  const kroky: KrokDef[] = [
    {
      stitek: '1 · Z kolika sudů', otazka: 'Z kolika sudů?',
      obaly: [{ id: 'k50', label: '50 l' }, { id: 'k30', label: '30 l' }, { id: 'k20', label: '20 l' }],
      jednotka: (o) => `sudů ${o.label}`,
      mnozstvi: (id) => mnozstviSudu(d, id),
      nastav: (id, n) => setD((x) => nastavSud(x, id, n)),
      rychle: () => [1, 2, 3, 5, 19],
      vychozi: d.kegPkgId || 'k50',
      maxObalu: 2,
      dalsiText: '+ další sud',
      bezMnozstvi: { zprava: 'Sudy nejsou zadané — ze skladu se žádný sud neodečte.', pokracovat: 'Pokračovat bez sudů' },
    },
    {
      stitek: '2 · Kolik lahví', otazka: 'Kolik lahví?',
      obaly: [{ id: 'b1', label: '1 l' }, { id: 'b15', label: '1,5 l' }],
      jednotka: (o) => `lahví ${o.label}`,
      mnozstvi: (id) => mnozstviLahve(d, id),
      nastav: (id, n) => setD((x) => nastavLahve(x, id, n)),
      rychle: (id) => (id === 'b1' ? [79, 90, 93, 137, 699] : [24, 31, 56, 62, 67]),
      dalsiText: '+ další obal',
      povinny: 'Zadej počet lahví.',
    },
  ];
  return <KrokoveZadavani beer={beer} podtitul="Stáčení lahví" kroky={kroky} onZavrit={() => onZavrit(d)} dnes={dnes} onUpravit={onUpravit} />;
}

const pole = () => screen.getByRole('textbox') as HTMLInputElement;
const napis = (v: string) => fireEvent.change(pole(), { target: { value: v } });

describe('KrokoveZadavani', () => {
  it('po otevření je pole vybrané a první krok ptá na sudy, předvolená je padesátka', () => {
    render(<Lahve onZavrit={() => {}} />);
    expect(screen.getByText('Z kolika sudů?')).toBeTruthy();
    expect(document.activeElement).toBe(pole());
    expect(screen.getByRole('radio', { name: '50 l' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByRole('button').filter((b) => ['1', '2', '3', '5', '19'].includes(b.textContent ?? ''))).toHaveLength(5);
  });

  it('Enter potvrdí sudy a skočí na lahve; pole je zase vybrané', () => {
    render(<Lahve onZavrit={() => {}} />);
    napis('3');
    fireEvent.keyDown(pole(), { key: 'Enter' });
    expect(screen.getByText('Kolik lahví?')).toBeTruthy();
    expect(pole().value).toBe('');
    expect(document.activeElement).toBe(pole());
  });

  it('klepnutí na rychlé číslo zadá a v posledním kroku zavře s přeneseným číslem', () => {
    const zavreno = vi.fn();
    render(<Lahve onZavrit={zavreno} />);
    napis('3');
    fireEvent.click(screen.getByRole('button', { name: /Dál/ }));
    fireEvent.click(screen.getByRole('button', { name: '137' }));
    expect(zavreno).toHaveBeenCalledTimes(1);
    expect(zavreno.mock.calls[0][0]).toMatchObject({ kegPkgId: 'k50', kegQty: '3', pkgId: 'b1', qty: '137' });
  });

  it('číslo napsané před výběrem velikosti patří k vybrané velikosti', () => {
    const zavreno = vi.fn();
    render(<Lahve onZavrit={zavreno} />);
    napis('4');
    fireEvent.click(screen.getByRole('radio', { name: '30 l' }));
    expect(pole().value).toBe('4');
    fireEvent.click(screen.getByRole('button', { name: 'Zavřít a nechat rozepsané' }));
    expect(zavreno.mock.calls[0][0]).toMatchObject({ kegPkgId: 'k30', kegQty: '4' });
  });

  it('číslo se do zápisu přenáší hned při psaní, ne až při potvrzení', () => {
    let posledni = prazdny;
    render(<Lahve onZavrit={() => {}} sleduj={(d) => { posledni = d; }} />);
    napis('7');
    expect(posledni).toMatchObject({ kegPkgId: 'k50', kegQty: '7' });
  });

  it('napřed číslo, pak velikost: číslo se z původního políčka přesune', () => {
    let posledni = prazdny;
    render(<Lahve onZavrit={() => {}} sleduj={(d) => { posledni = d; }} />);
    napis('4');
    fireEvent.click(screen.getByRole('radio', { name: '30 l' }));
    expect(posledni).toMatchObject({ kegPkgId: 'k30', kegQty: '4', keg2PkgId: '', keg2Qty: '' });
    // druhé klepnutí už je záměrné — číslo zůstává u 30 l
    fireEvent.click(screen.getByRole('radio', { name: '20 l' }));
    expect(posledni).toMatchObject({ kegPkgId: 'k30', kegQty: '4' });
  });

  it('kdo velikost klepl sám, tomu se číslo nepřesouvá', () => {
    let posledni = prazdny;
    render(<Lahve onZavrit={() => {}} sleduj={(d) => { posledni = d; }} />);
    fireEvent.click(screen.getByRole('radio', { name: '30 l' }));
    napis('4');
    fireEvent.click(screen.getByRole('radio', { name: '20 l' }));
    expect(posledni).toMatchObject({ kegPkgId: 'k30', kegQty: '4' });
    expect(pole().value).toBe('');
  });

  it('velikost s už zadaným počtem se číslem nepřepíše', () => {
    let posledni = prazdny;
    render(<Lahve onZavrit={() => {}} zacatek={{ ...prazdny, kegPkgId: 'k30', kegQty: '2' }} sleduj={(d) => { posledni = d; }} />);
    fireEvent.click(screen.getByRole('radio', { name: /50 l/ }));
    napis('3');
    expect(posledni).toMatchObject({ kegPkgId: 'k30', kegQty: '2', keg2PkgId: 'k50', keg2Qty: '3' });
  });

  it('+ další sud uloží číslo a nabídne další velikost; třetí velikost je zakázaná', () => {
    render(<Lahve onZavrit={() => {}} />);
    napis('1');
    fireEvent.click(screen.getByRole('button', { name: /\+ další sud/ }));
    expect(screen.getByRole('radio', { name: /30 l/ }).getAttribute('aria-checked')).toBe('true');
    napis('2');
    fireEvent.click(screen.getByRole('button', { name: /\+ další sud/ }));
    // obě velikosti mají počet, 20 l se nabídnout nesmí
    expect(screen.getByText('Další velikost už není k dispozici.')).toBeTruthy();
    expect((screen.getByRole('radio', { name: /20 l/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('bez sudů se napřed zeptá a jde dál až po odsouhlasení', () => {
    render(<Lahve onZavrit={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Dál/ }));
    expect(screen.getByText(/žádný sud neodečte/)).toBeTruthy();
    expect(screen.getByText('Z kolika sudů?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pokračovat bez sudů' }));
    expect(screen.getByText('Kolik lahví?')).toBeTruthy();
  });

  it('Hotovo bez lahví po zadaných sudech nezavře a řekne proč', () => {
    const zavreno = vi.fn();
    render(<Lahve onZavrit={zavreno} />);
    napis('2');
    fireEvent.click(screen.getByRole('button', { name: /Dál/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hotovo' }));
    expect(screen.getByText('Zadej počet lahví.')).toBeTruthy();
    expect(zavreno).not.toHaveBeenCalled();
  });

  it('prázdný panel se dá zavřít beze zápisu', () => {
    const zavreno = vi.fn();
    render(<Lahve onZavrit={zavreno} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zavřít a nechat rozepsané' }));
    expect(zavreno.mock.calls[0][0]).toEqual(prazdny);
  });

  it('rozepsaný zápis se při otevření načte do pole a jde ho přepsat', () => {
    const zavreno = vi.fn();
    render(<Lahve onZavrit={zavreno} zacatek={{ ...prazdny, kegQty: '3', pkgId: 'b1', qty: '100' }} />);
    expect(pole().value).toBe('3');
    napis('4');
    fireEvent.click(screen.getByRole('button', { name: /Dál/ }));
    expect(pole().value).toBe('100');
    napis('120');
    fireEvent.click(screen.getByRole('button', { name: 'Hotovo' }));
    expect(zavreno.mock.calls[0][0]).toMatchObject({ kegQty: '4', qty: '120' });
  });

  it('číslo smazané z pole zápis vyprázdní', () => {
    const zavreno = vi.fn();
    render(<Lahve onZavrit={zavreno} zacatek={{ ...prazdny, kegQty: '3', pkgId: 'b1', qty: '100' }} />);
    napis('');
    fireEvent.click(screen.getByRole('button', { name: 'Zavřít a nechat rozepsané' }));
    expect(zavreno.mock.calls[0][0]).toMatchObject({ kegQty: '', qty: '100' });
  });

  it('do pole jdou jen číslice', () => {
    render(<Lahve onZavrit={() => {}} />);
    napis('1a2-');
    expect(pole().value).toBe('12');
  });

  it('s vysunutou klávesnicí je okno vysoké jen jako viditelná část a „Dál“ sedí nad klávesnicí (30. 10. 2026)', () => {
    const vv = Object.assign(new EventTarget(), { height: 400, offsetTop: 0 });
    const puvodni = window.visualViewport;
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    try {
      render(<Lahve onZavrit={() => {}} />);
      const prekryv = screen.getByRole('dialog').parentElement as HTMLElement;
      expect(prekryv.style.height).toBe('400px');
      expect(prekryv.style.bottom).toBe('auto');
      expect(prekryv.contains(screen.getByRole('button', { name: /Dál/ }))).toBe(true);
    } finally {
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: puvodni });
    }
  });
});

describe('uložené položky se dají upravit (5. 11. 2026)', () => {
  const ulozene: DnesPolozka[] = [
    { id: 'a|sv12', cas: '9:40', beerId: 'sv12', text: '90× 1 l ze 3× sud 50 l' },
    { id: 'b|sv12', cas: '7:15', beerId: 'sv12', text: '20× 1,5 l · bez sudů' },
  ];

  it('„Už uloženo" v panelu je bez obsluhy jen ke čtení — žádná tužka', () => {
    render(<Lahve onZavrit={() => {}} dnes={ulozene} />);
    expect(screen.getByText('90× 1 l ze 3× sud 50 l')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Upravit uložené/ })).toBeNull();
  });

  it('tužka u uložené položky zavře panel (rozepsané číslo zůstane v zápisu) a předá položku k úpravě', () => {
    const zavreno = vi.fn();
    const uprav = vi.fn();
    render(<Lahve onZavrit={zavreno} dnes={ulozene} onUpravit={uprav} />);
    napis('4'); // rozepsané sudy — nesmí se ztratit
    fireEvent.click(screen.getByRole('button', { name: 'Upravit uložené: 20× 1,5 l · bez sudů' }));
    expect(uprav).toHaveBeenCalledTimes(1);
    expect(uprav).toHaveBeenCalledWith(ulozene[1]);
    expect(zavreno).toHaveBeenCalledTimes(1);
    expect(zavreno.mock.calls[0][0]).toMatchObject({ kegQty: '4' });
  });

  it('každá uložená položka má svou tužku, tužka je tlačítko mimo odesílání formuláře', () => {
    render(<Lahve onZavrit={() => {}} dnes={ulozene} onUpravit={() => {}} />);
    const tuzky = screen.getAllByRole('button', { name: /^Upravit uložené/ });
    expect(tuzky).toHaveLength(2);
    expect(tuzky.every((t) => t.getAttribute('type') === 'button')).toBe(true);
  });

  describe('DnesUlozeno (seznam pod zápisem)', () => {
    const piva = [beer];

    it('s obsluhou má každý řádek tužku s názvem piva; klepnutí předá položku', () => {
      const uprav = vi.fn();
      render(<DnesUlozeno nadpis="Dnes stočeno do lahví" polozky={ulozene} beers={piva} onUpravit={uprav} />);
      const tuzka = screen.getByRole('button', { name: 'Upravit uložené: 12° Světlá · 90× 1 l ze 3× sud 50 l' });
      expect(tuzka.getAttribute('type')).toBe('button');
      fireEvent.click(tuzka);
      expect(uprav).toHaveBeenCalledWith(ulozene[0]);
      expect(screen.getAllByRole('button', { name: /^Upravit uložené/ })).toHaveLength(2);
    });

    it('bez obsluhy (KEG, fasování) je seznam jen ke čtení, jako dřív', () => {
      render(<DnesUlozeno nadpis="Dnes stočeno" polozky={ulozene} beers={piva} />);
      expect(screen.getByText('Dnes stočeno')).toBeTruthy();
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('prázdný seznam se nevykreslí vůbec', () => {
      const { container } = render(<DnesUlozeno nadpis="Dnes stočeno" polozky={[]} beers={piva} onUpravit={() => {}} />);
      expect(container.firstChild).toBeNull();
    });
  });
});

describe('den zápisu přímo v okně (2. 12. 2026: „dej tam možnost rovnou změnit datum")', () => {
  const DNES = '2026-12-02';
  const jedenKrok = (mnozstvi: Record<string, number>, nastav: (id: string, n: number) => void): KrokDef => ({
    stitek: 'Kolik kusů', otazka: 'Kolik kusů?',
    obaly: [{ id: 'b05', label: '0,5 l' }, { id: 'k50', label: '50 l' }],
    jednotka: (o) => `ks ${o.label}`,
    mnozstvi: (id) => mnozstvi[id] ?? 0,
    nastav,
    rychle: () => [5, 12],
    dalsiText: '+ další obal',
  });

  /** Okno jako ve Fasování: den drží obrazovka a okno ho umí změnit. */
  function Fasovani({ zacatek = DNES, sleduj }: { zacatek?: string; sleduj?: (d: string) => void }) {
    const [den, setDen] = useState(zacatek);
    const [mnozstvi, setMnozstvi] = useState<Record<string, number>>({});
    return (
      <KrokoveZadavani
        beer={beer}
        podtitul="Fasování"
        kroky={[jedenKrok(mnozstvi, (id, n) => setMnozstvi((m) => ({ ...m, [id]: n })))]}
        onZavrit={() => {}}
        den={den === DNES ? 'dnes' : den}
        zmenaDne={{ den, dnes: DNES, zmen: (d) => { sleduj?.(d); setDen(d); } }}
      />
    );
  }

  it('bez `zmenaDne` se den jen ukazuje v liště (Lahve, KEG) a pole s datem v okně není', () => {
    render(<KrokoveZadavani beer={beer} podtitul="Stáčení KEG" kroky={[jedenKrok({}, () => {})]} onZavrit={() => {}} den="2026-11-30" />);
    expect(screen.getByText(/Stáčení KEG · pondělí 30\. 11\./)).toBeTruthy();
    expect(screen.queryByLabelText('Datum')).toBeNull();
    // Nadpis seznamu má den česky, ne 2026-11-30.
    expect(screen.getByText('Už uloženo 30. 11. u 12° Světlá')).toBeTruthy();
    expect(screen.queryByText(/2026-11-30/)).toBeNull();
  });

  it('se `zmenaDne` je pod lištou pole s datem a lišta den neopakuje', () => {
    render(<Fasovani />);
    const datum = screen.getByLabelText('Datum') as HTMLInputElement;
    expect(datum.type).toBe('date');
    expect(datum.value).toBe(DNES);
    expect(screen.getByText('Fasování')).toBeTruthy();
    expect(screen.queryByText(/středa 2\. 12\./)).toBeNull();
    // Po otevření je kurzor pořád v poli s počtem, ne v datu.
    expect(document.activeElement).toBe(pole());
  });

  it('změna dne: předá ho obrazovce, řekne „zpětně" a rozepsané číslo ani vybraný obal se neztratí', () => {
    const sleduj = vi.fn();
    render(<Fasovani sleduj={sleduj} />);
    fireEvent.click(screen.getByRole('radio', { name: '50 l' }));
    napis('3');
    fireEvent.change(screen.getByLabelText('Datum'), { target: { value: '2026-11-30' } });
    expect(sleduj).toHaveBeenCalledWith('2026-11-30');
    expect(screen.getByRole('status').textContent).toBe('Zapisuješ zpětně: pondělí 30. 11. (předevčírem).');
    expect(screen.getByText('Už uloženo 30. 11. u 12° Světlá')).toBeTruthy();
    expect(pole().value).toBe('3');
    // (Vybraný obal má u sebe odznak s počtem, proto se hledá podle začátku jména.)
    expect(screen.getByRole('radio', { name: /^50 l/ }).getAttribute('aria-checked')).toBe('true');
    // „Dnes" vrátí den zpátky.
    fireEvent.click(screen.getByRole('button', { name: 'Dnes' }));
    expect(sleduj).toHaveBeenLastCalledWith(DNES);
    expect(screen.getByText('Už uloženo dnes u 12° Světlá')).toBeTruthy();
    expect(pole().value).toBe('3');
  });

  it('okno je uvnitř formuláře: Enter v poli s datem ho neodešle, „Dnes" taky ne', () => {
    const odeslano = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={odeslano}><Fasovani zacatek="2026-11-30" /></form>);
    expect(fireEvent.keyDown(screen.getByLabelText('Datum'), { key: 'Enter' })).toBe(false);
    const dnesTlacitko = screen.getByRole('button', { name: 'Dnes' });
    expect(dnesTlacitko.getAttribute('type')).toBe('button');
    fireEvent.click(dnesTlacitko);
    expect(odeslano).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Okno na malé výšce — majitel 8. 12. 2026: „Když chci dát fasování na sklad, obchod, tak mi ta horní lišta
// s názvem piva překrývá velikost obalu." S klávesnicí zbyde oknu ~200 px; prohlížeč pak odroluje obsah k číselnému
// poli a řada velikostí odjede pod barevnou lištu s pivem. Okno se na malé výšce zhustí a řadu velikostí po
// zaměření pole a po každé změně výšky (klávesnice) odroluje do výhledu. jsdom nemá rozložení, proto se výška okna
// a rozměry prvků podstrkují (čísla jsou změřená v prohlížeči, viz lib/krokoveZadavani.test.ts).
describe('okno na malé výšce (8. 12. 2026)', () => {
  const FasovaniKrok = (mnozstvi: Record<string, number>, nastav: (id: string, n: number) => void): KrokDef => ({
    stitek: 'Kolik kusů', otazka: 'Kolik kusů?',
    obaly: [
      { id: 'l05', label: '0,5 l', skupina: 'Lahve' }, { id: 'l033', label: '0,33 l', skupina: 'Lahve' },
      { id: 'k50', label: '50 l', skupina: 'Sudy' }, { id: 'k30', label: '30 l', skupina: 'Sudy' },
    ],
    jednotka: (o) => `ks ${o.label}`,
    mnozstvi: (id) => mnozstvi[id] ?? 0,
    nastav,
    rychle: () => [5, 12],
    dalsiText: '+ další obal',
  });
  function Okno() {
    const [m, setM] = useState<Record<string, number>>({});
    return <KrokoveZadavani beer={beer} podtitul="Fasování" kroky={[FasovaniKrok(m, (id, n) => setM((x) => ({ ...x, [id]: n })))]} onZavrit={() => {}} />;
  }

  /** Výška okna, kterou „naměří" ResizeObserver; vrací funkci, kterou ji za běhu změníš (klávesnice vyjede / zmizí). */
  function podstrcVysku(vyska: number) {
    let aktualni = vyska;
    const sledovace: (() => void)[] = [];
    const puvodni = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => aktualni });
    class FalesnyRO {
      constructor(private cb: () => void) { sledovace.push(() => this.cb()); }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FalesnyRO);
    return {
      zmen: (v: number) => { aktualni = v; act(() => { sledovace.forEach((s) => s()); }); },
      uklid: () => {
        vi.unstubAllGlobals();
        if (puvodni) Object.defineProperty(HTMLElement.prototype, 'clientHeight', puvodni);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
      },
    };
  }

  let uklid: (() => void) | null = null;
  afterEach(() => { uklid?.(); uklid = null; vi.restoreAllMocks(); });

  const dialog = () => screen.getByRole('dialog');
  const skupiny = () => screen.getAllByTestId('skupina-obalu');

  it('velké okno: vzhled jako dřív — štítek skupiny je řádek nad obaly, pole je vysoké 80 px, bez značky zhuštění', () => {
    const v = podstrcVysku(640); uklid = v.uklid;
    render(<Okno />);
    expect(dialog().getAttribute('data-kompaktni')).toBeNull();
    expect(skupiny().every((s) => s.className.split(' ').includes('contents'))).toBe(true);
    const stitek = screen.getByText('Lahve');
    expect(stitek.className).toContain('basis-full');
    expect(stitek.className).not.toContain('w-12');
    expect(pole().className).toContain('h-20');
    expect(pole().className).toContain('text-5xl');
    expect(screen.getByRole('button', { name: 'Ubrat jeden kus' }).className).toContain('min-h-[80px]');
  });

  it('okno nižší než 400 px se zhustí: štítek skupiny stojí v řádku s obaly, nižší pole, nižší lišty', () => {
    const v = podstrcVysku(340); uklid = v.uklid;
    render(<Okno />);
    expect(dialog().getAttribute('data-kompaktni')).toBe('ano');
    // každý úsek je vlastní řádek (basis-full) a štítek je jeho součástí, ne samostatný řádek
    expect(skupiny()).toHaveLength(2);
    for (const s of skupiny()) {
      expect(s.className).toContain('basis-full');
      expect(s.className).toContain('flex');
      expect(s.className).not.toContain('contents');
    }
    expect(within(skupiny()[0]).getByText('Lahve').className).toContain('w-12');
    expect(within(skupiny()[0]).getAllByRole('radio').map((r) => r.textContent)).toEqual(['0,5 l', '0,33 l']);
    expect(within(skupiny()[1]).getByText('Sudy').className).toContain('w-12');
    expect(within(skupiny()[1]).getAllByRole('radio').map((r) => r.textContent)).toEqual(['50 l', '30 l']);
    expect(pole().className).toContain('h-16');
    expect(pole().className).toContain('text-4xl');
    expect(screen.getByRole('button', { name: 'Ubrat jeden kus' }).className).toContain('min-h-[64px]');
    expect(screen.getByRole('button', { name: 'Přidat jeden kus' }).className).toContain('min-h-[64px]');
    // spodní tlačítka zůstávají aspoň 44 px (dotykový cíl)
    expect(screen.getByRole('button', { name: /Hotovo/ }).className).toContain('min-h-[44px]');
    expect(screen.getByRole('button', { name: /další obal/ }).className).toContain('min-h-[44px]');
  });

  it('hranice zhuštění: 399 px ano, 400 px ne', () => {
    const v = podstrcVysku(399); uklid = v.uklid;
    render(<Okno />);
    expect(dialog().getAttribute('data-kompaktni')).toBe('ano');
    v.zmen(400);
    expect(dialog().getAttribute('data-kompaktni')).toBeNull();
    v.zmen(399);
    expect(dialog().getAttribute('data-kompaktni')).toBe('ano');
  });

  it('klávesnice vyjede a zmizí: okno se zhustí a zase vrátí, rozepsané číslo ani vybraný obal se neztratí', () => {
    const v = podstrcVysku(640); uklid = v.uklid;
    render(<Okno />);
    fireEvent.click(screen.getByRole('radio', { name: '50 l' }));
    napis('7');
    v.zmen(330);
    expect(dialog().getAttribute('data-kompaktni')).toBe('ano');
    expect(pole().value).toBe('7');
    expect(screen.getByRole('radio', { name: /^50 l/ }).getAttribute('aria-checked')).toBe('true');
    v.zmen(640);
    expect(dialog().getAttribute('data-kompaktni')).toBeNull();
    expect(pole().value).toBe('7');
    expect(screen.getByRole('radio', { name: /^50 l/ }).getAttribute('aria-checked')).toBe('true');
  });

  it('význam pro čtečky se nemění: jedna skupina „Velikost obalu" se čtyřmi volbami v pořadí, v obou vzhledech', () => {
    const v = podstrcVysku(640); uklid = v.uklid;
    render(<Okno />);
    const jmena = () => within(screen.getByRole('radiogroup', { name: 'Velikost obalu' })).getAllByRole('radio').map((r) => r.textContent);
    expect(jmena()).toEqual(['0,5 l', '0,33 l', '50 l', '30 l']);
    v.zmen(330);
    expect(jmena()).toEqual(['0,5 l', '0,33 l', '50 l', '30 l']);
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
  });

  it('obaly bez skupiny (stáčení lahví, KEG) dostanou jeden úsek bez štítku, i zhuštěné', () => {
    const v = podstrcVysku(340); uklid = v.uklid;
    render(<KrokoveZadavani beer={beer} podtitul="Stáčení KEG" kroky={[{
      stitek: 'Kolik sudů', otazka: 'Kolik sudů?', obaly: [{ id: 'k50', label: '50 l' }, { id: 'k30', label: '30 l' }],
      jednotka: (o) => `sudů ${o.label}`, mnozstvi: () => 0, nastav: () => {}, rychle: () => [1, 2], dalsiText: '+ další sud',
    }]} onZavrit={() => {}} />);
    expect(skupiny()).toHaveLength(1);
    expect(within(skupiny()[0]).getAllByRole('radio')).toHaveLength(2);
    expect(within(skupiny()[0]).queryByText(/^(Lahve|Sudy)$/)).toBeNull();
  });

  describe('řada velikostí se po změně výšky odroluje do výhledu (lib: kamPosunoutObaly)', () => {
    type Rozmery = { oblast: [number, number]; obaly: [number, number]; pole: [number, number]; posun: number };
    /**
     * Podstrčí rozměry jako v prohlížeči: oblast stojí, řada a pole se s rolováním hýbou (zadané rozměry platí
     * pro posun, se kterým jsou zadané). Díky tomu se ukáže i to, že druhé zarovnání už nic nezmění.
     */
    function podstrcRozmery(pocatek: Rozmery) {
      let zaklad = pocatek;
      let posun = pocatek.posun;
      const posunuto = ([a, b]: [number, number]): [number, number] => { const d = posun - zaklad.posun; return [a - d, b - d]; };
      const obdelnik = ([nahore, dole]: [number, number]) => ({ top: nahore, bottom: dole, left: 0, right: 360, width: 360, height: dole - nahore, x: 0, y: nahore, toJSON: () => ({}) }) as DOMRect;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.getAttribute('role') === 'radiogroup') return obdelnik(posunuto(zaklad.obaly));
        if (this.tagName === 'INPUT' && this.getAttribute('inputmode') === 'numeric') return obdelnik(posunuto(zaklad.pole));
        if (this.classList.contains('overflow-y-auto')) return obdelnik(zaklad.oblast);
        return obdelnik([0, 0]);
      });
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 544 });
      Object.defineProperty(HTMLElement.prototype, 'scrollTop', { configurable: true, get: () => posun, set: (n: number) => { posun = n; } });
      return {
        posun: () => posun,
        /** Obsah se přeskládal (klávesnice): nové rozměry platí pro nový posun. */
        prekresli: (n: Rozmery) => { zaklad = n; posun = n.posun; },
        uklid: () => { delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight; delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollTop; },
      };
    }
    const nastav = (vyska: number, r: Rozmery) => {
      const v = podstrcVysku(vyska);
      const m = podstrcRozmery(r);
      uklid = () => { v.uklid(); m.uklid(); };
      return { v, m };
    };

    it('změřený případ z telefonu (okno 340 px, řada odjela pod lištu): po otevření se posune tak, aby bylo celé pole těsně nad dolním okrajem', () => {
      // oblast 64–263, řada na −28…112 (schovaná pod lištou), pole 124–204, odrolováno o 222 → cíl 169 (lib: 222 + (204 − 257))
      const { m } = nastav(340, { oblast: [64, 263], obaly: [-28, 112], pole: [124, 204], posun: 222 });
      render(<Okno />);
      expect(m.posun()).toBe(169);
    });

    it('zarovnání je opakovaně bezpečné: po dalších změnách výšky na stejném místě se nic neposune', () => {
      const { m, v } = nastav(340, { oblast: [64, 263], obaly: [-28, 112], pole: [124, 204], posun: 222 });
      render(<Okno />);
      expect(m.posun()).toBe(169);
      v.zmen(340);
      v.zmen(341);
      expect(m.posun()).toBe(169);
    });

    it('když je všechno vidět, rolování se nezmění (nesmí skákat)', () => {
      const { m, v } = nastav(640, { oblast: [64, 563], obaly: [194, 334], pole: [346, 426], posun: 0 });
      render(<Okno />);
      expect(m.posun()).toBe(0);
      v.zmen(641);
      expect(m.posun()).toBe(0);
    });

    it('klávesnice vyjede: řada, kterou prohlížeč odrolovat pod lištu, se po změně výšky vrátí těsně pod ni', () => {
      const { m, v } = nastav(640, { oblast: [64, 563], obaly: [194, 334], pole: [346, 426], posun: 0 });
      render(<Okno />);
      expect(m.posun()).toBe(0);
      // klávesnice: oblast se zmenší na 56–279 a prohlížeč odroloval o 114 → řada na −10…84 je pod lištou, pole 96–160
      m.prekresli({ oblast: [56, 279], obaly: [-10, 84], pole: [96, 160], posun: 114 });
      v.zmen(340);
      // řada má stát na 56 + 6 = 62 → obsah o 72 px zpět: 114 − 72 = 42; pole pak skončí na 232 ≤ 279
      expect(m.posun()).toBe(42);
    });

    it('po zaměření jiného obalu (klepnutí na velikost) se zarovná taky, ne jen při změně výšky', () => {
      const { m } = nastav(340, { oblast: [56, 279], obaly: [62, 156], pole: [164, 228], posun: 0 });
      render(<Okno />);
      expect(m.posun()).toBe(0);
      // obsah se mezitím odrolovat (třeba prstem) tak, že řada je pod lištou
      m.prekresli({ oblast: [56, 279], obaly: [-40, 54], pole: [62, 126], posun: 102 });
      fireEvent.click(screen.getByRole('radio', { name: '50 l' }));
      expect(m.posun()).toBe(102 - 102); // řada na −40 má stát na 62 → o 102 zpět = 0
    });
  });
});
