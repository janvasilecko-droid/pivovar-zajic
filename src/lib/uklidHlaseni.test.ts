// 🧹 Úklid hlášení o selhání nasazení (.github/workflows/deploy.yml, job `uklid-hlaseni`).
// 7. 12. 2026 viselo v repozitáři 81 otevřených issue „Nasazení selhalo" od září — všechna dávno
// vyřešená. Skutečný poplach (záloha, oprávnění, AI služby) by mezi nimi zapadl. Po nasazení, které
// projde celé, se proto starší hlášení zavřou sama. Skript kroku tu běží nad napodobeninou GitHubu.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WORKFLOW = readFileSync(resolve(__dirname, '../../.github/workflows/deploy.yml'), 'utf8');

/** Text jobu `uklid-hlaseni` (od jeho jména po další job nebo konec souboru). */
function jobUklidu(): string {
  const od = WORKFLOW.indexOf('\n  uklid-hlaseni:\n');
  expect(od).toBeGreaterThan(0);
  const zbytek = WORKFLOW.slice(od + 1);
  const dalsi = zbytek.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n/);
  return dalsi < 0 ? zbytek : zbytek.slice(0, dalsi + 1);
}

/** Skript kroku (řádky pod `script: |`, odsazení pryč). */
function skript(): string {
  const job = jobUklidu();
  const od = job.indexOf('          script: |\n');
  expect(od).toBeGreaterThan(0);
  const radky: string[] = [];
  for (const r of job.slice(od + '          script: |\n'.length).split('\n')) {
    if (r.trim() !== '' && !r.startsWith('            ')) break;
    radky.push(r.replace(/^ {12}/, ''));
  }
  return radky.join('\n');
}

type Issue = { number: number; title: string; pull_request?: unknown };

async function spust(issues: Issue[], runNumber = 1300) {
  const udalosti: string[] = [];
  const dotazy: unknown[] = [];
  const zpravy: string[] = [];
  const github = {
    paginate: async (co: unknown, parametry: unknown) => { dotazy.push([co, parametry]); return issues; },
    rest: {
      issues: {
        listForRepo: 'listForRepo',
        createComment: async (p: { issue_number: number; body: string }) => { udalosti.push(`komentář #${p.issue_number}: ${p.body}`); },
        update: async (p: { issue_number: number; state: string; state_reason?: string }) => { udalosti.push(`#${p.issue_number} → ${p.state} (${p.state_reason})`); },
      },
    },
  };
  const context = { serverUrl: 'https://github.example', repo: { owner: 'majitel', repo: 'pivovar' }, runId: 99, runNumber };
  const core = { info: (t: string) => { zpravy.push(t); } };
  // Stejně jako actions/github-script: tělo skriptu je tělo asynchronní funkce.
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<void>;
  await new AsyncFunction('github', 'context', 'core', skript())(github, context, core);
  return { udalosti, dotazy, zpravy };
}

const selhalo = (number: number, beh: number): Issue => ({ number, title: `Nasazení selhalo — běh #${beh}` });
const zcasti = (number: number, beh: number): Issue => ({ number, title: `Nasazení zčásti selhalo — běh #${beh}` });

