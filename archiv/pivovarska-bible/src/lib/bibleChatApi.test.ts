// @vitest-environment node
// AI sládek — klient appky: čtení odpovědi po řádcích, převod dat, chyby.
// Jen vymyšlené krátké věty — žádný text skutečných knih (repo je veřejné).
import { beforeEach, describe, expect, it, vi } from 'vitest';

let odpovedApi: unknown = { ok: true, data: {} };
const volaniApi: Record<string, unknown>[] = [];
vi.mock('./bibleKlient', () => ({
  BIBLE_URL: 'https://cegrelgvkygcatupqwrx.supabase.co',
  chybaBible: (kod: string, zprava: string, status = 0) => ({ ok: false, chyba: { kod, zprava, status } }),
  tokenPrihlaseni: async () => ({ token: 'tok' }),
  volejBibli: async (_f: string, telo: Record<string, unknown>) => { volaniApi.push(telo); return odpovedApi; },
}));

import {
  cekajiciNaClauda, nactiKonverzace, nactiKonverzaci, nactiStavChatu, udalostZRadku, usdText, zalozDotazClaude, zdrojZDat, zeptejSe,
  type UdalostChatu,
} from './bibleChatApi';

const ID = '11111111-2222-3333-4444-555555555555';
const KID = '99999999-8888-7777-6666-555555555555';

function proud(kusy: string[], hlavicky: Record<string, string> = { 'Content-Type': 'application/x-ndjson; charset=utf-8' }, status = 200) {
  const enc = new TextEncoder();
  const telo = new ReadableStream<Uint8Array>({
    start(c) { for (const k of kusy) c.enqueue(enc.encode(k)); c.close(); },
  });
  return new Response(telo, { status, headers: hlavicky });
}

beforeEach(() => { volaniApi.length = 0; vi.unstubAllGlobals(); });

describe('události odpovědi', () => {
  it('rozpozná řádky, vadné a neznámé zahodí', () => {
    expect(udalostZRadku(JSON.stringify({ typ: 'start', konverzace_id: KID }))).toEqual({ typ: 'start', konverzaceId: KID });
    expect(udalostZRadku('{"typ":"krok","popis":"Hledám v knihách"}')).toEqual({ typ: 'krok', popis: 'Hledám v knihách' });
    expect(udalostZRadku('{"typ":"mezikrok"}')).toEqual({ typ: 'mezikrok' });
    expect(udalostZRadku('{"typ":"start","konverzace_id":"x"}')).toBeNull();
    expect(udalostZRadku('{"typ":"neco"}')).toBeNull();
    expect(udalostZRadku('nejson')).toBeNull();
    expect(udalostZRadku(JSON.stringify({ typ: 'chyba' }))).toEqual({ typ: 'chyba', kod: 'chyba', zprava: 'Něco se pokazilo. Zkus to znovu.', konverzaceId: null });
  });

  it('hotová odpověď: citace jen platné (kniha s id a listem, web jen http/https)', () => {
    const u = udalostZRadku(JSON.stringify({
      typ: 'hotovo', konverzace_id: KID, zprava_id: ID, text: 'Odpověď[1][2]', neuplna: false, model: 'claude-opus-5-5',
      cena_usd: '0.12', utraceno_usd: 1.5, strop_usd: 20,
      kroky: [{ nastroj: 'hledej_v_knihach', popis: 'Hledám', chyba: true }, { nic: 1 }],
      citace: [
        { n: 1, dokumentId: ID, pdfIndex: 12, nazev: 'Kniha', tistena: '10', zdroj: 'preklad', citat: 'c' },
        { n: 2, zdroj: 'web', url: 'https://example.org', nazev: 'Web' },
        { n: 3, zdroj: 'web', url: 'javascript:alert(1)' },
        { n: 4, dokumentId: 'zle', pdfIndex: 1 },
      ],
    })) as Extract<UdalostChatu, { typ: 'hotovo' }>;
    expect(u.citace.map((c) => c.n)).toEqual([1, 2]);
    expect(u.citace[0]).toEqual({ n: 1, dokumentId: ID, pdfIndex: 12, nazev: 'Kniha', tistena: '10', kapitola: null, zdroj: 'preklad', url: null, citat: 'c' });
    expect(u.kroky).toEqual([{ nastroj: 'hledej_v_knihach', popis: 'Hledám', chyba: true }]);
    expect(u).toMatchObject({ cenaUsd: 0.12, utracenoUsd: 1.5, stropUsd: 20, zpravaId: ID, chybaKod: null });
    // Odpověď, které došel kredit Claude API, nese kód chyby (appka nabídne předplatné v Claude).
    expect(udalostZRadku(JSON.stringify({ typ: 'hotovo', konverzace_id: KID, text: 'x', chyba: 'kredit' }))).toMatchObject({ chybaKod: 'kredit', neuplna: false });
    expect(zdrojZDat({ n: 0, dokumentId: ID, pdfIndex: 1 })).toBeNull();
  });
});

