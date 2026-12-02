// 📮 Rozhovor s poštovním serverem (SMTP, RFC 5321 + AUTH podle RFC 4954).
// ---------------------------------------------------------------------------
// Edge funkce posli-export posílá sešit z Exportu do Excelu ze schránky
// majitele (2. 12. 2026: „rovnou poslat na mail účetní a sobě"). Supabase
// odchozí spojení na porty 25 a 587 nepouští, takže se jede na 465 — TLS
// hned od začátku (Gmail smtp.gmail.com, Seznam smtp.seznam.cz).
//
// Tady je jen rozhovor nad hotovým spojením (`SpojeniSmtp`): kdo spojení
// otevře (Deno.connectTls v index.ts, v testech skriptovaný server), je
// jedno. Proto jde celý rozhovor otestovat pod vitestem bez sítě.
//
// Heslo se posílá jen v příkazu AUTH a nikdy se neobjeví v chybě: chyba nese
// krok, kód a odpověď SERVERU (ta heslo neobsahuje).
import { base64Utf8 } from './email-zprava.ts';

export type SpojeniSmtp = {
  /** Další kus dat od serveru; `null` = server spojení zavřel. */
  cti(): Promise<Uint8Array | null>;
  pis(data: Uint8Array): Promise<void>;
  zavri(): void;
};

export type KrokSmtp = 'pozdrav' | 'ehlo' | 'prihlaseni' | 'odesilatel' | 'prijemce' | 'data' | 'zprava';

/** Selhání rozhovoru: v kterém kroku, s jakým kódem a co přesně server odpověděl. */
export class SmtpChyba extends Error {
  constructor(
    readonly krok: KrokSmtp,
    readonly kod: number | null,
    readonly odpoved: string,
    /** U kroku „prijemce": která adresa neprošla. */
    readonly adresa?: string,
  ) {
    super(`SMTP ${krok}: ${kod ?? 'bez odpovědi'} ${odpoved}`.trim());
    this.name = 'SmtpChyba';
  }
}

export type OdeslaniSmtp = {
  uzivatel: string;
  heslo: string;
  /** Adresa pro MAIL FROM (obálka). */
  od: string;
  /** Všichni příjemci (To i Cc) — obálka, ne hlavičky. */
  prijemci: string[];
  /** Hotová zpráva s hlavičkami (email-zprava.ts slozZpravu), konce řádků CRLF. */
  zprava: string;
  /** Jméno v EHLO. */
  ehloJmeno?: string;
  /** Jak dlouho čekat na každou odpověď serveru (ms). */
  casNaOdpoved?: number;
};

type Odpoved = { kod: number; radky: string[] };

const kodovac = new TextEncoder();
const dekoder = new TextDecoder();

/** Čte odpovědi serveru po řádcích; víceřádková odpověď („250-…") končí řádkem „250 …". */
class CteckaOdpovedi {
  private zbytek = '';
  constructor(private spojeni: SpojeniSmtp, private cas: number) {}

