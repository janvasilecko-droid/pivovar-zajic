import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
