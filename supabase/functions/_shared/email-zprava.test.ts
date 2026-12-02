// E-mail s přílohou (2. 12. 2026: Export do Excelu „rovnou poslat na mail účetní a sobě").
import { describe, expect, it } from 'vitest';
import {
  TYP_XLSX, adresaSeJmenem, base64Utf8, datumHlavicky, hlavickaText, jePlatnaAdresa, parametrNazvuSouboru, parametrNazvuTypu, slozZpravu, zalomBase64,
} from './email-zprava';

/** RFC 2047 encoded-word zpět na text (jen pro kontrolu v testu). */
const dekodujSlova = (s: string) => s.split(/\r\n /).map((slovo) => {
  const m = slovo.match(/^=\?UTF-8\?B\?(.*)\?=$/);
  return m ? new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))) : slovo;
}).join('');

describe('adresy', () => {
  it('běžné adresy projdou', () => {
    for (const a of ['ucetni@firma.cz', 'jan.novak+pivo@gmail.com', 'a_b-c@sub.domena.co.uk']) expect(jePlatnaAdresa(a)).toBe(true);
  });

  it('adresa delší než 254 znaků neprojde (RFC 5321)', () => {
    // Každý kus domény má nejvýš 63 znaků, takže vzorem by adresa prošla — zastaví ji jen délka.
    const dlouha = `${'a'.repeat(64)}@${'b'.repeat(61)}.${'c'.repeat(61)}.${'d'.repeat(61)}.${'e'.repeat(10)}.cz`;
    expect(dlouha.length).toBeGreaterThan(254);
    expect(jePlatnaAdresa(dlouha)).toBe(false);
    expect(jePlatnaAdresa(`${'a'.repeat(60)}@${'b'.repeat(60)}.cz`)).toBe(true);
  });

  it('nic, čím by se dala podstrčit hlavička nebo další příjemce', () => {
    for (const a of ['', 'bez-zavinace', 'a@b', 'a b@c.cz', 'a@b.cz\r\nBcc: x@y.cz', 'a@b.cz>', '<a@b.cz', 'a,b@c.cz', '"a"@b.cz', 'a@-b.cz', 'a@b..cz']) {
      expect(jePlatnaAdresa(a)).toBe(false);
    }
  });
});

describe('kódování', () => {
  it('base64 z UTF-8', () => {
    expect(base64Utf8('Zápisy')).toBe(btoa(String.fromCharCode(...new TextEncoder().encode('Zápisy'))));
    expect(base64Utf8('')).toBe('');
  });

  it('base64 se láme po 76 znacích, CRLF', () => {
    const dlouhy = 'A'.repeat(200);
    const zalomeny = zalomBase64(dlouhy);
    expect(zalomeny.split('\r\n').map((r) => r.length)).toEqual([76, 76, 48]);
    expect(zalomBase64('AB CD\nEF')).toBe('ABCDEF');
  });

  it('předmět s háčky: encoded-words do 75 znaků, dají se složit zpátky a nerozpůlí znak', () => {
    const predmet = 'Zápisy pivovaru – listopad 2026, Odběr personál, Fasování prodejna, Vzorky promo a PR';
    const h = hlavickaText(predmet);
    for (const slovo of h.split('\r\n ')) {
      expect(slovo.length).toBeLessThanOrEqual(75);
      expect(slovo).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
    }
    expect(dekodujSlova(h)).toBe(predmet);
  });

  it('čisté ASCII zůstane, konce řádků se z hlavičky vyhodí', () => {
    expect(hlavickaText('Zapisy 2026-11')).toBe('Zapisy 2026-11');
    expect(hlavickaText('a\r\nBcc: x@y.cz')).toBe('a Bcc: x@y.cz');
  });

  it('jméno odesílatele vedle adresy', () => {
    expect(adresaSeJmenem('a@b.cz')).toBe('a@b.cz');
    expect(adresaSeJmenem('a@b.cz', 'Pivovar')).toBe('"Pivovar" <a@b.cz>');
    expect(adresaSeJmenem('a@b.cz', 'Pivovar Zajíc')).toMatch(/^=\?UTF-8\?B\?.+\?= <a@b\.cz>$/);
    expect(adresaSeJmenem('a@b.cz', '"<\r\n>"')).toBe('a@b.cz');
  });

  it('název přílohy: ASCII zůstane; s háčky RFC 2047 v typu a RFC 2231 v souboru, bez ASCII náhrady', () => {
    expect(parametrNazvuTypu('Zapisy_pivovar_2026-11.xlsx')).toBe('name="Zapisy_pivovar_2026-11.xlsx"');
    expect(parametrNazvuSouboru('Zapisy_pivovar_2026-11.xlsx')).toBe('filename="Zapisy_pivovar_2026-11.xlsx"');
    expect(parametrNazvuSouboru('Odběr_personál_2026-11.xlsx')).toBe(`filename*=UTF-8''Odb%C4%9Br_person%C3%A1l_2026-11.xlsx`);
    const typ = parametrNazvuTypu('Odběr_personál_2026-11.xlsx');
    expect(typ).toMatch(/^name="=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?="$/);
    expect(dekodujSlova(typ.slice(6, -1))).toBe('Odběr_personál_2026-11.xlsx');
    expect(parametrNazvuSouboru('a"b.xlsx')).toBe(`filename*=UTF-8''a%22b.xlsx`);
    expect(parametrNazvuTypu('a"b.xlsx')).toBe('name="a_b.xlsx"');
  });

  it('datum podle RFC 5322 v UTC', () => {
    expect(datumHlavicky(new Date(Date.UTC(2026, 11, 2, 11, 48, 52)))).toBe('Wed, 02 Dec 2026 11:48:52 +0000');
  });
});

