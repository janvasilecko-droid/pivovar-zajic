// Výběr víc odběratelů klepnutím (majitel 14. 12. 2026: „ať si mohu naklikat víc odběratelů" a po zkoušce na telefonu
// „ať to můžu líp naklikávat, ten scroller se blbě na telefonu posouvá" a podruhé „ať se dostanu ke všem odběratelům…
// vymysli to nějak líp na telefon"). Vymyšlená jména.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import VyberOdberatelu, { POCET_HNED } from './VyberOdberatelu';
import type { OdberatelVeVyberu } from '../lib/statistikaOdberatele';

const SEZNAM: OdberatelVeVyberu[] = [
  { nazev: 'Alfa', litry: 5000, objednavek: 10 },
  { nazev: 'Lokálka Říčany', litry: 4000, objednavek: 9 },
  { nazev: 'Beta', litry: 3000, objednavek: 8 },
  { nazev: 'Gama', litry: 2000, objednavek: 7 },
  { nazev: 'Delta', litry: 1000, objednavek: 6 },
  { nazev: 'Epsilon', litry: 500, objednavek: 5 },
  { nazev: 'Dávno nebral', litry: 0, objednavek: 0 },
];
/** Hodně odběratelů (jako skutečných šedesát): O01 největší … */
const MNOHO: OdberatelVeVyberu[] = Array.from({ length: 30 }, (_, i) => ({ nazev: `O${String(i + 1).padStart(2, '0')}`, litry: (31 - i) * 100, objednavek: 1 }));

