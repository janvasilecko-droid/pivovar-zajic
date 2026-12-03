import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import StatistikaVystav from './StatistikaVystav';

// recharts měří kontejner přes ResizeObserver, který jsdom nemá. Bez něj se
// grafy nevykreslí (mají nulovou velikost), ale zbytek obrazovky — čísla,
// tabulky, žebříček — se vykreslit MUSÍ. Přesně to se tu ověřuje.
if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class {
    observe() {} unobserve() {} disconnect() {}
  };
}

const OBALY = [
  { id: 'keg30', label: 'KEG 30 l', kind: 'keg', volume_l: 30 },
  { id: 'lahev', label: 'Lahev 0,5 l', kind: 'bottle', volume_l: 0.5 },
];
const PIVA = [{ id: 'b11', name: '11° Světlá' }, { id: 'b12', name: '12° Polotmavá' }];

const kegging = [
  { entry_date: '2026-08-25', beer_id: 'b11', package_id: 'keg30', quantity: 20 }, // 600 l
  { entry_date: '2026-07-15', beer_id: 'b12', package_id: 'keg30', quantity: 10 }, // 300 l
];
const bottling = [
  { entry_date: '2026-08-26', beer_id: 'b11', package_id: 'lahev', quantity: 400 }, // 200 l
];
const orders = [
  { id: 'o1', place_name: 'Hospoda U Lípy', delivery_date: '2026-08-28', order_date: '2026-08-24', status: 'nova' },
];
const orderItems = [{ order_id: 'o1', package_id: 'keg30', quantity: 3 }];
// Vyfasované a odepsané kusy — podklad pro kartu „Rozpočet sudů".
const fasovani = [{ entry_date: '2026-08-26', beer_id: 'b11', package_id: 'keg30', quantity: 14 }];
const odpisy = [{ entry_date: '2026-08-26', beer_id: 'b11', package_id: 'keg30', quantity: 1 }];

function vykresli() {
  return render(
    <StatistikaVystav
      bottlingRows={bottling}
      keggingRows={kegging}
      fasovaniRows={fasovani}
      writeoffRows={odpisy}
      obaly={OBALY}
      piva={PIVA}
      orders={orders}
      orderItems={orderItems}
      dnes="2026-08-27"
      obdobi="mesic"
      onObdobi={vi.fn()}
    />,
  );
}

