// 🤖 AI sládek: chatbot, učení a hledání v knihách na třech kartách.
// Sdílí ho Pivovarská bible v hlavní aplikaci (screens/BibleScreen.tsx) i samostatná aplikace
// AI sládek na /sladek/ (screens/SladekApp.tsx, R39) — jeden kód, takže obě chodí stejně.
// Karta „Naučit“ (R40): člověk zapíše, jak to u nich chodí, a AI sládek to od další otázky používá.
import { useEffect, useState } from 'react';
import { Bot, GraduationCap, Search, type LucideIcon } from 'lucide-react';
import { smiPrispivat, type BibleRole } from '../../lib/bibleOpravneni';
import { BibleChat } from './BibleChat';
import { BibleHledani } from './BibleHledani';
import { BibleNaucit } from './BibleNaucit';

export const OTAZKA_PROBLEMU = 'Najdi možné příčiny tohoto problému: projdi příznaky a dotčené várky, porovnej je s literaturou a zkušenostmi '
  + 'a řekni, co mám ověřit a změřit. Podstatná zjištění zapiš k problému.';

type Karta = 'chat' | 'naucit' | 'hledani';

/** AI sládek: chatbot, učení a hledání v knihách na kartách (chat zůstává při přepnutí rozpracovaný). */
export function BibleAiSladek({ otevri, dotazHledani = null, problem = null, role, doKnihovny }: {
  otevri: (dokumentId: string, list: number) => void;
  dotazHledani?: string | null;
  problem?: { id: string; nazev: string } | null;
  role: BibleRole | null;
  /** Otevře Knihovnu dokumentů (přidání další knihy); bez ní se tlačítko v přehledu knih nezobrazí. */
  doKnihovny?: () => void;
}) {
  const [karta, setKarta] = useState<Karta>(dotazHledani ? 'hledani' : 'chat');
  const [otazka, setOtazka] = useState<{ text: string; klic: number } | null>(problem ? { text: OTAZKA_PROBLEMU, klic: 1 } : null);
  // Naučený záznam, na který ukázala citace v odpovědi — karta Naučit se na něj posune.
  const [nauceny, setNauceny] = useState<{ id: string; klic: number } | null>(null);
  // Naučeno přímo z chatu → seznam na kartě Naučit se načte znovu.
  const [nauceno, setNauceno] = useState(0);
  // Karta Naučit se načte až při prvním otevření (chat na ni nečeká) a pak už zůstává — rozepsaný text se nesmí ztratit.
  const [naucitOtevreno, setNaucitOtevreno] = useState(false);
  useEffect(() => { if (karta === 'naucit') setNaucitOtevreno(true); }, [karta]);
  const zeptejSe = (q: string) => { setOtazka((o) => ({ text: q, klic: (o?.klic ?? 0) + 1 })); setKarta('chat'); };
  const zalozka = (id: Karta, nazev: string, Ikona: LucideIcon) => (
    <button type="button" role="tab" id={`bible-karta-${id}`} aria-selected={karta === id} aria-controls={`bible-panel-${id}`}
      className={karta === id ? 'btn-amber' : 'btn-tmave'} onClick={() => setKarta(id)}>
      <Ikona size={18} /> {nazev}
    </button>
  );
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="AI sládek" className="flex flex-wrap gap-2">
        {zalozka('chat', 'Zeptat se', Bot)}
        {zalozka('naucit', 'Naučit', GraduationCap)}
        {zalozka('hledani', 'Hledání v knihách', Search)}
      </div>
      <div role="tabpanel" id="bible-panel-chat" aria-labelledby="bible-karta-chat" hidden={karta !== 'chat'}>
        <BibleChat otevri={otevri} problem={problem} otazkaZvenku={otazka} role={role} doKnihovny={smiPrispivat(role) ? doKnihovny : undefined}
          otevriNaucene={(id) => { setNauceny((n) => ({ id, klic: (n?.klic ?? 0) + 1 })); setKarta('naucit'); }}
          poNauceni={() => setNauceno((n) => n + 1)} />
      </div>
      <div role="tabpanel" id="bible-panel-naucit" aria-labelledby="bible-karta-naucit" hidden={karta !== 'naucit'}>
        {role !== null && (naucitOtevreno || karta === 'naucit') && (
          <BibleNaucit role={role} vyzkouset={zeptejSe} zvyraznit={nauceny} obnov={nauceno} doKnihovny={smiPrispivat(role) ? doKnihovny : undefined} />
        )}
      </div>
      <div role="tabpanel" id="bible-panel-hledani" aria-labelledby="bible-karta-hledani" hidden={karta !== 'hledani'}>
        <BibleHledani otevri={otevri} pocatecniDotaz={dotazHledani ?? undefined} zeptatSe={zeptejSe} />
      </div>
    </div>
  );
}
