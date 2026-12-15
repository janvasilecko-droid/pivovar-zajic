// 🎓 Naučit AI sládka (R40) — záložka „Naučit“ a formulář, kterým se učí i přímo z chatu.
// ---------------------------------------------------------------------------
// Majitel 29. 11. 2026: „chci, abys pracoval na tom vlastním chatbotovi, kterého si můžu
// natrénovat pivovarskými věcmi“. Člověk napíše (nebo nadiktuje mikrofonem klávesnice), jak
// to u nich chodí; záznam se uloží mezi Zkušenosti sládků a AI sládek ho od další otázky
// přikládá a cituje (server: bible/supabase/functions/_shared/nauceno.ts).
//
// Ukládá vždy člověk svými slovy — chatbot v appce sám nezapisuje (R27, R28, R34). Seznam
// naučeného s úpravou a mazáním je tentýž jako dlaždice Zkušenosti sládků (BibleZkusenosti),
// takže úprava neztratí nic, co jednoduchý formulář neukazuje (druh, oblasti, zdroj).
import { useId, useState, type ReactNode } from 'react';
import { BookOpen, GraduationCap, MessageCircle, Mic, Pencil } from 'lucide-react';
import { KONEKTOR } from '../../lib/bibleClaude';
import {
  jdeNaucit, jistotyProRoli, NAUCENI_MAX_NAZEV, NAUCENI_MAX_TEXT, nazevZTextu, otazkaNaZkousku, vstupNauceni, vychoziJistota, ZDROJ_NAUCENI,
  type Jistota,
} from '../../lib/bibleNauceni';
import { smiPrispivat, type BibleRole } from '../../lib/bibleOpravneni';
import { zapisZkusenost } from '../../lib/bibleZkusenostiApi';
import { oznam } from '../../lib/toast';
import { BibleZkusenosti, ZKUSENOSTI_NAJEDNOU } from './BibleZkusenosti';

const KARTA = 'rounded-xl border border-neutral-700 bg-neutral-900 p-3';
/** Od kolika znaků do konce se ukáže, kolik místa zbývá. */
const UKAZAT_ZBYTEK = 500;

/**
 * Formulář „co si má AI sládek zapamatovat“: text, jak moc to platí a název (sám z první věty).
 * Používá ho záložka Naučit i chat („Naučit tohle“ pod vlastní zprávou, „Opravit / doplnit“ pod odpovědí).
 */
