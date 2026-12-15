// Grafy podílu odběratelů (majitel 14. 12. 2026: „grafy, ve kterých bude znázorněno, jaký odběratel má kolik % odběru
// celkem, atd."). Samotné sloupce kreslí recharts (v testu bez rozměrů nic nevykreslí), proto se tu ověřují údaje, které
// jsou vedle grafu: legenda, popisky, čísla ke grafu (tabulky) a to, kdy se který graf ukáže. Vymyšlená data.
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import GrafyPodilu, { odberatelu, popisekSudyLahve } from './GrafyPodilu';
import type { Obal } from '../lib/statistika';
import type { ObjednavkaOdberatele, PolozkaOdberatele } from '../lib/statistikaOdberatele';
import type { VstupGrafu } from '../lib/podilGrafy';

if (!(globalThis as { ResizeObserver?: unknown }).ResizeObserver) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const OBALY = new Map<string, Obal>([
  ['k30', { id: 'k30', label: '30l', kind: 'keg', volume_l: 30 }],
  ['l1', { id: 'l1', label: '1l', kind: 'bottle', volume_l: 1 }],
]);
const obj = (id: string, place_name: string | null, den: string): ObjednavkaOdberatele => ({ id, place_name, delivery_date: den, order_date: den, status: 'nova' });
const pol = (order_id: string, package_id: string, quantity: number): PolozkaOdberatele => ({ order_id, package_id, quantity, beer_id: 'b12' });

// Alfa: březen 90 l sudy + 10 l lahve = 100 l; červen 120 l sudy + 10 l lahve = 130 l → 230 l. Beta: červen 150 l (5× 30l).
// Neznámé jméno ze starých tabulek: duben 50 l lahví. Celkový odběr 430 l.
const OBJEDNAVKY = [obj('a1', 'Alfa', '2025-03-10'), obj('a2', 'Alfa', '2025-06-02'), obj('b1', 'Beta', '2025-06-20')];
const POLOZKY = [pol('a1', 'k30', 3), pol('a1', 'l1', 10), pol('a2', 'k30', 4), pol('a2', 'l1', 10), pol('b1', 'k30', 5)];
const VSECHNY_OBJEDNAVKY = [...OBJEDNAVKY, obj('n1', 'Neznámé jméno', '2025-04-15')];
const VSECHNY_POLOZKY = [...POLOZKY, pol('n1', 'l1', 50)];

const vstup = (d: Partial<VstupGrafu> = {}): VstupGrafu => ({
  objednavky: OBJEDNAVKY, polozky: POLOZKY, vsechnyObjednavky: VSECHNY_OBJEDNAVKY, vsechnyPolozky: VSECHNY_POLOZKY,
  obaly: OBALY, od: '2025-01-01', do: '2025-12-31', vybrani: ['Alfa'], ...d,
});
const vykresli = (v: VstupGrafu = vstup(), dnes = '2026-12-14') => render(<GrafyPodilu vstup={v} dnes={dnes} />);
const txt = (el: HTMLElement) => el.textContent!.replace(new RegExp(`[${String.fromCharCode(160, 8239)}]`, 'g'), ' ');

beforeEach(() => { try { localStorage.clear(); } catch { /* bez úložiště */ } });

