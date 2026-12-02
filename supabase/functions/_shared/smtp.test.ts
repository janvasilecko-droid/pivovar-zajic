// Rozhovor s poštovním serverem (2. 12. 2026: Export do Excelu „rovnou poslat
// na mail účetní a sobě"). Server je tady skriptovaný — odpovídá na každý
// příkaz, který appka pošle.
import { describe, expect, it } from 'vitest';
import { SmtpChyba, posliPresSmtp, teckovani, zpusobyPrihlaseni, type SpojeniSmtp } from './smtp';

type Reakce = string | null | 'ZAVRIT';

/** Skriptovaný server: na každý příkaz (nebo celý blok DATA) vrátí odpověď. */
class FalesnyServer implements SpojeniSmtp {
  odeslano: string[] = [];
  data = '';
  zavreno = false;
  private bufer = '';
  private vData = false;
  private fronta: (Uint8Array | null)[] = [];
  private cekatel: ((d: Uint8Array | null) => void) | null = null;

  constructor(private reaguj: (prikaz: string) => Reakce, pozdrav: Reakce = '220 smtp.test ESMTP\r\n', private poKusech = false) {
    this.odpovez(pozdrav);
  }

  private dorucit(d: Uint8Array | null) {
    if (this.cekatel) { const c = this.cekatel; this.cekatel = null; c(d); } else this.fronta.push(d);
  }

  private odpovez(r: Reakce) {
    if (r === null) return;
    if (r === 'ZAVRIT') { this.dorucit(null); return; }
    const bajty = new TextEncoder().encode(r);
    if (this.poKusech) for (const b of bajty) this.dorucit(Uint8Array.of(b));
    else this.dorucit(bajty);
  }

  cti(): Promise<Uint8Array | null> {
    if (this.fronta.length) return Promise.resolve(this.fronta.shift() ?? null);
    return new Promise((ok) => { this.cekatel = ok; });
  }

  async pis(data: Uint8Array) {
    this.bufer += new TextDecoder().decode(data);
    for (;;) {
      if (this.vData) {
        const konec = this.bufer.indexOf('\r\n.\r\n');
        if (konec < 0) return;
        this.data = this.bufer.slice(0, konec + 2);
        this.bufer = this.bufer.slice(konec + 5);
        this.vData = false;
        this.odeslano.push('<DATA>');
        this.odpovez(this.reaguj('<DATA>'));
        continue;
      }
      const konec = this.bufer.indexOf('\r\n');
      if (konec < 0) return;
      const radek = this.bufer.slice(0, konec);
      this.bufer = this.bufer.slice(konec + 2);
      this.odeslano.push(radek);
      const odp = this.reaguj(radek);
      if (radek === 'DATA' && odp?.startsWith('354')) this.vData = true;
      this.odpovez(odp);
    }
  }

  zavri() { this.zavreno = true; }
}

/** Server, který všechno přijme (PLAIN i LOGIN), s možností přebít jednotlivé příkazy. */
function vstricny(prebij: (prikaz: string) => Reakce | undefined = () => undefined, ehlo = '250-smtp.test\r\n250-SIZE 35882577\r\n250-AUTH LOGIN PLAIN XOAUTH2\r\n250 SMTPUTF8\r\n') {
  let prihlaseniLogin = 0;
  return (p: string): Reakce => {
    const jine = prebij(p);
    if (jine !== undefined) return jine;
    if (p.startsWith('EHLO')) return ehlo;
    if (p.startsWith('AUTH PLAIN')) return '235 2.7.0 Accepted\r\n';
    if (p === 'AUTH LOGIN') { prihlaseniLogin = 1; return '334 VXNlcm5hbWU6\r\n'; }
    if (prihlaseniLogin === 1) { prihlaseniLogin = 2; return '334 UGFzc3dvcmQ6\r\n'; }
    if (prihlaseniLogin === 2) { prihlaseniLogin = 0; return '235 2.7.0 Accepted\r\n'; }
    if (p.startsWith('MAIL FROM')) return '250 2.1.0 OK\r\n';
    if (p.startsWith('RCPT TO')) return '250 2.1.5 OK\r\n';
    if (p === 'DATA') return '354 Go ahead\r\n';
    if (p === '<DATA>') return '250 2.0.0 OK 1764676132 id-zpravy - gsmtp\r\n';
    if (p === 'QUIT') return '221 2.0.0 closing connection\r\n';
    return '500 neznámý příkaz\r\n';
  };
}

const ZPRAVA = 'From: a@b.cz\r\nTo: c@d.cz\r\nSubject: x\r\n\r\n.tečka na začátku\r\nřádek\r\n';
const odeslani = (o: Partial<Parameters<typeof posliPresSmtp>[1]> = {}) => ({
  uzivatel: 'majitel@gmail.com', heslo: 'abcd efgh ijkl mnop', od: 'majitel@gmail.com',
  prijemci: ['ucetni@firma.cz', 'majitel@gmail.com'], zprava: ZPRAVA, casNaOdpoved: 200, ...o,
});
const dekoduj = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

