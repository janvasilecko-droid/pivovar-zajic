// „Načíst objednávku z fotky": co okno udělá, když čtení fotky nevyjde, a když ji přečte jen záloha.
// 30. 11. 2026, majitel poslal snímek: „Čtení z fotky selhalo: HTTP 502: Gemini nepřečetl fotku
// (ani po opakování)". Z okna nešlo poznat proč, fotku bylo potřeba vybrat znovu (a appka pak
// radila tutéž fotku přeskočit jako „už nahranou") a příčina se nikam nezapsala.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Beer, Package, Place } from '../lib/supabase';

const h = vi.hoisted(() => ({ zalogujANahlas: vi.fn(), nahlasChybu: vi.fn() }));

vi.mock('../lib/orderParser', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/orderParser')>()),
  loadAliasMap: async () => ({ beer: new Map(), package: new Map() }),
  loadPlaceAliasMap: async () => new Map(),
  savePlaceAlias: vi.fn(async () => {}),
}));
vi.mock('../lib/zvyklostiOdberatele', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/zvyklostiOdberatele')>()),
  nactiZvyklosti: async () => null,
}));
vi.mock('../lib/businessDate', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/businessDate')>()),
  businessDateISO: () => '2026-11-30',
}));
vi.mock('../lib/functionAuth', () => ({ authenticatedFunctionHeaders: async () => ({ 'Content-Type': 'application/json' }) }));
vi.mock('../lib/chybyHlaseni', () => ({ zalogujANahlas: h.zalogujANahlas, nahlasChybu: h.nahlasChybu }));
vi.mock('./PhotoReviewPane', () => ({ PhotoReviewPane: () => null }));

import { ImportFromImage } from './ImportFromImage';

const PIVA = [{ id: 'b12', name: '12° Světlá', degree: '12°' }] as unknown as Beer[];
const OBALY = [{ id: 'k50', label: 'KEG 50l' }] as unknown as Package[];
const MISTA = [{ id: 'p1', name: 'Restaurace' }] as unknown as Place[];

const NESTIHL = 'Gemini fotku nestihl přečíst včas — server dává jednomu čtení asi minutu. Zkus to znovu; pomůže fotku oříznout jen na řádky, které se mají přečíst.';
const CHYBA_502 = {
  status: 502,
  telo: { error: NESTIHL, _chyby: ['gemini gemini-3.5-flash: TimeoutError'], _souhrn: 'gemini-3.5-flash: nestihl; přepis 14 ř.', _trvalo_ms: 58_100 },
};
const POLOZKY = [{ quantity: 2, degree: '12°', beer_name: '12° Světlá', package_label: 'KEG 50l', raw_line: '2x50 12', place_name: 'Restaurace' }];
const PRECTENO = { status: 200, telo: { items: POLOZKY, raw_text: 'Restaurace\n2x50 12', place_name: 'Restaurace', _zalozni: false, _cetl: { model: 'gemini-3.5-flash', zpusob: 'dukladne' } } };

/** Napodobená funkce čtení: odpovědi jdou po řadě; těla požadavků se sbírají. */
function server(odpovedi: { status: number; telo: unknown }[]) {
  const tela: Record<string, unknown>[] = [];
  const fronta = [...odpovedi];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
    tela.push(JSON.parse(init.body));
    const o = fronta.shift() ?? { status: 500, telo: { error: 'test: nečekané volání' } };
    return new Response(JSON.stringify(o.telo), { status: o.status });
  }));
  return tela;
}

const fotka = (jmeno = 'vydejka.jpg', typ = 'image/jpeg', obsah = [1, 2, 3, 4]) => new File([new Uint8Array(obsah)], jmeno, { type: typ, lastModified: 1_764_500_000_000 });
const OTISK = 'vydejka.jpg|4|1764500000000';
const zapamatovane = () => JSON.parse(localStorage.getItem('imported_photo_fps_v1') || '[]') as string[];

function otevri(soubory: File[]) {
  return render(
    <ImportFromImage
      beers={PIVA} packages={OBALY} places={MISTA} existing={[]} targetLabel={null}
      initialFiles={soubory} onClose={vi.fn()} onImport={vi.fn()}
    />,
  );
}

