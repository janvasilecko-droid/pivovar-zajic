// Tlačítko „Odeslat e-mailem" a nastavení (2. 12. 2026: Export do Excelu
// „rovnou poslat na mail účetní a sobě").
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  stav: vi.fn(), uloz: vi.fn(), posli: vi.fn(), zkouska: vi.fn(),
  potvrd: vi.fn(async () => true), uspech: vi.fn(), chyba: vi.fn(), varovani: vi.fn(),
}));
vi.mock('../lib/exportEmailem', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/exportEmailem')>()),
  stavEmailu: h.stav, ulozNastaveniEmailu: h.uloz, posliExportEmailem: h.posli, posliZkusebniEmail: h.zkouska,
}));
vi.mock('../lib/toast', () => ({ potvrd: h.potvrd, uspech: h.uspech, chyba: h.chyba, varovani: h.varovani, oznam: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getSession: vi.fn() } } }));

import { EmailExportu } from './EmailExportu';
import type { MesicniExportVstup } from '../lib/mesicniExport';

const VSTUP: MesicniExportVstup = { listy: [], obaly: [], od: '2026-11-01', do: '2026-11-30' };
const NASTAVENO = { nastaveno: true, komu: ['ucetni@firma.cz'], kopie: ['ja@gmail.com'], jeAdmin: false };
const ADMIN_NENASTAVENO = { nastaveno: false, komu: [], kopie: [], jeAdmin: true, odesilatel: '', server: '', maHeslo: false };

function vykresli(radku = 159) {
  return render(<EmailExportu vstup={VSTUP} listy={['Odběr personál', 'Stáčení KEG']} radku={radku} nazevSouboru="Zapisy_pivovar_2026-11.xlsx" popisObdobi="listopad 2026" />);
}
const tlacitko = () => screen.getByRole('button', { name: /Odeslat e-mailem|Odesílám/ }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  h.potvrd.mockResolvedValue(true);
});

describe('EmailExportu', () => {
  it('nastavený e-mail: řekne, kam to půjde; po potvrzení pošle a ohlásí příjemce', async () => {
    h.stav.mockResolvedValue(NASTAVENO);
    h.posli.mockResolvedValue({ prijemci: ['ucetni@firma.cz', 'ja@gmail.com'], nazev: 'Zapisy_pivovar_2026-11.xlsx' });
    vykresli();
    expect(await screen.findByText('ucetni@firma.cz · kopie: ja@gmail.com')).toBeTruthy();
    expect(tlacitko().disabled).toBe(false);
    // Kdo není správce, nastavení nevidí.
    expect(screen.queryByRole('button', { name: /Nastavit e-mail/ })).toBeNull();
    fireEvent.click(tlacitko());
    await waitFor(() => expect(h.posli).toHaveBeenCalledTimes(1));
    expect(h.potvrd.mock.calls[0][0]).toBe('Poslat sešit Zapisy_pivovar_2026-11.xlsx (listopad 2026, 159 řádků) e-mailem?\n\nKomu: ucetni@firma.cz · kopie: ja@gmail.com');
    expect(h.posli).toHaveBeenCalledWith(VSTUP, ['Odběr personál', 'Stáčení KEG'], 159);
    await waitFor(() => expect(h.uspech).toHaveBeenCalledWith('Odesláno: Zapisy_pivovar_2026-11.xlsx → ucetni@firma.cz, ja@gmail.com'));
  });

  it('po „ne" se nic neodešle', async () => {
    h.stav.mockResolvedValue(NASTAVENO);
    h.potvrd.mockResolvedValue(false);
    vykresli();
    await screen.findByText(/ucetni@firma.cz/);
    fireEvent.click(tlacitko());
    await waitFor(() => expect(h.potvrd).toHaveBeenCalled());
    expect(h.posli).not.toHaveBeenCalled();
  });

  it('chyba odeslání se ukáže s větou ze serveru (déle, ať se dá přečíst)', async () => {
    h.stav.mockResolvedValue(NASTAVENO);
    const e = new Error('Server smtp.gmail.com odmítl přihlášení.');
    h.posli.mockRejectedValue(e);
    vykresli();
    await screen.findByText(/ucetni@firma.cz/);
    fireEvent.click(tlacitko());
    await waitFor(() => expect(h.chyba).toHaveBeenCalledWith(e, { trvani: 15000 }));
    expect(tlacitko().disabled).toBe(false);
  });

  it('nenastavený e-mail: tlačítko nejde zmáčknout; správce vidí „Nastavit e-mail", ostatní ne', async () => {
    h.stav.mockResolvedValue({ ...ADMIN_NENASTAVENO, jeAdmin: false });
    const { unmount } = vykresli();
    expect(await screen.findByText('E-mail ještě není nastavený — nastaví ho správce.')).toBeTruthy();
    expect(tlacitko().disabled).toBe(true);
    unmount();
    h.stav.mockResolvedValue(ADMIN_NENASTAVENO);
    vykresli();
    expect(await screen.findByText(/nastav, ze které schránky a komu se má posílat/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Nastavit e-mail/ })).toBeTruthy();
  });

  it('bez řádků se posílat nedá; když se nastavení nenačte, řekne proč', async () => {
    h.stav.mockResolvedValue(NASTAVENO);
    const { unmount } = vykresli(0);
    await screen.findByText(/ucetni@firma.cz/);
    expect(tlacitko().disabled).toBe(true);
    unmount();
    h.stav.mockRejectedValue(new Error('Bez spojení se serverem.'));
    vykresli();
    expect(await screen.findByText('Nastavení e-mailu se nenačetlo: Bez spojení se serverem.')).toBeTruthy();
    expect(tlacitko().disabled).toBe(true);
  });
});

