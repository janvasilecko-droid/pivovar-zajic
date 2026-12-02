// 1. 12. 2026, majitel: „To Maneo to najednou čte úplně divně." Pod seznamem
// s 11 zdvojenými řádky stálo „Zpráva přečtena znovu — vše sedí s originálem",
// přitom u fotky appka s originálem nic neporovnává.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { hlaskaPoCteni } from './hlaskaPoCteni';

describe('hláška po čtení zprávy v okně „Čtení objednávky"', () => {
  it('u fotky netvrdí, že vše sedí — pošle řádky porovnat s fotkou', () => {
    for (const poprve of [true, false]) {
      const text = hlaskaPoCteni({ fotka: true, poprve, nesouhlasi: 0 });
      expect(text).not.toMatch(/sedí/);
      expect(text).toContain('porovnej každý řádek s fotkou');
    }
    expect(hlaskaPoCteni({ fotka: true, poprve: true, nesouhlasi: 0 })).toBe('Fotka přečtena — porovnej každý řádek s fotkou.');
    expect(hlaskaPoCteni({ fotka: true, poprve: false, nesouhlasi: 0 })).toBe('Fotka přečtena znovu — porovnej každý řádek s fotkou.');
  });

  it('u fotky to platí, i kdyby přišel nenulový počet neshod (u fotek se nepočítá)', () => {
    expect(hlaskaPoCteni({ fotka: true, poprve: false, nesouhlasi: 3 })).toBe('Fotka přečtena znovu — porovnej každý řádek s fotkou.');
  });

  it('u textové zprávy zůstává, co bylo: shoda i počet neshod', () => {
    expect(hlaskaPoCteni({ fotka: false, poprve: true, nesouhlasi: 0 })).toBe('Zpráva rozparsována — vše sedí s originálem');
    expect(hlaskaPoCteni({ fotka: false, poprve: false, nesouhlasi: 0 })).toBe('Zpráva přečtena znovu — vše sedí s originálem');
    expect(hlaskaPoCteni({ fotka: false, poprve: true, nesouhlasi: 2 })).toBe('Zpráva rozparsována — 2 položky nesouhlasí s originálem.');
    expect(hlaskaPoCteni({ fotka: false, poprve: false, nesouhlasi: 2 })).toBe('Zpráva přečtena znovu — 2 položky stále nesouhlasí s originálem.');
  });

  it('žádná z hlášek se v okně neobarví jako chyba', () => {
    // Okno barví červeně text se slovy chyba / nepovedlo / selhalo.
    const vsechny = [true, false].flatMap((fotka) => [true, false].flatMap((poprve) => [0, 2].map((nesouhlasi) => hlaskaPoCteni({ fotka, poprve, nesouhlasi }))));
    for (const t of vsechny) expect(t).not.toMatch(/chyba|nepovedlo|selhalo/i);
  });

  it('okno bere hlášku odsud a u fotky předává, že jde o fotku', () => {
    // Celé okno se v testu nespouští; hlídá se, že hlášku neskládá samo.
    const cesta = '../components/WhatsAppOrderReviewModal.tsx';
    const okno = readFileSync(new URL(cesta, import.meta.url), 'utf8');
    expect(okno).toMatch(/setStatusMessage\(hlaskaPoCteni\(\{ fotka: isImage, poprve: isFirstParse, nesouhlasi: unmatched \}\)\)/);
    expect(okno).not.toMatch(/vše sedí s originálem/);
  });
});