/** Řízená komponenta potřebuje někoho, kdo drží výběr — jako ji drží obrazovka. */
function Drzak({ seznam = SEZNAM, start = [], zmena, sloucena }: { seznam?: OdberatelVeVyberu[]; start?: string[]; zmena?: (v: string[]) => void; sloucena?: Map<string, string[]> }) {
  const [vybrani, setVybrani] = useState<string[]>(start);
  return <VyberOdberatelu seznam={seznam} vybrani={vybrani} onZmena={(v) => { setVybrani(v); zmena?.(v); }} sloucena={sloucena} />;
}
const chip = (nazev: string) => within(screen.getByTestId('podil-chipy')).getByRole('button', { name: nazev });
const nazvyChipu = () => [...screen.getByTestId('podil-chipy').querySelectorAll('button')].map((b) => b.textContent);
/** Chipy v řádku „Vybraní mimo zobrazený seznam" (jen když nějací jsou). */
const mimoSeznam = () => [...(screen.queryByTestId('podil-vybrani')?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());
/** Je `a` v dokumentu dřív než `b`? */
const drivJez = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
/**
 * Okno s vlastním posuvníkem: výška omezená třídou i přímo ve stylu a přetékání (revize 14. 12. 2026: samotné jména tříd
 * nechytí `style={{ maxHeight, overflowY }}`). Stejný výběr je v PodilOdberatelu.test.tsx pro předky celého výběru.
 */
const OKNO_S_POSUVNIKEM = '.overflow-y-auto, .overflow-auto, .overflow-y-scroll, .overflow-scroll, [class*="max-h-"], [style*="overflow"], [style*="max-height"]';

describe('VyberOdberatelu', () => {
  it('každý odběratel je chip v pořadí podle odběru; nic není vybrané a nic dalšího se neukazuje', () => {
    render(<Drzak />);
    expect(nazvyChipu()).toEqual(['Alfa', 'Lokálka Říčany', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Dávno nebral']);
    expect(chip('Alfa').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 0 z 7');
    expect(screen.queryByTestId('podil-vybrani')).toBeNull();
    expect(screen.queryByTestId('podil-nikdo')).toBeNull();
  });

  it('klepnutí přidá, další odebere; pořadí chipů se nemění', () => {
    const zmena = vi.fn();
    render(<Drzak zmena={zmena} />);
    fireEvent.click(chip('Beta'));
    fireEvent.click(chip('Alfa'));
    expect(zmena).toHaveBeenLastCalledWith(['Beta', 'Alfa']);
    expect(chip('Beta').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 2 z 7');
    expect(nazvyChipu()[0]).toBe('Alfa');
    fireEvent.click(chip('Beta'));
    expect(zmena).toHaveBeenLastCalledWith(['Alfa']);
    expect(chip('Beta').getAttribute('aria-pressed')).toBe('false');
  });

  it('vybraný odběratel, který je v seznamu vidět, se nikde nepřidává — jen se zvýrazní na svém místě (nic se nad seznamem nehýbe)', () => {
    render(<Drzak />);
    const nadSeznamem = () => screen.getByTestId('podil-vyber').innerHTML.split('data-testid="podil-chipy"')[0];
    const pred = nadSeznamem();
    fireEvent.click(chip('Gama'));
    fireEvent.click(chip('Alfa'));
    fireEvent.click(chip('Delta'));
    expect(screen.queryByTestId('podil-vybrani')).toBeNull();
    // celé, co je nad seznamem, se změnilo jen v textu „Vybráno N z M" a ve stavu „Zrušit výběr" (už není vypnuté) — žádný nový prvek, žádný nový řádek
    const po = nadSeznamem();
    expect(po.replace('Vybráno 3 z 7', 'Vybráno 0 z 7')).toBe(pred.replace(' disabled=""', ''));
    // a každý chip zůstal na svém místě v pořadí
    expect(nazvyChipu()).toEqual(['Alfa', 'Lokálka Říčany', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Dávno nebral']);
  });

  it('vybraný chip je stejně velký jako nevybraný (rámeček mají oba) — jinak se po klepnutí přeskládá zbytek řádku a rychlé další klepnutí trefí souseda', () => {
    render(<Drzak start={['Alfa']} />);
    const vybrany = chip('Alfa');
    const nevybrany = chip('Beta');
    expect(vybrany.getAttribute('aria-pressed')).toBe('true');
    expect(nevybrany.getAttribute('aria-pressed')).toBe('false');
    // nevybraný má rámeček z `btn-ghost`, vybraný (`btn-amber` rámeček nemá) ho má výslovně — průhledný
    expect(nevybrany.className.split(' ')).toContain('btn-ghost');
    expect(vybrany.className.split(' ')).toEqual(expect.arrayContaining(['btn-amber', 'border', 'border-transparent']));
    // stejné odsazení a velikost písma u obou
    for (const trida of ['!px-3', '!py-1', 'text-xs', '!rounded-full']) {
      expect(vybrany.className.split(' ')).toContain(trida);
      expect(nevybrany.className.split(' ')).toContain(trida);
    }
  });

  it('pořadí v dokumentu: hledání → nástroje → počet a přepínač → seznam → vybraní mimo seznam (ti jsou až dole)', () => {
    render(<Drzak seznam={MNOHO} start={['O30']} />);
    const hledat = screen.getByTestId('podil-hledat');
    const nejvetsi = screen.getByTestId('podil-nejvetsi');
    const pocet = screen.getByTestId('podil-pocet');
    const prepinac = screen.getByTestId('podil-vsichni');
    const chipy = screen.getByTestId('podil-chipy');
    const mimo = screen.getByTestId('podil-vybrani');
    expect(drivJez(hledat, nejvetsi)).toBe(true);
    expect(drivJez(nejvetsi, pocet)).toBe(true);
    expect(drivJez(pocet, prepinac)).toBe(true);
    expect(drivJez(prepinac, chipy)).toBe(true);
    expect(drivJez(chipy, mimo)).toBe(true);
  });

  it('hledání bez háčků zúží chipy; vybraný, kterého hledání neukazuje, je dole v řádku „mimo zobrazený seznam"', () => {
    render(<Drzak start={['Gama']} />);
    expect(mimoSeznam()).toEqual([]); // Gama je v seznamu vidět — nikde nic navíc
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'ricany' } });
    expect(nazvyChipu()).toEqual(['Lokálka Říčany']);
    expect(mimoSeznam()).toEqual(['Odebrat Gama']);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'xyz' } });
    expect(screen.getByText('Nikoho takového nenacházím.')).toBeTruthy();
    expect(mimoSeznam()).toEqual(['Odebrat Gama']);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: '' } });
    expect(mimoSeznam()).toEqual([]);
  });

  it('vybraný, který v seznamu vůbec není (zmizel z katalogu), jde dole odebrat, ať nezůstane viset ve výběru', () => {
    const zmena = vi.fn();
    render(<Drzak start={['Zrušený odběratel', 'Alfa']} zmena={zmena} />);
    expect(mimoSeznam()).toEqual(['Odebrat Zrušený odběratel']);
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 2 z 7');
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat Zrušený odběratel' }));
    expect(zmena).toHaveBeenLastCalledWith(['Alfa']);
    expect(mimoSeznam()).toEqual([]);
  });

  it('„Největších 5" vybere pět největších (kdo za 12 měsíců nic nebral, mezi ně nepatří)', () => {
    const zmena = vi.fn();
    render(<Drzak zmena={zmena} />);
    fireEvent.click(screen.getByTestId('podil-nejvetsi'));
    expect(zmena).toHaveBeenLastCalledWith(['Alfa', 'Lokálka Říčany', 'Beta', 'Gama', 'Delta']);
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 5 z 7');
  });

  it('„Největších 5" nevybere ty, kdo za 12 měsíců nic nebrali, ani když by na pět nezbylo', () => {
    const zmena = vi.fn();
    const malo: OdberatelVeVyberu[] = [
      { nazev: 'Prvni', litry: 100, objednavek: 1 }, { nazev: 'Druhy', litry: 50, objednavek: 1 },
      { nazev: 'Treti', litry: 0, objednavek: 0 }, { nazev: 'Ctvrty', litry: 0, objednavek: 0 },
    ];
    render(<VyberOdberatelu seznam={malo} vybrani={[]} onZmena={zmena} />);
    fireEvent.click(screen.getByTestId('podil-nejvetsi'));
    expect(zmena).toHaveBeenLastCalledWith(['Prvni', 'Druhy']);
  });

  it('„Zrušit výběr" je vypnuté, dokud nic není vybrané; pak výběr vyprázdní', () => {
    render(<Drzak start={['Alfa', 'Beta']} />);
    const zrusit = screen.getByTestId('podil-zrusit') as HTMLButtonElement;
    expect(zrusit.disabled).toBe(false);
    fireEvent.click(zrusit);
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 0 z 7');
    expect((screen.getByTestId('podil-zrusit') as HTMLButtonElement).disabled).toBe(true);
    expect(chip('Alfa').getAttribute('aria-pressed')).toBe('false');
  });

  it('popisek chipu řekne odběr za 12 měsíců a jména sloučená pod odběratele (skupina závozu)', () => {
    render(<Drzak sloucena={new Map([['Alfa', ['Beta2', 'Gama2']]])} />);
    expect(chip('Alfa').getAttribute('title')).toContain('50 hl za 12 měsíců');
    expect(chip('Alfa').getAttribute('title')).toContain('včetně: Beta2, Gama2');
    expect(chip('Dávno nebral').getAttribute('title')).toBe('za 12 měsíců nic');
  });
});

