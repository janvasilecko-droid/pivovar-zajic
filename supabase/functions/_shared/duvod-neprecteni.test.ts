// Proč čtení fotky nevyšlo — věta pro člověka a souhrn pro hledání příčiny (30. 11. 2026).
import { describe, expect, it } from 'vitest';
import { duvodNeprecteni, hlaseniZaloznihoCteniFotky, prevazujiciPotiz, rozeberPotiz, souhrnPotizi } from './duvod-neprecteni';

const NESTIHL = [
  'ocr: přepsáno 14 řádků (21. letos v měsíci)',
  'gemini gemini-3.5-flash: TimeoutError',
  'gemini gemini-flash-latest: TimeoutError',
  'gemini gemini-3.8-flash: AbortError',
];
const PRETIZENY = [
  'gemini gemini-3.5-flash: HTTP 503 {"error":{"code":503,"message":"This model is currently experiencing high demand."}}',
  'gemini gemini-3.5-flash: HTTP 503 {"error":{"code":503}}',
  'gemini gemini-3.5-flash: HTTP 503 {"error":{"code":503}}',
  'gemini gemini-flash-latest: TimeoutError',
  'gemini gemini-3.8-flash: TimeoutError',
];

describe('rozbor jednoho řádku', () => {
  it('HTTP kód určuje druh potíže: 429 limit, 5xx přetížení, 400/401/403 odmítnuto, jiné „jiné"', () => {
    expect(rozeberPotiz('gemini gemini-3.5-flash: HTTP 429 {"error":"quota"}')).toEqual({ kdo: 'gemini-3.5-flash', druh: 'limit', popis: 'HTTP 429' });
    expect(rozeberPotiz('gemini gemini-3.5-flash: HTTP 503 high demand')).toEqual({ kdo: 'gemini-3.5-flash', druh: 'pretizeni', popis: 'HTTP 503' });
    expect(rozeberPotiz('gemini gemini-3.5-flash: HTTP 500 x')?.druh).toBe('pretizeni');
    expect(rozeberPotiz('gemini x: HTTP 499 x')?.druh).toBe('jine');
    for (const kod of [400, 401, 403]) expect(rozeberPotiz(`gemini x: HTTP ${kod} API key not valid`)?.druh).toBe('odmitnuto');
    expect(rozeberPotiz('gemini gemma-3-27b-it: HTTP 404 model not found')).toEqual({ kdo: 'gemma-3-27b-it', druh: 'jine', popis: 'HTTP 404' });
    expect(rozeberPotiz('ocr: HTTP 403 billing')).toEqual({ kdo: 'ocr', druh: 'odmitnuto', popis: 'HTTP 403' });
  });

  it('vypršený čas, nepoužitelná odpověď a ostatní', () => {
    expect(rozeberPotiz('gemini gemini-3.5-flash: TimeoutError')).toEqual({ kdo: 'gemini-3.5-flash', druh: 'cas', popis: 'nestihl' });
    expect(rozeberPotiz('gemini gemini-3.5-flash: AbortError')?.druh).toBe('cas');
    expect(rozeberPotiz('gemini gemini-3.5-flash: nepoužitelná odpověď (MAX_TOKENS, 12 znaků)')).toEqual({
      kdo: 'gemini-3.5-flash', druh: 'nepouzitelne', popis: 'nepoužitelná odpověď (MAX_TOKENS, 12 znaků)',
    });
    expect(rozeberPotiz('gemini gemini-3.5-flash: TypeError')).toEqual({ kdo: 'gemini-3.5-flash', druh: 'jine', popis: 'TypeError' });
    expect(rozeberPotiz('  gemini gemini-3.5-flash: TimeoutError  ')?.druh).toBe('cas');
  });

  it('zpráva přepisu a cizí řádky nejsou potíž', () => {
    expect(rozeberPotiz('ocr: přepsáno 14 řádků (21. letos v měsíci)')).toBeNull();
    expect(rozeberPotiz('ocr: na fotce nenašel text')).toBeNull();
    expect(rozeberPotiz('groq nabízí: nic')).toBeNull();
    expect(rozeberPotiz('')).toBeNull();
    expect(rozeberPotiz(null)).toBeNull();
    expect(rozeberPotiz('ocr: TimeoutError')).toEqual({ kdo: 'ocr', druh: 'cas', popis: 'nestihl' });
  });
});

