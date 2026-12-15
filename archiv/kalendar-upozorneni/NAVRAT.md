# Kalendář — úschova (15. 12. 2026)

**Co to bylo:** stránka Kalendář (`Calendar.tsx`): na telefonu seznam po dnech, na velkém displeji měsíc; vlastní
události (`calendar_events`) a k tomu jen ke čtení závozy a naplánované stáčení. Do obalu `PlanningTabbed`
(Kalendář | Feedback) ji zapojovala `App.tsx`. Na ploše byl i widget Kalendář. 1 soubor.

**Proč v úschově:** nepoužívané, od 13. 10. 2026 už schované příznakem `KALENDAR_ZAPNUT` (majitel 15. 12. 2026
rozhodl odstranit).

## Databáze (zůstala beze změny)

Tabulka `calendar_events` (+ čtení `bottling_plans`, `orders` — ty patří živé appce). Dál se zálohuje.

## Co v živé appce zůstalo (nevracet)

**Upozornění a poznámky** (stránka `reminders`, `Notes`): poznámky s upozorněním na ploše nebo po přihlášení —
zadávají se rovnou u poznámky. Název modulu v právech se zkrátil na „Poznámky a upozornění" (klíč `reminders` zůstal).

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — `PlanningTabbed` pro stránky `calendar` a `feedback` (obal je v `../zpetna-vazba/`).
- `src/components/Layout.tsx`, `src/lib/homeLayout.ts`, `src/screens/HomeScreen.tsx` — stránka, dlaždice, widget.
- `src/lib/permissions.ts` — stránka `calendar` se řídila právem `reminders`.
- `src/lib/skryteModuly.ts` — příznak `KALENDAR_ZAPNUT`.
- `src/components/NavodPouziti.test.tsx`, `scripts/tlacitka-zaklad.json`.

## Upomínky k objednávkám (databázová spoušť)

Funkce `sync_order_delivery_reminder()` v databázi zakládá při zadání dne dodání do `calendar_events` upomínku
3 dny předem v 8:45 (`description = 'order:<id objednávky>'`). **Běží dál**, ale od 13. 10. 2026 (příznak
`KALENDAR_ZAPNUT`) a teď definitivně je nikdo nevidí. Proto je z detailu objednávky pryč věta „Upomínka se
automaticky vytvoří v kalendáři na …" (`src/components/objednavky/OrderDetail.tsx`, je v `zapojeni.patch`). Při návratu
kalendáře se vrací i ta věta. Skutečná upozornění k závozům jdou jinou cestou (`reminders`, Poznámky a upozornění
na ploše — `Orders.tsx`, 48 h předem a v pondělí začátku týdne).

## Při návratu

Kalendář sdílel obal `PlanningTabbed.tsx` se Zpětnou vazbou — vrací se spolu s `../zpetna-vazba/`.
