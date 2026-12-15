// Naučit AI sládka (R40): záložka „Naučit“ — jednoduchý zápis, potvrzení s „Vyzkoušet“ a seznam naučeného.
// Jen vymyšlené věty — žádný text skutečných knih (repo je veřejné).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Zkusenost, ZkusenostVstup } from '../../lib/bibleZkusenostiApi';

const nactiZkusenosti = vi.fn();
const zapisZkusenost = vi.fn<(z: ZkusenostVstup) => Promise<{ stav: 'ok' } | { stav: 'chyba'; zprava: string }>>();
vi.mock('../../lib/bibleZkusenostiApi', async (puvodni) => ({
  ...(await puvodni<typeof import('../../lib/bibleZkusenostiApi')>()),
  nactiZkusenosti: (f: unknown) => nactiZkusenosti(f),
  zapisZkusenost: (z: ZkusenostVstup) => zapisZkusenost(z),
  upravZkusenost: vi.fn(async () => ({ stav: 'ok' })),
  smazZkusenost: vi.fn(async () => ({ stav: 'ok' })),
}));
vi.mock('../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'ja' } }) }));
const oznam = vi.fn();
vi.mock('../../lib/toast', () => ({ oznam: (t: string) => oznam(t), potvrd: vi.fn(async () => true) }));

import { BibleNaucit, FormularNauceni } from './BibleNaucit';

const zk = (navic: Partial<Zkusenost> = {}): Zkusenost => ({
  id: 'aaaaaaaa-0000-4000-8000-000000000001', typ: 'postup', nazev: 'Podlahy ve sklepě', text: 'Podlahy myjeme pěnou.', oblasti: [], uroven: 3,
  zdroj: 'naučeno v AI sládkovi', zapsal: 'ja', zapsalJmeno: 'Honza', vytvoreno: '2026-11-29T10:00:00Z', upraveno: null, ...navic,
});

const pole = () => screen.getByLabelText('Co si má AI sládek zapamatovat?') as HTMLTextAreaElement;
const naucit = () => screen.getByRole('button', { name: 'Naučit' }) as HTMLButtonElement;

beforeEach(() => {
  nactiZkusenosti.mockReset().mockResolvedValue({ stav: 'ok', zkusenosti: [zk()], migrace: true, volne: false });
  zapisZkusenost.mockReset().mockResolvedValue({ stav: 'ok' });
  oznam.mockReset();
});

describe('záložka Naučit', () => {
  it('správce: napíše větu, uloží se jako pravidlo pivovaru (úroveň 3) s názvem z první věty a seznam se načte znovu', async () => {
    const vyzkouset = vi.fn();
    render(<BibleNaucit role="spravuje" vyzkouset={vyzkouset} />);
    await waitFor(() => expect(screen.getByText('Podlahy ve sklepě')).toBeTruthy());
    expect(nactiZkusenosti).toHaveBeenCalledTimes(1);
    expect(naucit().disabled).toBe(true);
    // Výšku pole drží počet řádků — třída min-h-[…] u pole s třídou .input neplatí (změřeno v prohlížeči 29. 11. 2026).
    expect(pole().rows).toBe(5);
    expect(pole().className).not.toContain('min-h-');
    fireEvent.change(pole(), { target: { value: 'Dvanáctku kvasíme sedm dní při 9 °C. Potom jde do ležáku.' } });
    expect((screen.getByLabelText(/Název/) as HTMLInputElement).placeholder).toBe('Dvanáctku kvasíme sedm dní při 9 °C');
    expect(naucit().disabled).toBe(false);
    fireEvent.click(naucit());
    await waitFor(() => expect(zapisZkusenost).toHaveBeenCalledTimes(1));
    expect(zapisZkusenost).toHaveBeenCalledWith({
      typ: 'postup', nazev: 'Dvanáctku kvasíme sedm dní při 9 °C', text: 'Dvanáctku kvasíme sedm dní při 9 °C. Potom jde do ležáku.', oblasti: [], uroven: 3,
      zdroj: 'naučeno v AI sládkovi',
    });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Naučeno: „Dvanáctku kvasíme sedm dní při 9 °C“'));
    expect(pole().value).toBe('');
    expect(oznam).toHaveBeenCalledWith('Naučeno — AI sládek to použije hned u další otázky.');
    await waitFor(() => expect(nactiZkusenosti).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: /Vyzkoušet v chatu/ }));
    expect(vyzkouset).toHaveBeenCalledWith('Co jsme tě naučili o tomhle: Dvanáctku kvasíme sedm dní při 9 °C?');
  });

  it('volba „jak moc to platí“ a vlastní název se uloží; přispěvatel pravidlo pivovaru nenabídne', async () => {
    const { unmount } = render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} />);
    await screen.findByText('Podlahy ve sklepě');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect((screen.getByRole('radio', { name: /Takhle to děláme u nás/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(pole(), { target: { value: 'Prý pomáhá delší oplach.' } });
    fireEvent.click(screen.getByRole('radio', { name: /Slyšel jsem, nejsem si jistý/ }));
    fireEvent.change(screen.getByLabelText(/Název/), { target: { value: 'Oplach po sanitaci' } });
    fireEvent.click(naucit());
    await waitFor(() => expect(zapisZkusenost).toHaveBeenCalledWith(expect.objectContaining({ nazev: 'Oplach po sanitaci', uroven: 5, typ: 'provozni_zkusenost' })));
    unmount();
    render(<BibleNaucit role="prispiva" vyzkouset={vi.fn()} />);
    await screen.findByText('Podlahy ve sklepě');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByRole('radio', { name: /Takhle to děláme u nás/ })).toBeNull();
    expect((screen.getByRole('radio', { name: /Moje zkušenost/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('chyba uložení se ukáže, text zůstane v poli a nic se netváří jako naučené', async () => {
    zapisZkusenost.mockResolvedValue({ stav: 'chyba', zprava: 'Zkušenosti se právě nasazují — zkus to za pár minut.' });
    render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} />);
    await screen.findByText('Podlahy ve sklepě');
    fireEvent.change(pole(), { target: { value: 'Tank 7 má vadný teploměr.' } });
    fireEvent.click(naucit());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Zkušenosti se právě nasazují'));
    expect(pole().value).toBe('Tank 7 má vadný teploměr.');
    expect(screen.queryByRole('status')).toBeNull();
    expect(oznam).not.toHaveBeenCalled();
    expect(nactiZkusenosti).toHaveBeenCalledTimes(1);
  });

  it('čtenář formulář nemá a ví proč; seznam naučeného vidí (bez tlačítka zápisu zkušenosti)', async () => {
    render(<BibleNaucit role="cte" vyzkouset={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Podlahy ve sklepě')).toBeTruthy());
    expect(screen.queryByLabelText('Co si má AI sládek zapamatovat?')).toBeNull();
    expect(screen.getByRole('note').textContent).toContain('Učit AI sládka smí přispěvatel a správce bible');
    expect(screen.queryByRole('button', { name: /Zapsat zkušenost/ })).toBeNull();
  });

  it('nadpis seznamu říká, kolik věcí už umí; u plného načtení „100+“ a při hledání počet zmizí', async () => {
    render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Co už umí (1)' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Zapsat zkušenost/ })).toBeNull();
    nactiZkusenosti.mockResolvedValue({ stav: 'ok', zkusenosti: [], migrace: true, volne: false });
    fireEvent.change(screen.getByLabelText('Hledat ve zkušenostech'), { target: { value: 'pěna' } });
    fireEvent.click(screen.getByRole('button', { name: /Hledat/ }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Co už umí' })).toBeTruthy());
    nactiZkusenosti.mockResolvedValue({ stav: 'ok', zkusenosti: Array.from({ length: 100 }, (_, i) => zk({ id: `z${i}`, nazev: `Záznam ${i}` })), migrace: true, volne: false });
    fireEvent.change(screen.getByLabelText('Hledat ve zkušenostech'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Hledat/ }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Co už umí (100+)' })).toBeTruthy());
    nactiZkusenosti.mockResolvedValue({ stav: 'ok', zkusenosti: Array.from({ length: 99 }, (_, i) => zk({ id: `z${i}`, nazev: `Záznam ${i}` })), migrace: true, volne: false });
    fireEvent.click(screen.getByRole('button', { name: /Hledat/ }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Co už umí (99)' })).toBeTruthy());
  });

  it('prázdná bible: řekne, že ho ještě nikdo nic nenaučil, a kde začít', async () => {
    nactiZkusenosti.mockResolvedValue({ stav: 'ok', zkusenosti: [], migrace: true, volne: false });
    render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Zatím ho nikdo nic nenaučil. Napiš první věc do pole nahoře.')).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Co už umí (0)' })).toBeTruthy();
  });

  it('další způsoby učení: oprava odpovědi, knihy (odkaz do Knihovny, nebo předaná funkce) a hlas přes Claude', async () => {
    const { unmount } = render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} />);
    await screen.findByText('Podlahy ve sklepě');
    const dalsi = screen.getByText('Další způsoby, jak ho učit').closest('details') as HTMLElement;
    expect(within(dalsi).getByText(/„Opravit \/ doplnit“/)).toBeTruthy();
    expect(within(dalsi).getByText(/„Zapiš zkušenost: …“/)).toBeTruthy();
    expect((within(dalsi).getByRole('link', { name: 'Otevřít Knihovnu dokumentů' }) as HTMLAnchorElement).getAttribute('href')).toBe('/?page=bible&sub=knihovna');
    unmount();
    const doKnihovny = vi.fn();
    render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} doKnihovny={doKnihovny} />);
    await screen.findByText('Podlahy ve sklepě');
    expect(screen.queryByRole('link', { name: 'Otevřít Knihovnu dokumentů' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Otevřít Knihovnu dokumentů' }));
    expect(doKnihovny).toHaveBeenCalledTimes(1);
  });

  it('naučeno odjinud (z chatu) načte seznam znovu; záznam z citace se zvýrazní', async () => {
    const { rerender } = render(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} obnov={0} />);
    await waitFor(() => expect(nactiZkusenosti).toHaveBeenCalledTimes(1));
    rerender(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} obnov={1} />);
    await waitFor(() => expect(nactiZkusenosti).toHaveBeenCalledTimes(2));
    rerender(<BibleNaucit role="spravuje" vyzkouset={vi.fn()} obnov={1} zvyraznit={{ id: 'aaaaaaaa-0000-4000-8000-000000000001', klic: 1 }} />);
    await waitFor(() => expect(screen.getByText('Podlahy ve sklepě').closest('li')?.getAttribute('aria-current')).toBe('true'));
    expect(screen.getByText('Podlahy ve sklepě').closest('li')?.className).toContain('ring-amber-400');
  });
});

describe('formulář naučení (i v chatu)', () => {
  it('předvyplněný text, název, zdroj a vlastní popisky; po uložení zavolá poUlozeni s názvem a Zrušit nic neuloží', async () => {
    const poUlozeni = vi.fn();
    const zrusit = vi.fn();
    render(<FormularNauceni role="prispiva" pocatecniNazev="Čím myjeme podlahy?" zdroj="oprava odpovědi AI sládka" popisek="Jak je to správně"
      tlacitko="Uložit opravu" poUlozeni={poUlozeni} zrusit={zrusit} />);
    const text = screen.getByLabelText('Jak je to správně') as HTMLTextAreaElement;
    expect((screen.getByLabelText(/Název/) as HTMLInputElement).value).toBe('Čím myjeme podlahy?');
    fireEvent.click(screen.getByRole('button', { name: 'Zrušit' }));
    expect(zrusit).toHaveBeenCalledTimes(1);
    expect(zapisZkusenost).not.toHaveBeenCalled();
    fireEvent.change(text, { target: { value: 'Pěnou, ne louhem.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Uložit opravu' }));
    await waitFor(() => expect(poUlozeni).toHaveBeenCalledWith('Čím myjeme podlahy?'));
    expect(zapisZkusenost).toHaveBeenCalledWith({
      typ: 'provozni_zkusenost', nazev: 'Čím myjeme podlahy?', text: 'Pěnou, ne louhem.', oblasti: [], uroven: 4, zdroj: 'oprava odpovědi AI sládka',
    });
  });

  it('během ukládání nejde odeslat podruhé (dvojí klepnutí neuloží dva záznamy) a u konce místa ukáže, kolik zbývá', async () => {
    let hotovo: (v: { stav: 'ok' }) => void = () => {};
    zapisZkusenost.mockReturnValue(new Promise((r) => { hotovo = r; }));
    render(<FormularNauceni role="spravuje" pocatecniText="Tank 7 má vadný teploměr." poUlozeni={vi.fn()} />);
    expect(screen.queryByText(/Zbývá/)).toBeNull();
    fireEvent.click(naucit());
    const tlacitko = screen.getByRole('button', { name: 'Ukládám…' }) as HTMLButtonElement;
    expect(tlacitko.disabled).toBe(true);
    fireEvent.submit(screen.getByRole('form', { name: 'Naučit AI sládka' }));
    expect(zapisZkusenost).toHaveBeenCalledTimes(1);
    hotovo({ stav: 'ok' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Naučit' })).toBeTruthy());
    fireEvent.change(pole(), { target: { value: 'a'.repeat(7600) } });
    expect(screen.getByText('Zbývá 400 znaků.')).toBeTruthy();
  });
});