describe('Nastavit e-mail (správce)', () => {
  async function otevriNastaveni(stav = ADMIN_NENASTAVENO) {
    h.stav.mockResolvedValue(stav);
    vykresli();
    fireEvent.click(await screen.findByRole('button', { name: /Nastavit e-mail/ }));
    expect(screen.getByText('Nastavit e-mail exportu')).toBeTruthy();
    // Okno je sdílený Modal bez role „dialog" — vše podstatné je v jeho formuláři.
    return screen.getByLabelText('Tvoje schránka (odesílatel)').closest('form') as HTMLElement;
  }

  it('server se doplní podle schránky; uložení pošle vše a heslo z pole hned smaže', async () => {
    const okno = await otevriNastaveni();
    const pole = (popis: string) => within(okno).getByLabelText(popis) as HTMLInputElement;
    fireEvent.change(pole('Tvoje schránka (odesílatel)'), { target: { value: 'ja@gmail.com' } });
    expect(pole('Poštovní server').value).toBe('smtp.gmail.com');
    fireEvent.change(pole('Heslo pro aplikace'), { target: { value: 'abcd efgh ijkl mnop' } });
    fireEvent.change(pole('Komu (účetní)'), { target: { value: 'ucetni@firma.cz' } });
    fireEvent.change(pole('Kopie (sobě)'), { target: { value: 'ja@gmail.com' } });
    // Zkouška jde až po uložení.
    expect((within(okno).getByRole('button', { name: 'Poslat zkoušku mně' }) as HTMLButtonElement).disabled).toBe(true);
    h.uloz.mockResolvedValue({ ...NASTAVENO, jeAdmin: true, odesilatel: 'ja@gmail.com', server: 'smtp.gmail.com', maHeslo: true });
    fireEvent.click(within(okno).getByRole('button', { name: 'Uložit' }));
    await waitFor(() => expect(h.uloz).toHaveBeenCalledWith({ odesilatel: 'ja@gmail.com', server: 'smtp.gmail.com', komu: 'ucetni@firma.cz', kopie: 'ja@gmail.com', heslo: 'abcd efgh ijkl mnop' }));
    await waitFor(() => expect(pole('Heslo pro aplikace').value).toBe(''));
    expect((within(okno).getByRole('button', { name: 'Poslat zkoušku mně' }) as HTMLButtonElement).disabled).toBe(false);
    // Hlavní obrazovka už ukazuje, kam to půjde.
    expect(screen.getByText('ucetni@firma.cz · kopie: ja@gmail.com')).toBeTruthy();
  });

  it('ručně přepsaný server zůstane, i když se změní schránka', async () => {
    const okno = await otevriNastaveni();
    const pole = (popis: string) => within(okno).getByLabelText(popis) as HTMLInputElement;
    fireEvent.change(pole('Poštovní server'), { target: { value: 'smtp.pivovar.cz' } });
    fireEvent.change(pole('Tvoje schránka (odesílatel)'), { target: { value: 'ja@seznam.cz' } });
    expect(pole('Poštovní server').value).toBe('smtp.pivovar.cz');
  });

  it('chyba uložení i zkoušky se ukáže v okně', async () => {
    const okno = await otevriNastaveni({ ...ADMIN_NENASTAVENO, nastaveno: true, maHeslo: true, odesilatel: 'ja@gmail.com', server: 'smtp.gmail.com', komu: ['a@b.cz'] });
    expect((within(okno).getByLabelText('Heslo pro aplikace') as HTMLInputElement).placeholder).toBe('uložené — vyplň jen při změně');
    h.zkouska.mockRejectedValue(new Error('Server smtp.gmail.com odmítl přihlášení.'));
    fireEvent.click(within(okno).getByRole('button', { name: 'Poslat zkoušku mně' }));
    expect((await within(okno).findByRole('alert')).textContent).toBe('Server smtp.gmail.com odmítl přihlášení.');
    h.uloz.mockRejectedValue(new Error('Vyplň aspoň jednu adresu do „Komu" (účetní).'));
    fireEvent.click(within(okno).getByRole('button', { name: 'Uložit' }));
    await waitFor(() => expect(within(okno).getByRole('alert').textContent).toBe('Vyplň aspoň jednu adresu do „Komu" (účetní).'));
  });

  it('povedená zkouška ohlásí, kam odešla', async () => {
    const okno = await otevriNastaveni({ ...ADMIN_NENASTAVENO, nastaveno: true, maHeslo: true, odesilatel: 'ja@gmail.com', server: 'smtp.gmail.com', komu: ['a@b.cz'] });
    h.zkouska.mockResolvedValue({ prijemci: ['ja@gmail.com'] });
    fireEvent.click(within(okno).getByRole('button', { name: 'Poslat zkoušku mně' }));
    await waitFor(() => expect(h.uspech).toHaveBeenCalledWith('Zkušební e-mail odešel na ja@gmail.com — podívej se do schránky.', { trvani: 10000 }));
  });
});
