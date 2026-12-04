// 🔒 Zkouška „bez přihlášení není v databázi vidět nic" (scripts/zkontroluj-bez-prihlaseni.mjs).
// Skript je čisté .mjs pro Node (běží v GitHub Actions), proto se volá skutečným Node —
// stejně jako skripty zálohy. Síť se nahrazuje napodobeninou; žádný dotaz nikam neodejde.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';

const klic = (role: string) => ['hlavicka', Buffer.from(JSON.stringify({ role, iss: 'supabase' })).toString('base64url'), 'podpis'].join('.');
const ANON = klic('anon');

type Odpoved = { status: number; telo?: unknown; hodit?: boolean };
type Volani = { url: string; klic: string | null; metoda: string };
type Vysledek = {
  v: { nelzeOverit: string | null; nalezy: string[]; neovereno: string[]; tabulek: number; ulozist: number };
  s: { kod: number; radky: string[] };
  volani: Volani[];
};

/** Pustí zkoušku nad napodobeninou sítě: klíč mapy = část adresy, 'BEZ_KLICE' = dotaz bez klíče. */
function spust(odpovedi: Record<string, Odpoved>, volby: { klic?: string; verejne?: string[] } = {}): Vysledek {
  const kod = `
    import * as b from './scripts/zkontroluj-bez-prihlaseni.mjs';
    const odpovedi = ${JSON.stringify(odpovedi)};
    const volani = [];
    const fetchFn = async (url, init) => {
      const k = init?.headers?.apikey ?? null;
      volani.push({ url, klic: k, metoda: init?.method ?? 'GET' });
      const jmeno = Object.keys(odpovedi).find((x) => (k ? x !== 'BEZ_KLICE' && url.includes(x) : x === 'BEZ_KLICE'));
      const o = jmeno ? odpovedi[jmeno] : { status: k ? 200 : 401, telo: k ? [] : { message: 'No API key found in request' } };
      if (o.hodit) throw new Error('síť nejde');
      return { status: o.status, json: async () => o.telo };
    };
    const v = await b.zkontrolujBezPrihlaseni({
      fetch: fetchFn, url: 'https://projekt.example/', klic: ${JSON.stringify(volby.klic ?? ANON)},
      tabulky: ['orders', 'beers', 'app_secrets'], uloziste: ['fotky'], verejne: ${JSON.stringify(volby.verejne ?? [])},
    });
    console.log(JSON.stringify({ v, s: b.souhrn(v), volani }));
  `;
  const vystup = execFileSync(process.execPath, ['--input-type=module', '-e', kod], { encoding: 'utf8' });
  return JSON.parse(vystup.trim().split('\n').pop()!);
}