describe('Statistika — Výstav', () => {
  it('výstav bere JEN sudy — lahve se do něj nepřičítají', () => {
    vykresli();
    // Srpen: 20 sudů × 30 l = 600 l = 6 hl. Lahvování (400 × 0,5 l = 200 l)
    // se NEpřičítá — lahvuje se z už stočených sudů, jinak by se tentýž
    // objem počítal dvakrát a vyšlo by 8 hl.
    expect(screen.getByText('Tento měsíc')).toBeTruthy();
    expect(screen.getAllByText('6').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('8').length).toBe(0);
  });

  // 🐛 Pojistka proti chybě, kterou tahle appka udělala už dvakrát jinde:
  // přehledy stáčení i export do Excelu si seznam předfiltrovaly na KLADNÉ
  // množství a se stejným filtrem pak počítaly i SOUČET, takže manko
  // z inventury (záporný řádek v `kegging` — viz lib/inventoryFix.ts,
  // odectiZeStoceni) ze součtu vypadlo a výroba vycházela vyšší, než jaká
  // byla. Uživatel to tehdy popsal přesně: „pokud mam stoceno napr 10hl
  // a −1hl v minusovych polozkach, tak mi vyjede 10hl, coz je spatny udaj,
  // ja tam potrebuju videt 9hl."
  //
  // Výstav po měsících musí manko započítat — jinak měsíc tvrdí víc, než
  // se doopravdy stočilo.
  it('manko z inventury (záporný řádek) se z měsíčního výstavu odečte', () => {
    render(
      <StatistikaVystav
        bottlingRows={bottling}
        fasovaniRows={fasovani}
        writeoffRows={odpisy}
        keggingRows={[
          ...kegging,
          // Srovnání inventury: dva sudy se nenašly → −60 l, tedy −0,6 hl.
          { entry_date: '2026-08-26', beer_id: 'b11', package_id: 'keg30', quantity: -2 },
        ]}
        obaly={OBALY}
        piva={PIVA}
        orders={orders}
        orderItems={orderItems}
        dnes="2026-08-27"
        obdobi="mesic"
        onObdobi={vi.fn()}
      />,
    );
    // 600 l − 60 l = 540 l = 5,4 hl. Kdyby se záporný řádek zahodil,
    // stálo by tu pořád 6 — o dva sudy víc, než se skutečně stočilo.
    expect(screen.getAllByText('5,4').length).toBeGreaterThan(0);
  });

  it('lahvování se ukazuje zvlášť a řekne, jaký je to podíl výstavu', () => {
    vykresli();
    expect(screen.getByText('Přestočeno do lahví')).toBeTruthy();
    // 200 l ze 600 l výstavu = 33 %.
    expect(screen.getByText(/33 % výstavu/)).toBeTruthy();
  });

  it('podíl KEG vs lahve: lahve jsou část výstavu, ne navíc', () => {
    vykresli();
    const karta = screen.getByRole('heading', { name: 'KEG vs lahve' }).closest('section')!;
    // 600 l stočeno do sudů, z toho 200 l do lahví → v sudech 400 l = 67 %, v lahvích 33 %.
    expect(karta.textContent).toMatch(/V sudech \(KEG\)\s*67 %/);
    expect(karta.textContent).toMatch(/V lahvích\s*33 %/);
    expect(karta.textContent).toMatch(/400 ks/);
  });

  it('ukáže rozpad podle piv i podle obalů, ne jen barevný graf', () => {
    vykresli();
    // Barva sama nesmí nést informaci — u každé výseče je popisek i číslo.
    expect(screen.getAllByText('11° Světlá').length).toBeGreaterThan(0);
    expect(screen.getAllByText('KEG 30 l').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Lahev 0,5 l').length).toBeGreaterThan(0);
  });

  it('odběratelé se dají přepnout z měsíce na rok', () => {
    render(
      <StatistikaVystav
        bottlingRows={bottling} keggingRows={kegging} fasovaniRows={fasovani} writeoffRows={odpisy}
        obaly={OBALY} piva={PIVA} dnes="2026-08-27" obdobi="mesic" onObdobi={vi.fn()}
        orders={[
          ...orders,
          // Závoz v březnu — do srpna nepatří, do roku ano.
          { id: 'o2', place_name: 'Pivnice Na Rohu', delivery_date: '2026-03-10', order_date: '2026-03-08', status: 'nova' },
        ]}
        orderItems={[...orderItems, { order_id: 'o2', package_id: 'keg30', quantity: 5 }]}
      />,
    );
    const karta = screen.getByRole('heading', { name: 'Největší odběratelé' }).closest('section')!;
    expect(karta.textContent).toContain('Hospoda U Lípy');
    expect(karta.textContent).not.toContain('Pivnice Na Rohu');
    const rok = [...karta.querySelectorAll('button')].find((b) => b.textContent === 'Rok')!;
    fireEvent.click(rok);
    expect(karta.textContent).toContain('Pivnice Na Rohu');
    expect(karta.textContent).toContain('Hospoda U Lípy');
    expect(karta.textContent).toMatch(/za rok 2026/);
  });

  it('odběratelé se dají šipkou posunout do minulého měsíce', () => {
    render(
      <StatistikaVystav
        bottlingRows={bottling} keggingRows={kegging} fasovaniRows={fasovani} writeoffRows={odpisy}
        obaly={OBALY} piva={PIVA} dnes="2026-09-10" obdobi="mesic" onObdobi={vi.fn()}
        orders={orders} orderItems={orderItems}
      />,
    );
    const karta = screen.getByRole('heading', { name: 'Největší odběratelé' }).closest('section')!;
    // V září nic — závoz Hospody U Lípy byl 28. 8.
    expect(karta.textContent).not.toContain('Hospoda U Lípy');
    fireEvent.click(screen.getByRole('button', { name: 'Předchozí období odběratelů' }));
    expect(karta.textContent).toContain('Hospoda U Lípy');
    expect(karta.textContent).toMatch(/za měsíc srpen 2026/);
  });

  it('žebříček odběratelů bere den závozu', () => {
    vykresli();
    const karta = screen.getByRole('heading', { name: 'Největší odběratelé' }).closest('section')!;
    expect(karta.textContent).toContain('Hospoda U Lípy');
    // 3 sudy × 30 l = 90 l = 0,9 hl
    expect(karta.textContent).toContain('0,9 hl');
  });

  it('prázdné období nespadne, jen to řekne', () => {
    render(
      <StatistikaVystav
        bottlingRows={[]} keggingRows={[]} fasovaniRows={[]} writeoffRows={[]} obaly={OBALY} piva={PIVA}
        orders={[]} orderItems={[]} dnes="2026-08-27" obdobi="tyden" onObdobi={vi.fn()}
      />,
    );
    // Graf piv, graf obalů a karta KEG vs lahve.
    expect(screen.getAllByText(/V tomhle období se nic nestočilo/).length).toBe(3);
    expect(screen.getByText(/V tomhle období se nelahvovalo/)).toBeTruthy();
    expect(screen.getByText(/V tomhle období není žádná objednávka/)).toBeTruthy();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// Zadání 23. 9. 2026: „nestojim o data kolik celkem bylo stoceny lahvi
// a kegu najednou (udaj k nicemu, je potreba vedet konkretni obaly kolik
// za jaky obdobi)." Každé číslo na obrazovce musí jít dohledat ke
// KONKRÉTNÍMU obalu.
// ───────────────────────────────────────────────────────────────────────────
describe('Statistika — konkrétní obaly místo souhrnů', () => {
  it('potřeba sudů se rozepíše po velikostech, ne jen jedním číslem', () => {
    vykresli();
    const karta = screen.getByText('Průměrná potřeba sudů').closest('section')!;
    expect(within(karta).getByText('Velikost sudu')).toBeTruthy();
    // Do ukončených oken spadá jen červenec (10 sudů KEG 30 l) — srpnové
    // stáčení je v běžícím týdnu i měsíci, a ty se schválně nepočítají.
    // 10 / 12 = 0,8 na týden i na měsíc.
    expect(within(karta).getAllByText('KEG 30 l').length).toBe(1);
    expect(within(karta).getAllByText('0,8 ks').length).toBe(2);
    // Padesátky se v datech nevyskytují, takže se ani nevypisují.
    expect(within(karta).queryByText('KEG 50 l')).toBeNull();
  });

  it('tabulka „Obaly v číslech" má řádek na každý obal a sudy sčítá zvlášť od lahví', () => {
    vykresli();
    const karta = screen.getByText('Obaly v číslech').closest('section')!;
    // Skupiny jsou oddělené — sečíst sudy a lahve dohromady by tentýž objem
    // počítalo dvakrát, protože se lahvuje z už stočených sudů.
    expect(within(karta).getByText('Sudy (výstav)')).toBeTruthy();
    expect(within(karta).getByText('Lahve a PET (přestočeno ze sudů)')).toBeTruthy();
    expect(within(karta).getAllByText('KEG 30 l').length).toBe(1);
    expect(within(karta).getAllByText('Lahev 0,5 l').length).toBe(1);
    // Srpen: 20 sudů a 400 lahví — dvě různá čísla, nikde ne 420.
    expect(within(karta).getAllByText('20').length).toBeGreaterThan(0);
    expect(within(karta).getAllByText('400').length).toBeGreaterThan(0);
    expect(within(karta).queryAllByText('420').length).toBe(0);
  });

  it('odběratel se rozklikne na to, DO ČEHO se mu vozí', () => {
    vykresli();
    // Zavřený řádek ukazuje jen souhrn.
    expect(screen.queryByText(/\/ závoz/)).toBeNull();
    fireEvent.click(screen.getByText('Hospoda U Lípy'));
    const karta = screen.getByText('Největší odběratelé').closest('section')!;
    expect(within(karta).getByText('KEG 30 l')).toBeTruthy();
    expect(within(karta).getByText('3 ks')).toBeTruthy();
    // Jedna objednávka → 3 sudy na závoz.
    expect(within(karta).getByText('3 / závoz')).toBeTruthy();
  });

  it('rozkliknutý odběratel ukáže graf, jak objednával po měsících', () => {
    vykresli();
    fireEvent.click(screen.getByText('Hospoda U Lípy'));
    const karta = screen.getByText('Největší odběratelé').closest('section')!;
    expect(within(karta).getByText(/Jak objednával — posledních 12 měsíců/)).toBeTruthy();
    // Za 12 měsíců jen srpnový závoz: 3 × 30 l = 0,9 hl.
    expect(karta.textContent).toMatch(/posledních 12 měsíců\s*0,9 hl/);
  });

  // Přesunuto sem ze zrušené záložky „Měsíční přehledy", kde to viselo jako
  // „Ztráty KEG" jen jako souhrn za měsíc. Vzorec musí zůstat tentýž.
  it('rozpočet sudů počítá stočeno − fasováno − odpisy, po velikostech', () => {
    vykresli();
    const karta = screen.getByText('Rozpočet sudů').closest('section')!;
    // Srpen: stočeno 20, fasováno 14, odpisy 1 → nerozpočteno 5.
    expect(within(karta).getByText('KEG 30 l')).toBeTruthy();
    expect(within(karta).getByText('14')).toBeTruthy();
    expect(within(karta).getByText('5')).toBeTruthy();
    // Objednané kusy jsou vedle jen jako kontext, do rozdílu nevstupují:
    // kdyby vstupovaly, vyšly by 2, ne 5.
    expect(within(karta).getByText('3')).toBeTruthy();
    expect(within(karta).queryByText('2')).toBeNull();
  });

  it('grafy se dají přepnout na rozpad podle obalů', () => {
    vykresli();
    const prepinac = screen.getByRole('button', { name: 'Po obalech' });
    expect(prepinac.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(prepinac);
    expect(prepinac.getAttribute('aria-pressed')).toBe('true');
    // Popisek grafu musí říct, co je vidět — jinak se dva pohledy pletou.
    expect(screen.getAllByText(/rozpadlý na velikosti sudů/).length).toBe(2);
  });

  it('grafy se dají přepnout na KEG vs lahve', () => {
    vykresli();
    const prepinac = screen.getByRole('button', { name: 'KEG vs lahve' });
    fireEvent.click(prepinac);
    expect(prepinac.getAttribute('aria-pressed')).toBe('true');
    // Oba grafy (měsíce i týdny) řeknou, co ukazují.
    expect(screen.getAllByText(/co zůstalo v sudech a co šlo do lahví/).length).toBe(2);
  });
});

describe('barvy grafu podle motivu', () => {
  it('barvaZMotivu vezme hodnotu proměnné, ne napsaný odstín', async () => {
    // Graf kreslí do SVG přes atributy fill/stroke, kde třídy nefungují —
    // hodnota musí být řetězec. Dřív tu byly odstíny natvrdo, takže
    // v tmavém režimu zůstala mřížka světlá, popisky os tmavé (na tmavém
    // pozadí neviditelné) a koláč byl obtažený bílou.
    document.documentElement.style.setProperty('--ink-neutral-500', '10 20 30');
    const { barvaZMotivu } = await import('./StatistikaVystav');
    expect(barvaZMotivu('--ink-neutral-500', '#000')).toBe('rgb(10 20 30)');
  });

  it('bez proměnné vrátí zálohu, takže graf nezmizí', async () => {
    const { barvaZMotivu } = await import('./StatistikaVystav');
    expect(barvaZMotivu('--tahle-neexistuje', '#abcdef')).toBe('#abcdef');
  });

  it('Stočeno vs. objednáno: objednávka podle dne závozu, šipkou do minulého měsíce', () => {
    render(
      <StatistikaVystav
        bottlingRows={bottling} keggingRows={kegging} fasovaniRows={fasovani} writeoffRows={odpisy}
        obaly={OBALY} piva={PIVA} dnes="2026-09-10" obdobi="mesic" onObdobi={vi.fn()}
        orders={orders} orderItems={orderItems}
      />,
    );
    const karta = screen.getByRole('heading', { name: 'Stočeno vs. objednáno' }).closest('section')!;
    const radek = (mesic: string) => [...karta.querySelectorAll('tr')].find((r) => r.textContent?.startsWith(mesic))!;
    // Závoz Hospody U Lípy 28. 8. → srpen, 0,9 hl (jednotka je v popisku karty).
    expect([...radek('srpen 2026').querySelectorAll('td')].map((td) => td.textContent)).toContain('0,9');
    expect(karta.textContent).toContain('v hl');
    expect(karta.textContent).toContain('září 2026');
    fireEvent.click(screen.getByRole('button', { name: 'Předchozí měsíc' }));
    expect(karta.textContent).not.toContain('září 2026');
    expect(karta.textContent).toContain('březen 2026 – srpen 2026');
  });
});
