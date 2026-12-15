# Check-listy na ploše a obrazovka Checklisty — úschova (15. 12. 2026)

**Co to bylo:**

- **Okno s denním check-listem na ploše** (`HomeChecklistModal.tsx` + `src/lib/homeChecklist.ts`): úkoly Provoz /
  Sklep / Výroba, odškrtávání, přidání a smazání, reset; na dlaždici počítadlo „hotovo/celkem". Pamatovalo se v telefonu
  (localStorage `pivovar_daily_checklist_v1`, `pivovar_daily_checklist_date`) — záznamy tam zůstaly beze změny.
  Okno bylo nedosažitelné, protože příznak `CHECKLISTY_ZAPNUTE` je vypnutý.
- **Obrazovka Checklisty & návody** (`src/screens/BreweryScreens.checklisty.tsx`): denní checklist a checklist várky
  (přepis ručně psaných poznámek z provozu 24. 9. 2026, kroky od vystírky po chlazení). Vyjmuto ze
  `src/screens/BreweryScreens.tsx` — ta teď obsahuje jen Kalkulačky. Ukazoval ji jen obal „Sanitace"
  (`../sanitacni-denik-haccp/`). Tady **není** původní cesta souboru: vrací se vložením zpět do `BreweryScreens.tsx`
  (`git apply -R archiv/zapojeni.patch` to udělá sám; soubor `BreweryScreens.checklisty.tsx` pak smaž — je to jen opis).

**Proč v úschově:** nepoužívané a rozdělané (majitel 15. 12. 2026).

## Co v živé appce zůstalo (nevracet, jen vypnuto příznakem)

Check-listy **před a po stáčení** (`BottlingChecklistModal`, `KeggingChecklistModal`, `src/lib/checklistData.ts`,
`src/lib/konecStaceni.ts`, tabulka `checklisty_hotovo`) — zapletené do stáčení KEG a lahví, proto se jen vypínají
příznakem `CHECKLISTY_ZAPNUTE` v `src/lib/skryteModuly.ts` (viz `docs/skryte-moduly.md`).

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/screens/HomeScreen.tsx` — dlaždice `checklists` otevírala okno, počítadlo na dlaždici, widget, vlastní stav
  a načítání denních úkolů.
- `src/lib/homeLayout.ts`, `src/lib/permissions.ts`, `src/components/Layout.tsx`, `src/App.tsx` — stránka a dlaždice.
- `src/lib/skryteModuly.ts` — příznak `CHECKLISTY_ZAPNUTE`.
- `src/lib/vstupniStranka.test.ts`, `src/components/NavodPouziti.tsx` (+ test), `src/lib/pozvanka.ts`,
  `scripts/tlacitka-zaklad.json`.
- `src/screens/BreweryScreens.tsx` — vyjmutá obrazovka Checklisty.