describe('VyberOdberatelu — dlouhý seznam bez vnitřního posuvníku (telefon)', () => {
  it(`hned je vidět ${POCET_HNED} největších, ostatní za „Ukázat všechny" — seznam se rozbalí do stránky`, () => {
    render(<Drzak seznam={MNOHO} />);
    expect(nazvyChipu().length).toBe(POCET_HNED);
    expect(nazvyChipu()[0]).toBe('O01');
    const rozbalit = screen.getByTestId('podil-vsichni');
    expect(rozbalit.textContent).toBe('Ukázat všechny (30)');
    expect(rozbalit.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(rozbalit);
    expect(nazvyChipu().length).toBe(30);
    expect(screen.getByTestId('podil-vsichni').textContent).toBe('Ukázat méně');
    expect(screen.getByTestId('podil-vsichni').getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(nazvyChipu().length).toBe(POCET_HNED);
  });

  it('po rozbalení je dostupný KAŽDÝ odběratel (i ten úplně poslední) a jde vybrat a zase odebrat', () => {
    const zmena = vi.fn();
    render(<Drzak seznam={MNOHO} zmena={zmena} />);
    expect(nazvyChipu()).not.toContain('O30');
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(nazvyChipu()).toContain('O30');
    fireEvent.click(chip('O30'));
    expect(zmena).toHaveBeenLastCalledWith(['O30']);
    expect(chip('O30').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('podil-vybrani')).toBeNull(); // je vidět v seznamu, takže dole nic navíc
    fireEvent.click(chip('O30'));
    expect(zmena).toHaveBeenLastCalledWith([]);
  });

  it('při hledání se ukážou všichni nalezení a tlačítko rozbalení zmizí', () => {
    render(<Drzak seznam={MNOHO} />);
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'o2' } });
    // „o2" najde O20–O29 — všechno mimo prvních dvanáct, které jsou vidět hned
    expect(nazvyChipu()).toEqual(['O20', 'O21', 'O22', 'O23', 'O24', 'O25', 'O26', 'O27', 'O28', 'O29']);
    expect(screen.queryByTestId('podil-vsichni')).toBeNull();
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: '' } });
    expect(nazvyChipu().length).toBe(POCET_HNED);
    expect(screen.getByTestId('podil-vsichni')).toBeTruthy();
  });

  it('řádek s počtem drží výšku i při hledání, kdy přepínač zmizí — seznam pod ním se při psaní nehýbe; u krátkého seznamu ji nemá', () => {
    const { unmount } = render(<Drzak seznam={MNOHO} />);
    const radek = () => screen.getByTestId('podil-pocet').parentElement as HTMLElement;
    expect(radek().className).toContain('min-h-[44px]');
    fireEvent.change(screen.getByTestId('podil-hledat'), { target: { value: 'o2' } });
    expect(screen.queryByTestId('podil-vsichni')).toBeNull();
    expect(radek().className).toContain('min-h-[44px]');
    unmount();
    render(<Drzak />);
    expect(screen.getByTestId('podil-pocet').parentElement!.className).not.toContain('min-h-');
  });

  it('vybraný, který je mimo prvních dvanáct, je při sbaleném seznamu dole mezi „mimo zobrazený seznam" a jde odebrat; po rozbalení je zase v seznamu', () => {
    const zmena = vi.fn();
    render(<Drzak seznam={MNOHO} start={['O30']} zmena={zmena} />);
    expect(nazvyChipu()).not.toContain('O30');
    expect(mimoSeznam()).toEqual(['Odebrat O30']);
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(chip('O30').getAttribute('aria-pressed')).toBe('true');
    expect(mimoSeznam()).toEqual([]);
    fireEvent.click(screen.getByTestId('podil-vsichni')); // zase sbalit → O30 se vrací dolů
    expect(mimoSeznam()).toEqual(['Odebrat O30']);
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat O30' }));
    expect(zmena).toHaveBeenLastCalledWith([]);
  });

  it('rozbalení nemění výběr a krátký seznam tlačítko nemá', () => {
    const { unmount } = render(<Drzak seznam={MNOHO} start={['O01']} />);
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 1 z 30');
    expect(chip('O01').getAttribute('aria-pressed')).toBe('true');
    unmount();
    render(<Drzak />);
    expect(screen.queryByTestId('podil-vsichni')).toBeNull(); // krátký seznam (7) tlačítko nemá
  });

  it('nikde není okno s vlastním posuvníkem (max-height + overflow, třídou ani přímo ve stylu) — na telefonu se prst zasekává', () => {
    const { container } = render(<Drzak seznam={MNOHO} start={['O30']} />);
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(container.querySelector(OKNO_S_POSUVNIKEM)).toBeNull();
    fireEvent.click(screen.getByTestId('podil-vsichni'));
    expect(container.querySelector(OKNO_S_POSUVNIKEM)).toBeNull();
  });
});

