// 🪟 Okno, které se stáhne a připojí, až když se poprvé otevře.
// ---------------------------------------------------------------------------
// Úklid startu appky (5. 12. 2026, docs/udrzba.md): start měl 268,0 kB ze stropu 270 kB a seděla
// v něm i okna, která člověk otevírá klepnutím (poznámky, hledání). Ta do startu nepatří —
// prohlížeč je musel stáhnout a zpracovat dřív, než ukázal plochu.
//
// Použití — komponenta okna se načte přes `lazyStranka` a zabalí sem:
//
//   const HomeNotesModal = lazyStranka(() => import('../components/HomeNotesModal').then((m) => ({ default: m.HomeNotesModal })));
//   …
//   <OknoAzPriOtevreni otevreno={showNotesModal}>
//     <HomeNotesModal isOpen={showNotesModal} onClose={() => setShowNotesModal(false)} />
//   </OknoAzPriOtevreni>
//
// Co drží chování stejné, jako když bylo okno ve startu:
//  • dokud se okno ani jednou neotevřelo, nic se nestahuje ani nepřipojuje,
//  • po prvním otevření zůstává připojené i zavřené — rozepsaný text v něm nezmizí,
//  • než se kus stáhne, nekreslí se nic. Bývá to okamžik: kusy má telefon uložené od instalace
//    verze (public/sw.js) a po startu si je appka stahuje v předstihu (lib/predstih.ts).
import { Suspense, useState, type ReactNode } from 'react';

/** Jednou pravda, napořád pravda: bylo `ted` někdy pravdivé (od připojení komponenty)? */
export function useUzBylo(ted: boolean): boolean {
  const [bylo, setBylo] = useState(ted);
  // Úprava stavu při kreslení téže komponenty — React ji provede hned, bez mezikroku na obrazovce.
  if (ted && !bylo) setBylo(true);
  return bylo || ted;
}

export function OknoAzPriOtevreni({ otevreno, children }: { otevreno: boolean; children: ReactNode }) {
  const bylo = useUzBylo(otevreno);
  if (!bylo) return null;
  return <Suspense fallback={null}>{children}</Suspense>;
}
