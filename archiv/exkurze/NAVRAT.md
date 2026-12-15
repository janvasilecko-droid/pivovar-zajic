# Exkurze — úschova (15. 12. 2026)

**Co to bylo:** stránka Exkurze (rezervace a přehled prohlídek pivovaru, počet návštěvníků) a obal
`MarketingTabbed.tsx` se dvěma záložkami **Akce | Exkurze**. 4 soubory: `src/screens/ExkurzeScreen.tsx`,
`src/screens/MarketingTabbed.tsx`, `src/lib/exkurzeData.ts` a test migrace dat.

**Proč v úschově:** rozdělané a nepoužívané (majitel 15. 12. 2026).

## Databáze (zůstala beze změny)

Tabulka `exkurze` — data jsou v databázi a dál se zálohují.

## Co v živé appce zůstalo (nevracet)

**Akce** (festivaly, půjčená technika) jsou dál v appce — `App.tsx` je teď vykresluje přímo
(`AkceScreen`, `src/screens/Akce.tsx`) bez záložek.

## Kde bylo zapojeno (změny v `archiv/zapojeni.patch`)

- `src/App.tsx` — `MarketingTabbed` místo `AkceScreen`, větev `page === 'exkurze'`.
- `src/components/Layout.tsx`, `src/components/QuickSearchModal.tsx` — stránka a hledání.
- `src/lib/homeLayout.ts`, `src/lib/vychoziPlocha.ts`, `src/screens/HomeScreen.tsx` — dlaždice.
- `src/lib/permissions.ts` — modul `exkurze` v právech uživatelů (práva uložená v databázi zůstala).
- `src/components/NavodPouziti.tsx` (+ test), `src/lib/pozvanka.ts` — zmínka v Návodu a pozvánce.
- `scripts/tlacitka-zaklad.json` — základ počtu tlačítek (`npm run zkontroluj-tlacitka`).

## Při návratu

Vrať soubory i zapojení; `App.tsx` pak zase obalí Akce záložkami přes `MarketingTabbed`.