describe('převažující potíž a věta pro uživatele', () => {
  it('všechno vypršelo → „nestihl přečíst včas" s radou oříznout', () => {
    expect(prevazujiciPotiz(NESTIHL)).toBe('cas');
    expect(duvodNeprecteni(NESTIHL)).toMatch(/nestihl přečíst včas/);
    expect(duvodNeprecteni(NESTIHL)).toMatch(/oříznout/);
    expect(duvodNeprecteni(NESTIHL)).not.toMatch(/přetížený/);
  });

  it('víc přetížení než vypršení → „přetížený"; víc vypršení s přetížením → obojí jednou větou, ne jen „ořízni"', () => {
    expect(prevazujiciPotiz(PRETIZENY)).toBe('pretizeni');
    expect(duvodNeprecteni(PRETIZENY)).toBe('Gemini je teď přetížený. Zkus to za chvíli znovu.');
    const smes = [PRETIZENY[0], ...NESTIHL];
    expect(prevazujiciPotiz(smes)).toBe('cas');
    expect(duvodNeprecteni(smes)).toBe('Gemini je teď přetížený a čtení se nestihlo včas. Zkus to za chvíli znovu; pomůže i fotku oříznout jen na řádky, které se mají přečíst.');
    // Přetížený přepis fotky (jiná služba) na větě nic nemění.
    expect(duvodNeprecteni(['ocr: HTTP 503 x', ...NESTIHL])).toMatch(/^Gemini fotku nestihl přečíst včas/);
    // Vypršení s vyčerpaným limitem (limit nepřevažuje) zůstává „nestihl".
    expect(duvodNeprecteni(['gemini a: HTTP 429 x', ...NESTIHL])).toMatch(/^Gemini fotku nestihl přečíst včas/);
  });

  it('vyčerpaný limit a odmítnutý požadavek', () => {
    const limit = ['gemini a: HTTP 429 quota', 'gemini b: HTTP 429 quota', 'gemini c: TimeoutError'];
    expect(prevazujiciPotiz(limit)).toBe('limit');
    expect(duvodNeprecteni(limit)).toBe('Bezplatný limit Gemini je teď vyčerpaný. Zkus to za pár minut; denní limit se obnovuje v 9 ráno.');
    const klic = ['gemini a: HTTP 400 API key not valid', 'gemini b: HTTP 403 forbidden'];
    expect(prevazujiciPotiz(klic)).toBe('odmitnuto');
    expect(duvodNeprecteni(klic)).toMatch(/opakování to nespraví/);
    expect(duvodNeprecteni(klic)).not.toMatch(/za chvíli znovu/);
  });

  it('při shodě počtu jde napřed to, co se opakováním nespraví: odmítnuto > limit > přetížení > čas > nepoužitelné', () => {
    expect(prevazujiciPotiz(['gemini a: TimeoutError', 'gemini b: HTTP 503 x'])).toBe('pretizeni');
    expect(prevazujiciPotiz(['gemini a: HTTP 503 x', 'gemini b: HTTP 429 x'])).toBe('limit');
    expect(prevazujiciPotiz(['gemini a: HTTP 429 x', 'gemini b: HTTP 403 x'])).toBe('odmitnuto');
    expect(prevazujiciPotiz(['gemini a: nepoužitelná odpověď (prázdná)', 'gemini b: TimeoutError'])).toBe('cas');
    expect(prevazujiciPotiz(['gemini a: TypeError', 'gemini b: nepoužitelná odpověď (prázdná)'])).toBe('nepouzitelne');
  });

  it('potíž přepisu fotky větu neurčuje; bez záznamu je věta obecná', () => {
    expect(prevazujiciPotiz(['ocr: HTTP 403 billing', 'ocr: TimeoutError', 'gemini a: HTTP 503 x'])).toBe('pretizeni');
    expect(prevazujiciPotiz(['ocr: HTTP 403 billing'])).toBeNull();
    expect(prevazujiciPotiz([])).toBeNull();
    expect(duvodNeprecteni([])).toBe('Gemini fotku nepřečetl. Zkus to za chvíli znovu.');
    expect(duvodNeprecteni(['gemini a: nepoužitelná odpověď (prázdná)'])).toMatch(/položky z fotky nevyčetl/);
  });
});