describe('slozZpravu', () => {
  const zaklad = {
    od: 'majitel@gmail.com',
    odJmeno: 'Pivovar Zajíc',
    komu: ['ucetni@firma.cz'],
    kopie: ['majitel@gmail.com'],
    predmet: 'Zápisy pivovaru – listopad 2026',
    text: 'Dobrý den,\n\nv příloze je sešit.\n.tečka na začátku',
    // Příloha jsou bajty (base64), ne text — tady pár bajtů jako začátek .xlsx.
    prilohy: [{ nazev: 'Zapisy_pivovar_2026-11.xlsx', typ: TYP_XLSX, base64: btoa('PK\u0003\u0004 obsah sesitu \u00ff\u0000') }],
    datum: new Date(Date.UTC(2026, 11, 2, 11, 48, 52)),
    hranice: '=_hranice',
    idZpravy: 'abc',
  };

  it('hlavičky, části a hranice', () => {
    const z = slozZpravu(zaklad);
    const [hlavicky] = z.split('\r\n\r\n');
    expect(hlavicky.split('\r\n')).toEqual([
      `From: ${adresaSeJmenem('majitel@gmail.com', 'Pivovar Zajíc')}`,
      'To: ucetni@firma.cz',
      'Cc: majitel@gmail.com',
      `Subject: ${hlavickaText('Zápisy pivovaru – listopad 2026')}`,
      'Date: Wed, 02 Dec 2026 11:48:52 +0000',
      'Message-ID: <abc@gmail.com>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="=_hranice"',
    ]);
    expect(z.split('--=_hranice\r\n')).toHaveLength(3);
    expect(z.endsWith('--=_hranice--\r\n')).toBe(true);
  });

  it('celá zpráva je 7bitové ASCII s řádky nejvýš 998 znaků a konci CRLF', () => {
    const z = slozZpravu(zaklad);
    expect(/^[\x00-\x7f]*$/.test(z)).toBe(true);
    expect(z.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(Math.max(...z.split('\r\n').map((r) => r.length))).toBeLessThanOrEqual(998);
  });

  it('text a příloha se dají přečíst zpátky beze ztráty', () => {
    const z = slozZpravu(zaklad);
    const casti = z.split('--=_hranice');
    const text = casti[1].split('\r\n\r\n')[1].replace(/\r\n/g, '');
    expect(new TextDecoder().decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)))).toBe(zaklad.text.replace(/\n/g, '\r\n'));
    const priloha = casti[2];
    expect(priloha).toContain(`Content-Type: ${TYP_XLSX}; name="Zapisy_pivovar_2026-11.xlsx"`);
    expect(priloha).toContain('Content-Disposition: attachment; filename="Zapisy_pivovar_2026-11.xlsx"');
    expect(atob(priloha.split('\r\n\r\n')[1].replace(/\r\n/g, ''))).toBe('PK\u0003\u0004 obsah sesitu \u00ff\u0000');
  });

  it('bez kopie se Cc nepíše; víc příjemců čárkou', () => {
    const z = slozZpravu({ ...zaklad, komu: ['a@b.cz', 'c@d.cz'], kopie: [] });
    expect(z).toContain('To: a@b.cz, c@d.cz\r\n');
    expect(z).not.toContain('Cc:');
  });

  it('neplatná adresa nebo žádný příjemce: nic se nesloží', () => {
    expect(() => slozZpravu({ ...zaklad, komu: ['ucetni@firma.cz\r\nBcc: x@y.cz'] })).toThrow('Neplatná e-mailová adresa');
    expect(() => slozZpravu({ ...zaklad, od: 'spatne' })).toThrow('Neplatná e-mailová adresa: spatne');
    expect(() => slozZpravu({ ...zaklad, komu: [] })).toThrow('Zpráva nemá žádného příjemce.');
  });

  it('bez zadané hranice a id se vymyslí náhodné', () => {
    const { hranice, idZpravy, ...bez } = zaklad;
    void hranice; void idZpravy;
    const a = slozZpravu(bez);
    const b = slozZpravu(bez);
    expect(a.match(/boundary="([^"]+)"/)![1]).not.toBe(b.match(/boundary="([^"]+)"/)![1]);
    expect(a).toMatch(/Message-ID: <[0-9a-f]{24}@gmail\.com>/);
  });
});
