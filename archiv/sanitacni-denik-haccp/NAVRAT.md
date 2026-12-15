# Sanitační deníky a HACCP — úschova (15. 12. 2026)

**Co to bylo:** obal „Sanitace" (`SanitaceTabbed.tsx`) se záložkami: Sanitační deník (tanky, `SanitationLogScreen`),
Lahve, Kegy, Výčepy (`BottleSanitationDiary`, `KegSanitationDiary`, `TapSanitationDiary`), HACCP (sanitační řád —
příručka, normy, BOZP, první pomoc; `HaccpScreen`), Checklisty (viz `../checklisty-plocha/`) a export všech deníků za
období pro hygienickou kontrolu (`exportSanitaci.ts`). Dále údržba plnicí linky (`BottlingLineMaintenance`).
12 souborů.

**Proč v úschově:** nepoužívané, od 13. 10. 2026 už schované příznakem `SANITACE_ZAPNUTA` (majitel 15. 12. 2026
rozhodl odstranit).

## Databáze (zůstala beze změny)

- Jen pro tuhle část: `tap_sanitation_logs`, `bottling_line_maintenance_tasks`.
- **Sdílené s živou appkou (nevracet, běží dál):** `sanitation_logs` (sanitace tanků ve Sklepě — `Cellar.tsx`,
  `HomeScreen.tsx`), `keg_sanitation_logs` a `bottle_sanitation_logs` (čte je Měsíční úklid:
  `MonthlyCleanupWarning`, `src/lib/kegSanitation.ts`, `src/lib/bottleSanitation.ts`).
- Všechny tabulky se dál zálohují.

## Co v živé appce zůstalo (nevracet)

Měsíční úklid (okno + upozornění), sanitace tanků ve Sklepě a týdenní kontroly, které na ni navazují.

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — `SanitaceTabbed` pro stránky `checklists`, `haccp`, `sanitation_log`, `sanitace_lahve`,
  `sanitace_kegy`, `sanitace_vycepy`.
- `src/components/Layout.tsx`, `src/lib/homeLayout.ts`, `src/screens/HomeScreen.tsx` — stránky, dlaždice
  a zkratky na ploše („Sanitační deník", „Sanitace výčepů a kegů").
- `src/lib/permissions.ts` — modul `haccp` (a mapování všech výše uvedených stránek na něj).
- `src/lib/skryteModuly.ts` — příznak `SANITACE_ZAPNUTA` a seznam skrytých stránek.
- `src/components/NavodPouziti.tsx` (+ test), `src/lib/pozvanka.ts`, `scripts/tlacitka-zaklad.json`.

## Při návratu

`SanitaceTabbed` importuje `ChecklistsScreen` z `BreweryScreens.tsx` — vrací se spolu s `../checklisty-plocha/`
(`BreweryScreens.checklisty.tsx`, `git apply -R archiv/zapojeni.patch` to vrátí samo).
