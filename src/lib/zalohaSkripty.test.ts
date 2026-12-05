// 🔐 Šifrovaná záloha — skripty jsou čisté .mjs pro Node (běží v GitHub
// Actions), proto se volají skutečným Node, ne přes transformaci vitestu.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

function node(kod: string): unknown {
  const vystup = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `
      import * as s from './scripts/lib/sifraZalohy.mjs';
      import * as t from './scripts/lib/zalohaTabulky.mjs';
      import * as o from './scripts/lib/obnovaPodleObsahu.mjs';
      import * as m from './scripts/tabulky-mimo-zalohu.mjs';
      const zkus = (fn) => { try { return { ok: fn() }; } catch (e) { return { chyba: e.message }; } };
      console.log(JSON.stringify(${kod}));
    `],
    { encoding: 'utf8' },
  );
  return JSON.parse(vystup.trim().split('\n').pop()!);
}

describe('šifrování zálohy', () => {
  it('co se zašifruje, jde se správným heslem přečíst', () => {
    const r = node(`(() => { const o = s.zasifruj('{"ahoj":"světe"}', 'dlouhé-heslo-123'); return [s.desifruj(o, 'dlouhé-heslo-123'), o.includes('světe')]; })()`);
    expect(r).toEqual(['{"ahoj":"světe"}', false]);
  });

  it('špatné heslo i pozměněný soubor skončí chybou, ne nesmyslem', () => {
    const r = node(`(() => {
      const o = s.zasifruj('tajné', 'dlouhé-heslo-123');
      const upraveny = JSON.stringify({ ...JSON.parse(o), data: Buffer.from('jiný obsah').toString('base64') });
      return [zkus(() => s.desifruj(o, 'jiné-heslo-1234')), zkus(() => s.desifruj(upraveny, 'dlouhé-heslo-123'))];
    })()`) as { chyba?: string }[];
    expect(r[0].chyba).toMatch(/rozšifrovat/);
    expect(r[1].chyba).toMatch(/rozšifrovat/);
  });

  it('krátké nebo chybějící heslo se odmítne', () => {
    const r = node(`[zkus(() => s.zasifruj('x', 'kratke')), zkus(() => s.zasifruj('x', ''))]`) as { chyba?: string }[];
    expect(r[0].chyba).toMatch(/12 znaků/);
    expect(r[1].chyba).toMatch(/12 znaků/);
  });

  it('dvě šifrování téhož textu se liší (vlastní sůl a IV)', () => {
    expect(node(`s.zasifruj('stejné', 'dlouhé-heslo-123') === s.zasifruj('stejné', 'dlouhé-heslo-123')`)).toBe(false);
  });
});