describe('otázka pro AI sládka', () => {
  it('pošle otázku s tokenem a čte řádky i rozdělené mezi kusy', async () => {
    const fetchMock = vi.fn(async () => proud([
      `{"typ":"start","konverzace_id":"${KID}"}\n{"typ":"krok","po`,
      'pis":"Hledám v knihách: „pěna“"}\n{"typ":"text","text":"Pě"}\n',
      `{"typ":"hotovo","konverzace_id":"${KID}","text":"Pěna[1]","citace":[]}`,
    ]));
    vi.stubGlobal('fetch', fetchMock);
    const udalosti: UdalostChatu[] = [];
    const r = await zeptejSe({ otazka: 'Proč málo pění?', problemId: ID, web: true }, (u) => udalosti.push(u));
    expect(r).toEqual({ ok: true });
    expect(udalosti.map((u) => u.typ)).toEqual(['start', 'krok', 'text', 'hotovo']);
    expect((udalosti[1] as { popis: string }).popis).toBe('Hledám v knihách: „pěna“');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://cegrelgvkygcatupqwrx.supabase.co/functions/v1/bible-chat');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(init.body))).toEqual({ otazka: 'Proč málo pění?', konverzace_id: null, problem_id: ID, web: true });
  });

  it('stav sklepa jde v těle jen když je co poslat (bez mezer okolo; prázdný ani prázdné znaky pole nepřidají)', async () => {
    const fetchMock = vi.fn(async () => proud([`{"typ":"hotovo","konverzace_id":"${KID}","text":"A","citace":[]}`]));
    vi.stubGlobal('fetch', fetchMock);
    await zeptejSe({ otazka: 'Proč kalné?', provoz: '  Stav sklepa k 24. 11. 2026\nTank 7: 12° Světlá  ' }, () => {});
    await zeptejSe({ otazka: 'Proč kalné?', provoz: '   ' }, () => {});
    await zeptejSe({ otazka: 'Proč kalné?', provoz: null }, () => {});
    await zeptejSe({ otazka: 'Proč kalné?' }, () => {});
    const tela = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as Record<string, unknown>);
    expect(tela[0].provoz).toBe('Stav sklepa k 24. 11. 2026\nTank 7: 12° Světlá');
    for (const t of tela.slice(1)) expect('provoz' in t).toBe(false);
  });

  it('přísný režim jde v těle jen když je zapnutý a internet se v něm nikdy neposílá zapnutý (R37)', async () => {
    const fetchMock = vi.fn(async () => proud([`{"typ":"hotovo","konverzace_id":"${KID}","text":"A","citace":[]}`]));
    vi.stubGlobal('fetch', fetchMock);
    await zeptejSe({ otazka: 'Proč kalné?', rezim: 'knihy', web: true }, () => {});
    await zeptejSe({ otazka: 'Proč kalné?', rezim: 'knihy' }, () => {});
    await zeptejSe({ otazka: 'Proč kalné?', rezim: 'sladek', web: true }, () => {});
    await zeptejSe({ otazka: 'Proč kalné?', web: true }, () => {});
    const tela = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as Record<string, unknown>);
    expect(tela[0]).toMatchObject({ rezim: 'knihy', web: false });
    expect(tela[1]).toMatchObject({ rezim: 'knihy', web: false });
    for (const t of tela.slice(2)) {
      expect('rezim' in t).toBe(false);
      expect(t.web).toBe(true);
    }
  });

  it('chyba před odpovědí (strop) přijde jako JSON s českou zprávou', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, kod: 'strop', zprava: 'Strop je vyčerpaný.' }), { status: 429, headers: { 'Content-Type': 'application/json' } })));
    expect(await zeptejSe({ otazka: 'x y' }, () => {})).toEqual({ ok: false, chyba: { kod: 'strop', zprava: 'Strop je vyčerpaný.', status: 429 } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nic', { status: 404 })));
    expect(await zeptejSe({ otazka: 'x y' }, () => {})).toMatchObject({ ok: false, chyba: { kod: 'nenasazeno' } });
  });

  it('proud skončí bez hotové odpovědi = přerušeno (odpověď se dopočítá do historie)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => proud([`{"typ":"start","konverzace_id":"${KID}"}\n{"typ":"text","text":"A"}\n`])));
    const r = await zeptejSe({ otazka: 'x y' }, () => {});
    expect(r).toMatchObject({ ok: false, chyba: { kod: 'preruseno' } });
  });

  it('síť spadne před odpovědí', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await zeptejSe({ otazka: 'x y' }, () => {})).toMatchObject({ ok: false, chyba: { kod: 'nedostupna' } });
  });
});

