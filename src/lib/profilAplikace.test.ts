import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { adresaDruheAplikace, CESTA_DRUHE_APLIKACE, cestaAplikace, klicUlozistePrihlaseni, platnyProfil } from './profilAplikace';

describe('Zajíc 2: druhá aplikace s vlastním přihlášením', () => {
  it('profil je jen pár písmen a číslic', () => {
    expect(platnyProfil('2')).toBe('2');
    expect(platnyProfil('TEST')).toBe('test');
    expect(platnyProfil('')).toBe('');
    expect(platnyProfil('../x')).toBe('');
    expect(platnyProfil('devětdevět99')).toBe('');
    expect(platnyProfil(null)).toBe('');
  });

  it('běžná aplikace drží výchozí klíč přihlášení, Zajíc 2 má svůj', () => {
    expect(klicUlozistePrihlaseni('')).toBeUndefined();
    expect(klicUlozistePrihlaseni('2')).toBe('sb-zajic-2-auth-token');
    expect(klicUlozistePrihlaseni('2')).not.toBe(klicUlozistePrihlaseni('3'));
  });

  it('druhá aplikace má vlastní cestu /zajic2/', () => {
    expect(CESTA_DRUHE_APLIKACE).toBe('/zajic2/');
    expect(adresaDruheAplikace('https://zajic-pivovar.pages.dev')).toBe('https://zajic-pivovar.pages.dev/zajic2/');
  });

  it('manifest druhé aplikace má vlastní id a start_url, název Zajíc 2 a existující ikony', () => {
    const m = JSON.parse(readFileSync('public/manifest-zajic2.webmanifest', 'utf8'));
    const hlavni = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    // Vlastní rozsah: nepřekrývá se s hlavní aplikací, takže jde nainstalovat samostatně.
    expect(m.id).toBe('/zajic2/');
    expect(m.start_url).toBe('/zajic2/');
    expect(m.scope).toBe('/zajic2/');
    expect(hlavni.scope).toBe('./');
    expect(m.short_name).toBe('Zajíc 2');
    expect(m.id).not.toBe(hlavni.id);
    for (const i of m.icons as { src: string }[]) expect(existsSync(`public${i.src}`), i.src).toBe(true);
    // Zástupci z ikony nesmí otevřít hlavní aplikaci.
    for (const s of m.shortcuts as { url: string }[]) expect(s.url.startsWith('/zajic2/')).toBe(true);
    // Share target patří jen hlavní aplikaci.
    expect(m.share_target).toBeUndefined();
  });

  it('index.html přepne manifest hned při načtení a klient ukládá přihlášení pod vlastním klíčem', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain("setAttribute('href', '/manifest-zajic2.webmanifest')");
    // Odkazy v index.html jsou absolutní — na cestě /zajic2/ by relativní „./manifest…“ mířil vedle.
    expect(html).not.toMatch(/href="\.\/(manifest|icon)/);
    expect(readFileSync('src/main.tsx', 'utf8')).toContain("serviceWorker.register('/sw.js')");
    expect(html.indexOf('manifest-link')).toBeLessThan(html.indexOf('manifest-zajic2'));
    expect(readFileSync('src/lib/supabase.ts', 'utf8')).toContain('storageKey: klicUlozistePrihlaseni()');
    expect(readFileSync('public/sw.js', 'utf8')).toContain("url.pathname.startsWith('/manifest')");
  });

  it('Nastavení nabízí Otevřít Zajíc 2 a zkopírování odkazu', () => {
    const z = readFileSync('src/screens/AppSettingsScreen.tsx', 'utf8');
    expect(z).toContain('Otevřít Zajíc 2');
    expect(z).toContain('adresaDruheAplikace()');
  });
});

describe('profil se pozná jen z adresy', () => {
  it('hlavní aplikace v téže kartě po návštěvě Zajíc 2 nepřevezme jeho profil', async () => {
    const { vi } = await import('vitest');
    for (const [cesta, hledani, ocekavano] of [['/zajic2/', '', '2'], ['/', '', ''], ['/', '?profil=2', '2'], ['/zajic2', '', '2']] as const) {
      vi.resetModules();
      window.history.replaceState({}, '', `${cesta}${hledani}`);
      window.sessionStorage.setItem('zajic_profil', '2'); // dřívější verze si to pamatovala — nesmí to nic ovlivnit
      const m = await import('./profilAplikace');
      expect(m.PROFIL_APLIKACE, `${cesta}${hledani}`).toBe(ocekavano);
    }
    window.history.replaceState({}, '', '/');
  });
});

describe('přihlášení z e-mailu a lišta prohlížeče', () => {
  it('přihlášení z e-mailu se vrací do té aplikace, ze které přišlo', () => {
    expect(cestaAplikace('')).toBe('/');
    expect(cestaAplikace('2')).toBe('/zajic2/');
    expect(readFileSync('src/lib/odkazEmailem.ts', 'utf8')).toContain('${cestaAplikace()}');
    expect(readFileSync('src/lib/googlePrihlaseni.ts', 'utf8')).toContain('${cestaAplikace()}');
  });

  it('lišta prohlížeče se řídí zvoleným režimem', async () => {
    const { vi } = await import('vitest');
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', '#fef9ec');
    document.head.appendChild(meta);
    try {
      vi.resetModules();
      window.history.replaceState({}, '', '/');
      const { setTheme } = await import('./theme');
      setTheme('light');
      expect(meta.getAttribute('content'), 'světlý').toBe('#fef9ec');
      setTheme('dark');
      expect(meta.getAttribute('content'), 'tmavý').toBe('#0f172a');
    } finally {
      meta.remove();
      window.history.replaceState({}, '', '/');
      document.documentElement.classList.remove('dark');
    }
  });
});

// Samostatná aplikace „AI sládek“ (/sladek/, R39) patřila k Pivovarské bibli a od 15. 12. 2026 je v úschově
// (archiv/pivovarska-bible/). Stará adresa a nainstalovaná ikona nesmí skončit v rozbité aplikaci.
describe('AI sládek je v úschově: /sladek/ není samostatný profil', () => {
  it('adresa /sladek/ otevře hlavní aplikaci (profil bez jména), ne vlastní profil', async () => {
    const { vi } = await import('vitest');
    for (const cesta of ['/sladek/', '/sladek', '/sladek/?x=1']) {
      vi.resetModules();
      window.history.replaceState({}, '', cesta);
      const m = await import('./profilAplikace');
      expect(m.PROFIL_APLIKACE, cesta).toBe('');
      expect(m.cestaAplikace(), cesta).toBe('/');
    }
    window.history.replaceState({}, '', '/');
  });

  it('index.html, main.tsx ani přesměrování nenesou zbytky samostatného AI sládka', () => {
    expect(readFileSync('index.html', 'utf8')).not.toContain('manifest-sladek');
    expect(readFileSync('src/main.tsx', 'utf8')).not.toContain('SladekApp');
    expect(existsSync('public/manifest-sladek.webmanifest')).toBe(false);
    // Stará adresa vede na hlavní aplikaci (302), ne na prázdnou stránku.
    expect(readFileSync('public/_redirects', 'utf8')).toMatch(/^\/sladek\/\*\s+\/\s+302\s*$/m);
  });
});
