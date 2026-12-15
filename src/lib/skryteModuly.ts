// 🙈 Skryté a odstraněné části aplikace.
// ---------------------------------------------------------------------------
// ODSTRANĚNÉ (15. 12. 2026, majitel: „z aplikace odstraň někam do úschovy přebytečné věci: obchod, pivovarská
// bible, exkurze, knihu jízd, sanitační deníky… funkce, který jsou rozdělaný a nepoužívají se, hlavně musí
// fungovat čtení z WhatsAppu, objednávky, fasování celkově, tanky, závoz, kalkulačky, rozbor"): zdrojáky leží
// v `archiv/` (postup návratu: archiv/README.md), v appce po nich nezbyla dlaždice, stránka ani odkaz.
// Dřívější příznaky SANITACE_ZAPNUTA, SKLO_PROMO_ZAPNUTO a KALENDAR_ZAPNUT (od 13. 10. 2026 vypnuté) zanikly
// s nimi — kód, který vypínaly, už v appce není. Data v databázi se nemazala.
//
// STÁLE SKRYTÉ (kód zůstává v živých tocích, proto se jen vypíná příznakem):
//   CHECKLISTY_ZAPNUTE Check-listy a úkoly před/po stáčením (KEG i Lahve, plocha) — včetně brány „před
//                      uložením stáčení vyplň checklist"
//   CO2_ZAPNUTO        Foukání CO2 (dlaždice i kulaté tlačítko nahoře)
//
// Dlaždice „Nová obj." je jen záložka uvnitř Objednávek (+ spodní lišta),
// ne dlaždice na ploše — viz DLAZDICE_JEN_V_OBJEDNAVKACH.
export const CHECKLISTY_ZAPNUTE = false;
/** Foukání CO2: dlaždice na ploše i kulaté tlačítko nahoře (13. 10. 2026). */
export const CO2_ZAPNUTO = false;
/**
 * Úprava skladu (týdenní počítání od 20. 10. 2026) jako reset skladu.
 * 14. 10. se vypnulo kvůli zrušeným pondělním inventurám; 20. 10. se počítání
 * znovu stalo základem skladu k dni uložení. Bez tohohle příznaku zůstane
 * starý stav (27. 10. 2026: Winter 1 l napočítáno 0, skladem pořád 27).
 * Do knihy jdou jen počítání od UPRAVA_SKLADU_OD (lib/tydenniInventura.ts).
 */
export const TYDENNI_INVENTURA_DO_SKLADU = true;

/**
 * Stránky, které v aplikaci od 15. 12. 2026 nejsou (zdrojáky v `archiv/`). Starý záznam v historii
 * prohlížeče, uložené místo po aktualizaci nebo odkaz na ně nesmí skončit na prázdné obrazovce — vedou
 * na Domů (App.tsx). Jména jsou textem, protože typ `Page` je už neobsahuje.
 */
export const ODSTRANENE_STRANKY: readonly string[] = [
  'obchod',
  'bible',
  'exkurze',
  'kniha_jizd',
  'haccp',
  'sanitation_log',
  'sanitace_lahve',
  'sanitace_kegy',
  'sanitace_vycepy',
  'checklists',
  'sklo_promo',
  'calendar',
  'feedback',
];

/** Stránky, které se nikde nenabízejí (plocha, hledání) a nejdou otevřít. */
export function skryteStranky(): string[] {
  return [...ODSTRANENE_STRANKY];
}

export const jeStrankaSkryta = (id: string): boolean => ODSTRANENE_STRANKY.includes(id);

/** Dlaždice, které na ploše nejsou, ale zůstávají jako záložka jiné obrazovky. */
export const DLAZDICE_JEN_V_OBJEDNAVKACH: string[] = ['orders_entry'];

/** Smí se dlaždice ukázat na ploše / v nabídce dlaždic a ve vyhledávání? */
export const smiBytDlazdici = (id: string): boolean => !jeStrankaSkryta(id) && !DLAZDICE_JEN_V_OBJEDNAVKACH.includes(id);