  private radek(krok: KrokSmtp): Promise<string> {
    const konec = this.zbytek.indexOf('\r\n');
    if (konec >= 0) {
      const r = this.zbytek.slice(0, konec);
      this.zbytek = this.zbytek.slice(konec + 2);
      return Promise.resolve(r);
    }
    let casovac: ReturnType<typeof setTimeout> | undefined;
    const vyprsi = new Promise<never>((_, odmitni) => {
      casovac = setTimeout(() => odmitni(new SmtpChyba(krok, null, `server neodpověděl do ${Math.round(this.cas / 1000)} s`)), this.cas);
    });
    // Spadlé spojení (reset, chyba TLS) je taky chyba kroku — s tím, co se stalo.
    const cteni = this.spojeni.cti().catch((e: unknown) => {
      throw new SmtpChyba(krok, null, `spojení selhalo: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    });
    return Promise.race([cteni, vyprsi])
      .finally(() => clearTimeout(casovac))
      .then((data) => {
        if (data === null) throw new SmtpChyba(krok, null, 'server ukončil spojení');
        this.zbytek += dekoder.decode(data, { stream: true });
        return this.radek(krok);
      });
  }

  async odpoved(krok: KrokSmtp): Promise<Odpoved> {
    const radky: string[] = [];
    for (;;) {
      const r = await this.radek(krok);
      const m = r.match(/^(\d{3})([ -]?)(.*)$/);
      if (!m) throw new SmtpChyba(krok, null, `nečitelná odpověď: ${r.slice(0, 200)}`);
      radky.push(m[3]);
      if (m[2] !== '-') return { kod: Number(m[1]), radky };
    }
  }
}

/** Zdvojí tečku na začátku řádku (RFC 5321 4.5.2) a přidá ukončovací „.". */
export function teckovani(zprava: string): string {
  const sCrlf = zprava.replace(/\r?\n/g, '\r\n');
  const zdvojene = sCrlf.split('\r\n').map((r) => (r.startsWith('.') ? `.${r}` : r)).join('\r\n');
  return `${zdvojene.endsWith('\r\n') ? zdvojene : `${zdvojene}\r\n`}.\r\n`;
}

/** Které způsoby přihlášení server nabízí (z odpovědi na EHLO). */
export function zpusobyPrihlaseni(ehlo: string[]): string[] {
  for (const r of ehlo) {
    const m = r.match(/^AUTH[ =](.*)$/i);
    if (m) return m[1].trim().toUpperCase().split(/\s+/);
  }
  return [];
}

/**
 * Pošle jednu zprávu po už otevřeném spojení. Spojení na konci zavře
 * (i po chybě). Vrací poslední odpověď serveru (s id zprávy, když ho dá).
 */
export async function posliPresSmtp(spojeni: SpojeniSmtp, o: OdeslaniSmtp): Promise<{ odpoved: string }> {
  const ctecka = new CteckaOdpovedi(spojeni, o.casNaOdpoved ?? 20000);
  const posli = (radek: string) => spojeni.pis(kodovac.encode(`${radek}\r\n`));
  const ocekavej = async (krok: KrokSmtp, kody: number[], adresa?: string): Promise<Odpoved> => {
    const odp = await ctecka.odpoved(krok);
    if (!kody.includes(odp.kod)) throw new SmtpChyba(krok, odp.kod, odp.radky.join(' ').slice(0, 500), adresa);
    return odp;
  };

  try {
    await ocekavej('pozdrav', [220]);
    await posli(`EHLO ${o.ehloJmeno ?? 'pivovar-zajic'}`);
    const ehlo = await ocekavej('ehlo', [250]);

    const zpusoby = zpusobyPrihlaseni(ehlo.radky);
    if (zpusoby.includes('PLAIN')) {
      await posli(`AUTH PLAIN ${base64Utf8(`\u0000${o.uzivatel}\u0000${o.heslo}`)}`);
      const odp = await ocekavej('prihlaseni', [235, 334]);
      if (odp.kod === 334) {
        // Server nechce údaje v prvním řádku — pošlou se zvlášť.
        await posli(base64Utf8(`\u0000${o.uzivatel}\u0000${o.heslo}`));
        await ocekavej('prihlaseni', [235]);
      }
    } else if (zpusoby.includes('LOGIN')) {
      await posli('AUTH LOGIN');
      await ocekavej('prihlaseni', [334]);
      await posli(base64Utf8(o.uzivatel));
      await ocekavej('prihlaseni', [334]);
      await posli(base64Utf8(o.heslo));
      await ocekavej('prihlaseni', [235]);
    } else {
      throw new SmtpChyba('prihlaseni', null, zpusoby.length ? `server nabízí jen ${zpusoby.join(', ')}` : 'server nenabízí přihlášení heslem');
    }

    await posli(`MAIL FROM:<${o.od}>`);
    await ocekavej('odesilatel', [250]);
    for (const prijemce of o.prijemci) {
      await posli(`RCPT TO:<${prijemce}>`);
      await ocekavej('prijemce', [250, 251], prijemce);
    }
    await posli('DATA');
    await ocekavej('data', [354]);
    await spojeni.pis(kodovac.encode(teckovani(o.zprava)));
    const prijato = await ocekavej('zprava', [250]);

    // Rozloučení je zdvořilost — zpráva už je přijatá, chyba tady nic nemění.
    try {
      await posli('QUIT');
      await ctecka.odpoved('zprava');
    } catch { /* server se může rozloučit i zavřením */ }
    return { odpoved: prijato.radky.join(' ') };
  } finally {
    spojeni.zavri();
  }
}