export function FormularNauceni({
  role, pocatecniText = '', pocatecniNazev = '', zdroj = ZDROJ_NAUCENI, popisek = 'Co si má AI sládek zapamatovat?', napoveda, tlacitko = 'Naučit',
  poUlozeni, zrusit,
}: {
  role: BibleRole | null;
  pocatecniText?: string;
  pocatecniNazev?: string;
  /** Odkud záznam je (uloží se k němu; člověk ho nevyplňuje). */
  zdroj?: string;
  popisek?: string;
  napoveda?: string;
  tlacitko?: string;
  poUlozeni: (nazev: string) => void;
  zrusit?: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(pocatecniText);
  const [nazev, setNazev] = useState(pocatecniNazev);
  const [jistota, setJistota] = useState<Jistota>(() => vychoziJistota(role));
  const [uklada, setUklada] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const volby = jistotyProRoli(role);
  const zNazvu = nazevZTextu(text);
  const jde = jdeNaucit({ text, nazev }) && !uklada;
  const zbyva = NAUCENI_MAX_TEXT - text.length;

  async function uloz() {
    if (!jde) return;
    setUklada(true);
    setChyba(null);
    const vstup = vstupNauceni({ text, nazev, jistota, zdroj }, role);
    const r = await zapisZkusenost(vstup);
    setUklada(false);
    if (r.stav === 'chyba') { setChyba(r.zprava); return; }
    oznam('Naučeno — AI sládek to použije hned u další otázky.');
    setText('');
    setNazev('');
    poUlozeni(vstup.nazev);
  }

  return (
    <form className="space-y-3" aria-label="Naučit AI sládka" onSubmit={(e) => { e.preventDefault(); void uloz(); }}>
      <div className="space-y-1">
        <label htmlFor={`${id}-text`} className="block text-xs font-black uppercase tracking-wide text-amber-400">{popisek}</label>
        <textarea
          id={`${id}-text`}
          className="input w-full normal-case"
          rows={5}
          maxLength={NAUCENI_MAX_TEXT}
          value={text}
          placeholder={napoveda ?? 'Např. „Podlahy ve sklepě myjeme pěnou, po oplachu dezinfekce, v pátek celý sklep.“ Piš svými slovy, nebo diktuj mikrofonem na klávesnici.'}
          onChange={(e) => setText(e.target.value)}
        />
        {zbyva <= UKAZAT_ZBYTEK && <p className="text-xs text-neutral-300" aria-live="polite">Zbývá {zbyva} znaků.</p>}
      </div>

      <fieldset className="space-y-1">
        <legend className="text-xs font-black uppercase tracking-wide text-amber-400">Jak moc to platí</legend>
        <div className="flex flex-wrap gap-2">
          {volby.map((j) => (
            <label key={j.id} className={`tap flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${jistota === j.id ? 'border-amber-500 bg-neutral-800 text-amber-100' : 'border-neutral-700 bg-neutral-900 text-neutral-200'}`}>
              <input type="radio" name={`${id}-jistota`} className="h-4 w-4 accent-amber-500" checked={jistota === j.id} onChange={() => setJistota(j.id)} />
              <span><span className="font-bold">{j.nazev}</span> <span className="text-xs text-neutral-300">— {j.popis}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1">
        <label htmlFor={`${id}-nazev`} className="block text-xs font-black uppercase tracking-wide text-neutral-300">Název (nemusíš — vezme se první věta)</label>
        <input id={`${id}-nazev`} className="input w-full normal-case" maxLength={NAUCENI_MAX_NAZEV} value={nazev} placeholder={zNazvu || 'např. Mytí podlah ve sklepě'}
          onChange={(e) => setNazev(e.target.value)} />
      </div>

      {chyba && <div role="alert" className="text-sm font-bold text-rose-300 break-words">{chyba}</div>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-amber" disabled={!jde}><GraduationCap size={18} aria-hidden="true" /> {uklada ? 'Ukládám…' : tlacitko}</button>
        {zrusit && <button type="button" className="btn-tmave" onClick={zrusit} disabled={uklada}>Zrušit</button>}
      </div>
    </form>
  );
}

function Zpusob({ ikona, nadpis, children }: { ikona: ReactNode; nadpis: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true">{ikona}</span>
      <span className="text-sm text-neutral-200"><span className="font-bold text-neutral-50">{nadpis}</span> — {children}</span>
    </li>
  );
}

/** Záložka „Naučit“: zápis nové věci, potvrzení s „Vyzkoušet“ a seznam všeho, co už AI sládek umí. */
export function BibleNaucit({ role, vyzkouset, zvyraznit = null, obnov = 0, doKnihovny }: {
  role: BibleRole;
  /** Položí otázku v chatu (přepne na záložku Zeptat se). */
  vyzkouset: (otazka: string) => void;
  /** Záznam z citace v odpovědi — seznam se na něj posune. */
  zvyraznit?: { id: string; klic: number } | null;
  /** Změna čísla načte seznam znovu (naučeno z chatu). */
  obnov?: number;
  /** Otevře Knihovnu dokumentů v hlavní aplikaci; bez ní vede odkaz. */
  doKnihovny?: () => void;
}) {
  const [naposled, setNaposled] = useState<string | null>(null);
  const [zapsano, setZapsano] = useState(0);
  const [pocet, setPocet] = useState<number | null>(null);
  const smiUcit = smiPrispivat(role);

  return (
    <div className="space-y-5">
      <section className="space-y-3" aria-labelledby="bible-naucit-nadpis">
        <h2 id="bible-naucit-nadpis" className="flex items-center gap-2 text-lg font-black text-neutral-50">
          <GraduationCap size={22} className="text-amber-400" aria-hidden="true" /> Nauč AI sládka, jak to děláte u vás
        </h2>
        <p className="max-w-2xl text-sm text-neutral-300">
          Napiš, co si má pamatovat — postup, recepturu, zkušenost, na co si dát pozor. Přiloží si to ke každé otázce, odpoví podle toho
          a řekne, že to má od vás. Kde se to liší od knih, řekne obojí.
        </p>
        {smiUcit ? (
          <div className={KARTA}>
            <FormularNauceni role={role} poUlozeni={(n) => { setNaposled(n); setZapsano((x) => x + 1); }} />
          </div>
        ) : (
          <div role="note" className={`${KARTA} text-sm text-neutral-200`}>
            Učit AI sládka smí přispěvatel a správce bible. Povolí to admin v aplikaci Pivovar Zajíc: Uživatelé → Práva → „Pivovarská bible“ (upravovat).
          </div>
        )}
        {naposled && (
          <div role="status" className="space-y-2 rounded-xl border border-emerald-600 bg-neutral-900 p-3 text-sm text-emerald-100">
            <p className="break-words">Naučeno: „{naposled}“. Použije to hned u další otázky.</p>
            <button type="button" className="btn-tmave" onClick={() => vyzkouset(otazkaNaZkousku(naposled))}>
              <MessageCircle size={18} aria-hidden="true" /> Vyzkoušet v chatu
            </button>
          </div>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="bible-naucit-umi">
        <h2 id="bible-naucit-umi" className="text-lg font-black text-neutral-50">
          Co už umí{pocet !== null ? ` (${pocet >= ZKUSENOSTI_NAJEDNOU ? `${ZKUSENOSTI_NAJEDNOU}+` : pocet})` : ''}
        </h2>
        <BibleZkusenosti role={role} bezZapisu obnov={zapsano + obnov} zvyraznit={zvyraznit} poNacteni={setPocet} />
      </section>

      <details className={`${KARTA} text-sm text-neutral-200`}>
        <summary className="tap cursor-pointer select-none py-1 font-bold text-neutral-50">Další způsoby, jak ho učit</summary>
        <ul className="mt-2 space-y-3">
          <Zpusob ikona={<Pencil size={18} />} nadpis="Oprav odpověď">
            v chatu pod každou odpovědí je „Opravit / doplnit“; pod svou zprávou máš „Naučit tohle“.
          </Zpusob>
          <Zpusob ikona={<BookOpen size={18} />} nadpis="Knihy a dokumenty (PDF)">
            nahrávají se v Knihovně dokumentů a AI sládek z nich cituje stránky.{' '}
            {doKnihovny
              ? <button type="button" className="tap font-bold text-amber-300 underline underline-offset-2" onClick={doKnihovny}>Otevřít Knihovnu dokumentů</button>
              : <a className="tap font-bold text-amber-300 underline underline-offset-2" href="/?page=bible&sub=knihovna">Otevřít Knihovnu dokumentů</a>}
          </Zpusob>
          <Zpusob ikona={<Mic size={18} />} nadpis="Hlasem přes aplikaci Claude">
            s konektorem „{KONEKTOR}“ stačí říct „Zapiš zkušenost: …“; Claude ji před uložením shrne a nechá potvrdit.
          </Zpusob>
        </ul>
      </details>
    </div>
  );
}