describe('seznam zálohovaných tabulek', () => {
  // Na Windows git soubor rozbalí s CRLF — `$` by pak před \r nesedělo.
  const typy = readFileSync('src/lib/database.types.ts', 'utf8').replace(/\r\n/g, '\n');
  const blok = typy.slice(typy.indexOf('    Tables: {'), typy.indexOf('    Views: {'));
  const vDatabazi = [...blok.matchAll(/^ {6}(\w+): \{$/gm)].map((m) => m[1]);
  const { zalohovane, nezalohovat, odlozene, vazby, bible, nezalohovatBible, unikatni, pkBible } = node(
    `({ zalohovane: t.TABULKY.map(([n]) => n), nezalohovat: t.NEZALOHOVAT, odlozene: Object.keys(t.ODLOZENE_SLOUPCE), vazby: t.VAZBY.flatMap(([a,,c]) => [a, c]),
        bible: t.TABULKY_BIBLE.map(([n]) => n), nezalohovatBible: t.NEZALOHOVAT_BIBLE, unikatni: Object.keys(t.UNIKATNI_SLOUPCE),
        pkBible: Object.fromEntries(t.TABULKY_BIBLE.map(([n]) => [n, t.pk(n)])) })`,
  ) as { zalohovane: string[]; nezalohovat: string[]; odlozene: string[]; vazby: string[]; bible: string[]; nezalohovatBible: string[]; unikatni: string[]; pkBible: Record<string, string> };

  it('každá tabulka v databázi je buď zálohovaná, nebo vědomě vynechaná', () => {
    const zapomenute = vDatabazi.filter((t) => !zalohovane.includes(t) && !nezalohovat.includes(t));
    // Spadne-li to: novou tabulku přidej do scripts/lib/zalohaTabulky.mjs
    // (TABULKY ve správném pořadí, nebo NEZALOHOVAT s důvodem).
    expect(zapomenute).toEqual([]);
  });

  it('tajemství se nezálohují ani šifrovaně', () => {
    for (const t of ['app_secrets', 'whatsapp_session', 'push_odbery']) expect(zalohovane).not.toContain(t);
  });

  it('žádná tabulka není v seznamu dvakrát a odkazované tabulky existují', () => {
    expect(new Set(zalohovane).size).toBe(zalohovane.length);
    expect(new Set(bible).size).toBe(bible.length);
    for (const t of [...odlozene, ...vazby, ...unikatni]) expect([...zalohovane, ...bible]).toContain(t);
  });

  it('projekt bible má vlastní sadu: katalog, nastavení, náklady, migrace a ručně zadaná data — obsah knih ne', () => {
    expect([...bible].sort()).toEqual([
      'ai_naklady', 'bible_dokumenty', 'bible_nastaveni', 'bible_pivovary', 'bible_postupy_provozu', 'bible_problem_zjisteni',
      'bible_problemy', 'bible_receptury', 'bible_varky', 'bible_web_zdroje', 'bible_zarizeni', 'bible_zkusenosti', 'migrace_aplikovane',
    ]);
    expect(pkBible).toMatchObject({ migrace_aplikovane: 'nazev', bible_nastaveni: 'klic', bible_dokumenty: 'id', ai_naklady: 'id', bible_varky: 'id' });
    // Obsah knih, chat s citacemi, přehledy z knih a tajemství konektoru nikdy.
    for (const t of ['bible_strany', 'bible_pasaze', 'bible_kapitoly', 'bible_prehledy', 'bible_zpravy', 'bible_konverzace',
      'bible_mcp_klienti', 'bible_mcp_kody', 'bible_mcp_tokeny']) {
      expect(bible).not.toContain(t);
      expect(nezalohovatBible).toContain(t);
    }
    // Prázdné tabulky bible v hlavním projektu se do hlavní zálohy nepletou.
    for (const t of zalohovane) expect(t).not.toMatch(/^bible_|^ai_naklady$/);
  });

  describe('projekt bible podle migrací', () => {
    const migrace = readdirSync('bible/supabase/migrations').filter((j) => j.endsWith('.sql')).sort()
      .map((j) => readFileSync(`bible/supabase/migrations/${j}`, 'utf8').replace(/\r\n/g, '\n')).join('\n');
    // Tabulky z migrací a pro každou její odkazy (REFERENCES) a počítané sloupce (GENERATED).
    const tabulky = new Map<string, { odkazy: Set<string>; pocitane: Set<string> }>();
    for (const blok of migrace.split(/CREATE TABLE IF NOT EXISTS public\./).slice(1)) {
      const jmeno = /^(\w+)/.exec(blok)![1];
      const telo = blok.slice(0, blok.indexOf('\n);'));
      tabulky.set(jmeno, {
        odkazy: new Set([...telo.matchAll(/REFERENCES public\.(\w+)/g)].map((m) => m[1])),
        pocitane: new Set([...telo.matchAll(/^\s+(\w+) [^\n]*GENERATED ALWAYS/gm)].map((m) => m[1])),
      });
    }
    for (const m of migrace.matchAll(/ALTER TABLE public\.(\w+)\s+ADD COLUMN IF NOT EXISTS (\w+)([^;]*);/g)) {
      const t = tabulky.get(m[1]);
      if (!t) continue;
      for (const o of m[3].matchAll(/REFERENCES public\.(\w+)/g)) t.odkazy.add(o[1]);
      if (/GENERATED ALWAYS/.test(m[3])) t.pocitane.add(m[2]);
    }
    const { vynechat } = node('({ vynechat: t.VYNECHAT_SLOUPCE })') as { vynechat: Record<string, string[]> };

    it('každá tabulka bible je zálohovaná, nebo vědomě vynechaná (ne obojí)', () => {
      expect(tabulky.size).toBeGreaterThanOrEqual(25);
      const zapomenute = [...tabulky.keys()].filter((t) => !bible.includes(t) && !nezalohovatBible.includes(t));
      // Spadne-li to: novou tabulku bible přidej do scripts/lib/zalohaTabulky.mjs
      // (TABULKY_BIBLE v pořadí obnovy, nebo NEZALOHOVAT_BIBLE s důvodem).
      expect(zapomenute).toEqual([]);
      expect(bible.filter((t) => nezalohovatBible.includes(t))).toEqual([]);
      for (const t of [...bible, ...nezalohovatBible]) expect(tabulky.has(t)).toBe(true);
    });

    it('při obnově jdou rodiče před dětmi (odkazy z migrací)', () => {
      for (const t of bible) {
        for (const rodic of tabulky.get(t)!.odkazy) {
          if (rodic === t) continue; // vlastní odkaz řeší ODLOZENE_SLOUPCE
          expect(bible, `${t} odkazuje na ${rodic}`).toContain(rodic);
          expect(bible.indexOf(rodic), `${rodic} musí být v záloze před ${t}`).toBeLessThan(bible.indexOf(t));
        }
      }
    });

    it('sloupce, které počítá databáze, se do zálohy nepíšou (obnova by je zapsat nesměla)', () => {
      for (const t of bible) {
        expect([...(vynechat[t] ?? [])].sort(), t).toEqual([...tabulky.get(t)!.pocitane].sort());
      }
    });
  });

  // Prověrka 4. 12. 2026: dvanáct tabulek založených migracemi od září se nezálohovalo —
  // jediná pojistka četla database.types.ts a ten se od 12. 10. nepřegeneroval. Tahle čte
  // přímo migrace: co migrace založí (a později nesmaže), musí být v jednom ze seznamů.
  describe('hlavní projekt podle migrací', () => {
    const migrace = readdirSync('supabase/migrations').filter((j) => j.endsWith('.sql')).sort()
      .map((j) => readFileSync(`supabase/migrations/${j}`, 'utf8').replace(/\r\n/g, '\n').replace(/--[^\n]*/g, '')).join('\n');
    // Založení a smazání tabulek v pořadí, v jakém se migrace pouštějí.
    const udalosti: { kde: number; jmeno: string; zalozit: boolean }[] = [];
    for (const m of migrace.matchAll(/create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?!if\b)(?:public\.)?"?([a-z_0-9]+)"?/gi)) {
      udalosti.push({ kde: m.index!, jmeno: m[1].toLowerCase(), zalozit: true });
    }
    for (const m of migrace.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?((?:(?:public\.)?"?[a-z_0-9]+"?\s*,?\s*)+)/gi)) {
      for (const j of m[1].matchAll(/(?:public\.)?"?([a-z_0-9]+)"?/gi)) {
        if (!/^(cascade|restrict)$/i.test(j[1])) udalosti.push({ kde: m.index!, jmeno: j[1].toLowerCase(), zalozit: false });
      }
    }
    const zije = new Set<string>();
    for (const u of udalosti.sort((a, b) => a.kde - b.kde)) { if (u.zalozit) zije.add(u.jmeno); else zije.delete(u.jmeno); }
    // Odkazy (REFERENCES na tabulky schématu public), počítané sloupce a klíče přidělované databází.
    const sloupce = new Map<string, { odkazy: Map<string, string>; pocitane: Set<string>; identita: Set<string> }>();
    const zaznam = (tab: string) => sloupce.get(tab) ?? sloupce.set(tab, { odkazy: new Map(), pocitane: new Set(), identita: new Set() }).get(tab)!;
    const zapis = (tab: string, sloupec: string, definice: string) => {
      const odkaz = /references\s+(?:(\w+)\.)?"?([a-z_0-9]+)"?/i.exec(definice);
      if (odkaz && (odkaz[1] ?? 'public').toLowerCase() === 'public') zaznam(tab).odkazy.set(sloupec, odkaz[2].toLowerCase());
      if (/generated\s+always\s+as\s+identity/i.test(definice)) zaznam(tab).identita.add(sloupec);
      else if (/generated\s+always\s+as/i.test(definice)) zaznam(tab).pocitane.add(sloupec);
    };
    for (const m of migrace.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?!if\b)(?:public\.)?"?([a-z_0-9]+)"?\s*\(([\s\S]*?)\n\s*\)\s*;/gi)) {
      for (const radek of m[2].split('\n')) {
        const sl = /^\s*"?([a-z_0-9]+)"?\s+\S/i.exec(radek);
        if (sl && !/^(constraint|primary|unique|check|foreign)$/i.test(sl[1])) zapis(m[1].toLowerCase(), sl[1].toLowerCase(), radek);
      }
    }
    for (const m of migrace.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?([a-z_0-9]+)"?\s+add\s+column\s+(?:if\s+not\s+exists\s+)?"?([a-z_0-9]+)"?([^;]*);/gi)) {
      zapis(m[1].toLowerCase(), m[2].toLowerCase(), m[3]);
    }
    const { odlozeneSloupce, vynechat, podleObsahu, pohledy } = node(
      '({ odlozeneSloupce: t.ODLOZENE_SLOUPCE, vynechat: t.VYNECHAT_SLOUPCE, podleObsahu: t.OBNOVA_PODLE_OBSAHU, pohledy: t.POHLEDY })',
    ) as { odlozeneSloupce: Record<string, string[]>; vynechat: Record<string, string[]>; podleObsahu: Record<string, { prideluje: string[]; klicDatabaze: string | null }>; pohledy: string[] };

    it('každá tabulka založená migrací je zálohovaná, nebo vědomě vynechaná (ne obojí)', () => {
      expect(zije.size).toBeGreaterThanOrEqual(90);
      const zapomenute = [...zije].filter((t) => !zalohovane.includes(t) && !nezalohovat.includes(t)).sort();
      // Spadne-li to: novou tabulku přidej do scripts/lib/zalohaTabulky.mjs
      // (TABULKY v pořadí obnovy, nebo NEZALOHOVAT s důvodem).
      expect(zapomenute).toEqual([]);
      expect(zalohovane.filter((t) => nezalohovat.includes(t))).toEqual([]);
    });

    it('dvanáct tabulek, které do 4. 12. 2026 v záloze chyběly, v ní je (jedna vědomě ne)', () => {
      for (const t of ['archiv_tabulek_nahrani', 'archiv_tabulek', 'archiv_odberatele', 'stoceni_upravy', 'closed_months', 'male_sudy',
        'male_sudy_vyskrtnute', 'tank_opravy_objemu', 'tydenni_uzaverky', 'mista_duplicity_ignorovano', 'cellar_tanks_archiv_2026_10']) {
        expect(zalohovane, t).toContain(t);
      }
      expect(nezalohovat).toContain('odpocty_push');
      expect(pohledy).toEqual(['whatsapp_prijem_denne']);
    });

    it('při obnově jdou rodiče před dětmi (odkazy z migrací; kruhy řeší odložené sloupce)', () => {
      const poruseni: string[] = [];
      for (const t of zalohovane) {
        for (const [sloupec, rodic] of sloupce.get(t)?.odkazy ?? []) {
          if (rodic === t || (odlozeneSloupce[t] ?? []).includes(sloupec)) continue;
          if (!zalohovane.includes(rodic)) poruseni.push(`${t}.${sloupec} → ${rodic} není v záloze`);
          else if (zalohovane.indexOf(rodic) > zalohovane.indexOf(t)) poruseni.push(`${t}.${sloupec} → ${rodic} se obnovuje až po ${t}`);
        }
      }
      expect(poruseni).toEqual([]);
      // Úprava skladu odkazuje na objednávku, která jde až po ní — sloupec se doplní ve druhém kole.
      expect(odlozeneSloupce.inventory_adjustments).toEqual(['order_id']);
    });

    it('sloupce, které počítá nebo přiděluje databáze, obnova nezapisuje', () => {
      for (const t of zalohovane) {
        expect([...(vynechat[t] ?? [])].sort(), `počítané sloupce ${t}`).toEqual([...(sloupce.get(t)?.pocitane ?? [])].sort());
        expect([...(podleObsahu[t]?.prideluje ?? [])].sort(), `klíč přidělovaný databází ${t}`).toEqual([...(sloupce.get(t)?.identita ?? [])].sort());
      }
      expect(vynechat).toMatchObject({ archiv_tabulek: ['litry'], tank_opravy_objemu: ['rozdil_l'] });
      expect(podleObsahu).toEqual({
        archiv_tabulek: { prideluje: ['id'], klicDatabaze: 'id' },
        cellar_tanks_archiv_2026_10: { prideluje: [], klicDatabaze: null },
      });
    });
  });

  it('co je v živé databázi a v žádném seznamu není, záloha pozná (pohledy a vědomě vynechané ne)', () => {
    expect(node(`t.mimoZalohu(['orders', 'nova_tabulka', 'whatsapp_prijem_denne', 'app_secrets', 'archiv_tabulek', 'nova_tabulka', 'aaa'])`)).toEqual(['aaa', 'nova_tabulka']);
    expect(node(`t.mimoZalohu(t.TABULKY.map(([n]) => n).concat(t.NEZALOHOVAT, t.POHLEDY))`)).toEqual([]);
  });

  it('poslední krok zálohy: nezálohovaná tabulka = chyba běhu (issue), jinak ne', () => {
    expect(node(`m.vyhodnot({ nejsouVZaloze: ['nova_tabulka', 'jina'] })`)).toMatchObject({ kod: 1, radky: [expect.stringContaining('NEZÁLOHUJÍ: nova_tabulka, jina'), expect.stringContaining('zalohaTabulky.mjs')] });
    expect(node(`m.vyhodnot({ nejsouVZaloze: [] })`)).toEqual({ kod: 0, radky: ['✅ V záloze je každá tabulka z databáze (nebo je vědomě vynechaná).'] });
    // Dotaz na seznam tabulek nevyšel (výpadek) — zálohu to neshodí, zkusí se zítra.
    expect(node(`m.vyhodnot({ kontrolaTabulek: 'nešla ověřit (HTTP 503)' })`)).toMatchObject({ kod: 0, radky: [expect.stringContaining('nešla ověřit (HTTP 503)')] });
    // Nález má přednost i vedle hlášky o výpadku; starý manifest bez výsledku jen upozorní.
    expect(node(`m.vyhodnot({ kontrolaTabulek: 'x', nejsouVZaloze: ['a'] }).kod`)).toBe(1);
    expect(node(`m.vyhodnot({})`)).toEqual({ kod: 0, radky: ['⚠️ Manifest zálohy výsledek kontroly tabulek neobsahuje.'] });
  });

  describe('obnova podle obsahu (tabulka bez použitelného klíče)', () => {
    const porovnej = (zaloha: unknown, db: unknown, prideluje: string[]) =>
      node(`o.porovnejPodleObsahu(${JSON.stringify(zaloha)}, ${JSON.stringify(db)}, ${JSON.stringify(prideluje)})`) as { chybi: unknown[]; navic: unknown[] };

    it('stejný obsah se páruje bez ohledu na číslo přidělené databází; chybějící se vloží bez něj', () => {
      const v = porovnej(
        [{ id: 1, pivo: 'Desítka', kusu: 2 }, { id: 2, pivo: 'Jantar', kusu: 1 }],
        [{ id: 901, pivo: 'Desítka', kusu: 2 }],
        ['id'],
      );
      expect(v).toEqual({ chybi: [{ pivo: 'Jantar', kusu: 1 }], navic: [] });
    });

    it('shodné řádky se počítají na kusy a druhé spuštění už nic nevloží', () => {
      const zaloha = [{ id: 1, pivo: 'Desítka', kusu: 2 }, { id: 2, pivo: 'Desítka', kusu: 2 }, { id: 3, pivo: 'Desítka', kusu: 2 }];
      expect(porovnej(zaloha, [{ id: 50, pivo: 'Desítka', kusu: 2 }], ['id']).chybi).toHaveLength(2);
      expect(porovnej(zaloha, [{ id: 50, pivo: 'Desítka', kusu: 2 }, { id: 51, pivo: 'Desítka', kusu: 2 }, { id: 52, pivo: 'Desítka', kusu: 2 }], ['id'])).toEqual({ chybi: [], navic: [] });
    });

    it('co je v databázi navíc, vrátí i s jejím klíčem (smazat jde jen podle něj)', () => {
      expect(porovnej([{ id: 1, pivo: 'Desítka' }], [{ id: 7, pivo: 'Desítka' }, { id: 8, pivo: 'Osma' }], ['id']))
        .toEqual({ chybi: [], navic: [{ id: 8, pivo: 'Osma' }] });
    });

    it('prázdná hodnota a chybějící sloupec jsou totéž, pořadí sloupců nerozhoduje', () => {
      expect(porovnej([{ id: 1, a: 'x', b: null, c: 'z' }], [{ c: 'z', b: undefined, a: 'x', id: 2 }, { id: 3, a: 'x', b: 'y', c: 'z' }], ['id']))
        .toEqual({ chybi: [], navic: [{ id: 3, a: 'x', b: 'y', c: 'z' }] });
    });

    it('bez přidělovaných sloupců se porovnává a zapisuje celý řádek (archiv bez klíče)', () => {
      expect(porovnej([{ id: 't1', objem: 5 }, { id: 't2', objem: 7 }], [{ id: 't1', objem: 5 }], []))
        .toEqual({ chybi: [{ id: 't2', objem: 7 }], navic: [] });
    });
  });

  it('počítané sloupce zmizí z řádku zálohy i obnovy', () => {
    expect(node(`t.bezVynechanych('bible_zkusenosti', { id: 'a', text: 'x', hledani: "'x'" })`)).toEqual({ id: 'a', text: 'x' });
    expect(node(`t.bezVynechanych('orders', { id: 'a', hledani: 1 })`)).toEqual({ id: 'a', hledani: 1 });
  });

  it('rodiče jdou v pořadí obnovy před dětmi', () => {
    const i = (t: string) => zalohovane.indexOf(t);
    expect(i('orders')).toBeLessThan(i('order_items'));
    expect(i('order_items')).toBeLessThan(i('kegging'));
    expect(i('beers')).toBeLessThan(i('cellar_tanks'));
    expect(i('cellar_tanks')).toBeLessThan(i('cellar_batches'));
    expect(i('cellar_batches')).toBeLessThan(i('cellar_batch_mereni'));
    expect(i('akce')).toBeLessThan(i('akce_items'));
    expect(i('places')).toBeLessThan(i('orders'));
  });
});