describe('VyberOdberatelu — ovládání z klávesnice a čtečkou', () => {
  it('po odebrání vybraného dole přejde fokus na dalšího vybraného v řádku; po odebrání posledního na „Největších 5“', () => {
    render(<Drzak seznam={MNOHO} start={['O28', 'O29', 'O30']} />);
    expect(mimoSeznam()).toEqual(['Odebrat O28', 'Odebrat O29', 'Odebrat O30']);
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat O28' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Odebrat O29' }));
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat O30' })); // poslední v řádku → fokus na předchozí
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Odebrat O29' }));
    fireEvent.click(screen.getByRole('button', { name: 'Odebrat O29' }));
    expect(screen.queryByTestId('podil-vybrani')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('podil-nejvetsi'));
  });

  it('po „Zrušit výběr“ (tlačítko se vypne) fokus nespadne na začátek stránky, ale přejde na „Největších 5“', () => {
    render(<Drzak start={['Alfa', 'Beta']} />);
    screen.getByTestId('podil-zrusit').focus();
    fireEvent.click(screen.getByTestId('podil-zrusit'));
    expect((screen.getByTestId('podil-zrusit') as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(screen.getByTestId('podil-nejvetsi'));
  });

  it('počet vybraných je stavová zpráva (čtečka ohlásí změnu) a klepnutí na chip v seznamu fokus nikam nepřenáší', () => {
    render(<Drzak />);
    expect(screen.getByRole('status').textContent).toBe('Vybráno 0 z 7');
    chip('Gama').focus();
    fireEvent.click(chip('Gama'));
    expect(screen.getByRole('status').textContent).toBe('Vybráno 1 z 7');
    expect(document.activeElement).toBe(chip('Gama'));
  });

  it('tlačítka s viditelným textem nemají aria-label navíc — „Odebrat“ je ve skrytém textu uvnitř tlačítka', () => {
    const { container } = render(<Drzak seznam={MNOHO} start={['O30']} />);
    expect(container.querySelectorAll('button[aria-label]').length).toBe(0);
    const tlacitko = screen.getByRole('button', { name: 'Odebrat O30' });
    expect(tlacitko.querySelector('.sr-only')?.textContent).toBe('Odebrat ');
  });
});
