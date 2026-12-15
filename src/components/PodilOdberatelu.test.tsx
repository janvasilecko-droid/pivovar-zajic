// Statistika → Odběratelé → Podíl z celku (majitel 14. 12. 2026: „loni se stočilo 100 l do lahví, Radek z toho 10 l,
// i jednotlivý obaly i sudy" a „naklikat víc odběratelů"). Vymyšlená data; dnes je 14. 12. 2026.
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import PodilOdberatelu, { type CelekPodilu } from './PodilOdberatelu';
import type { OdberatelVeVyberu, ObjednavkaOdberatele, PolozkaOdberatele } from '../lib/statistikaOdberatele';
import type { Obal, VyrobniRadek } from '../lib/statistika';

const DNES = '2026-12-14';
const OBALY: Obal[] = [
  { id: 'k50', label: '50l', kind: 'keg', volume_l: 50 },
  { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 },
  { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 },
  { id: 'l05', label: '0.5l', kind: 'bottle', volume_l: 0.5 },
];
const PIVA = [{ id: 'b12', name: '12° Světlá' }, { id: 'b11', name: '11° Světlá' }];

const obj = (id: string, place_name: string | null, den: string): ObjednavkaOdberatele => ({ id, place_name, delivery_date: den, order_date: den, status: 'nova' });
const pol = (order_id: string, package_id: string, quantity: number, beer_id = 'b12'): PolozkaOdberatele => ({ order_id, package_id, quantity, beer_id });
const vyr = (entry_date: string, package_id: string, quantity: number, beer_id = 'b12'): VyrobniRadek => ({ entry_date, package_id, quantity, beer_id } as VyrobniRadek);

// Loni (2025): Alfa 3× 30l + 1× 50l + 20× 1l = 160 l, Beta 4× 30l + 40× 0,5l = 140 l, nepřiřazené jméno 1× 30l.
// Letos (2026): Alfa 3× 50l (150 l). Stočeno 2025: sudy 4 300 l (výstav), lahve 600 l (jeho část); 2026 sudy 29 970 l.
const ORDERS = [
  obj('o1', 'Alfa', '2025-03-01'), obj('o2', 'Alfa', '2025-12-31'), obj('o3', 'Beta', '2025-06-10'), obj('o7', 'Alfa', '2025-07-01'),
  obj('o8', 'Alfa', '2026-01-05'),
];
const ITEMS = [
  pol('o1', 'k30', 2), pol('o1', 'l1', 20, 'b11'), pol('o2', 'k50', 1), pol('o3', 'k30', 4), pol('o3', 'l05', 40, 'b11'),
  pol('o7', 'k30', 1), pol('o8', 'k50', 3),
];
const CELEK: CelekPodilu = {
  objednavky: [...ORDERS, obj('o6', 'Neznámé jméno', '2025-05-05')],
  polozky: [...ITEMS, pol('o6', 'k30', 1)],
  sudy: [vyr('2025-02-01', 'k30', 100), vyr('2025-05-01', 'k50', 20), vyr('2025-06-01', 'k30', 10, 'b11'), vyr('2026-01-01', 'k30', 999)],
  lahve: [vyr('2025-03-03', 'l1', 500, 'b11'), vyr('2025-04-04', 'l05', 200, 'b11')],
  neprirazenych: 2,
};
const SEZNAM: OdberatelVeVyberu[] = [
  { nazev: 'Alfa', litry: 15000, objednavek: 4 },
  { nazev: 'Beta', litry: 14000, objednavek: 1 },
  { nazev: 'Gama', litry: 0, objednavek: 0 },
];

const vykresli = (d: Partial<React.ComponentProps<typeof PodilOdberatelu>> = {}) => render(
  <PodilOdberatelu seznam={SEZNAM} orders={ORDERS} orderItems={ITEMS} celek={CELEK} obaly={OBALY} piva={PIVA} dnes={DNES} vychozi="Alfa" {...d} />,
);
const txt = (el: HTMLElement) => el.textContent!.replace(/[\u00a0\u202f]/g, ' ');
const radek = (klic: string) => txt(screen.getByTestId(`podil-radek-${klic}`));
const obdobi = (hodnota: string) => fireEvent.change(screen.getByTestId('podil-obdobi'), { target: { value: hodnota } });
const chip = (nazev: string) => within(screen.getByTestId('podil-chipy')).getByRole('button', { name: nazev });
/** Okno s vlastním posuvníkem (stejný výběr jako ve VyberOdberatelu.test.tsx): výška omezená třídou nebo stylem + přetékání. */
const OKNO_S_POSUVNIKEM = '.overflow-y-auto, .overflow-auto, .overflow-y-scroll, .overflow-scroll, [class*="max-h-"], [style*="overflow"], [style*="max-height"]';

