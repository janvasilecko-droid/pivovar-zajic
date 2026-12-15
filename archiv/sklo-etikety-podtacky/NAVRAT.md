# Sklo, Etikety, Podtácky — úschova (15. 12. 2026)

**Co to bylo:** stránka `SkloPromoScreen.tsx` (přes 1 100 řádků): příjem a výdej skleniček, podtácků, kelímků
a promo předmětů, nákupy etiket a obalového materiálu, zůstatky uzávěrek (korunky, PET uzávěry), export do Excelu.
Ve Skladu byla čtvrtá záložka „Sklo, Etikety, Podtáčky"; na ploše samostatná dlaždice. 1 soubor.

**Proč v úschově:** nepoužívané, od 13. 10. 2026 už schované příznakem `SKLO_PROMO_ZAPNUTO` (majitel 15. 12. 2026
rozhodl odstranit).

## Databáze (zůstala beze změny)

- Jen pro tuhle stránku: `sklo_promo_entries`.
- **Sdílené s živou appkou (nevracet):** `label_purchases` a `obal_nakupy` — čte je upozornění na docházející materiál
  (`src/lib/labelStock.ts`, okno `CriticalMaterialAlertModal`). Dál se zálohují.

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — stránka `sklo_promo` (vykreslovala se přes `Dashboard` s `initialTab="sklo_promo"`).
- `src/screens/Dashboard.tsx` (+ test) — záložka a načtení `SkloPromoScreen`.
- `src/components/SkladZalozky.tsx` — čtvrtá záložka Skladu.
- `src/components/Layout.tsx`, `src/components/QuickSearchModal.tsx`, `src/lib/homeLayout.ts`,
  `src/screens/HomeScreen.tsx` — stránka, hledání, dlaždice.
- `src/lib/permissions.ts` — modul `sklo_promo` („Sklad lahve, sklo, etikety…").
- `src/lib/skryteModuly.ts` — příznak `SKLO_PROMO_ZAPNUTO`.
- `src/components/NavodPouziti.tsx` (+ test), `src/lib/pozvanka.ts`, `scripts/tlacitka-zaklad.json`.