async function chyba(p: Promise<unknown>): Promise<SmtpChyba> {
  try { await p; } catch (e) { if (e instanceof SmtpChyba) return e; throw e; }
  throw new Error('čekala se chyba');
}

describe('posliPresSmtp', () => {
  it('celý rozhovor s přihlášením PLAIN: příkazy v pořadí, tečka zdvojená, spojení zavřené', async () => {
    const s = new FalesnyServer(vstricny());
    const vysledek = await posliPresSmtp(s, odeslani());
    expect(s.odeslano.map((r) => r.replace(/^AUTH PLAIN .+$/, 'AUTH PLAIN …'))).toEqual([
      'EHLO pivovar-zajic', 'AUTH PLAIN …', 'MAIL FROM:<majitel@gmail.com>',
      'RCPT TO:<ucetni@firma.cz>', 'RCPT TO:<majitel@gmail.com>', 'DATA', '<DATA>', 'QUIT',
    ]);
    const auth = s.odeslano[1].slice('AUTH PLAIN '.length);
    expect(dekoduj(auth)).toBe('\u0000majitel@gmail.com\u0000abcd efgh ijkl mnop');
    expect(s.data).toBe('From: a@b.cz\r\nTo: c@d.cz\r\nSubject: x\r\n\r\n..tečka na začátku\r\nřádek\r\n');
    expect(vysledek.odpoved).toBe('2.0.0 OK 1764676132 id-zpravy - gsmtp');
    expect(s.zavreno).toBe(true);
  });

  it('server nabízí jen LOGIN: jméno a heslo zvlášť v base64', async () => {
    const s = new FalesnyServer(vstricny(undefined, '250-smtp.test\r\n250 AUTH LOGIN\r\n'));
    await posliPresSmtp(s, odeslani());
    expect(s.odeslano.slice(1, 4)).toEqual(['AUTH LOGIN', btoa('majitel@gmail.com'), btoa('abcd efgh ijkl mnop')]);
  });

  it('PLAIN, kterému server odpoví 334: údaje se pošlou zvlášť', async () => {
    let pokus = 0;
    const s = new FalesnyServer(vstricny((p) => {
      if (p.startsWith('AUTH PLAIN')) return '334 \r\n';
      if (pokus === 0 && /^[A-Za-z0-9+/=]+$/.test(p) && p.length > 20) { pokus++; return '235 OK\r\n'; }
      return undefined;
    }));
    await posliPresSmtp(s, odeslani());
    expect(dekoduj(s.odeslano[2])).toBe('\u0000majitel@gmail.com\u0000abcd efgh ijkl mnop');
  });

  it('PLAIN přes 334 a pak 535: přihlášení selže a dál se nepokračuje', async () => {
    let poslano = false;
    const s = new FalesnyServer(vstricny((p) => {
      if (p.startsWith('AUTH PLAIN')) return '334 \r\n';
      if (!poslano && /^[A-Za-z0-9+/=]+$/.test(p) && p.length > 20) { poslano = true; return '535 5.7.8 Authentication failed\r\n'; }
      return undefined;
    }));
    const e = await chyba(posliPresSmtp(s, odeslani()));
    expect([e.krok, e.kod]).toEqual(['prihlaseni', 535]);
    expect(s.odeslano).not.toContain('MAIL FROM:<majitel@gmail.com>');
  });

  it('odmítnuté přihlášení (535): krok, kód a odpověď serveru — heslo v chybě není', async () => {
    const s = new FalesnyServer(vstricny((p) => (p.startsWith('AUTH PLAIN') ? '535-5.7.8 Username and Password not accepted.\r\n535 5.7.8 Learn more at https://support.google.com/mail/?p=BadCredentials\r\n' : undefined)));
    const e = await chyba(posliPresSmtp(s, odeslani()));
    expect(e.krok).toBe('prihlaseni');
    expect(e.kod).toBe(535);
    expect(e.odpoved).toBe('5.7.8 Username and Password not accepted. 5.7.8 Learn more at https://support.google.com/mail/?p=BadCredentials');
    expect(e.message).not.toContain('abcd');
    expect(JSON.stringify(e)).not.toContain('abcd');
    expect(s.odeslano).not.toContain('MAIL FROM:<majitel@gmail.com>');
    expect(s.zavreno).toBe(true);
  });

  it('odmítnutý příjemce: řekne, která adresa', async () => {
    const s = new FalesnyServer(vstricny((p) => (p === 'RCPT TO:<majitel@gmail.com>' ? '550 5.1.1 The email account that you tried to reach does not exist.\r\n' : undefined)));
    const e = await chyba(posliPresSmtp(s, odeslani()));
    expect(e.krok).toBe('prijemce');
    expect(e.kod).toBe(550);
    expect(e.adresa).toBe('majitel@gmail.com');
    expect(s.odeslano).not.toContain('DATA');
  });

  it('server zprávu nepřijme (552 velikost)', async () => {
    const s = new FalesnyServer(vstricny((p) => (p === '<DATA>' ? '552 5.3.4 Message size exceeds fixed limit\r\n' : undefined)));
    const e = await chyba(posliPresSmtp(s, odeslani()));
    expect([e.krok, e.kod]).toEqual(['zprava', 552]);
  });

  it('špatný pozdrav (554) i nenabídnuté přihlášení skončí chybou', async () => {
    const zly = new FalesnyServer(vstricny(), '554 nechci\r\n');
    expect((await chyba(posliPresSmtp(zly, odeslani()))).krok).toBe('pozdrav');
    const bez = new FalesnyServer(vstricny(undefined, '250-smtp.test\r\n250 SIZE 1000\r\n'));
    const e = await chyba(posliPresSmtp(bez, odeslani()));
    expect([e.krok, e.kod, e.odpoved]).toEqual(['prihlaseni', null, 'server nenabízí přihlášení heslem']);
    const jenOauth = new FalesnyServer(vstricny(undefined, '250-smtp.test\r\n250 AUTH XOAUTH2 OAUTHBEARER\r\n'));
    expect((await chyba(posliPresSmtp(jenOauth, odeslani()))).odpoved).toBe('server nabízí jen XOAUTH2, OAUTHBEARER');
  });

  it('server mlčí: po čase chyba, ne čekání do nekonečna', async () => {
    const s = new FalesnyServer(vstricny((p) => (p.startsWith('EHLO') ? null : undefined)));
    const e = await chyba(posliPresSmtp(s, odeslani({ casNaOdpoved: 30 })));
    expect([e.krok, e.kod]).toEqual(['ehlo', null]);
    expect(e.odpoved).toContain('neodpověděl');
    expect(s.zavreno).toBe(true);
  });

  it('server zavře spojení uprostřed', async () => {
    const s = new FalesnyServer(vstricny((p) => (p.startsWith('MAIL') ? 'ZAVRIT' : undefined)));
    const e = await chyba(posliPresSmtp(s, odeslani()));
    expect([e.krok, e.odpoved]).toEqual(['odesilatel', 'server ukončil spojení']);
  });

  it('odpovědi rozsekané po bajtech se složí správně', async () => {
    const s = new FalesnyServer(vstricny(), '220 smtp.test ESMTP\r\n', true);
    await expect(posliPresSmtp(s, odeslani())).resolves.toEqual({ odpoved: '2.0.0 OK 1764676132 id-zpravy - gsmtp' });
  });

  it('nepovedené rozloučení (server zavře po přijetí) odeslání nezkazí', async () => {
    const s = new FalesnyServer(vstricny((p) => (p === 'QUIT' ? 'ZAVRIT' : undefined)));
    await expect(posliPresSmtp(s, odeslani())).resolves.toBeTruthy();
  });

  it('nečitelná odpověď je chyba, ne tichý úspěch', async () => {
    const s = new FalesnyServer(vstricny((p) => (p.startsWith('EHLO') ? 'nesmysl\r\n' : undefined)));
    expect((await chyba(posliPresSmtp(s, odeslani()))).odpoved).toBe('nečitelná odpověď: nesmysl');
  });
});

