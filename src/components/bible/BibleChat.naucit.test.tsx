// AI sládek — učení přímo z chatu a citace naučených záznamů (R40).
// „Naučit tohle“ pod vlastní zprávou, „Opravit / doplnit“ pod odpovědí, zdroj „naučeno od pivovaru“.
// Jen vymyšlené krátké věty — žádný text skutečných knih (repo je veřejné).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Konverzace, Odpoved, StavChatu, UdalostChatu, ZpravaChatu } from '../../lib/bibleChatApi';
import type { ZkusenostVstup } from '../../lib/bibleZkusenostiApi';

const KID = '99999999-8888-7777-6666-555555555555';
const ZID = '11111111-2222-3333-4444-555555555555';
const KNIHA = '22222222-2222-4222-8222-222222222222';
const NAUCENY = 'aaaaaaaa-0000-4000-8000-000000000001';

const zeptejSe = vi.fn<(p: unknown, na: (u: UdalostChatu) => void) => Promise<unknown>>();
const nactiKonverzaci = vi.fn<(id: string) => Promise<Odpoved<{ id: string; nazev: string; problemId: string | null; zpravy: ZpravaChatu[] }>>>();
let konverzace: Konverzace[] = [];
vi.mock('../../lib/bibleChatApi', async (puvodni) => ({
  ...(await puvodni<typeof import('../../lib/bibleChatApi')>()),
  nactiKonverzaci: (id: string) => nactiKonverzaci(id),
  nactiStavChatu: async (): Promise<Odpoved<StavChatu>> => ({
    stav: 'ok', data: { migrace: true, klic: true, dotazy: true, utracenoUsd: 1, chatUsd: 1, chatDotazu: 1, stropUsd: 20, model: 'claude-opus-5-5' },
  }),
  nactiKonverzace: async () => ({ stav: 'ok', data: konverzace }),
  zeptejSe: (p: never, na: never) => zeptejSe(p, na),
}));
const zapisZkusenost = vi.fn<(z: ZkusenostVstup) => Promise<{ stav: 'ok' } | { stav: 'chyba'; zprava: string }>>();
vi.mock('../../lib/bibleZkusenostiApi', async (puvodni) => ({
  ...(await puvodni<typeof import('../../lib/bibleZkusenostiApi')>()),
  zapisZkusenost: (z: ZkusenostVstup) => zapisZkusenost(z),
}));
vi.mock('../../lib/bibleProvozApi', () => ({ nactiProvoz: async () => ({ stav: 'prazdny' }) }));
vi.mock('../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'ja' } }) }));
vi.mock('../../lib/toast', () => ({ potvrd: async () => true, chyba: vi.fn(), oznam: vi.fn() }));
vi.mock('./BibleKnihyChatu', () => ({ BibleKnihyChatu: () => null }));

import { BibleChat, vykresliOdpoved } from './BibleChat';

const HOTOVO: UdalostChatu = {
  typ: 'hotovo', konverzaceId: KID, zpravaId: ZID, text: 'Podle toho, co jste mě naučili, podlahy myjete pěnou[1]. Literatura radí totéž[2].', neuplna: false,
  model: 'claude-opus-5-5', cenaUsd: 0.1, utracenoUsd: 1.1, stropUsd: 20, chybaKod: null,
  kroky: [{ nastroj: 'nauceno', popis: 'Čtu, co jste mě naučili: 1 záznam', chyba: false }],
  citace: [
    { n: 1, dokumentId: null, pdfIndex: null, nazev: 'Podlahy ve sklepě', tistena: null, kapitola: null, zdroj: 'nauceno', url: null, citat: 'Podlahy myjeme pěnou.', zkusenostId: NAUCENY, uroven: 3 },
    { n: 2, dokumentId: KNIHA, pdfIndex: 12, nazev: 'Pivovarství', tistena: '10', kapitola: null, zdroj: 'original', url: null, citat: 'Věta z knihy.' },
  ],
};

async function odpovedNa(otazka: string, props: Partial<Parameters<typeof BibleChat>[0]> = {}) {
  zeptejSe.mockImplementation(async (_p, na) => { na({ typ: 'start', konverzaceId: KID }); na(HOTOVO); return { ok: true }; });
  const otevri = vi.fn();
  render(<BibleChat otevri={otevri} role="spravuje" {...props} />);
  await screen.findByText(/Útrata za AI tento měsíc/);
  fireEvent.change(screen.getByLabelText('Otázka pro AI sládka'), { target: { value: otazka } });
  fireEvent.click(screen.getByRole('button', { name: /Odpovědět tady/ }));
  const odpoved = await screen.findByRole('article', { name: 'Odpověď AI sládka' });
  return { odpoved, otevri };
}

beforeEach(() => {
  zeptejSe.mockReset();
  nactiKonverzaci.mockReset();
  konverzace = [];
  zapisZkusenost.mockReset().mockResolvedValue({ stav: 'ok' });
});

const zprava = (id: string, role: 'uzivatel' | 'asistent', text: string): ZpravaChatu => ({
  id, role, text, kroky: [], citace: [], model: null, cenaUsd: 0, neuplna: false, vytvoreno: '2026-11-29T10:00:00Z', proClaude: false, odpovedNa: null,
});

describe('citace naučeného záznamu', () => {
  it('číslo [n] i řádek ve zdrojích otevřou záznam v záložce Naučit; kniha vedle něj otevře čtečku', async () => {
    const otevriNaucene = vi.fn();
    const { odpoved, otevri } = await odpovedNa('Čím myjeme podlahy?', { otevriNaucene });
    fireEvent.click(within(odpoved).getByRole('button', { name: 'Zdroj 1: Naučeno od pivovaru: Podlahy ve sklepě (úroveň 3)' }));
    expect(otevriNaucene).toHaveBeenCalledWith(NAUCENY);
    const zdroje = within(odpoved).getByRole('region', { name: 'Zdroje odpovědi' });
    expect(zdroje.textContent).toContain('Podlahy ve sklepě (naučeno od pivovaru, úroveň 3)');
    expect(zdroje.textContent).toContain('„Podlahy myjeme pěnou.“');
    fireEvent.click(within(zdroje).getByRole('button', { name: /Podlahy ve sklepě/ }));
    expect(otevriNaucene).toHaveBeenCalledTimes(2);
    expect(otevri).not.toHaveBeenCalled();
    fireEvent.click(within(zdroje).getByRole('button', { name: /Pivovarství/ }));
    expect(otevri).toHaveBeenCalledWith(KNIHA, 12);
    expect(within(odpoved).getByText('Čtu, co jste mě naučili: 1 záznam')).toBeTruthy();
  });

  it('bez úrovně a bez funkce pro otevření se nic nerozbije (starší odpověď, jiné místo použití)', () => {
    const mapa = new Map([[1, { n: 1, dokumentId: null, pdfIndex: null, nazev: 'Podlahy', tistena: null, kapitola: null, zdroj: 'nauceno' as const, url: null, citat: '', zkusenostId: NAUCENY }]]);
    const otevri = vi.fn();
    render(<p>{vykresliOdpoved('Pěnou[1].', mapa, otevri)}</p>);
    const cislo = screen.getByRole('button', { name: 'Zdroj 1: Naučeno od pivovaru: Podlahy' });
    fireEvent.click(cislo);
    expect(otevri).not.toHaveBeenCalled();
  });
});

describe('oprava odpovědi', () => {
  it('„Opravit / doplnit“ uloží opravu nazvanou otázkou, se zdrojem „oprava odpovědi“ a dá vědět seznamu naučeného', async () => {
    const poNauceni = vi.fn();
    const { odpoved } = await odpovedNa('Čím myjeme podlahy ve sklepě?', { poNauceni });
    expect(within(odpoved).queryByLabelText('Jak je to správně')).toBeNull();
    fireEvent.click(within(odpoved).getByRole('button', { name: /Opravit \/ doplnit/ }));
    expect((within(odpoved).getByLabelText(/Název/) as HTMLInputElement).value).toBe('Čím myjeme podlahy ve sklepě?');
    fireEvent.change(within(odpoved).getByLabelText('Jak je to správně'), { target: { value: 'Pěnou a dezinfekce až po oplachu.' } });
    fireEvent.click(within(odpoved).getByRole('button', { name: 'Uložit opravu' }));
    await waitFor(() => expect(zapisZkusenost).toHaveBeenCalledWith({
      typ: 'postup', nazev: 'Čím myjeme podlahy ve sklepě?', text: 'Pěnou a dezinfekce až po oplachu.', oblasti: [], uroven: 3, zdroj: 'oprava odpovědi AI sládka',
    }));
    await waitFor(() => expect(within(odpoved).getByRole('status').textContent).toContain('Oprava uložená'));
    expect(within(odpoved).queryByLabelText('Jak je to správně')).toBeNull();
    expect(poNauceni).toHaveBeenCalledTimes(1);
  });

  it('Zrušit formulář zavře a nic neuloží; druhé klepnutí na tlačítko ho zavře taky', async () => {
    const { odpoved } = await odpovedNa('Čím myjeme podlahy?');
    const tlacitko = within(odpoved).getByRole('button', { name: /Opravit \/ doplnit/ });
    fireEvent.click(tlacitko);
    expect(tlacitko.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(odpoved).getByRole('button', { name: 'Zrušit' }));
    expect(within(odpoved).queryByLabelText('Jak je to správně')).toBeNull();
    fireEvent.click(tlacitko);
    fireEvent.click(tlacitko);
    expect(within(odpoved).queryByLabelText('Jak je to správně')).toBeNull();
    expect(zapisZkusenost).not.toHaveBeenCalled();
  });

  it('čtenář opravovat ani učit nemůže — tlačítka nevidí', async () => {
    const { odpoved } = await odpovedNa('Čím myjeme podlahy?', { role: 'cte' });
    expect(within(odpoved).queryByRole('button', { name: /Opravit \/ doplnit/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Naučit tohle/ })).toBeNull();
  });
});

describe('„Naučit tohle“ pod vlastní zprávou', () => {
  it('předvyplní text zprávy, po úpravě ho uloží a potvrdí „Naučeno“', async () => {
    const poNauceni = vi.fn();
    await odpovedNa('Pamatuj si, že tank 7 má vadný teploměr.', { poNauceni, role: 'prispiva' });
    fireEvent.click(screen.getByRole('button', { name: /Naučit tohle/ }));
    const pole = screen.getByLabelText('Co si má AI sládek zapamatovat?') as HTMLTextAreaElement;
    expect(pole.value).toBe('Pamatuj si, že tank 7 má vadný teploměr.');
    fireEvent.change(pole, { target: { value: 'Tank 7 má vadný teploměr.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Naučit' }));
    await waitFor(() => expect(zapisZkusenost).toHaveBeenCalledWith({
      typ: 'provozni_zkusenost', nazev: 'Tank 7 má vadný teploměr', text: 'Tank 7 má vadný teploměr.', oblasti: [], uroven: 4, zdroj: 'naučeno v AI sládkovi',
    }));
    await waitFor(() => expect(screen.getByText('Naučeno')).toBeTruthy());
    expect(screen.queryByLabelText('Co si má AI sládek zapamatovat?')).toBeNull();
    expect(poNauceni).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Tvoje otázka').textContent).toBe('Pamatuj si, že tank 7 má vadný teploměr.');
  });

  it('rozepsaný text přežije návrat do appky (otázka mezitím dostane id ze serveru)', async () => {
    await odpovedNa('Tank 7 má vadný teploměr.');
    fireEvent.click(screen.getByRole('button', { name: /Naučit tohle/ }));
    fireEvent.change(screen.getByLabelText('Co si má AI sládek zapamatovat?'), { target: { value: 'Tank 7 má vadný teploměr — měřit ručně.' } });
    nactiKonverzaci.mockResolvedValue({ stav: 'ok', data: { id: KID, nazev: 'Tank 7', problemId: null, zpravy: [
      zprava('33333333-3333-4333-8333-333333333333', 'uzivatel', 'Tank 7 má vadný teploměr.'), zprava(ZID, 'asistent', 'Rozumím.'),
    ] } });
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(nactiKonverzaci).toHaveBeenCalledWith(KID));
    await waitFor(() => expect(screen.getByText('Rozumím.')).toBeTruthy());
    expect((screen.getByLabelText('Co si má AI sládek zapamatovat?') as HTMLTextAreaElement).value).toBe('Tank 7 má vadný teploměr — měřit ručně.');
  });

  it('jiná konverzace rozepsaný formulář nepřevezme (otevřená z historie začíná čistě)', async () => {
    konverzace = [{ id: 'cccccccc-0000-4000-8000-000000000009', nazev: 'Starší otázka', problemId: null, upraveno: '2026-11-20T10:00:00Z', zprav: 2, cekaClaude: false }];
    await odpovedNa('Tank 7 má vadný teploměr.');
    fireEvent.click(screen.getByRole('button', { name: /Naučit tohle/ }));
    expect(screen.getByLabelText('Co si má AI sládek zapamatovat?')).toBeTruthy();
    nactiKonverzaci.mockResolvedValue({ stav: 'ok', data: { id: 'cccccccc-0000-4000-8000-000000000009', nazev: 'Starší otázka', problemId: null, zpravy: [
      zprava('44444444-4444-4444-8444-444444444444', 'uzivatel', 'Jak dlouho kvasíme?'), zprava('55555555-5555-4555-8555-555555555555', 'asistent', 'Sedm dní.'),
    ] } });
    fireEvent.click(screen.getByRole('button', { name: /Historie/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Starší otázka/ }));
    await waitFor(() => expect(screen.getByLabelText('Tvoje otázka').textContent).toBe('Jak dlouho kvasíme?'));
    expect(screen.queryByLabelText('Co si má AI sládek zapamatovat?')).toBeNull();
    // A nová otázka taky.
    fireEvent.click(screen.getByRole('button', { name: /Naučit tohle/ }));
    expect((screen.getByLabelText('Co si má AI sládek zapamatovat?') as HTMLTextAreaElement).value).toBe('Jak dlouho kvasíme?');
    fireEvent.click(screen.getByRole('button', { name: /Nová otázka/ }));
    expect(screen.queryByLabelText('Co si má AI sládek zapamatovat?')).toBeNull();
  });

  it('chyba uložení zůstane ve formuláři (nic se netváří jako naučené)', async () => {
    zapisZkusenost.mockResolvedValue({ stav: 'chyba', zprava: 'Zkušenost smí zapsat přispěvatel nebo správce.' });
    await odpovedNa('Tank 7 má vadný teploměr.');
    fireEvent.click(screen.getByRole('button', { name: /Naučit tohle/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Naučit' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Zkušenost smí zapsat přispěvatel nebo správce.');
    expect(screen.queryByText('Naučeno')).toBeNull();
    expect(screen.getByLabelText('Co si má AI sládek zapamatovat?')).toBeTruthy();
  });
});

describe('úvod chatu', () => {
  it('říká, že AI sládek používá to, co ho v záložce Naučit naučíte', async () => {
    render(<BibleChat otevri={() => {}} role="cte" />);
    await screen.findByText(/Útrata za AI tento měsíc/);
    expect(screen.getByText(/Co ho naučíte v záložce „Naučit“ \(nebo opravou odpovědi\), přiloží si ke každé otázce/)).toBeTruthy();
  });
});