describe('stav, konverzace a strop přes bible-api', () => {
  it('stav chatu; stará bible-api (neznámá akce) = nasazuje se', async () => {
    odpovedApi = { ok: true, data: { migrace: true, klic: true, utraceno_usd: '1.25', chat_usd: 1, chat_dotazu: 3, strop_usd: 20, model: 'claude-opus-5-5' } };
    expect(await nactiStavChatu()).toEqual({ stav: 'ok', data: {
      migrace: true, klic: true, dotazy: false, utracenoUsd: 1.25, chatUsd: 1, chatDotazu: 3, stropUsd: 20, model: 'claude-opus-5-5',
    } });
    odpovedApi = { ok: true, data: { migrace: true, klic: false, dotazy: true } };
    expect(await nactiStavChatu()).toMatchObject({ stav: 'ok', data: { dotazy: true, klic: false } });
    expect(volaniApi[0]).toEqual({ akce: 'chat_stav' });
    odpovedApi = { ok: false, chyba: { kod: 'neplatny_vstup', zprava: 'Neznámá akce.', status: 400 } };
    expect(await nactiStavChatu()).toMatchObject({ stav: 'chyba', kod: 'nenasazeno' });
  });

  it('konverzace: zprávy v pořadí, vadné vynechá', async () => {
    odpovedApi = { ok: true, data: { konverzace: { id: KID, nazev: 'Pěna', problem_id: null }, zpravy: [
      { id: ID, role: 'uzivatel', text: 'Otázka', created_at: '2026-11-11T10:00:00Z' },
      { id: 'zle', role: 'asistent', text: 'x' },
      { id: KID, role: 'asistent', text: 'Odpověď', citace: [], kroky: [], cena_usd: 0.1, neuplna: true, model: 'm' },
    ] } };
    const r = await nactiKonverzaci(KID);
    expect(volaniApi[0]).toEqual({ akce: 'konverzace_detail', id: KID });
    expect(r.stav === 'ok' && r.data.zpravy.map((z) => [z.role, z.text, z.neuplna])).toEqual([['uzivatel', 'Otázka', false], ['asistent', 'Odpověď', true]]);
  });

  it('otázka pro aplikaci Claude (R33): uloží se s id od appky; zprávy nesou otázku pro Clauda i vazbu odpovědi', async () => {
    const DOTAZ = 'dddddddd-0000-4000-8000-000000000001';
    odpovedApi = { ok: true, data: { konverzace_id: KID, dotaz_id: DOTAZ, novy: true } };
    expect(await zalozDotazClaude({ dotazId: DOTAZ, otazka: 'Proč kvašení stojí?', konverzaceId: null, problemId: null }))
      .toEqual({ stav: 'ok', data: { konverzaceId: KID, dotazId: DOTAZ } });
    expect(volaniApi[0]).toEqual({ akce: 'dotaz_claude', dotaz_id: DOTAZ, otazka: 'Proč kvašení stojí?', konverzace_id: null, problem_id: null });
    odpovedApi = { ok: false, chyba: { kod: 'bez_migrace', zprava: 'Databáze bible ještě nemá potřebnou migraci.', status: 503 } };
    expect(await zalozDotazClaude({ dotazId: DOTAZ, otazka: 'x y', konverzaceId: KID, problemId: null })).toMatchObject({ stav: 'chyba', kod: 'bez_migrace' });

    odpovedApi = { ok: true, data: { konverzace: { id: KID, nazev: 'Kvašení', problem_id: null }, zpravy: [
      { id: DOTAZ, role: 'uzivatel', text: 'Proč kvašení stojí?', pro_claude: true },
      { id: ID, role: 'asistent', text: 'Odpověď', odpoved_na: DOTAZ, pro_claude: true },
      { id: 'dddddddd-0000-4000-8000-000000000002', role: 'uzivatel', text: 'A teplota?', pro_claude: true },
      { id: 'dddddddd-0000-4000-8000-000000000003', role: 'uzivatel', text: 'Přes API', pro_claude: false, odpoved_na: DOTAZ },
    ] } };
    const r = await nactiKonverzaci(KID);
    expect(r.stav === 'ok' && r.data.zpravy.map((z) => [z.proClaude, z.odpovedNa])).toEqual([
      [true, null], [false, DOTAZ], [true, null], [false, null],
    ]);
    expect(r.stav === 'ok' && [...cekajiciNaClauda(r.data.zpravy)]).toEqual(['dddddddd-0000-4000-8000-000000000002']);

    odpovedApi = { ok: true, data: { konverzace: [
      { id: KID, nazev: 'Kvašení', problem_id: null, upraveno_at: '2026-11-14T10:00:00Z', zprav: 3, ceka_claude: true },
      { id: ID, nazev: 'Pěna', problem_id: null, upraveno_at: null, zprav: 2 },
    ] } };
    const k = await nactiKonverzace();
    expect(k.stav === 'ok' && k.data.map((x) => [x.nazev, x.cekaClaude])).toEqual([['Kvašení', true], ['Pěna', false]]);
  });

  it('cena česky', () => {
    expect(usdText(0.1234)).toBe('0,123 USD');
    expect(usdText(12.5)).toBe('12,50 USD');
  });
});

