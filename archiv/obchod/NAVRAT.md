# Obchod — úschova (15. 12. 2026)

**Co to bylo:** samostatná část appky pro obchod (prodejnu): přehled zboží, naskladnění, inventura obchodu,
sklad obchodu počítaný z uzávěrek pokladny (včetně čtení fotky uzávěrky umělou inteligencí), hlídání chybějících
uzávěrek („mezery"), statistika a upozornění (odznak na dlaždici). 38 souborů: `src/screens/ObchodScreen.tsx`, `src/components/obchod/*`, `src/lib/obchod*.ts`,
`uctenkaSlouceni.ts`, `useObchodUpozorneni.ts` a jejich testy.

**Proč v úschově:** rozdělané a nepoužívané (majitel 15. 12. 2026).

## Databáze a server (zůstaly beze změny)

- Tabulky `obchod_zbozi`, `obchod_uzaverky`, `obchod_uzaverky_radky`, `obchod_zavreno`, `obchod_prijem`,
  `obchod_odpis`, `obchod_inventura` — data jsou v databázi, dál se zálohují.
- Edge funkce `parse-uzaverka-image` (+ `supabase/functions/_shared/uzaverka*.ts`) zůstává nasazená, z appky ji
  teď nikdo nevolá (volala ji `UzaverkaImport.tsx`). Hlídá ji seznam AI služeb (`scripts/lib/aiSluzby.mjs`).

## Co v živé appce zůstalo (nesouvisí s tímhle modulem, nevracet)

- **Prodejna** (fasování pro prodejnu, tabulka `fasovani_private`) a prodejní statistiky (`statistikaObchod.ts`).
- Role „obchod" u upozornění (`reminders.ts`) — je to role příjemce, ne stránka.

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — lazy import `ObchodScreen`, větev `page === 'obchod'`.
- `src/components/Layout.tsx` — typ `Page`, položka nabídky, skupina.
- `src/screens/HomeScreen.tsx` — dlaždice, odznak s počtem upozornění (`useObchodUpozorneni`).
- `src/lib/homeLayout.ts`, `src/lib/vychoziPlocha.ts` — dlaždice na ploše.
- `src/lib/permissions.ts` — práva stránky `obchod` (stejné jako `entry`).
- `src/lib/offlineKopie.ts` — šest tabulek `obchod_*` v `TABULKY_KOPIE` (kopie pro práci bez signálu;
  `obchod_uzaverky_radky` v kopii nebyla).
- `src/components/NavodPouziti.tsx` (+ test) a `src/lib/pozvanka.ts` — oddíl Obchod v Návodu a pozvánce.

## Při návratu

Zapni hlídání: nová tabulka patří do `TABULKY_KOPIE` jen když má jít obrazovka bez signálu (`docs/offline.md`).
Po návratu pusť `npx tsc --noEmit`, `npx vitest run` a zkontroluj velikost startu appky (`npm run zkontroluj-velikost`).