describe('GrafyPodilu — kdo kolik odebírá', () => {
  it('čísla ke grafu: každý odběratel s odběrem a podílem z celkového odběru, vybraný označený; nepřiřazená jména zvlášť', () => {
    vykresli();
    const tabulka = screen.getByTestId('graf-zebricek-tabulka');
    // celkem 230 + 150 + 50 = 430 l; Alfa 230 l = 53 %, Beta 150 l = 35 %, nepřiřazená jména 50 l = 12 %
    const alfa = txt(within(tabulka).getByTestId('graf-zebricek-radek-Alfa'));
    expect(alfa).toContain('Alfa ●');
    expect(alfa).toContain('230 l');
    expect(alfa).toContain('53 %');
    const beta = txt(within(tabulka).getByTestId('graf-zebricek-radek-Beta'));
    expect(beta).not.toContain('●');
    expect(beta).toContain('150 l');
    expect(beta).toContain('35 %');
    const neprirazeno = txt(within(tabulka).getByTestId('graf-zebricek-radek-neprirazeno'));
    expect(neprirazeno).toContain('Nepřiřazená jména');
    expect(neprirazeno).toContain('50 l');
    expect(neprirazeno).toContain('12 %');
    expect(txt(tabulka)).toContain('Celkem 430');
  });

  it('tabulka má tři sloupce (odběratel, odběr, podíl) a sudy s lahvemi jsou pod jménem — pět sloupců se na telefonu do karty nevešlo', () => {
    vykresli();
    const tabulka = screen.getByTestId('graf-zebricek-tabulka');
    expect(Array.from(tabulka.querySelectorAll('thead th')).map((t) => txt(t as HTMLElement))).toEqual(['Odběratel', 'Odběr', 'Podíl']);
    expect(txt(within(screen.getByTestId('graf-zebricek-radek-Alfa')).getByTestId('graf-zebricek-rozdeleni'))).toBe('sudy 91 % · lahve 8,7 %');
    // každý řádek má právě tři buňky (jméno + dvě čísla)
    for (const radek of Array.from(tabulka.querySelectorAll('tbody tr'))) expect(radek.children.length).toBe(3);
  });

  it('shrnutí „Čísla ke grafu“ a „Čísla po měsících“ jsou aspoň 44 px vysoká — výška v px, ne v rem, takže ji hustota zobrazení nezmenší', () => {
    const { container } = vykresli();
    const shrnuti = Array.from(container.querySelectorAll('details > summary'));
    expect(shrnuti.length).toBe(2);
    for (const s of shrnuti) expect(s.className).toContain('min-h-[44px]');
  });

  it('podíl sudů a lahví u každého odběratele (z jeho odběru)', () => {
    vykresli();
    const alfa = txt(screen.getByTestId('graf-zebricek-radek-Alfa'));
    // Alfa: sudy (3 + 4) × 30 l = 210 l, lahve 20 l, dohromady 230 l
    expect(alfa).toContain('230 l');
    expect(alfa).toContain('91 %'); // sudy 210 / 230
    expect(alfa).toContain('8,7 %'); // lahve 20 / 230
  });

  it('nadpis řekne celkový odběr (i s nepřiřazenými jmény), počet odběratelů ve správném tvaru a základ nezávislý na přepínači nad grafy; legenda vysvětlí barvy', () => {
    vykresli();
    const nadpis = txt(screen.getByTestId('graf-zebricek'));
    expect(nadpis).toContain('Celkem 430 l (i s nepřiřazenými jmény) · 2 odběratelé');
    expect(nadpis).toContain('nezávisle na přepínači „Podíl z“ výše');
    const legenda = txt(screen.getByTestId('graf-legenda'));
    expect(legenda).toContain('Vybraní');
    expect(legenda).toContain('Další odběratelé');
    expect(legenda).toContain('Ostatní (součet) a nepřiřazená jména');
    // slova v legendě sedí se slovy u řádků: „Ostatní (N)“ a „Nepřiřazená jména“ jsou ta světlá šeď, „Další odběratelé“ tmavší
    expect(legenda).not.toContain('Zbytek');
  });

  it('„Další odběratelé“ se v legendě ukáže jen když je v grafu nějaký nevybraný jmenovaný odběratel', () => {
    const { unmount } = vykresli(vstup({ vybrani: ['Alfa', 'Beta'] }));
    const legenda = txt(screen.getByTestId('graf-legenda'));
    expect(legenda).toContain('Vybraní');
    expect(legenda).not.toContain('Další odběratelé');
    expect(legenda).toContain('Ostatní (součet) a nepřiřazená jména');
    unmount();
    vykresli(vstup({ vybrani: [] }));
    expect(txt(screen.getByTestId('graf-legenda'))).toContain('Další odběratelé');
  });

  it('značka ● v tabulce má klíč: čtečka řekne „(vybraný)“ a poznámka pod tabulkou ji vysvětlí', () => {
    vykresli();
    const alfa = screen.getByTestId('graf-zebricek-radek-Alfa');
    expect(txt(alfa)).toContain('Alfa ●');
    expect(alfa.querySelector('.sr-only')?.textContent).toBe(' (vybraný)');
    expect(screen.getByTestId('graf-zebricek-radek-Beta').querySelector('.sr-only')).toBeNull();
    expect(txt(screen.getByTestId('graf-zebricek-tabulka'))).toContain('● = vybraný odběratel');
  });

  it('bez nepřiřazených jmen věta nic o nich neříká', () => {
    vykresli(vstup({ vsechnyObjednavky: undefined, vsechnyPolozky: undefined }));
    expect(txt(screen.getByTestId('graf-zebricek'))).toContain('Celkem 380 l · 2 odběratelé');
    expect(txt(screen.getByTestId('graf-zebricek'))).not.toContain('nepřiřazenými');
  });

  it('vybraný, který v období nic neodebral, legendu „Vybraní“ nedostane (žádný sloupec zvýrazněný není)', () => {
    vykresli(vstup({ vybrani: ['Gama'] }));
    expect(txt(screen.getByTestId('graf-legenda'))).not.toContain('Vybraní');
  });

  it('bez vybraného odběratele legenda „Vybraní" nemá', () => {
    vykresli(vstup({ vybrani: [] }));
    expect(txt(screen.getByTestId('graf-legenda'))).not.toContain('Vybraní');
  });

  it('přepínač „Sudy × lahve" změní legendu a pohled se pamatuje', () => {
    const { unmount } = vykresli();
    fireEvent.click(screen.getByRole('button', { name: 'Sudy × lahve' }));
    expect(txt(screen.getByTestId('graf-legenda'))).toBe('SudyLahve');
    expect(txt(screen.getByTestId('graf-zebricek'))).toContain('rozdělený na sudy a lahve');
    unmount();
    vykresli();
    expect(txt(screen.getByTestId('graf-legenda'))).toBe('SudyLahve');
    fireEvent.click(screen.getByRole('button', { name: 'Podíl' }));
    expect(txt(screen.getByTestId('graf-legenda'))).toContain('Další odběratelé');
  });

  it('bez odběru v období se nekreslí nic (graf není z čeho)', () => {
    vykresli(vstup({ od: '2030-01-01', do: '2030-12-31' }));
    expect(screen.queryByTestId('grafy-podilu')).toBeNull();
  });
});

