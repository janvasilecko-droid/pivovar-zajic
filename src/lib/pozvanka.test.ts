import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  htmlCitelnePozvanky, mailtoPozvanky, naCrlf, odkazAplikace, odkazCitelnePozvanky, odkazInstalace, ODKAZ_APLIKACE, PREDMET_POZVANKY, prehledAplikace,
  sablonaEmailuSupabase, sdilejPozvanku, SOUBOR_CITELNE_POZVANKY, textKratce, textPozvanky,
} from './pozvanka';
import { NAVOD_ODDILY } from '../components/NavodPouziti';

describe('pozvánka do aplikace', () => {
  it('text nese odkaz, instalaci bez obchodu, přihlášení a odkaz na návod', () => {
    const t = textPozvanky('https://priklad.cz/');
    expect(t).toContain('https://priklad.cz/');
    expect(t).toContain('Google Play');
    expect(t).toContain('Přidat na plochu');
    expect(t).toContain('Info');
  });

  // 25. 11. 2026: šéfovi na starším Androidu šla aplikace z odkazu v e-mailu v prohlížeči, ale po „Přidat na plochu“
  // se z ikony nespustila. Pozvánka u kroku s ikonou proto odkazuje na stránku Instalace, která pozná telefon
  // a na Androidu 7+ nabídne skutečnou aplikaci (APK).
  describe('krok „ikona na plochu“ odkazuje na stránku Instalace', () => {
    it('odkaz je adresa aplikace + instalace (bez přípony, jak ji servíruje Cloudflare)', () => {
      expect(odkazInstalace('https://x.cz/')).toBe('https://x.cz/instalace');
      expect(odkazInstalace()).toMatch(/^https?:\/\/.+\/instalace$/);
      expect(odkazInstalace()).toBe(`${odkazAplikace()}instalace`);
    });

    it('celý text, s heslem i bez, nese odkaz za popisem ikony (před krokem 4)', () => {
      for (const t of [textPozvanky('https://x.cz/'), textPozvanky('https://x.cz/', { email: 'a@b.cz', heslo: 'docasne-test' })]) {
        const radky = t.split('\n');
        const i = radky.indexOf('https://x.cz/instalace');
        expect(i).toBeGreaterThan(-1);
        expect(radky[i - 1]).toContain('Ikona se nespustí nebo to nejde (starší telefon)?');
        expect(radky[i - 1]).toContain('Android');
        expect(i).toBeGreaterThan(t.split('\n').findIndex((r) => r.startsWith('━━ KROK 3')));
        expect(i).toBeLessThan(t.split('\n').findIndex((r) => r.startsWith('━━ KROK 4')));
      }
    });

    it('krátký e-mail ho má v kroku 3 na jednom řádku (čte se i slitý do jednoho odstavce)', () => {
      for (const t of [textKratce('https://x.cz/'), textKratce('https://x.cz/', { email: 'a@b.cz', heslo: 'docasne-test' })]) {
        const krok3 = t.split('\n').find((r) => r.startsWith('3. '))!;
        expect(krok3).toContain('Nejde to nebo se ikona nespustí (starší telefon)? Postup pro tvůj telefon: https://x.cz/instalace');
        // Původní rychlý postup pro moderní telefon zůstal.
        expect(krok3).toContain('„Nainstalovat aplikaci“');
        expect(krok3).toContain('„Přidat na plochu“');
      }
    });

    it('šablona e-mailu pro Supabase (pozvánka i obnova hesla) odkazuje na stránku Instalace', () => {
      for (const druh of ['pozvanka', 'obnova'] as const) {
        expect(sablonaEmailuSupabase(druh, 'https://x.cz/')).toContain('<a href="https://x.cz/instalace">https://x.cz/instalace</a>');
      }
    });

    it('čitelná stránka (public/pozvanka.html) má odkaz klepnutelný', () => {
      expect(htmlCitelnePozvanky('https://x.cz/')).toContain('<a href="https://x.cz/instalace">https://x.cz/instalace</a>');
    });
  });

  it('s přístupem nese e-mail a dočasné heslo, bez něj ne', () => {
    expect(textPozvanky('https://x.cz/', { email: 'a@b.cz', heslo: 'docasne-test' })).toContain('Dočasné heslo: docasne-test');
    expect(decodeURIComponent(mailtoPozvanky('a@b.cz', 'https://x.cz/', 'docasne-test'))).toContain('docasne-test');
    expect(mailtoPozvanky('a@b.cz', 'https://x.cz/')).not.toContain('docasne-test');
  });

  it('bez přístupu heslo v e-mailu není — posílá se zvlášť', () => {
    const t = textPozvanky();
    expect(t).toContain('Správce ti poslal druhý e-mail');
    expect(t).toContain('Zapomněl(a) jsem heslo');
    expect(t).not.toMatch(/heslo:\s*\S+/i);
  });

  it('mailto má předmět i text, mezery se píšou %20 (ne „+“) a vejde se do limitu', () => {
    const m = mailtoPozvanky('jan.novak@example.cz', 'https://priklad.cz/');
    expect(m.startsWith('mailto:jan.novak%40example.cz?')).toBe(true);
    const q = new URLSearchParams(m.split('?')[1].replace(/%20/g, '+'));
    expect(q.get('subject')).toBe(PREDMET_POZVANKY);
    expect(q.get('body')).toContain('Ahoj');
    expect(q.get('body')).toContain('https://priklad.cz/');
    expect(m).not.toContain('+');
    expect(m.length).toBeLessThanOrEqual(16000);
  });

  it('odkaz mimo prohlížeč je adresa ostrého provozu', () => {
    expect(ODKAZ_APLIKACE).toBe('https://zajic-pivovar.pages.dev/');
    expect(odkazAplikace()).toMatch(/^https?:\/\/.+\/$/);
  });
});

