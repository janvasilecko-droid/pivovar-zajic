// Co appka udělá s odpovědí čtení fotky objednávky (30. 11. 2026: z chyby 502 nešlo poznat nic).
import { describe, expect, it } from 'vitest';
import { selhaniCteniFotky, typObrazkuZDataUrl, zalozniCteniFotky } from './cteniFotkyVysledek';

describe('čtení fotky selhalo', () => {
  it('věta ze serveru se ukáže tak, jak je; souhrn a čas jdou do podrobností a do hlášení', () => {
    const s = selhaniCteniFotky(502, JSON.stringify({
      error: 'Gemini fotku nestihl přečíst včas — server dává jednomu čtení asi minutu. Zkus to znovu; pomůže fotku oříznout jen na řádky, které se mají přečíst.',
      _chyby: ['gemini gemini-3.5-flash: TimeoutError'],
      _souhrn: 'gemini-3.5-flash: nestihl; přepis 14 ř.',
      _trvalo_ms: 58_210,
    }));
    expect(s.zprava).toBe('Gemini fotku nestihl přečíst včas — server dává jednomu čtení asi minutu. Zkus to znovu; pomůže fotku oříznout jen na řádky, které se mají přečíst.');
    expect(s.podrobnosti).toBe('gemini-3.5-flash: nestihl; přepis 14 ř. · 58 s');
    expect(s.hlaseni).toBe(`Čtení fotky objednávky: HTTP 502 — ${s.zprava} | gemini-3.5-flash: nestihl; přepis 14 ř. · 58 s`);
  });

  it('server bez souhrnu a času (starší funkce, jiná chyba): podrobnosti nejsou a hlášení je bez nich', () => {
    const s = selhaniCteniFotky(429, '{"error":"Příliš mnoho požadavků. Zkuste to později."}');
    expect(s).toEqual({
      zprava: 'Příliš mnoho požadavků. Zkuste to později.',
      podrobnosti: null,
      hlaseni: 'Čtení fotky objednávky: HTTP 429 — Příliš mnoho požadavků. Zkuste to později.',
    });
    expect(selhaniCteniFotky(502, '{"error":"x","_souhrn":"  ","_trvalo_ms":"58"}').podrobnosti).toBeNull();
    expect(selhaniCteniFotky(502, '{"error":"x","_souhrn":"a: nestihl"}').podrobnosti).toBe('a: nestihl');
    expect(selhaniCteniFotky(502, '{"error":"x","_trvalo_ms":1499}').podrobnosti).toBe('1 s');
    expect(selhaniCteniFotky(502, '{"error":"x","_trvalo_ms":58600}').podrobnosti).toBe('59 s');
    expect(selhaniCteniFotky(502, '{"error":"x","_trvalo_ms":0}').podrobnosti).toBe('0 s');
    expect(selhaniCteniFotky(502, '{"error":"x","_trvalo_ms":-5}').podrobnosti).toBeNull();
  });

  it('server volání ukončil (546): srozumitelná věta místo holého kódu', () => {
    const s = selhaniCteniFotky(546, '{"code":"WORKER_LIMIT","message":"Function failed due to not having enough compute resources"}');
    expect(s.zprava).toBe('Server čtení ukončil dřív, než doběhlo. Zkus to znovu; pomůže fotku oříznout jen na řádky, které se mají přečíst.');
    expect(s.hlaseni).toMatch(/^Čtení fotky objednávky: HTTP 546 — Server čtení ukončil/);
    expect(selhaniCteniFotky(546, '').zprava).toMatch(/^Server čtení ukončil/);
  });

  it('odpověď, která není JSON nebo nemá větu: kód a začátek odpovědi (nejvýš 200 znaků)', () => {
    expect(selhaniCteniFotky(500, 'Internal Server Error').zprava).toBe('Server vrátil chybu 500: Internal Server Error.');
    expect(selhaniCteniFotky(504, '   ').zprava).toBe('Server vrátil chybu 504.');
    expect(selhaniCteniFotky(500, '{"error":"   "}').zprava).toBe('Server vrátil chybu 500: {"error":"   "}.');
    expect(selhaniCteniFotky(500, '["pole"]').zprava).toBe('Server vrátil chybu 500: ["pole"].');
    expect(selhaniCteniFotky(500, 'null').zprava).toBe('Server vrátil chybu 500: null.');
    expect(selhaniCteniFotky(500, '"jen text"')).toEqual({ zprava: 'Server vrátil chybu 500: "jen text".', podrobnosti: null, hlaseni: 'Čtení fotky objednávky: HTTP 500 — Server vrátil chybu 500: "jen text".' });
    expect(selhaniCteniFotky(500, '42').podrobnosti).toBeNull();
    expect(selhaniCteniFotky(500, 'x'.repeat(500)).zprava).toBe(`Server vrátil chybu 500: ${'x'.repeat(200)}.`);
  });
});

