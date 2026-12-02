// Nastavení „Odeslat e-mailem" a hlášky (2. 12. 2026: Export do Excelu „rovnou
// poslat na mail účetní a sobě").
import { describe, expect, it } from 'vitest';
import {
  MAX_ADRES, PORT_SMTP, hlaskaChybySmtp, jenPort587, nactiNastaveni, predmetExportu, rozdelAdresy, serverPodleAdresy,
  srovnejHeslo, textExportu, zkontrolujNastaveni,
} from './export-email';

describe('adresy a server', () => {
  it('rozdelAdresy: čárky, středníky, mezery; malá písmena; bez opakování', () => {
    expect(rozdelAdresy('Ucetni@Firma.cz, ja@gmail.com; ucetni@firma.cz  dalsi@x.cz')).toEqual(['ucetni@firma.cz', 'ja@gmail.com', 'dalsi@x.cz']);
    expect(rozdelAdresy(['a@b.cz', ' A@B.cz '])).toEqual(['a@b.cz']);
    expect(rozdelAdresy('')).toEqual([]);
    expect(rozdelAdresy(null)).toEqual([]);
  });

  it('server podle schránky: Gmail a Seznam známé, jinak smtp.<doména> k přepsání', () => {
    expect(serverPodleAdresy('jmeno@gmail.com')).toBe('smtp.gmail.com');
    expect(serverPodleAdresy('jmeno@seznam.cz')).toBe('smtp.seznam.cz');
    expect(serverPodleAdresy('jmeno@email.cz')).toBe('smtp.seznam.cz');
    expect(serverPodleAdresy('info@pivovar-zajic.cz')).toBe('smtp.pivovar-zajic.cz');
    expect(serverPodleAdresy('bez')).toBe('');
  });

  it('Outlook / Hotmail / iCloud umí jen port 587, který je zavřený', () => {
    expect(jenPort587('a@outlook.com')).toBe(true);
    expect(jenPort587('a@hotmail.com')).toBe(true);
    expect(jenPort587('a@icloud.com')).toBe(true);
    expect(jenPort587('a@gmail.com')).toBe(false);
  });
});

describe('zkontrolujNastaveni', () => {
  const dobre = { odesilatel: 'Majitel@Gmail.com', server: '', komu: 'ucetni@firma.cz', kopie: 'majitel@gmail.com' };

  it('platné nastavení: server doplněný podle schránky, port 465', () => {
    expect(zkontrolujNastaveni(dobre)).toEqual({
      ok: true,
      nastaveni: { odesilatel: 'majitel@gmail.com', server: 'smtp.gmail.com', port: PORT_SMTP, komu: ['ucetni@firma.cz'], kopie: ['majitel@gmail.com'] },
    });
    expect(PORT_SMTP).toBe(465);
  });

  it('zadaný server se bere, kopie bez adres, které už jsou v Komu', () => {
    const r = zkontrolujNastaveni({ ...dobre, server: 'SMTP.Seznam.cz', kopie: 'ucetni@firma.cz, ja@x.cz' });
    expect(r.ok && r.nastaveni.server).toBe('smtp.seznam.cz');
    expect(r.ok && r.nastaveni.kopie).toEqual(['ja@x.cz']);
  });

  it('chyby se vysvětlí větou', () => {
    expect(zkontrolujNastaveni({ ...dobre, odesilatel: '' })).toEqual({ ok: false, chyba: 'Vyplň svou e-mailovou schránku, ze které se bude posílat (např. jmeno@gmail.com).' });
    expect(zkontrolujNastaveni({ ...dobre, odesilatel: 'a@outlook.com' })).toMatchObject({ ok: false, chyba: expect.stringContaining('Outlook / Hotmail / iCloud') });
    expect(zkontrolujNastaveni({ ...dobre, server: 'smtp gmail' })).toEqual({ ok: false, chyba: 'Poštovní server „smtp gmail" nevypadá jako adresa serveru (např. smtp.gmail.com).' });
    expect(zkontrolujNastaveni({ ...dobre, komu: '' })).toEqual({ ok: false, chyba: 'Vyplň aspoň jednu adresu do „Komu" (účetní).' });
    expect(zkontrolujNastaveni({ ...dobre, komu: 'ucetni@firma' })).toEqual({ ok: false, chyba: '„ucetni@firma" není platná e-mailová adresa.' });
    const moc = Array.from({ length: MAX_ADRES + 1 }, (_, i) => `a${i}@b.cz`).join(',');
    expect(zkontrolujNastaveni({ ...dobre, komu: moc })).toEqual({ ok: false, chyba: `Nejvýš ${MAX_ADRES} adres v jednom poli.` });
  });

  it('podstrčená hlavička v adrese neprojde', () => {
    expect(zkontrolujNastaveni({ ...dobre, komu: 'ucetni@firma.cz\r\nBcc:x@y.cz' }).ok).toBe(false);
  });
});