describe('citace naučeného záznamu (R40)', () => {
  const ZKUSENOST = 'AAAAAAAA-0000-4000-8000-000000000001';
  it('zdroj „nauceno“ s id záznamu a úrovní; bez knihy a bez adresy', () => {
    expect(zdrojZDat({ n: 2, zdroj: 'nauceno', zkusenostId: ZKUSENOST, nazev: 'Podlahy ve sklepě', uroven: 3, citat: 'Pěnou.', dokumentId: 'x', url: 'https://x.cz' })).toEqual({
      n: 2, dokumentId: null, pdfIndex: null, nazev: 'Podlahy ve sklepě', tistena: null, kapitola: null, zdroj: 'nauceno', url: null, citat: 'Pěnou.',
      zkusenostId: ZKUSENOST.toLowerCase(), uroven: 3,
    });
  });
  it('bez názvu obecný popis; úroveň mimo 1–5 se nepřevezme; bez platného id záznamu se zdroj zahodí', () => {
    const bez = zdrojZDat({ n: 1, zdroj: 'nauceno', zkusenostId: ZKUSENOST, uroven: 9 });
    expect(bez).toMatchObject({ nazev: 'Naučeno od pivovaru', citat: '', zdroj: 'nauceno' });
    expect(bez && 'uroven' in bez).toBe(false);
    expect(zdrojZDat({ n: 1, zdroj: 'nauceno', zkusenostId: ZKUSENOST, uroven: 0 })).not.toHaveProperty('uroven');
    expect(zdrojZDat({ n: 1, zdroj: 'nauceno', zkusenostId: ZKUSENOST, uroven: 5 })).toHaveProperty('uroven', 5);
    expect(zdrojZDat({ n: 1, zdroj: 'nauceno', zkusenostId: ZKUSENOST, uroven: 1 })).toHaveProperty('uroven', 1);
    expect(zdrojZDat({ n: 1, zdroj: 'nauceno', zkusenostId: 'neni-id' })).toBeNull();
    expect(zdrojZDat({ n: 1, zdroj: 'nauceno' })).toBeNull();
    expect(zdrojZDat({ n: 0, zdroj: 'nauceno', zkusenostId: ZKUSENOST })).toBeNull();
  });
  it('hotová odpověď nese naučený zdroj vedle knihy', () => {
    const u = udalostZRadku(JSON.stringify({
      typ: 'hotovo', konverzace_id: '99999999-8888-7777-6666-555555555555', text: 'Pěnou[1].',
      citace: [{ n: 1, zdroj: 'nauceno', zkusenostId: ZKUSENOST, nazev: 'Podlahy', uroven: 4 }], kroky: [{ nastroj: 'nauceno', popis: 'Čtu, co jste mě naučili: 1 záznam' }],
    }));
    expect(u).toMatchObject({ typ: 'hotovo', citace: [{ n: 1, zdroj: 'nauceno', zkusenostId: ZKUSENOST.toLowerCase(), uroven: 4 }], kroky: [{ popis: 'Čtu, co jste mě naučili: 1 záznam' }] });
  });
});
