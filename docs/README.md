# Dokumentace — co kde je

Začni v kořenovém [`README.md`](../README.md) (spuštění, nasazení, kontroly, čtyři pravidla skladu).
Tady je zbytek. **Platné návody** se udržují; **seznamy návrhů** jsou historie.

## Platné návody a pravidla

| Soubor | O čem je |
|---|---|
| [`predani.md`](predani.md) | Předání projektu: z čeho je postavený, služby, přístupy (jen názvy), spuštění, nasazení |
| [`udrzba.md`](udrzba.md) | Provoz a dlouhodobá údržba: co se hlídá samo, co je na člověku, pravidla pro změny |
| [`offline.md`](offline.md) | Práce bez signálu — jak funguje, omezení, jak ji zkoušet |
| [`starsi-telefony.md`](starsi-telefony.md) | Starší Android — podlaha prohlížeče (Chrome 66) a co se kvůli ní nesmí |
| [`jednotny-styl.md`](jednotny-styl.md) | Jeden styl pro celou aplikaci |
| [`mobil-po-strankach.md`](mobil-po-strankach.md) | Ovládání na telefonu, obrazovka po obrazovce |
| [`skryte-moduly.md`](skryte-moduly.md) | Dočasně skryté části aplikace |
| [`push-upozorneni-navod.md`](push-upozorneni-navod.md) | Upozornění na telefon, i když appka neběží |
| [`vkladani-do-google-tabulky.md`](vkladani-do-google-tabulky.md) | Automatické vkládání zápisů do Google Tabulky |
| [`pivovarska-bible/`](pivovarska-bible/) | Pivovarská bible a AI sládek — architektura, etapy, rozhodnutí |
| [`../zalohy/OBNOVA.md`](../zalohy/OBNOVA.md) | Obnova databáze ze zálohy |
| [`../whatsapp-bridge/README.md`](../whatsapp-bridge/README.md) | WhatsApp most — provoz a „když WhatsApp nechodí" |

## WhatsApp — starší návody

Vznikaly postupně při zavádění; platný stav popisuje `whatsapp-bridge/README.md`.

- [`whatsapp-bridge-deploy-navod.md`](whatsapp-bridge-deploy-navod.md) — nasazení mostu na Render krok za krokem
- [`whatsapp-integration-developer.md`](whatsapp-integration-developer.md) — popis pro vývojáře
- [`whatsapp-llm-fallback-deploy.md`](whatsapp-llm-fallback-deploy.md) — záložní AI (Gemini → Groq → Mistral → OpenAI)
- [`whatsapp-deployment-status.md`](whatsapp-deployment-status.md), [`whatsapp-make-integration.md`](whatsapp-make-integration.md) — dřívější řešení (Make.com)

## Historie — seznamy návrhů (září 2026)

Průchody appkou s návrhy vylepšení. **Neaktualizují se** a neříkají, jak appka funguje dnes —
co se z nich udělalo, je v kódu (komentáře na ně odkazují, proto zůstávají na místě).

`50-vylepseni.md`, `50-vylepseni-stav.md`, `50-vylepseni-podruhe.md`, `50-vylepseni-telefon-a-stabilita.md`,
`29-vylepseni.md`, `20-grafickych-vylepseni.md`, `50-navrhu-2026-09-07.md`, `20-navrhu-2026-09-08.md`,
`30-navrhu-2026-09-10.md`, `50-navrhu-2026-09-10-treti.md`, `50-navrhu-2026-09-13.md`, `20-navrhu-2026-09-13.md`

## Jednorázové skripty SQL

`set-llm-api-keys.sql`, `spustit-vsechny-migrace.sql`, `whatsapp-uklid-soukromych-zprav.sql` — pomůcky
z doby zavádění. Migrace se dnes pouštějí v appce (Audit → Databázové migrace).
