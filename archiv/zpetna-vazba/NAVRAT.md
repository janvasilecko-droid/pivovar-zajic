# Zpětná vazba — úschova (15. 12. 2026)

**Co to bylo:** stránka Zpětná vazba (`Feedback.tsx`): poznámky uživatelů k appce (chyba, nápad, otázka, jiné,
stavy otevřeno / řeší se / hotovo / zamítnuto) a rozbor recenzí z Untappd (`UntappdAiAnalyzer.tsx`, předvyplněný
ukázkovým textem). Obal `PlanningTabbed.tsx` (záložky Kalendář | Feedback) držel obě části pohromadě. 3 soubory.

**Proč v úschově:** rozdělané a nepoužívané (majitel 15. 12. 2026). Chyby appky se hlásí správci (Návod: „Když něco
nesedí"), ne přes tuhle stránku.

## Databáze a server (zůstaly beze změny)

- Tabulka `feedback_notes`, dál se zálohuje.
- Edge funkce `analyze-reviews` (rozbor recenzí) zůstává nasazená; archivovaná obrazovka ji nevolala a v živé appce ji
  nevolá nikdo — kandidát na smazání (rozhodne majitel).

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — `PlanningTabbed` pro stránky `calendar` a `feedback`.
- `src/components/Layout.tsx`, `src/components/TabBar.tsx` (komentář), `src/lib/homeLayout.ts` — stránka a dlaždice.
- `src/lib/permissions.ts` — stránka `feedback` se řídila právem `catalogs`.
- `src/lib/upozorneniPoznamky.test.ts` — dva testy četly `PlanningTabbed.tsx` (v patchi jsou přepsané na kontrolu,
  že soubor v `src/` už není).
- `src/components/NavodPouziti.test.tsx`, `scripts/tlacitka-zaklad.json`.

## Při návratu

Obal `PlanningTabbed` zobrazuje Kalendář — vrací se spolu s `../kalendar-upozorneni/`.