describe('úklid hlášení o selhání nasazení', () => {
  it('pár starších hlášení: ke každému napíše, které nasazení prošlo, a zavře ho', async () => {
    const v = await spust([selhalo(562, 1269), zcasti(485, 1195)]);
    expect(v.udalosti).toEqual([
      'komentář #562: ✅ Nasazení #1300 prošlo celé (https://github.example/majitel/pivovar/actions/runs/99) — zavírám.',
      '#562 → closed (completed)',
      'komentář #485: ✅ Nasazení #1300 prošlo celé (https://github.example/majitel/pivovar/actions/runs/99) — zavírám.',
      '#485 → closed (completed)',
    ]);
    expect(v.zpravy).toEqual(['Zavřeno vyřešených hlášení o nasazení: 2.']);
  });

  it('velký úklid (víc než tři): zavírá bez komentářů, ať nechodí desítky e-mailů navíc', async () => {
    const hromada = Array.from({ length: 81 }, (_, i) => selhalo(200 + i, 900 + i));
    const v = await spust(hromada);
    expect(v.udalosti).toHaveLength(81);
    expect(v.udalosti.every((u) => / → closed \(completed\)$/.test(u))).toBe(true);
    expect(v.udalosti.some((u) => u.startsWith('komentář'))).toBe(false);
    expect(v.zpravy).toEqual(['Zavřeno vyřešených hlášení o nasazení: 81.']);
  });

  it('čte všechna otevřená issue (po stránkách), ne jen prvních třicet', async () => {
    const v = await spust([selhalo(1, 10)]);
    expect(v.dotazy).toEqual([['listForRepo', { owner: 'majitel', repo: 'pivovar', state: 'open', per_page: 100 }]]);
  });

  it('nesahá na nic jiného: jiná hlášení, pull requesty, hlášení z novějšího nebo téhož běhu, podobné názvy', async () => {
    const v = await spust([
      { number: 1, title: 'Kontrola AI služeb: klíč nebo model nefunguje (nebo kontrola neproběhla)' },
      { number: 2, title: 'Kontrola oprávnění: bez přihlášení je něco vidět (nebo zkouška neproběhla)' },
      { number: 3, title: 'Čtvrtletní údržba knihoven — 2026-10' },
      { number: 4, title: 'Záloha selhala' },
      { number: 5, title: 'Nasazení selhalo — běh #1200', pull_request: {} },
      selhalo(6, 1301), // novější běh spadl dřív, než tenhle doběhl — jeho hlášení platí dál
      selhalo(7, 1300),
      { number: 8, title: 'Nasazení selhalo — běh #1200 a pořád to nejde' },
      { number: 9, title: 'Re: Nasazení selhalo — běh #1200' },
      { number: 10, title: 'Nasazení selhalo' },
      selhalo(11, 1299),
    ]);
    expect(v.udalosti).toEqual([
      'komentář #11: ✅ Nasazení #1300 prošlo celé (https://github.example/majitel/pivovar/actions/runs/99) — zavírám.',
      '#11 → closed (completed)',
    ]);
  });

  it('nic otevřeného: neudělá nic', async () => {
    const v = await spust([]);
    expect(v.udalosti).toEqual([]);
    expect(v.zpravy).toEqual(['Zavřeno vyřešených hlášení o nasazení: 0.']);
  });
});

describe('job uklid-hlaseni v deploy.yml', () => {
  it('běží jen po nasazení, které prošlo celé, a sám ho nemůže obarvit na červeno', () => {
    const job = jobUklidu();
    expect(job).toContain('    needs: [test, build-and-deploy, build-apk, nasad-databazi-a-funkce]\n    if: success()\n');
    expect(job).toMatch(/- name: Zavřít vyřešená hlášení o selhání nasazení\n\s+continue-on-error: true\n\s+uses: actions\/github-script@v7/);
    // Hlášení o selhání na úklidu nezávisí (jinak by spadlý úklid založil „Nasazení selhalo").
    const oznam = WORKFLOW.slice(WORKFLOW.indexOf('\n  oznam-selhani:\n'), WORKFLOW.indexOf('\n  uklid-hlaseni:\n'));
    expect(oznam).toContain('    needs: [test, build-and-deploy, build-apk, nasad-databazi-a-funkce]\n    if: failure()\n');
    expect(oznam).not.toContain('uklid-hlaseni');
    // Workflow smí zapisovat do issue.
    expect(WORKFLOW).toMatch(/\npermissions:\n(?:.*\n)*? {2}issues: write\n/);
  });

  it('zavírá přesně ty názvy, které zakládá job oznam-selhani', () => {
    const oznam = WORKFLOW.slice(WORKFLOW.indexOf('\n  oznam-selhani:\n'), WORKFLOW.indexOf('\n  uklid-hlaseni:\n'));
    const nazvy = [...oznam.matchAll(/title: `([^`]+)`/g)].map((m) => m[1]).sort();
    expect(nazvy).toEqual(['Nasazení selhalo — běh #${context.runNumber}', 'Nasazení zčásti selhalo — běh #${context.runNumber}']);
    // Kdyby se název hlášení změnil, úklid by ho přestal poznávat — tenhle test to řekne.
    const vzor = /\/\^Nasazení \(\?:zčásti \)\?selhalo — běh #\(\\d\+\)\$\//;
    expect(skript()).toMatch(vzor);
  });
});