beforeEach(() => {
  localStorage.clear();
  h.zalogujANahlas.mockClear();
  h.nahlasChybu.mockClear();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('ImportFromImage — čtení fotky selhalo', () => {
  it('ukáže větu ze serveru (bez holého kódu), podrobnosti a „Zkusit znovu"; příčinu zapíše mezi chyby appky', async () => {
    server([CHYBA_502]);
    otevri([fotka()]);
    const chyba = await screen.findByRole('alert');
    expect(chyba.textContent).toContain(`Čtení z fotky selhalo: ${NESTIHL}`);
    expect(chyba.textContent).not.toContain('HTTP 502');
    expect(chyba.textContent).toContain('Podrobnosti: gemini-3.5-flash: nestihl; přepis 14 ř. · 58 s');
    expect(screen.getByRole('button', { name: /Zkusit znovu/ })).toBeTruthy();
    expect(h.zalogujANahlas).toHaveBeenCalledTimes(1);
    const [kde, chybaHlaseni] = h.zalogujANahlas.mock.calls[0] as [string, Error];
    expect(kde).toBe('čtení fotky objednávky');
    expect(chybaHlaseni.message).toBe(`Čtení fotky objednávky: HTTP 502 — ${NESTIHL} | gemini-3.5-flash: nestihl; přepis 14 ř. · 58 s`);
  });

  it('fotka, která se nepřečetla, se nepamatuje jako „už nahraná" (jinak by appka při novém pokusu radila ji přeskočit)', async () => {
    server([CHYBA_502]);
    otevri([fotka()]);
    await screen.findByRole('alert');
    expect(zapamatovane()).toEqual([]);
  });

  it('„Zkusit znovu" pošle tutéž fotku bez nového výběru; po přečtení chyba zmizí, položky jsou v kontrole a fotka se zapamatuje', async () => {
    const tela = server([CHYBA_502, PRECTENO]);
    otevri([fotka()]);
    fireEvent.click(await screen.findByRole('button', { name: /Zkusit znovu/ }));
    await screen.findByLabelText(/Zkontroloval jsem data/);
    expect(tela).toHaveLength(2);
    expect(tela[1].imageBase64).toBe(tela[0].imageBase64);
    expect(String(tela[0].imageBase64).length).toBeGreaterThan(0);
    expect(tela[1].imageMimeType).toBe('image/jpeg');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: /Zkusit znovu/ })).toBeNull();
    expect(zapamatovane()).toEqual([OTISK]);
    expect(h.zalogujANahlas).toHaveBeenCalledTimes(1);
    expect(h.nahlasChybu).not.toHaveBeenCalled();
  });

  it('po přečtení se „Zkusit znovu" ani staré podrobnosti nevrátí s jinou chybou (nezaškrtnutá kontrola)', async () => {
    server([CHYBA_502, PRECTENO]);
    otevri([fotka()]);
    fireEvent.click(await screen.findByRole('button', { name: /Zkusit znovu/ }));
    await screen.findByLabelText(/Zkontroloval jsem data/);
    fireEvent.click(screen.getByRole('button', { name: /^Importovat/ }));
    const chyby = await screen.findAllByText(/Zaškrtni prosím/);
    expect(chyby.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Zkusit znovu/ })).toBeNull();
    expect(screen.queryByText(/Podrobnosti:/)).toBeNull();
  });

  it('ze dvou fotek se znovu čte jen ta, která se nepřečetla', async () => {
    const tela = server([PRECTENO, CHYBA_502, { ...PRECTENO, telo: { ...PRECTENO.telo, items: [{ ...POLOZKY[0], quantity: 5, raw_line: '5x50 12' }], raw_text: 'Restaurace\n5x50 12 druhá fotka' } }]);
    otevri([fotka('prvni.jpg', 'image/jpeg', [1, 2, 3, 4]), fotka('druha.jpg', 'image/jpeg', [9, 8, 7, 6, 5])]);
    fireEvent.click(await screen.findByRole('button', { name: /Zkusit znovu/ }));
    await waitFor(() => expect(tela).toHaveLength(3));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(tela[0].imageBase64).not.toBe(tela[1].imageBase64);
    expect(tela[2].imageBase64).toBe(tela[1].imageBase64);
    // Počítá se zvlášť pro každou fotku: první se přečetla napoprvé, druhá jde podruhé.
    expect([tela[0].kolo, tela[1].kolo, tela[2].kolo]).toEqual([undefined, undefined, 1]);
    expect(zapamatovane().sort()).toEqual(['druha.jpg|5|1764500000000', 'prvni.jpg|4|1764500000000']);
  });

  it('nový pokus zase selže: tlačítko zůstává a podrobnosti jsou z posledního pokusu', async () => {
    const druha = { status: 502, telo: { error: 'Gemini je teď přetížený. Zkus to za chvíli znovu.', _souhrn: 'gemini-3.5-flash: HTTP 503 ×4', _trvalo_ms: 41_000 } };
    const tela = server([CHYBA_502, druha, CHYBA_502, PRECTENO]);
    const { container } = otevri([fotka()]);
    fireEvent.click(await screen.findByRole('button', { name: /Zkusit znovu/ }));
    await waitFor(() => expect(tela).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Gemini je teď přetížený'));

    expect(screen.getByRole('alert').textContent).toContain('Podrobnosti: gemini-3.5-flash: HTTP 503 ×4 · 41 s');
    expect(screen.getByRole('alert').textContent).not.toContain('nestihl');
    expect(screen.getByRole('button', { name: /Zkusit znovu/ })).toBeTruthy();
    expect(zapamatovane()).toEqual([]);
    // Každý další pokus o tutéž fotku říká serveru, kolikátý je — ten pak zkusí jiné náhradní verze modelu.
    expect('kolo' in tela[0]).toBe(false);
    expect(tela[1].kolo).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /Zkusit znovu/ }));
    await waitFor(() => expect(tela).toHaveLength(3));
    expect(tela[2].kolo).toBe(2);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('nestihl přečíst včas'));
    // Pokusy se počítají pro každou fotku zvlášť: nově přidaná fotka jde jako první pokus.
    const pole = container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(pole, { target: { files: [fotka('jina.jpg', 'image/jpeg', [5, 5, 5])] } });
    await waitFor(() => expect(tela).toHaveLength(4));
    expect('kolo' in tela[3]).toBe(false);
  });

  it('chyba bez věty ze serveru (ukončené volání 546): srozumitelná věta, bez podrobností', async () => {
    server([{ status: 546, telo: { code: 'WORKER_LIMIT', message: 'Function failed' } }]);
    otevri([fotka()]);
    const chyba = await screen.findByRole('alert');
    expect(chyba.textContent).toContain('Čtení z fotky selhalo: Server čtení ukončil dřív, než doběhlo.');
    expect(chyba.textContent).not.toContain('Podrobnosti');
    expect(screen.getByRole('button', { name: /Zkusit znovu/ })).toBeTruthy();
  });

  it('serveru se pošle typ obrázku podle dat (PNG zůstane PNG)', async () => {
    const tela = server([PRECTENO]);
    otevri([fotka('snimek.png', 'image/png')]);
    await screen.findByLabelText(/Zkontroloval jsem data/);
    expect(tela[0].imageMimeType).toBe('image/png');
  });
});