describe('pomocné', () => {
  it('teckovani: tečka na začátku řádku zdvojená, LF na CRLF, ukončovací tečka', () => {
    expect(teckovani('a\n.b\r\n..c')).toBe('a\r\n..b\r\n...c\r\n.\r\n');
    expect(teckovani('a\r\n')).toBe('a\r\n.\r\n');
    expect(teckovani('')).toBe('\r\n.\r\n');
  });

  it('zpusobyPrihlaseni: nové i staré zápisy, bez AUTH nic', () => {
    expect(zpusobyPrihlaseni(['smtp.test', 'AUTH LOGIN PLAIN XOAUTH2', 'SMTPUTF8'])).toEqual(['LOGIN', 'PLAIN', 'XOAUTH2']);
    expect(zpusobyPrihlaseni(['AUTH=login plain'])).toEqual(['LOGIN', 'PLAIN']);
    expect(zpusobyPrihlaseni(['SIZE 100'])).toEqual([]);
  });
});

describe('spojení, které spadne', () => {
  it('chyba čtení (reset, TLS) je chyba kroku s důvodem, ne neošetřená výjimka', async () => {
    const s: SpojeniSmtp = {
      cti: () => Promise.reject(new Error('connection reset by peer')),
      pis: async () => {},
      zavri: () => {},
    };
    const e = await chyba(posliPresSmtp(s, odeslani()));
    expect([e.krok, e.kod, e.odpoved]).toEqual(['pozdrav', null, 'spojení selhalo: connection reset by peer']);
  });
});
