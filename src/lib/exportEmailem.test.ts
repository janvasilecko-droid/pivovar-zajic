// Export do Excelu e-mailem (2. 12. 2026: „rovnou poslat na mail účetní a sobě").
import { beforeEach, describe, expect, it, vi } from 'vitest';
import XLSX from 'xlsx-js-style';

const h = vi.hoisted(() => ({ token: 'tok-1' as string | null }));
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: h.token ? { access_token: h.token } : null } })) } },
}));

import { kamToPujde, posliExportEmailem, sesitKOdeslani, stavEmailu, ulozNastaveniEmailu, posliZkusebniEmail } from './exportEmailem';
import type { ListExportu } from './mesicniExport';
import type { ObalPrehled } from './prehledVydeje';

const OBALY: ObalPrehled[] = [{ id: 'k50', label: 'KEG 50 l', kind: 'keg', volume_l: 50 }];
const LISTY: ListExportu[] = [
  { nazev: 'Stáčení KEG', varianta: 'staceni_keg', radky: [{ entry_date: '2026-11-04', beer_name: '12° Světlá', package_id: 'k50', quantity: 12, tank: '6' }] },
];
const vstup = { listy: LISTY, obaly: OBALY, od: '2026-11-01', do: '2026-11-30' };

const fetchMock = vi.fn();
const odpoved = (status: number, telo: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => telo }) as unknown as Response;

beforeEach(() => {
  h.token = 'tok-1';
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('sesitKOdeslani', () => {
  it('stejný sešit jako ke stažení, v base64, se správným názvem', async () => {
    const s = (await sesitKOdeslani(vstup))!;
    expect(s.nazev).toBe('Zapisy_pivovar_2026-11.xlsx');
    const wb = XLSX.read(s.base64, { type: 'base64' });
    expect(wb.SheetNames).toEqual(['Stáčení KEG']);
    expect(wb.Sheets['Stáčení KEG'].B3.v).toBe('12° Světlá');
  });

  it('jeden list → název souboru po něm; bez dat → null', async () => {
    expect((await sesitKOdeslani({ ...vstup, jedinyList: 'Stáčení KEG' }))!.nazev).toBe('Stáčení_KEG_2026-11.xlsx');
    expect(await sesitKOdeslani({ ...vstup, listy: [{ ...LISTY[0], radky: [] }] })).toBeNull();
  });
});

describe('volání serveru', () => {
  it('posliExportEmailem pošle sešit, období, listy a počet řádků s přihlášením', async () => {
    fetchMock.mockResolvedValue(odpoved(200, { ok: true, prijemci: ['ucetni@firma.cz', 'ja@gmail.com'] }));
    const r = await posliExportEmailem(vstup, ['Stáčení KEG'], 1);
    expect(r).toEqual({ prijemci: ['ucetni@firma.cz', 'ja@gmail.com'], nazev: 'Zapisy_pivovar_2026-11.xlsx' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/functions\/v1\/posli-export$/);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok-1');
    const telo = JSON.parse(init.body);
    expect(telo).toMatchObject({ akce: 'posli', od: '2026-11-01', do: '2026-11-30', listy: ['Stáčení KEG'], radku: 1 });
    expect(telo.soubor.nazev).toBe('Zapisy_pivovar_2026-11.xlsx');
    expect(XLSX.read(telo.soubor.base64, { type: 'base64' }).SheetNames).toEqual(['Stáčení KEG']);
  });

  it('bez dat se nic neposílá', async () => {
    expect(await posliExportEmailem({ ...vstup, listy: [] }, [], 0)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('chyba ze serveru přijde jako věta ze serveru', async () => {
    fetchMock.mockResolvedValue(odpoved(502, { error: 'Server smtp.gmail.com odmítl přihlášení.', krok: 'prihlaseni', kod: 535 }));
    await expect(posliExportEmailem(vstup, [], 1)).rejects.toThrow('Server smtp.gmail.com odmítl přihlášení.');
  });

  it('nečitelná chyba: řekne kód; bez spojení a bez přihlášení: srozumitelně', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, json: async () => { throw new Error('ne json'); } } as unknown as Response);
    await expect(stavEmailu()).rejects.toThrow('Server odpověděl chybou 503.');
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(stavEmailu()).rejects.toThrow('Bez spojení se serverem. Zkus to znovu, až bude signál.');
    h.token = null;
    await expect(stavEmailu()).rejects.toThrow('Nejsi přihlášený');
  });

  it('stav, nastavení a zkouška posílají správnou akci', async () => {
    fetchMock.mockResolvedValue(odpoved(200, { nastaveno: true, komu: ['a@b.cz'], kopie: [], jeAdmin: true }));
    await stavEmailu();
    await ulozNastaveniEmailu({ odesilatel: 'ja@gmail.com', server: 'smtp.gmail.com', komu: 'a@b.cz', kopie: '', heslo: 'x' });
    await posliZkusebniEmail();
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).akce)).toEqual(['stav', 'nastav', 'zkouska']);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ akce: 'nastav', odesilatel: 'ja@gmail.com', server: 'smtp.gmail.com', komu: 'a@b.cz', kopie: '', heslo: 'x' });
  });
});

describe('kamToPujde', () => {
  it('Komu a kopie', () => {
    expect(kamToPujde({ komu: ['ucetni@firma.cz'], kopie: ['ja@gmail.com'] })).toBe('ucetni@firma.cz · kopie: ja@gmail.com');
    expect(kamToPujde({ komu: ['a@b.cz', 'c@d.cz'], kopie: [] })).toBe('a@b.cz, c@d.cz');
  });
});