describe('fotku přečetla záloha', () => {
  it('důkladné čtení → žádné upozornění', () => {
    expect(zalozniCteniFotky({ items: [], _zalozni: false, _cetl: { model: 'gemini-3.5-flash', zpusob: 'dukladne' } })).toBeNull();
    expect(zalozniCteniFotky({ items: [] })).toBeNull();
    expect(zalozniCteniFotky({ _zalozni: 'true' })).toBeNull();
    expect(zalozniCteniFotky(null)).toBeNull();
    expect(zalozniCteniFotky(undefined)).toBeNull();
    expect(zalozniCteniFotky('text')).toBeNull();
    expect(zalozniCteniFotky(42)).toBeNull();
    expect(zalozniCteniFotky([{ _zalozni: true }])).toBeNull();
  });

  it('rychlé čtení: řekne, že důkladné to nestihlo, a co s tím; do hlášení jde model, způsob a proč', () => {
    const z = zalozniCteniFotky({
      items: [{}], _zalozni: true, _cetl: { model: 'gemini-3.5-flash', zpusob: 'rychle' },
      _souhrn: 'gemini-3.5-flash: nestihl; gemini-flash-latest: nestihl', _trvalo_ms: 58_004,
    })!;
    expect(z.upozorneni).toBe('Fotku četlo jen rychlé čtení — důkladné to do minuty nestihlo. Zkontroluj každý řádek proti fotce; když toho nesedí víc, dej u fotky „Oříznout“ jen na řádky objednávky — přečte se znovu.');
    expect(z.hlaseni).toBe('Čtení fotky objednávky: četla záloha (rychle, gemini-3.5-flash) | gemini-3.5-flash: nestihl; gemini-flash-latest: nestihl · 58 s');
  });

  it('čtení z přepisu a slabší model mají vlastní větu; neznámý způsob (i jméno z prototypu) dostane obecnou', () => {
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: { model: 'gemini-flash-lite-latest', zpusob: 'prepis' } })!.upozorneni)
      .toMatch(/^Fotku se nepodařilo přečíst přímo — položky jsou z jejího strojového přepisu\. Zkontroluj/);
    const obecne = /^Fotku četla záložní AI — důkladné čtení nevyšlo\. Zkontroluj každý řádek proti fotce/;
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: { model: 'gemma-4-31b-it', zpusob: 'slabsi' } })!.upozorneni).toMatch(obecne);
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: { zpusob: 'toString' } })!.upozorneni).toMatch(obecne);
    expect(zalozniCteniFotky({ _zalozni: true })!.upozorneni).toMatch(obecne);
  });

  it('starší funkce bez `_cetl` a souhrnu: hlášení je jen o záloze', () => {
    expect(zalozniCteniFotky({ _zalozni: true })!.hlaseni).toBe('Čtení fotky objednávky: četla záloha');
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: { zpusob: 'slabsi' } })!.hlaseni).toBe('Čtení fotky objednávky: četla záloha (slabsi)');
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: 'x', _trvalo_ms: 41_000 })!.hlaseni).toBe('Čtení fotky objednávky: četla záloha | 41 s');
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: null })!.hlaseni).toBe('Čtení fotky objednávky: četla záloha');
    expect(zalozniCteniFotky({ _zalozni: true, _cetl: { model: 7, zpusob: ['rychle'] } })!.hlaseni).toBe('Čtení fotky objednávky: četla záloha');
  });
});

describe('typ obrázku z data-URL', () => {
  it('bere typ z dat, ne z původního souboru (fotka po oříznutí je JPEG, i když byl snímek PNG)', () => {
    expect(typObrazkuZDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe('image/jpeg');
    expect(typObrazkuZDataUrl('data:image/png;base64,iVBOR')).toBe('image/png');
    expect(typObrazkuZDataUrl('data:IMAGE/WEBP;base64,UklG')).toBe('image/webp');
    expect(typObrazkuZDataUrl('data:image/heic,abc')).toBe('image/heic');
  });

  it('bez typu nebo s nesmyslem vrátí výchozí', () => {
    expect(typObrazkuZDataUrl('data:;base64,AAAA')).toBe('image/jpeg');
    expect(typObrazkuZDataUrl('AAAA')).toBe('image/jpeg');
    expect(typObrazkuZDataUrl('', 'image/png')).toBe('image/png');
    expect(typObrazkuZDataUrl('xdata:image/png;base64,AAAA')).toBe('image/jpeg');
  });
});