describe('ImportFromImage — fotku přečetla jen záloha', () => {
  const ZALOHA = {
    status: 200,
    telo: {
      ...PRECTENO.telo, _zalozni: true, _cetl: { model: 'gemini-3.5-flash', zpusob: 'rychle' },
      _souhrn: 'gemini-3.5-flash: nestihl; gemini-flash-latest: nestihl', _trvalo_ms: 58_020,
    },
  };

  it('nad položkami je upozornění, ať se zkontroluje každý řádek; událost se zapíše (bez chybové hlášky)', async () => {
    server([ZALOHA]);
    otevri([fotka()]);
    await screen.findByLabelText(/Zkontroloval jsem data/);
    const upozorneni = screen.getByRole('status');
    expect(upozorneni.textContent).toContain('Fotku četlo jen rychlé čtení — důkladné to do minuty nestihlo. Zkontroluj každý řádek proti fotce');
    expect(upozorneni.textContent).not.toContain('Fotka 1:');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.nahlasChybu).toHaveBeenCalledTimes(1);
    const [druh, chyba] = h.nahlasChybu.mock.calls[0] as [string, Error];
    expect(druh).toBe('odchycena');
    expect(chyba.message).toBe('Čtení fotky objednávky: četla záloha (rychle, gemini-3.5-flash) | gemini-3.5-flash: nestihl; gemini-flash-latest: nestihl · 58 s');
    expect(h.zalogujANahlas).not.toHaveBeenCalled();
    expect(zapamatovane()).toEqual([OTISK]);
  });

  it('důkladně přečtená fotka upozornění nemá a nic se nezapisuje', async () => {
    server([PRECTENO]);
    otevri([fotka()]);
    await screen.findByLabelText(/Zkontroloval jsem data/);
    expect(screen.queryByRole('status')).toBeNull();
    expect(h.nahlasChybu).not.toHaveBeenCalled();
    expect(h.zalogujANahlas).not.toHaveBeenCalled();
  });

  it('dvě fotky, záloha četla jen druhou: upozornění říká kterou', async () => {
    server([PRECTENO, { ...ZALOHA, telo: { ...ZALOHA.telo, items: [{ ...POLOZKY[0], quantity: 3, raw_line: '3x50 12' }], raw_text: 'Restaurace\n3x50 12 jiná fotka' } }]);
    otevri([fotka('prvni.jpg'), fotka('druha.jpg')]);
    await screen.findByLabelText(/Zkontroloval jsem data/);
    const upozorneni = await screen.findByRole('status');
    expect(upozorneni.textContent).toContain('Fotka 2: Fotku četlo jen rychlé čtení');
    expect(upozorneni.textContent).not.toContain('Fotka 1:');
  });
});