function node(vyraz: string): unknown {
  const vystup = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import * as b from './scripts/zkontroluj-bez-prihlaseni.mjs'; console.log(JSON.stringify(${vyraz}));`], { encoding: 'utf8' });
  return JSON.parse(vystup.trim().split('\n').pop()!);
}

describe('bez přihlášení není vidět nic', () => {
  it('všechno zavřené: prázdné odpovědi i odmítnutí jsou v pořádku', () => {
    const { v, s, volani } = spust({ beers: { status: 401, telo: { message: 'permission denied' } }, app_secrets: { status: 404, telo: { code: 'PGRST205' } } });
    expect(v).toEqual({ nelzeOverit: null, nalezy: [], neovereno: [], tabulek: 3, ulozist: 1 });
    expect(s).toEqual({ kod: 0, radky: ['✅ Bez přihlášení není vidět nic: ověřeno 3 tabulek a 1 úložišť.'] });
    // Nejdřív pojistka bez klíče, pak každá tabulka veřejným klíčem (jeden řádek, jen čtení), nakonec výpis úložiště.
    expect(volani.map((x) => [x.metoda, x.url.replace('https://projekt.example', ''), x.klic === ANON])).toEqual([
      ['GET', '/rest/v1/orders?select=*&limit=1', false],
      ['GET', '/rest/v1/orders?select=*&limit=1', true],
      ['GET', '/rest/v1/beers?select=*&limit=1', true],
      ['GET', '/rest/v1/app_secrets?select=*&limit=1', true],
      ['POST', '/storage/v1/object/list/fotky', true],
    ]);
  });

  it('tabulka, která nepřihlášenému vrátí řádek, je nález — ve zprávě je jméno tabulky, obsah řádku nikdy', () => {
    const { v, s } = spust({ app_secrets: { status: 200, telo: [{ key: 'TAJNY_KLIC', value: 'tajna-hodnota-123' }] } });
    expect(v.nalezy).toEqual(['tabulka app_secrets']);
    expect(s.kod).toBe(1);
    expect(s.radky[0]).toBe('🚨 **BEZ PŘIHLÁŠENÍ JE VIDĚT (1):** tabulka app_secrets');
    expect(JSON.stringify(s)).not.toContain('tajna-hodnota-123');
    expect(JSON.stringify(s)).not.toContain('TAJNY_KLIC');
  });

  it('částečná odpověď (206) s řádkem je taky nález; odmítnutí s popisem chyby ne', () => {
    expect(spust({ orders: { status: 206, telo: [{ id: 1 }] } }).v.nalezy).toEqual(['tabulka orders']);
    expect(spust({ orders: { status: 403, telo: { message: 'permission denied for table orders' } } }).v.nalezy).toEqual([]);
  });

  it('úložiště, kterému jde vypsat obsah, je nález', () => {
    const { v, s } = spust({ 'object/list/fotky': { status: 200, telo: [{ name: 'incoming' }] } });
    expect(v.nalezy).toEqual(['úložiště fotky (jde vypsat obsah)']);
    expect(s.kod).toBe(1);
  });

  it('víc nálezů najednou se vypíše všechno', () => {
    const { v, s } = spust({ orders: { status: 200, telo: [{ id: 1 }] }, beers: { status: 200, telo: [{ id: 2 }] } });
    expect(v.nalezy).toEqual(['tabulka orders', 'tabulka beers']);
    expect(s.radky[0]).toContain('(2):** tabulka orders, tabulka beers');
  });

  it('záměrně veřejná tabulka nález není', () => {
    expect(spust({ beers: { status: 200, telo: [{ id: 2 }] } }, { verejne: ['beers'] }).v.nalezy).toEqual([]);
    expect(spust({ beers: { status: 200, telo: [{ id: 2 }] } }, { verejne: ['orders'] }).v.nalezy).toEqual(['tabulka beers']);
  });

  it('dotaz bez klíče prošel → mezi zkouškou a databází je brána s vlastním přístupem; výsledek by nic neznamenal', () => {
    const { v, s, volani } = spust({ BEZ_KLICE: { status: 200, telo: [{ id: 1 }] } });
    expect(v.nelzeOverit).toContain('bez klíče prošel');
    expect(v.nalezy).toEqual([]);
    expect(s).toMatchObject({ kod: 1, radky: [expect.stringContaining('nešlo provést')] });
    expect(volani).toHaveLength(1); // dál se neptá
  });

  it('servisní klíč zkouška odmítne dřív, než cokoli pošle; cizí řetězec taky', () => {
    const servisni = spust({}, { klic: klic('service_role') });
    expect(servisni.v.nelzeOverit).toContain('SERVISNÍ klíč');
    expect(servisni.volani).toEqual([]);
    expect(servisni.s.kod).toBe(1);
    const nesmysl = spust({}, { klic: 'neco-uplne-jineho' });
    expect(nesmysl.v.nelzeOverit).toContain('není veřejný klíč');
    expect(nesmysl.volani).toEqual([]);
  });

  it('databáze neodpovídá: nic netvrdí a běh skončí chybou', () => {
    const { v, s } = spust({ BEZ_KLICE: { status: 503 } });
    expect(v.nelzeOverit).toBe('databáze neodpovídá (HTTP 503).');
    expect(s.kod).toBe(1);
    expect(spust({ BEZ_KLICE: { status: 0, hodit: true } }).v.nelzeOverit).toBe('databáze neodpovídá (síť nejde).');
  });

  it('tabulka, kterou nešlo ověřit ani napodruhé, se ohlásí jako neověřená (ne jako v pořádku)', () => {
    const { v, s, volani } = spust({ beers: { status: 500 }, 'object/list/fotky': { status: 0, hodit: true } });
    expect(v.neovereno).toEqual(['tabulka beers', 'úložiště fotky']);
    expect([v.tabulek, v.ulozist]).toEqual([2, 0]);
    expect(s.kod).toBe(1);
    expect(s.radky).toEqual(['⚠️ Nešlo ověřit (2): tabulka beers, úložiště fotky — zkusí se znovu při příštím běhu.']);
    expect(volani.filter((x) => x.url.includes('/beers')).length).toBe(2); // zkusilo se dvakrát
  });

  it('nález i neověřená tabulka najednou: obojí ve zprávě, žádné „v pořádku"', () => {
    const { s } = spust({ orders: { status: 200, telo: [{ id: 1 }] }, beers: { status: 500 } });
    expect(s.kod).toBe(1);
    expect(s.radky.join('\n')).toContain('BEZ PŘIHLÁŠENÍ JE VIDĚT (1)');
    expect(s.radky.join('\n')).toContain('Nešlo ověřit (1): tabulka beers');
    expect(s.radky.join('\n')).not.toContain('✅');
  });

  it('zkouší se všechny tabulky a pohledy, které zná záloha (zálohované, vynechané i pohledy)', () => {
    const tabulky = node('b.znameTabulky()') as string[];
    for (const t of ['orders', 'app_secrets', 'whatsapp_session', 'whatsapp_prijem_denne', 'archiv_tabulek', 'odpocty_push']) expect(tabulky).toContain(t);
    expect(tabulky.length).toBeGreaterThanOrEqual(100);
    expect([...tabulky].sort()).toEqual(tabulky);
    expect(new Set(tabulky).size).toBe(tabulky.length);
    expect(node('b.ULOZISTE')).toEqual(['whatsapp-media', 'zaznam-fotky', 'knihovna']);
    expect(node('b.VEREJNE_TABULKY')).toEqual([]);
  });

  it('role klíče se pozná ze starého i nového formátu', () => {
    expect(node(`[b.roleKlice(${JSON.stringify(ANON)}), b.roleKlice(${JSON.stringify(klic('service_role'))}), b.roleKlice('sb_publishable_abc'), b.roleKlice('sb_secret_abc'), b.roleKlice('nic'), b.roleKlice(''), b.roleKlice('a.%%%.c')]`))
      .toEqual(['anon', 'service_role', 'anon', 'service_role', null, null, null]);
  });
});