describe('přepínače skriptů záloh', () => {
  const zkus = (argv: string[]) => {
    const vystup = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { prectiArgumenty } from './scripts/lib/argumenty.mjs';
      try { console.log(JSON.stringify({ ok: prectiArgumenty(${JSON.stringify(argv)}, { hodnoty: ['sada', 'tabulka', 'datum'], prepinace: ['opravdu'] }) })); }
      catch (e) { console.log(JSON.stringify({ chyba: e.message })); }
    `], { encoding: 'utf8' });
    return JSON.parse(vystup.trim().split('\n').pop()!);
  };

  it('obě podoby hodnoty fungují', () => {
    expect(zkus(['--sada', 'bible', '--opravdu'])).toEqual({ ok: { sada: 'bible', opravdu: true } });
    expect(zkus(['--sada=bible', '--tabulka=orders'])).toEqual({ ok: { sada: 'bible', tabulka: 'orders' } });
  });

  it('chybějící hodnota ani neznámý přepínač nepropadnou tiše na výchozí sadu', () => {
    expect(zkus(['--opravdu', '--sada']).chyba).toMatch(/chybí hodnota/);
    expect(zkus(['--sada', '--opravdu']).chyba).toMatch(/chybí hodnota/);
    expect(zkus(['--sada=', '--opravdu']).chyba).toMatch(/chybí hodnota/);
    expect(zkus(['--Sada=bible']).chyba).toMatch(/Neznámý/);
    expect(zkus(['--saada', 'bible']).chyba).toMatch(/Neznámý přepínač/);
    expect(zkus(['bible']).chyba).toMatch(/Neznámý argument/);
    expect(zkus(['--opravdu=ano']).chyba).toMatch(/nebere hodnotu/);
  });

  it('obnova s nejasnými přepínači skončí chybou a nic nezapíše', () => {
    let vystup = '';
    try {
      execFileSync(process.execPath, ['scripts/obnov-ze-zalohy.mjs', '--sada', '--opravdu'], { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      vystup = String((e as { stderr?: string }).stderr ?? '');
    }
    expect(vystup).toMatch(/Obnova se nespustila: Za --sada chybí hodnota/);
  });
});