describe('pozvánka: co v aplikaci všechno je', () => {
  it('přehled má řádek na každý oddíl návodu kromě „Začínáme“ a výčet funkcí', () => {
    const r = prehledAplikace(true).join('\n');
    for (const o of NAVOD_ODDILY.filter((x) => x.klic !== 'zaciname')) expect(r).toContain(o.nazev);
    expect(r).toContain('Umí:');
    expect(prehledAplikace(false).join('\n')).not.toContain('Umí:');
  });

  it('plný text pozvánky nese přehled; krátký ho vynechá', () => {
    expect(textPozvanky('https://x.cz/')).toContain('KROK 5 — CO V APLIKACI VŠECHNO JE');
    expect(textPozvanky('https://x.cz/', undefined, 'zadny')).not.toContain('KROK 5');
  });

  it('mailto se vejde do limitu adresy a vždy nese odkaz na Info; plný text jde zkopírovat', () => {
    const m = mailtoPozvanky('a@b.cz', 'https://x.cz/', 'docasne-test');
    expect(m.length).toBeLessThanOrEqual(16000);
    expect(decodeURIComponent(m)).toContain('Info');
    expect(decodeURIComponent(m)).toContain('Založte si své heslo');
    expect(decodeURIComponent(m)).toContain('docasne-test');
  });

  it('šablona e-mailu pro Supabase má odkaz pro heslo, instalaci a přehled aplikace', () => {
    for (const druh of ['pozvanka', 'obnova'] as const) {
      const h = sablonaEmailuSupabase(druh, 'https://x.cz/');
      expect(h).toContain('{{ .ConfirmationURL }}');
      expect(h).toContain('Google Play');
      expect(h).toContain('Info');
      for (const o of NAVOD_ODDILY.filter((x) => x.klic !== 'zaciname')) expect(h).toContain(o.nazev.replace(/&/g, '&amp;'));
    }
    expect(sablonaEmailuSupabase('pozvanka')).toContain('Správce ti schválil přístup');
    expect(sablonaEmailuSupabase('obnova')).toContain('Nastavit nové heslo');
  });

  it('celý text pozvánky nese postup hesla, instalace (s ikonami), použití i přehled aplikace; e-mail je krátký', () => {
    const t = textPozvanky('https://x.cz/');
    for (const kus of ['KROK 1', 'KROK 2', 'KROK 3', 'KROK 4', 'KROK 5', 'Založte si své heslo', '⋮', '⬆', 'Přidat na plochu', 'Nový uživatel', 'Zelená tečka', 'Uložit']) {
      expect(t, kus).toContain(kus);
    }
    // Do e-mailu (mailto:) jde jen KRÁTKÝ text (24. 11. 2026: „e-mail zkrátit" — dlouhý dorazil v Email.cz
    // jako jeden nečitelný odstavec); celý postup je v textPozvanky, na čitelné stránce a ve sdílení.
    const m = decodeURIComponent(mailtoPozvanky('a@b.cz', 'https://x.cz/'));
    expect(m).not.toContain('KROK 5');
    expect(m).not.toContain('Umí:');
    expect(m).toContain('https://x.cz/pozvanka.html');
  });
});