beforeEach(() => { try { localStorage.clear(); } catch { /* bez úložiště */ } });

describe('PodilOdberatelu', () => {
  it('výběr odběratelů není v okně s vlastním posuvníkem ani v žádném jeho předku (na telefonu se prst zasekává)', () => {
    vykresli();
    // `closest` jde přes samotný prvek i všechny předky až ke kořeni: obalení výběru do max-h + overflow by test shodilo
    expect(screen.getByTestId('podil-chipy').closest(OKNO_S_POSUVNIKEM)).toBeNull();
    expect(screen.getByTestId('podil-pocet').closest(OKNO_S_POSUVNIKEM)).toBeNull();
  });

  it('graf po měsících v poznámce říká, že počítá z odběru všech odběratelů, jen když graf „Letos a loni“ výš počítá z výstavu', () => {
    vykresli();
    expect(txt(screen.getByTestId('graf-mesice'))).toContain('Základ je odběr všech odběratelů, ne výstav');
    fireEvent.click(screen.getByRole('button', { name: 'Odběratelů' }));
    expect(txt(screen.getByTestId('graf-mesice'))).not.toContain('Základ je odběr všech odběratelů');
  });

  it('začíná odběratelem z detailu a letošním rokem; období jsou roky s daty, 12 měsíců a celé období', () => {
    vykresli();
    expect(chip('Alfa').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Beta').getAttribute('aria-pressed')).toBe('false');
    const select = screen.getByTestId('podil-obdobi') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Letos (2026)', 'Loni (2025)', 'Posledních 12 měsíců', 'Celé období']);
    expect(select.value).toBe('rok:2026');
    // Letos: Alfa 150 l z výstavu 29 970 l = 0,5 % → „<1 %"
    expect(txt(screen.getByTestId('podil-souhrn'))).toContain('150 l');
    expect(txt(screen.getByTestId('podil-souhrn'))).toContain('<1 %');
  });

  it('příklad z přání: loni stočeno do lahví X l, odběratel z toho Y l; jednotlivé obaly i sudy, z výstavu', () => {
    vykresli();
    obdobi('rok:2025');
    // Celkem = odběr (sudy i lahve) ku výstavu (stočené sudy); lahve jsou jeho část
    expect(radek('celkem')).toContain('160 l');
    expect(radek('celkem')).toContain('4 300 l');
    expect(radek('celkem')).toContain('3,7 %');
    expect(radek('lahve')).toContain('20 l');
    expect(radek('lahve')).toContain('20 ks');
    expect(radek('lahve')).toContain('600 l');
    expect(radek('lahve')).toContain('700 ks');
    expect(radek('l1')).toContain('4 %');
    expect(radek('k50')).toContain('50 l');
    expect(radek('k50')).toContain('1 000 l');
    expect(radek('k50')).toContain('5 %');
    expect(radek('sudy')).toContain('4 ks');
    // Z výstavu: sudy jsou výstav, lahve jeho část (malý popisek pod názvem skupiny)
    expect(radek('sudy')).toContain('výstav');
    expect(radek('lahve')).toContain('část výstavu');
  });

  it('přepnutí na „Odběratelů": celek je odběr všech odběratelů, i nepřiřazená jména', () => {
    vykresli();
    obdobi('rok:2025');
    fireEvent.click(within(screen.getByTestId('podil-srovnani')).getByRole('button', { name: 'Odběratelů' }));
    expect(radek('celkem')).toContain('330 l'); // 160 + 140 + 30 nepřiřazené
    expect(radek('celkem')).toContain('48 %'); // 160 / 330
    expect(radek('k30')).toContain('8 ks'); // 3 + 4 + 1 nepřiřazené
    expect(txt(screen.getByTestId('podil-tabulka'))).toContain('Všichni');
    expect(txt(screen.getByTestId('podil-poznamky'))).toContain('jejichž jméno ještě není přiřazené (2)');
  });

  it('víc odběratelů naklikat: součet a každý zvlášť', () => {
    vykresli();
    obdobi('rok:2025');
    expect(screen.queryByTestId('podil-po-odberatelich')).toBeNull();
    fireEvent.click(chip('Beta'));
    expect(txt(screen.getByTestId('podil-souhrn'))).toContain('300 l');
    const zvlast = txt(screen.getByTestId('podil-po-odberatelich'));
    expect(zvlast).toContain('Alfa');
    expect(zvlast).toContain('160 l');
    expect(zvlast).toContain('Beta');
    expect(zvlast).toContain('140 l');
    expect(txt(screen.getByTestId('podil-tabulka'))).toContain('Vybraní');
    // po zrušení Bety zpět na jednoho
    fireEvent.click(chip('Beta'));
    expect(screen.queryByTestId('podil-po-odberatelich')).toBeNull();
    expect(txt(screen.getByTestId('podil-tabulka'))).toContain('Odběratel');
  });

  it('rozpis podle piv: odběr ze všech obalů, celek jsou stočené sudy', () => {
    vykresli();
    obdobi('rok:2025');
    fireEvent.click(within(screen.getByTestId('podil-dimenze')).getByRole('button', { name: 'Piva' }));
    const tabulka = txt(screen.getByTestId('podil-tabulka'));
    expect(tabulka).toContain('Pivo');
    expect(tabulka).toContain('12° Světlá');
    expect(tabulka).toContain('11° Světlá');
    expect(txt(screen.getByTestId('podil-radek-b12'))).toContain('140 l');
    expect(txt(screen.getByTestId('podil-radek-b12'))).toContain('4 000 l');
    expect(screen.queryByTestId('podil-radek-k50')).toBeNull();
  });

  it('nikdo nevybrán: výzva; vybraný bez odběru v období: věta, ne prázdná tabulka', () => {
    vykresli({ vychozi: null });
    expect(screen.getByText('Vyber aspoň jednoho odběratele.')).toBeTruthy();
    fireEvent.click(chip('Gama'));
    expect(screen.getByTestId('podil-nic').textContent).toBe('Gama v tomhle období nic neodebral.');
    expect(screen.queryByTestId('podil-tabulka')).toBeNull();
    fireEvent.click(chip('Alfa'));
    obdobi('rok:2025');
    expect(screen.getByTestId('podil-tabulka')).toBeTruthy();
  });

  it('výběr, období, srovnání i rozpis se pamatují i po novém otevření', () => {
    const { unmount } = vykresli();
    obdobi('rok:2025');
    fireEvent.click(chip('Beta'));
    fireEvent.click(within(screen.getByTestId('podil-srovnani')).getByRole('button', { name: 'Odběratelů' }));
    fireEvent.click(within(screen.getByTestId('podil-dimenze')).getByRole('button', { name: 'Piva' }));
    unmount();
    vykresli({ vychozi: 'Gama' }); // detail ukazuje jiného, ale naklikaný výběr má přednost
    expect((screen.getByTestId('podil-obdobi') as HTMLSelectElement).value).toBe('rok:2025');
    expect(chip('Alfa').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Beta').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Gama').getAttribute('aria-pressed')).toBe('false');
    expect(txt(screen.getByTestId('podil-tabulka'))).toContain('Všichni');
    expect(txt(screen.getByTestId('podil-tabulka'))).toContain('Pivo');
  });

  it('uložený odběratel, který už není v nabídce, se ze součtu tiše vynechá', () => {
    localStorage.setItem('statistika_podil_vyber', JSON.stringify(['Alfa', 'Zrušený']));
    vykresli();
    expect(screen.getByTestId('podil-pocet').textContent).toBe('Vybráno 1 z 3');
  });

  it('bez zápisů stáčení se nabízí jen podíl z odběratelů', () => {
    vykresli({ celek: { ...CELEK, sudy: [], lahve: [] } });
    expect(screen.queryByTestId('podil-srovnani')).toBeNull();
    obdobi('rok:2025');
    expect(txt(screen.getByTestId('podil-tabulka'))).toContain('Všichni');
    expect(radek('celkem')).toContain('330 l');
  });

  it('poznámky: začátek dat, přes 100 %, skupina závozu', () => {
    const { unmount } = vykresli({ sloucena: new Map([['Alfa', ['Jona', 'Dadali']]]) });
    obdobi('vse');
    // první data jsou 1. 2. 2025, celé období začíná jimi — chybět nic nemá; rok 2026 je celý v datech
    expect(screen.queryByTestId('podil-zacatek')).toBeNull();
    obdobi('rok:2025');
    expect(screen.getByTestId('podil-zacatek').textContent).toContain('Data jsou od 1. 2. 2025'); // nejstarší je zápis stáčení
    expect(screen.getByTestId('podil-zahrnuje').textContent).toBe('Alfa zahrnuje i: Jona, Dadali (skupina závozu).');
    expect(screen.queryByTestId('podil-nad-sto')).toBeNull();
    // odběr větší než stočeno → vysvětlení
    unmount();
    vykresli({ celek: { ...CELEK, sudy: [vyr('2025-02-01', 'k30', 1)], lahve: [] } });
    obdobi('rok:2025');
    expect(screen.getAllByTestId('podil-nad-sto').length).toBeGreaterThan(0);
  });
});