describe('souhrn pro hledání příčiny', () => {
  it('model: co ×kolikrát, v pořadí prvního výskytu, bez dlouhých textů služby; přepis na konci', () => {
    expect(souhrnPotizi(PRETIZENY)).toBe('gemini-3.5-flash: HTTP 503 ×3; gemini-flash-latest: nestihl; gemini-3.8-flash: nestihl');
    expect(souhrnPotizi(NESTIHL)).toBe('gemini-3.5-flash: nestihl; gemini-flash-latest: nestihl; gemini-3.8-flash: nestihl; přepis 14 ř.');
    expect(souhrnPotizi(['gemini a: HTTP 503 x', 'gemini a: TimeoutError', 'gemini a: HTTP 503 y', 'ocr: na fotce nenašel text']))
      .toBe('a: HTTP 503 ×2, nestihl; přepis nenašel text');
    expect(souhrnPotizi(PRETIZENY)).not.toContain('high demand');
  });

  it('prázdný seznam dá prázdný souhrn; dlouhý se zkrátí na limit s výpustkou', () => {
    expect(souhrnPotizi([])).toBe('');
    expect(souhrnPotizi(['groq nabízí: nic'])).toBe('');
    const dlouhy = souhrnPotizi(Array.from({ length: 40 }, (_, i) => `gemini model-s-dlouhym-jmenem-${i}: TimeoutError`), 100);
    expect(dlouhy).toHaveLength(100);
    expect(dlouhy.endsWith('…')).toBe(true);
    expect(souhrnPotizi(['gemini a: TimeoutError'], 100)).toBe('a: nestihl');
  });
});

describe('hlaseniZaloznihoCteniFotky — stopa, proč fotku z WhatsAppu nečetl Gemini', () => {
  it('řekne, kdo četl a co se stalo u Gemini', () => {
    expect(hlaseniZaloznihoCteniFotky({
      _provider: 'ocr+mistral',
      _provider_chyby: ['gemini gemini-3.5-flash: HTTP 429 quota', 'gemini gemini-flash-latest: TimeoutError', 'ocr: přepsáno 12 řádků'],
    })).toBe('Čtení fotky (WhatsApp): četla záloha (ocr+mistral) | gemini-3.5-flash: HTTP 429; gemini-flash-latest: nestihl; přepis 12 ř.');
  });

  it('bez seznamu potíží si nic nedomýšlí', () => {
    expect(hlaseniZaloznihoCteniFotky({ _provider: 'ocr+groq' })).toBe('Čtení fotky (WhatsApp): četla záloha (ocr+groq) | u Gemini se nezaznamenala žádná potíž');
    expect(hlaseniZaloznihoCteniFotky({ _provider: 'ocr+groq', _provider_chyby: 'není pole' })).toContain('nezaznamenala žádná potíž');
    expect(hlaseniZaloznihoCteniFotky(null)).toBe('Čtení fotky (WhatsApp): četla záloha (neznámo kdo) | u Gemini se nezaznamenala žádná potíž');
  });

  it('odkud čtení přišlo, jde rozlišit (první čtení × „Přečíst znovu")', () => {
    expect(hlaseniZaloznihoCteniFotky({ _provider: 'groq' }, 'WhatsApp, Přečíst znovu')).toMatch(/^Čtení fotky \(WhatsApp, Přečíst znovu\): četla záloha \(groq\)/);
  });

  it('dlouhé jméno čtečky se zkrátí a text odpovědi služby se do stopy nedostane', () => {
    const text = hlaseniZaloznihoCteniFotky({
      _provider: 'x'.repeat(200),
      _provider_chyby: ['gemini gemini-3.5-flash: HTTP 503 {"error":{"message":"The model is overloaded. Please try again later."}}'],
    });
    expect(text).not.toMatch(/overloaded/);
    expect(text.length).toBeLessThan(200);
  });
});