// 24. 11. 2026 (screenshot e-mailu v Email.cz): „Jo, to nečitelný, ta pozvánka" — text pozvánky dorazil
// bez zalomení řádků, v jednom odstavci. Dvě pojistky: konce řádků jako CRLF (RFC 6068) a odkaz
// na čitelnou kopii (public/pozvanka.html) hned v první větě.
describe('pozvánka: zalomení řádků a čitelná kopie', () => {
  const holeLf = /(?<!\r)\n/;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('naCrlf: každé LF je CRLF, hotové CRLF se nezdvojí', () => {
    expect(naCrlf('a\nb\n\nc')).toBe('a\r\nb\r\n\r\nc');
    expect(naCrlf('a\r\nb')).toBe('a\r\nb');
    expect(naCrlf('bez zalomení')).toBe('bez zalomení');
  });

  it('mailto píše konce řádků jako %0D%0A — žádné samotné %0A (některé pošty ho zahodí)', () => {
    const m = mailtoPozvanky('a@b.cz', 'https://x.cz/');
    expect(m).toContain('%0D%0A');
    expect(m).not.toMatch(/(?<!%0D)%0A/);
    const body = decodeURIComponent(m.split('body=')[1]);
    expect(body).toContain('1. Otevři aplikaci');
    expect(body).not.toMatch(holeLf);
    expect(body.split('\r\n').length).toBeGreaterThan(8);
  });

  it('e-mail je krátký: tři očíslované kroky a odkaz na čitelný postup, bez kroků 4–5 a přehledu aplikace', () => {
    const m = mailtoPozvanky('a@b.cz', 'https://x.cz/');
    const body = decodeURIComponent(m.split('body=')[1]);
    expect(m.length).toBeLessThanOrEqual(3000);
    expect(body.length).toBeLessThan(1200);
    expect(body).toContain('Celý postup krok za krokem, čitelně: https://x.cz/pozvanka.html');
    expect(body).toContain('1. Otevři aplikaci v telefonu: https://x.cz/');
    expect(body).toContain('2. Nastav si heslo');
    expect(body).toContain('3. Dej si ikonu na plochu');
    expect(body).toContain('Postup pro tvůj telefon: https://x.cz/instalace');
    expect(body).toContain('Google Play');
    expect(body).toContain('Info');
    for (const nechtene of ['KROK', 'Umí:', 'Zelená tečka', '━━']) expect(body, nechtene).not.toContain(nechtene);
  });

  it('e-mail se čte i slitý do jednoho odstavce: odkaz je na začátku a kroky 1, 2, 3 jdou za sebou', () => {
    const slite = decodeURIComponent(mailtoPozvanky('a@b.cz', 'https://x.cz/').split('body=')[1]).replace(/\s+/g, ' ');
    expect(slite.indexOf('https://x.cz/pozvanka.html')).toBeGreaterThan(0);
    expect(slite.indexOf('https://x.cz/pozvanka.html')).toBeLessThan(200);
    const i1 = slite.indexOf(' 1. Otevři');
    const i2 = slite.indexOf(' 2. Nastav');
    const i3 = slite.indexOf(' 3. Dej si ikonu');
    expect(i1).toBeGreaterThan(slite.indexOf('https://x.cz/pozvanka.html'));
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
  });

  it('e-mail s dočasným heslem nese e-mail, heslo i okno „Založte si své heslo"; veřejný odkaz na postup v něm není', () => {
    const body = decodeURIComponent(mailtoPozvanky('a@b.cz', 'https://x.cz/', 'docasne-test').split('body=')[1]);
    expect(body).toContain('e-mail a@b.cz, dočasné heslo docasne-test');
    expect(body).toContain('Založte si své heslo');
    expect(body).toContain('Vstoupit do pivovaru');
    expect(body).not.toContain('pozvanka.html');
    expect(body).not.toContain('Správce ti poslal druhý e-mail');
    expect(body.length).toBeLessThan(1200);
  });

  it('i zkrácená pozvánka (heslo, krátký text) má konce řádků CRLF', () => {
    const m = mailtoPozvanky('a@b.cz', 'https://x.cz/', 'docasne-test');
    expect(m).not.toMatch(/(?<!%0D)%0A/);
  });

  it('sdílení pošle text s CRLF; schránka (bez sdílení) dostane původní text s LF', async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal('navigator', { share });
    expect(await sdilejPozvanku('a@b.cz')).toBe('sdileno');
    const poslano = (share.mock.calls[0] as unknown as [{ title: string; text: string }])[0];
    expect(poslano.title).toBe(PREDMET_POZVANKY);
    expect(poslano.text).toContain('\r\n');
    expect(poslano.text).not.toMatch(holeLf);

    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await sdilejPozvanku('a@b.cz')).toBe('zkopirovano');
    const zkopirovano = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(zkopirovano).not.toContain('\r');
    expect(zkopirovano).toContain('\n');
  });

  it('odkaz na čitelnou kopii: odkaz aplikace + pozvanka.html', () => {
    expect(SOUBOR_CITELNE_POZVANKY).toBe('pozvanka.html');
    expect(odkazCitelnePozvanky('https://x.cz/')).toBe('https://x.cz/pozvanka.html');
    expect(odkazCitelnePozvanky()).toMatch(/^https?:\/\/.+\/pozvanka\.html$/);
  });

  it('pozvánka bez hesla odkazuje na čitelnou kopii hned za úvodem; s heslem ne (stránka je veřejná)', () => {
    const bez = textPozvanky('https://x.cz/').split('\n');
    const i = bez.findIndex((r) => r.startsWith('Čitelná verze v prohlížeči'));
    expect(i).toBeGreaterThan(0);
    expect(bez[i]).toContain('https://x.cz/pozvanka.html');
    expect(bez[i - 1]).toContain('Tady je celý postup krok za krokem');
    expect(textPozvanky('https://x.cz/', { email: 'a@b.cz', heslo: 'docasne-test' })).not.toContain('Čitelná verze');
  });

  it('čitelná stránka: celý text bez hesla, řádky zachované, odkazy klepnutelné, nic z textu nepřeskakuje HTML', () => {
    const h = htmlCitelnePozvanky('https://x.cz/');
    expect(h).toContain('<!doctype html>');
    expect(h).toContain('white-space:pre-wrap');
    expect(h).toContain('<meta name="viewport"');
    expect(h).toContain('<a href="https://x.cz/">https://x.cz/</a>');
    for (const kus of ['KROK 1', 'KROK 2', 'KROK 3', 'KROK 4', 'KROK 5', 'Založte si své heslo', 'Přidat na plochu', 'Umí:']) {
      expect(h, kus).toContain(kus);
    }
    expect(h).toContain('<strong>━━ KROK 1 — OTEVŘI APLIKACI ━━</strong>');
    expect(h).toContain('Správce ti poslal druhý e-mail');
    expect(h).not.toMatch(/Dočasné heslo:/);
    expect(h).not.toContain('Čitelná verze v prohlížeči'); // na stránce odkaz na sebe samu nedává smysl
    // Řádky jsou opravdu na řádcích (ne slité): nadpis kroku 2 stojí na vlastním řádku.
    expect(h.split('\n').some((r) => r === '<strong>━━ KROK 2 — NASTAV SI SVOJE HESLO ━━</strong>')).toBe(true);
  });

  it('čitelná stránka escapuje HTML z textu (např. „&" v adrese)', () => {
    const h = htmlCitelnePozvanky('https://x.cz/?a=1&b=2');
    expect(h).not.toMatch(/<(?!\/?(?:a|strong|pre|main|h1|html|head|body|meta|title|style|!doctype)\b)[a-z]/i);
    expect(h).toContain('?a=1&amp;b=2');
    expect(h).not.toContain('?a=1&b=2');
  });

  it('public/pozvanka.html odpovídá tomu, co se z textu pozvánky vygeneruje (po změně textu: npm run pozvanka)', () => {
    const naDisku = readFileSync('public/pozvanka.html', 'utf-8');
    expect(naDisku, 'public/pozvanka.html je zastaralá — spusť `npm run pozvanka`').toBe(htmlCitelnePozvanky());
  });
});