describe('GrafyPodilu — podíl vybraných po měsících', () => {
  it('graf se ukáže, když někdo je vybraný; čísla po měsících: odběr vybraných, všech a podíl', () => {
    vykresli();
    expect(screen.getByTestId('graf-mesice')).toBeTruthy();
    const mar = txt(screen.getByTestId('graf-mesic-2025-03'));
    expect(mar).toContain('100 l'); // jen Alfa
    expect(mar).toContain('100 %');
    const cer = txt(screen.getByTestId('graf-mesic-2025-06'));
    expect(cer).toContain('130 l'); // Alfa v červnu: 4× 30 l = 120 + 10 l lahve
    expect(cer).toContain('280 l'); // Alfa 130 + Beta 150
    expect(cer).toContain('46 %'); // 130 / 280
    expect(txt(screen.getByTestId('graf-mesic-2025-05'))).toContain('—'); // v květnu nikdo nic neodebral
  });

  it('věta k grafu říká průměrný podíl za celé období', () => {
    vykresli();
    // Alfa 230 l z 430 l
    expect(txt(screen.getByTestId('graf-mesice'))).toContain('průměr za období: 53 %');
  });

  it('když graf „Letos a loni“ výš počítá z výstavu, poznámka řekne, že tenhle má jiný základ; jinak mlčí', () => {
    const { unmount } = render(<GrafyPodilu vstup={vstup()} dnes="2026-12-14" grafLetosLoniZVystavu />);
    expect(txt(screen.getByTestId('graf-mesice'))).toContain('Základ je odběr všech odběratelů, ne výstav');
    unmount();
    vykresli();
    expect(txt(screen.getByTestId('graf-mesice'))).not.toContain('Základ je odběr všech odběratelů');
  });

  it('vybraný bez odběru v období: graf po měsících se nekreslí (průměr 0 % by nic neříkal), žebříček ano', () => {
    vykresli(vstup({ vybrani: ['Gama'] }));
    expect(screen.queryByTestId('graf-mesice')).toBeNull();
    expect(screen.getByTestId('graf-zebricek')).toBeTruthy();
  });

  it('bez vybraného odběratele graf po měsících není (nemá co ukázat), žebříček ano', () => {
    vykresli(vstup({ vybrani: [] }));
    expect(screen.queryByTestId('graf-mesice')).toBeNull();
    expect(screen.getByTestId('graf-zebricek')).toBeTruthy();
  });
});

describe('počet odběratelů česky', () => {
  it('1 odběratel, 2–4 odběratelé, 0 a 5+ odběratelů', () => {
    expect([0, 1, 2, 4, 5, 11, 22].map(odberatelu)).toEqual(['0 odběratelů', '1 odběratel', '2 odběratelé', '4 odběratelé', '5 odběratelů', '11 odběratelů', '22 odběratelů']);
  });
});

describe('popisek za sloupcem v pohledu Sudy × lahve', () => {
  const NBSP = String.fromCharCode(160);
  const mezery = (t: string | undefined) => (t ?? '').split(NBSP).join(' ');
  it('odběratel jen se sudy dostane „jen sudy“ na řadě Sudy (řada Lahve u něj sloupec nemá)', () => {
    expect(mezery(popisekSudyLahve({ lahvePct: 0 }, 'sudy'))).toBe('jen sudy');
  });
  it('smíšený odběratel: popisek jen na řadě Lahve, s desetinným číslem pod 10 %', () => {
    expect(popisekSudyLahve({ lahvePct: 1.4 }, 'sudy')).toBeUndefined();
    expect(mezery(popisekSudyLahve({ lahvePct: 1.4 }, 'lahve'))).toBe('1,4 % lahve');
    expect(mezery(popisekSudyLahve({ lahvePct: 12.4 }, 'lahve'))).toBe('12 % lahve');
    expect(mezery(popisekSudyLahve({ lahvePct: 0.3 }, 'lahve'))).toBe('<1 % lahve');
  });
  it('odběratel jen s lahvemi: „jen lahve“; chybějící řádek = žádný popisek', () => {
    expect(mezery(popisekSudyLahve({ lahvePct: 100 }, 'lahve'))).toBe('jen lahve');
    expect(popisekSudyLahve({ lahvePct: 100 }, 'sudy')).toBeUndefined();
    expect(popisekSudyLahve(undefined, 'lahve')).toBeUndefined();
  });
});