describe('uložené nastavení a heslo', () => {
  it('nactiNastaveni: platný JSON → nastavení; rozbitý nebo neplatný → null', () => {
    const json = JSON.stringify({ odesilatel: 'a@gmail.com', server: 'smtp.gmail.com', komu: ['b@c.cz'], kopie: [] });
    expect(nactiNastaveni(json)).toEqual({ odesilatel: 'a@gmail.com', server: 'smtp.gmail.com', port: 465, komu: ['b@c.cz'], kopie: [] });
    expect(nactiNastaveni('{nejson')).toBeNull();
    expect(nactiNastaveni(JSON.stringify({ odesilatel: 'x' }))).toBeNull();
    expect(nactiNastaveni(null)).toBeNull();
    expect(nactiNastaveni('null')).toBeNull();
  });

  it('srovnejHeslo: mezery z hesla pro aplikace pryč', () => {
    expect(srovnejHeslo('abcd efgh ijkl mnop')).toBe('abcdefghijklmnop');
    expect(srovnejHeslo(undefined)).toBe('');
  });
});

describe('předmět a text', () => {
  it('celý měsíc: „Zápisy pivovaru – listopad 2026"', () => {
    expect(predmetExportu('2026-11-01', '2026-11-30')).toBe('Zápisy pivovaru – listopad 2026');
    expect(predmetExportu('2026-02-01', '2026-02-28')).toBe('Zápisy pivovaru – únor 2026');
  });

  it('vlastní období: od–do', () => {
    expect(predmetExportu('2026-11-01', '2026-11-15')).toBe('Zápisy pivovaru 1. 11. – 15. 11. 2026');
    expect(predmetExportu('2026-12-20', '2027-01-10')).toBe('Zápisy pivovaru 20. 12. 2026 – 10. 1. 2027');
    expect(predmetExportu('2026-10-01', '2026-11-30')).toBe('Zápisy pivovaru 1. 10. – 30. 11. 2026');
  });

  it('text e-mailu: co je v příloze a kdo poslal', () => {
    expect(textExportu('Zápisy pivovaru – listopad 2026', ['Odběr personál', 'Stáčení KEG'], 159, 'Jan')).toBe([
      'Dobrý den,',
      '',
      'v příloze je sešit Excel: zápisy pivovaru za listopad 2026.',
      'Listy: Odběr personál, Stáčení KEG (159 řádků).',
      '',
      'Odesláno z aplikace Pivovar Zajíc (Jan).',
    ].join('\n'));
    expect(textExportu('Zápisy pivovaru 1. 11. – 15. 11. 2026', [], 0)).toContain('zápisy pivovaru za 1. 11. – 15. 11. 2026.');
  });
});

describe('hlaskaChybySmtp', () => {
  it('přihlášení: kód, odpověď serveru a co zkontrolovat (s odkazem na hesla pro aplikace)', () => {
    const h = hlaskaChybySmtp({ krok: 'prihlaseni', kod: 535, odpoved: '5.7.8 Username and Password not accepted.' }, 'smtp.gmail.com');
    expect(h).toBe('Server smtp.gmail.com odmítl přihlášení. Server odpověděl: 535 5.7.8 Username and Password not accepted. Zkontroluj adresu schránky a heslo pro aplikace — u Gmailu musí být zapnuté dvoufázové ověření a heslo vytvořené na https://myaccount.google.com/apppasswords (běžné heslo ke schránce nefunguje).');
  });

  it('příjemce: která adresa', () => {
    expect(hlaskaChybySmtp({ krok: 'prijemce', kod: 550, odpoved: 'no such user', adresa: 'x@y.cz' }, 's'))
      .toBe('Server odmítl adresu x@y.cz. Server odpověděl: 550 no such user Zkontroluj ji v nastavení e-mailu.');
  });

  it('bez kódu (spojení, čas): řekne, co se stalo', () => {
    expect(hlaskaChybySmtp({ krok: 'ehlo', kod: null, odpoved: 'server neodpověděl do 20 s' }, 'smtp.gmail.com'))
      .toBe('Poštovní server smtp.gmail.com se nechová, jak má. (server neodpověděl do 20 s)');
    expect(hlaskaChybySmtp({ krok: 'zprava', kod: 552, odpoved: 'too big' }, 's')).toBe('Server zprávu nepřijal. Server odpověděl: 552 too big');
    expect(hlaskaChybySmtp({ krok: 'odesilatel', kod: 553, odpoved: 'not owned' }, 's')).toBe('Server nepřijal odesílatele. Server odpověděl: 553 not owned');
  });
});
