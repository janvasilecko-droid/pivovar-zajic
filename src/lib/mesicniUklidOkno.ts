// 🧹 Má se okno „Měsíční úklid" ukázat samo při spuštění appky?
// ---------------------------------------------------------------------------
// Pravidlo žije zvlášť (ne v components/MonthlyCleanupWarning.tsx), protože se na něj ptá i malá
// brána ve startu appky (components/MesicniUklidBrana.tsx). Okno samo je velké — checklisty obou
// linek a zápis do sanitárních deníků — a tři týdny z měsíce se neukazuje, proto se stahuje, až
// když je ho potřeba (úklid startu 5. 12. 2026, docs/udrzba.md). Brána i okno se musí ptát
// STEJNÉ funkce: jinak by brána okno nestáhla, i když se má ukázat.
import { isLastWeekOfMonth, readMonthlyCleanupStage } from './monthlyCleanup';

// Dvoufázové potlačení upozornění přes daný kalendářní měsíc — na výslovné přání uživatele:
// „Udělám na konci týdne" (kdykoliv do čtvrtka) ho jen odloží do pátku, kdy se připomene znovu;
// teprve druhé potvrzení (nebo „Už je to provedeno" kdykoliv) ho umlčí až do dalšího měsíce. Od
// prvního odkliknutí navíc na Domů zůstává tichá připomínková dlaždice (isMonthlyCleanupPending
// v lib/monthlyCleanup.ts), dokud není úklid hotový.
// Pátek/sobota/neděle = „pátek a dál" pro účely opětovného připomenutí — kdo appku zrovna v pátek
// neotevře, dostane upozornění při prvním otevření o víkendu, ne až příští týden (kdy už měsíc končí).
export function jePatekNeboPozdeji(ted: Date = new Date()): boolean {
  const dow = ted.getDay(); // 0 = neděle .. 6 = sobota
  return dow === 5 || dow === 6 || dow === 0;
}

/** Má se okno měsíčního úklidu při spuštění appky ukázat samo? (`monthKey` = cleanupMonthKey()) */
export function maSeUkazatMesicniUklid(monthKey: string): boolean {
  if (!isLastWeekOfMonth()) return false;
  const stage = readMonthlyCleanupStage(monthKey);
  if (stage === 'done') return false;
  if (!stage) return true;
  if (stage === 'week_start') return jePatekNeboPozdeji();
  return false;
}
