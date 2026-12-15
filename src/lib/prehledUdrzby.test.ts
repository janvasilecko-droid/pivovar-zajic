// 🧰 Čtvrtletní přehled údržby knihoven (scripts/prehled-udrzby.mjs) a pravidlo, kdy se appka
// nenasazuje (.github/workflows/deploy.yml). Skript je čisté .mjs pro Node — volá se
// skutečným Node jako skripty zálohy. Verze a balíčky v testech jsou vymyšlené.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

function node(vyraz: string): unknown {
  const vystup = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import * as u from './scripts/prehled-udrzby.mjs'; console.log(JSON.stringify(${vyraz}));`], { encoding: 'utf8' });
  return JSON.parse(vystup.trim().split('\n').pop()!);
}
const audit = (total: number, high = 0, critical = 0) => ({ metadata: { vulnerabilities: { total, high, critical, moderate: total - high - critical } } });

describe('čtvrtletní přehled údržby', () => {
  it('zastaralé knihovny: velké skoky první, pak podle jména; stejná verze se nevypisuje', () => {
    expect(node(`u.zastarale({
      zeta: { current: '1.2.0', latest: '1.9.0' }, react: { current: '18.3.1', latest: '19.0.0' },
      alfa: { current: '2.0.0', latest: '2.0.1' }, vite: { current: '5.4.0', latest: '8.1.0' }, stejna: { current: '3.0.0', latest: '3.0.0' },
    })`)).toEqual([
      { jmeno: 'react', mam: '18.3.1', nova: '19.0.0', skok: true },
      { jmeno: 'vite', mam: '5.4.0', nova: '8.1.0', skok: true },
      { jmeno: 'alfa', mam: '2.0.0', nova: '2.0.1', skok: false },
      { jmeno: 'zeta', mam: '1.2.0', nova: '1.9.0', skok: false },
    ]);
    expect(node('[u.zastarale({}), u.zastarale(null), u.zastarale(undefined)]')).toEqual([[], [], []]);
  });

  it('zranitelnosti: celkem a vážné (high + critical); prázdný výstup npm = nula', () => {
    expect(node(`u.zranitelnosti(${JSON.stringify(audit(30, 12, 4))})`)).toEqual({ celkem: 30, vazne: 16, kriticke: 4 });
    expect(node('[u.zranitelnosti({}), u.zranitelnosti(null)]')).toEqual([{ celkem: 0, vazne: 0, kriticke: 0 }, { celkem: 0, vazne: 0, kriticke: 0 }]);
  });

  it('Android knihovna je v npm „vývojová", ale její chyba je chyba v APK — počítá se zvlášť a hoří', () => {
    // 5. 12. 2026: kritická chyba @capacitor/android ležela mezi „vývojovými nástroji".
    const sApk = { ...audit(3, 1, 1), vulnerabilities: {
      '@capacitor/android': { name: '@capacitor/android', severity: 'critical' },
      vitest: { name: 'vitest', severity: 'high' }, postcss: { name: 'postcss', severity: 'moderate' },
    } };
    expect(node(`u.zranitelnostiBalicku(${JSON.stringify(sApk)}, u.DO_APK)`)).toEqual({ celkem: 1, vazne: 1, kriticke: 1 });
    expect(node('[u.zranitelnostiBalicku({}, u.DO_APK), u.zranitelnostiBalicku(null, u.DO_APK)]')).toEqual([{ celkem: 0, vazne: 0, kriticke: 0 }, { celkem: 0, vazne: 0, kriticke: 0 }]);
    expect(node('u.DO_APK')).toContain('@capacitor/android');

    const text = node(`u.prehledUdrzby({
      appka: { outdated: {}, audit: ${JSON.stringify(sApk)}, auditProvoz: ${JSON.stringify(audit(0))} },
      most: { outdated: {}, audit: ${JSON.stringify(audit(0))} },
    }, '2027-01-01')`) as string;
    expect(text.split('\n')[0]).toContain('🚨 **Je tu zranitelnost v tom, co běží v provozu — udělat hned.**');
    expect(text).toContain('- Android aplikace (APK — `@capacitor/android`): 1 hlášených zranitelností (z toho vážných 1)');
    // Do vývojových nástrojů se už nepočítá podruhé: zbývají 2, z toho 1 vážná (vitest).
    expect(text).toContain('běží při sestavení a testech): 2 hlášených zranitelností (z toho vážných 1)');

    const bezApk = { ...audit(2, 1, 0), vulnerabilities: { vitest: { name: 'vitest', severity: 'high' }, postcss: { name: 'postcss', severity: 'moderate' } } };
    const klid = node(`u.prehledUdrzby({
      appka: { outdated: {}, audit: ${JSON.stringify(bezApk)}, auditProvoz: ${JSON.stringify(audit(0))} },
      most: { outdated: {}, audit: ${JSON.stringify(audit(0))} },
    }, '2027-01-01')`) as string;
    expect(klid.split('\n')[0]).toContain('V provozu nic nehoří');
    expect(klid).toContain('- Android aplikace (APK — `@capacitor/android`): žádná hlášená zranitelnost');
  });

  it('klid v provozu: zranitelnosti jen ve vývojových nástrojích se počítají zvlášť a nehoří', () => {
    const text = node(`u.prehledUdrzby({
      appka: { outdated: { react: { current: '18.3.1', latest: '19.0.0' }, pino: { current: '9.1.0', latest: '9.4.0' } }, audit: ${JSON.stringify(audit(30, 12, 4))}, auditProvoz: ${JSON.stringify(audit(0))} },
      most: { outdated: {}, audit: ${JSON.stringify(audit(0))} },
    }, '2027-01-01')`) as string;
    expect(text.split('\n')[0]).toBe('Přehled k 2027-01-01. V provozu nic nehoří; stačí běžná údržba.');
    expect(text).toContain('- Appka (co jde do telefonů): žádná hlášená zranitelnost');
    expect(text).toContain('běží při sestavení a testech): 30 hlášených zranitelností (z toho vážných 16)');
    expect(text).toContain('- WhatsApp most (běží na Renderu): žádná hlášená zranitelnost');
    expect(text).toContain('## Zastaralé knihovny appky (2, velkých skoků 1)');
    expect(text).toContain('- **velký skok** `react` 18.3.1 → 19.0.0');
    expect(text).toContain('- `pino` 9.1.0 → 9.4.0');
    expect(text).toContain('## Zastaralé knihovny mostu (0)\n- všechno aktuální');
  });

  it('zranitelnost v provozu (appka nebo most) je nahoře a tučně; vývojové nástroje se nepočítají dvakrát', () => {
    const vAppce = node(`u.prehledUdrzby({ appka: { outdated: {}, audit: ${JSON.stringify(audit(7, 3))}, auditProvoz: ${JSON.stringify(audit(2, 1))} }, most: { outdated: {}, audit: ${JSON.stringify(audit(0))} } }, '2027-04-01')`) as string;
    expect(vAppce.split('\n')[0]).toContain('🚨 **Je tu zranitelnost v tom, co běží v provozu — udělat hned.**');
    expect(vAppce).toContain('- Appka (co jde do telefonů): 2 hlášených zranitelností (z toho vážných 1)');
    expect(vAppce).toContain('běží při sestavení a testech): 5 hlášených zranitelností (z toho vážných 2)');
    const vMostu = node(`u.prehledUdrzby({ appka: { outdated: {}, audit: ${JSON.stringify(audit(0))}, auditProvoz: ${JSON.stringify(audit(0))} }, most: { outdated: { ws: { current: '8.1.0', latest: '8.2.0' } }, audit: ${JSON.stringify(audit(5, 4))} } }, '2027-04-01')`) as string;
    expect(vMostu.split('\n')[0]).toContain('🚨');
    expect(vMostu).toContain('- WhatsApp most (běží na Renderu): 5 hlášených zranitelností (z toho vážných 4)');
    expect(vMostu).toContain('## Zastaralé knihovny mostu (1)\n- `ws` 8.1.0 → 8.2.0');
  });

  it('postup říká i to, co se dělat nemá (velké skoky po jednom, Tailwind 4 kvůli starému Androidu ne)', () => {
    const text = node(`u.prehledUdrzby({ appka: {}, most: {} }, '2027-07-01')`) as string;
    expect(text).toContain('npm run zkouska-verze');
    expect(text).toContain('Velké skoky (**velký skok**) po jednom');
    expect(text).toContain('„Knihovny: co se drží a proč"');
    expect(text).toContain('Ne holé `npm update`');
    expect(text).toContain('Tailwind 4 nejde, dokud appka drží starý Android (Chrome 66)');
  });
});

describe('kdy se appka nenasazuje', () => {
  const deploy = readFileSync('.github/workflows/deploy.yml', 'utf8').replace(/\r\n/g, '\n');
  const blok = /\n {4}paths-ignore:\n((?: {6}- '[^']+'\n)+)/.exec(deploy);

  it('změna jen v mostu, dokumentaci, CLAUDE.md, zálohách nebo úschově (archiv/) appku nenasadí — nic dalšího na seznamu není', () => {
    expect(blok).not.toBeNull();
    const cesty = [...blok![1].matchAll(/- '([^']+)'/g)].map((m) => m[1]);
    // Kód appky, testy, skripty, migrace, edge funkce ani README (čte ho test instalace) tu být nesmí.
    expect(cesty).toEqual(['whatsapp-bridge/**', 'docs/**', 'CLAUDE.md', 'zalohy/**', 'archiv/**']);
  });

  it('nasazuje se dál jen z větve main a jde spustit ručně', () => {
    expect(deploy).toMatch(/\non:\n {2}push:\n {4}branches: \[main\]\n/);
    expect(deploy).toMatch(/\n {2}workflow_dispatch:\n/);
  });
});
