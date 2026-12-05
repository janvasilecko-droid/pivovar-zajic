// 🧹 Brána okna „Měsíční úklid": okno se stáhne, až když je ho potřeba.
// ---------------------------------------------------------------------------
// Okno (components/MonthlyCleanupWarning.tsx) s sebou nese checklisty obou linek a zápis do
// sanitárních deníků — asi 9 kB startu, které do 5. 12. 2026 stahoval každý při každém spuštění,
// přestože se okno ukazuje jen v posledním týdnu měsíce (úklid startu, docs/udrzba.md).
//
// Brána je malá a ve startu zůstává. Okno stáhne a připojí ve dvou případech — přesně v těch,
// kdy se dřív samo otevřelo:
//  • při spuštění, když se má ukázat samo (lib/mesicniUklidOkno.ts — stejné pravidlo, jakým se
//    okno řídí při připojení),
//  • když ho vyvolá červená dlaždice „Měsíční úklid" na ploše (událost OTEVRIT_MESICNI_UKLID_EVENT).
//    Tehdy se připojí rovnou otevřené s checklistem; je-li už připojené, událost si obslouží samo.
//
// Komu se okno ukazuje (Uživatelé → Práva), dál rozhoduje okno samo — brána o právech neví nic.
import { Suspense, useEffect, useState } from 'react';
import { cleanupMonthKey, OTEVRIT_MESICNI_UKLID_EVENT } from '../lib/monthlyCleanup';
import { maSeUkazatMesicniUklid } from '../lib/mesicniUklidOkno';
import { lazyStranka } from '../lib/lazyStranka';

const MonthlyCleanupWarning = lazyStranka(() => import('./MonthlyCleanupWarning').then((m) => ({ default: m.MonthlyCleanupWarning })));

type Props = {
  onOpenMonthlyChecklist?: () => void;
  onOpenKegMonthlyChecklist?: () => void;
};

export function MesicniUklidBrana({ onOpenMonthlyChecklist, onOpenKegMonthlyChecklist }: Props) {
  const [potreba, setPotreba] = useState(() => maSeUkazatMesicniUklid(cleanupMonthKey()));
  // Dlaždice chtěla okno s checklistem dřív, než bylo připojené (nebo než se stihlo stáhnout).
  const [sChecklistem, setSChecklistem] = useState(false);

  useEffect(() => {
    const otevri = () => { setSChecklistem(true); setPotreba(true); };
    window.addEventListener(OTEVRIT_MESICNI_UKLID_EVENT, otevri);
    return () => window.removeEventListener(OTEVRIT_MESICNI_UKLID_EVENT, otevri);
  }, []);

  if (!potreba) return null;
  return (
    <Suspense fallback={null}>
      <MonthlyCleanupWarning
        onOpenMonthlyChecklist={onOpenMonthlyChecklist}
        onOpenKegMonthlyChecklist={onOpenKegMonthlyChecklist}
        otevritSChecklistem={sChecklistem}
      />
    </Suspense>
  );
}
