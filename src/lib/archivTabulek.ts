// 📚 Starší data z tabulek na Disku (do 30. 6. 2026) → řádky jen pro statistiky.
// ---------------------------------------------------------------------------
// Majitel 2. 12. 2026: „ber tyhle data jen pro tvorbu statistik a grafu",
// „pokud je datum a pod ním prázdný místo, znamená to, že platí ten datum
// nahoře… dokud tam není nový datum", „tyhle data vem do června a od července
// už máš v aplikaci" a „nic neupravuj v datech".
//
// Pravidla, která majitel 2. 12. 2026 schválil:
//  • Prázdné datum = platí datum nad ním. U objednávek a prodejny totéž
//    odběratel: prázdný patří k objednávce nad ním — i když je na řádku
//    znovu napsané stejné datum (část tabulky má datum na každém řádku,
//    odběratele jen u prvního). Nový jiný den bez odběratele = neuvedený.
//  • Z tabulek jen do 30. 6. 2026 — od 1. 7. 2026 jsou data v appce.
//  • Tabulka se bere, jak je napsaná. Sporná místa (datum jako text,
//    překlep v roce, dlouhá mezera v datech, pivo jen v poznámce…) appka jen
//    ukáže i s číslem řádku; opraví je majitel v tabulce a nahraje znovu.
//  • Pivo ze sloupce „Druh piva" má přednost. Když je prázdný, vezme se
//    z poznámky (u objednávek a prodejny i ze sloupce odběratele):
//    „8°"/„vosma" = Osma, „winter" = winter; 13 Hazy Bunny, IPL a Vánoční
//    pod vlastním jménem; nic poznaného = „Neuvedené pivo" (do výstavu se
//    počítá). Limonády (citron, grep, višeň, kiwi, limo) jsou zvlášť.
//
// Čistá knihovna — žádné UI, žádný Supabase. Vstup je list řádků („AOA") tak,
// jak ho přečte xlsx s { header: 1, raw: true, defval: null } a cellDates:
// false: datum je pořadové číslo dne Excelu, ne objekt Date (ten by se
// v telefonu s časovým pásmem posunul o den).

export const MEZ_ARCHIVU = '2026-06-30';
export const NEUVEDENE_PIVO = 'Neuvedené pivo';

export type ZdrojArchivu = 'keg' | 'rezani' | 'lahve' | 'prodejna' | 'objednavky';
export const ZDROJE_ARCHIVU: ZdrojArchivu[] = ['keg', 'rezani', 'lahve', 'prodejna', 'objednavky'];
export const NAZVY_ZDROJU: Record<ZdrojArchivu, string> = {
  keg: 'Stáčení KEG',
  rezani: 'Řezání',
  lahve: 'Stáčení lahví',
  prodejna: 'Fasování prodejna',
  objednavky: 'Výdej objednávek',
};

export type DruhObalu = 'keg' | 'bottle';

/** Jeden obal jednoho řádku tabulky (např. 13× 50 l 12° Světlé z řádku 16). */
export type RadekArchivu = {
  zdroj: ZdrojArchivu;
  den: string;
  /** Číslo řádku v tabulce (od 1, jak ho ukazuje Excel). */
  radek: number;
  pivo: string;
  /** Jak bylo pivo v tabulce napsané (sloupec piva, poznámka, sloupec odběratele). */
  pivoText: string | null;
  limonada: boolean;
  odberatelText: string | null;
  druhObalu: DruhObalu;
  objemL: number;
  kusu: number;
  litry: number;
};

export type DruhSporu =
  | 'datum_text'
  | 'text_v_datu'
  | 'rok'
  | 'mezera'
  | 'pivo_odjinud'
  | 'neuvedene_pivo'
  | 'nezname_pivo'
  | 'vic_lahvi'
  | 'bez_data'
  | 'neplatne_cislo';

export type Spor = { radek: number; druh: DruhSporu; text: string };

export const POPIS_SPORU: Record<DruhSporu, string> = {
  datum_text: 'Datum napsané jako text',
  text_v_datu: 'Text ve sloupci data (platí datum nad ním)',
  rok: 'Překlep v roce?',
  mezera: 'Dlouhá mezera v datech',
  pivo_odjinud: 'Pivo jen v poznámce nebo u odběratele',
  neuvedene_pivo: 'Neuvedené pivo',
  nezname_pivo: 'Pivo, které appka nezná (pod vlastním jménem)',
  vic_lahvi: 'Víc lahví než piva ze sudů',
  bez_data: 'Řádek před prvním datem (nepočítá se)',
  neplatne_cislo: 'V buňce s kusy není číslo (nepočítá se)',
};

type SloupecObalu = { sloupec: number; objemL: number; druh: DruhObalu };

export type TvarTabulky = {
  zdroj: ZdrojArchivu | null;
  sloupecData: number;
  sloupecPiva: number;
  sloupecOdberatele: number | null;
  /** Obaly, které tabulka zapisuje jako výsledek (stočeno, vydáno, vyfasováno). */
  vystup: SloupecObalu[];
  /** Jen Stáčení lahví: ze kterých sudů se lahvovalo („Z sudů"). */
  zeSudu: SloupecObalu[];
  /** Od tohoto sloupce jsou poznámky. */
  poznamkyOd: number;
  /** Index prvního řádku s daty (od 0). */
  prvniDatovy: number;
};

export type VysledekTabulky = {
  zdroj: ZdrojArchivu;
  radky: RadekArchivu[];
  /** Řádků s kusy po 30. 6. 2026 — ty jsou v appce, sem nejdou. */
  poMezi: number;
  /**
   * Obaly z řádků po 30. 6. 2026, přečtené stejně jako ostatní — jen pro porovnání „Excel × appka"
   * v okně nahrání (majitel 3. 12. 2026). Neukládají se a sporná místa se u nich nehlásí.
   */
  poMeziRadky: RadekArchivu[];
  sporne: Spor[];
  od: string | null;
  do: string | null;
};

// ---------------------------------------------------------------------------
// Drobnosti

/** Malá písmena, bez háčků a čárek, jedna mezera. „12° Světlá " → „12° svetla". */
export function normalizuj(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const DEN_MS = 86400000;

/** Pořadové číslo dne Excelu → „YYYY-MM-DD" (systém 1900, nebo 1904 u starých Maců). */
export function serialNaIso(n: number, system1904 = false): string | null {
  if (!Number.isFinite(n) || n < 1) return null;
  const dny = Math.floor(n) + (system1904 ? 1462 : 0);
  return new Date(Date.UTC(1899, 11, 30) + dny * DEN_MS).toISOString().slice(0, 10);
}

const dnuVMesici = (rok: number, mesic: number) => new Date(Date.UTC(rok, mesic, 0)).getUTCDate();
const isoZ = (r: number, m: number, d: number) => `${r}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const casIso = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** „2025-03-24" → „24. 3. 2025". */
export const datumCesky = (iso: string) => `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}`;

/** Číslo z buňky: číslo, nebo text „12" / „1,5". Prázdná buňka = 0, cokoli jiného = null. */
function cisloZBunky(v: unknown): number | null {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v).trim();
  if (t === '') return 0;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** „50 l", „30 l ", „1,5l", „0,33l" → objem v litrech; jinak null. */
function objemZHlavicky(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = normalizuj(v).match(/^(\d+(?:[.,]\d+)?)\s*l\.?$/);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return n > 0 ? n : null;
}

const textBunky = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t === '' ? null : t;
};

// ---------------------------------------------------------------------------
// Piva — schválené přiřazení (2. 12. 2026)

type Pravidlo = { vzor: RegExp; pivo: string; limonada?: boolean };

const PRAVIDLA: Pravidlo[] = [
  { vzor: /^12 ?°? ?svetla$/, pivo: '12° Světlá' },
  { vzor: /^(10 ?°? ?)?desitka$/, pivo: '10° Desítka' },
  { vzor: /^12 ?°? ?tmava$/, pivo: '12° Tmavá' },
  { vzor: /^(11 ?°? ?)?summer ale$/, pivo: 'Summer Ale' },
  { vzor: /^11 ?°? ?(sv\.? ?lezak|svetla|svetly lezak)$/, pivo: '11° Světlá' },
  { vzor: /^jantar$/, pivo: 'Jantar' },
  { vzor: /^(hazy spring day|hsd)$/, pivo: 'Hazy Spring Day' },
  { vzor: /^(8 ?°?|osma|vosma|vosna)$/, pivo: 'Osma' },
  { vzor: /^(winter( ale)?|witer)$/, pivo: 'winter' },
  { vzor: /^13 ?°? ?hazy bunny$/, pivo: '13 Hazy Bunny' },
  { vzor: /^i\.?p\.?l\.?( .*)?$/, pivo: 'IPL' },
  { vzor: /^vanocni$/, pivo: 'Vánoční' },
  // Limonády — zvlášť, do výstavu ani do čísel piva nejdou.
  { vzor: /^((limo|limi)\.? ?)?(citron|citro)( z akce)?$/, pivo: 'Citron', limonada: true },
  { vzor: /^(limo ?)?grep$/, pivo: 'Grep', limonada: true },
  { vzor: /^(limo ?)?(visen|viseni)$/, pivo: 'Višeň', limonada: true },
  { vzor: /^kiwi$/, pivo: 'Kiwi', limonada: true },
  { vzor: /^limo$/, pivo: 'Limonáda', limonada: true },
];

/** Jméno z tabulky → pivo podle schváleného přiřazení, nebo null (appka ho nezná). */
export function prirazeniPiva(text: unknown): { pivo: string; limonada: boolean } | null {
  // Hvězdičky, otazníky a tečky na krajích („*ipl", „desítka????") nic neznamenají.
  const n = normalizuj(text).replace(/^[*?!.\s]+|[*?!\s]+$/g, '');
  if (!n || n === '0') return null;
  for (const p of PRAVIDLA) if (p.vzor.test(n)) return { pivo: p.pivo, limonada: !!p.limonada };
  return null;
}

/**
 * Pivo schované v delším textu („radek citron", „jitka od martina winter",
 * „1x30 limo grep"). Zkouší se nejdřív delší úseky slov, zleva.
 */
export function najdiPivoVTextu(text: unknown): { pivo: string; limonada: boolean } | null {
  const slova = normalizuj(text).split(/[\s,;/+()]+/).filter(Boolean);
  for (let delka = Math.min(4, slova.length); delka >= 1; delka--) {
    for (let i = 0; i + delka <= slova.length; i++) {
      const p = prirazeniPiva(slova.slice(i, i + delka).join(' '));
      if (p) return p;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Tvar tabulky z hlavičky

/**
 * Najde hlavičku (řádek se „Datum"), sloupce piva, odběratele, obalů
 * a poznámek, a pozná, která z pěti tabulek to je. Null = tvar nesedí.
 */
export function rozpoznejTvar(aoa: unknown[][]): TvarTabulky | null {
  const radek = (i: number): unknown[] => (aoa[i] ?? []) as unknown[];
  const max = Math.min(aoa.length, 60);
  let h = -1;
  for (let i = 0; i < max && h < 0; i++) if (radek(i).some((c) => normalizuj(c) === 'datum')) h = i;
  if (h < 0) return null;
  const sloupecData = radek(h).findIndex((c) => normalizuj(c) === 'datum');
  const najdi = (text: string, radky: number[]) => {
    for (const r of radky) {
      const c = radek(r).findIndex((v) => normalizuj(v) === text);
      if (c >= 0) return c;
    }
    return -1;
  };
  const sloupecPiva = najdi('druh piva', [h, h + 1]);
  if (sloupecPiva < 0) return null;
  const odb = najdi('odberatel', [h, h + 1]);

  // Řádek s velikostmi obalů: ta hlavička, nebo řádek pod ní.
  const velikosti = (r: number) => radek(r).map((c, i) => ({ i, objem: objemZHlavicky(c) })).filter((x) => x.objem !== null);
  const naHlavicce = velikosti(h);
  const podHlavickou = velikosti(h + 1);
  const radekVelikosti = podHlavickou.length > naHlavicce.length ? h + 1 : h;
  const obaly = radekVelikosti === h ? naHlavicce : podHlavickou;
  if (obaly.length === 0) return null;
  // Nadpis skupiny obalů („Z sudů", „Stočeno lahví", „Sudy", „Lahve",
  // „Stočené množství") je o řádek výš než velikosti.
  const radekSkupin = radekVelikosti - 1;
  const skupina = (sloupec: number): string => {
    for (let c = sloupec; c > sloupecPiva; c--) {
      const t = normalizuj(radek(radekSkupin)[c]);
      if (t) return t;
    }
    return '';
  };

  const vystup: SloupecObalu[] = [];
  const zeSudu: SloupecObalu[] = [];
  for (const { i, objem } of obaly) {
    const o: SloupecObalu = { sloupec: i, objemL: objem as number, druh: (objem as number) >= 5 ? 'keg' : 'bottle' };
    if (skupina(i).startsWith('z sud')) zeSudu.push(o);
    else vystup.push(o);
  }

  // Poznámky: za posledním sloupcem hlavičky s „hl", „%" nebo „pozn".
  let posledniZnamy = Math.max(...obaly.map((o) => o.i), sloupecPiva, odb);
  let poznamkyOd = -1;
  for (const r of [radekSkupin, h, h + 1]) {
    radek(r).forEach((c, i) => {
      const t = normalizuj(c);
      if (!t) return;
      if (t.startsWith('pozn')) poznamkyOd = poznamkyOd < 0 ? i : Math.min(poznamkyOd, i);
      else if (/(^|\s)hl$|%|^tank/.test(t)) posledniZnamy = Math.max(posledniZnamy, i);
    });
  }
  if (poznamkyOd < 0 || poznamkyOd <= posledniZnamy) poznamkyOd = posledniZnamy + 1;

  // Která tabulka: podle nadpisů nad daty.
  const nadpisy = aoa.slice(0, radekVelikosti + 1).map((r) => (r ?? []).map(normalizuj).join(' ')).join(' ');
  let zdroj: ZdrojArchivu | null = null;
  if (odb >= 0) {
    if (/prodejn|fasovan/.test(nadpisy)) zdroj = 'prodejna';
    else if (/objedn|vydej|whatsapp/.test(nadpisy)) zdroj = 'objednavky';
  } else if (zeSudu.length > 0 && vystup.some((o) => o.druh === 'bottle')) {
    zdroj = 'lahve';
  } else if (vystup.every((o) => o.druh === 'keg')) {
    zdroj = /rezani/.test(nadpisy) ? 'rezani' : 'keg';
  }

  return {
    zdroj,
    sloupecData,
    sloupecPiva,
    sloupecOdberatele: odb >= 0 ? odb : null,
    vystup,
    zeSudu,
    poznamkyOd,
    prvniDatovy: Math.max(h, radekVelikosti) + 1,
  };
}

// ---------------------------------------------------------------------------
// Čtení řádků

/** „16.5", „26.3", „31.9" → den a měsíc; rok podle data nad tím. */
function denAMesicZTextu(t: string): { den: number; mesic: number } | null {
  const m = t.trim().match(/^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?$/);
  if (!m) return null;
  const den = Number(m[1]);
  const mesic = Number(m[2]);
  if (mesic < 1 || mesic > 12 || den < 1 || den > 31) return null;
  return { den, mesic };
}

/** Rok k „den.měsíc" bez roku: ten nejbližší k předchozímu datu. */
function sRokem(den: number, mesic: number, predchozi: string): { iso: string; upraveno: boolean } {
  const rok = Number(predchozi.slice(0, 4));
  let nejlepsi: { iso: string; upraveno: boolean } | null = null;
  let vzdal = Infinity;
  for (const r of [rok - 1, rok, rok + 1]) {
    const d = Math.min(den, dnuVMesici(r, mesic));
    const iso = isoZ(r, mesic, d);
    const v = Math.abs(casIso(iso) - casIso(predchozi));
    if (v < vzdal) { vzdal = v; nejlepsi = { iso, upraveno: d !== den }; }
  }
  return nejlepsi as { iso: string; upraveno: boolean };
}

export function prectiTabulku(
  aoa: unknown[][],
  volby: { zdroj?: ZdrojArchivu | null; system1904?: boolean } = {},
): VysledekTabulky {
  const tvar = rozpoznejTvar(aoa);
  if (!tvar) throw new Error('Appka v souboru nenašla hlavičku (řádek s „Datum" a „Druh piva" a sloupce s obaly).');
  const zdroj = volby.zdroj ?? tvar.zdroj;
  if (!zdroj) throw new Error('Appka nepoznala, která tabulka to je — vyber ji ručně.');
  const sOdberatelem = zdroj === 'prodejna' || zdroj === 'objednavky';

  const radky: RadekArchivu[] = [];
  const poMeziRadky: RadekArchivu[] = [];
  const sporne: Spor[] = [];
  // Napsaná data (číslem i textem „D.M"), jak jdou v tabulce. Text se nebere jako překlep v roce
  // (rok má podle data výš), ale do mezer patří: řádky pod ním jsou jeho a je to „další datum".
  const psana: { radek: number; iso: string; zTextu?: boolean }[] = [];
  const radkySKusyPod = new Map<number, number>(); // index psaného data → řádků s kusy pod ním
  let poMezi = 0;
  let datum: string | null = null;
  let odberatel: string | null = null;

  for (let i = tvar.prvniDatovy; i < aoa.length; i++) {
    const r = (aoa[i] ?? []) as unknown[];
    const cislo = i + 1;

    // 1) Datum (a s novým datem případně odběratel).
    const bunka = r[tvar.sloupecData];
    const predchoziDen: string | null = datum;
    let noveDatum = false;
    if (typeof bunka === 'number' && bunka > 20000) {
      const iso = serialNaIso(bunka, volby.system1904);
      if (iso) { datum = iso; noveDatum = true; psana.push({ radek: cislo, iso }); }
    } else if (bunka !== null && bunka !== undefined && String(bunka).trim() !== '') {
      const text = String(bunka).trim();
      const dm = denAMesicZTextu(text);
      if (dm && datum) {
        const { iso, upraveno } = sRokem(dm.den, dm.mesic, datum);
        sporne.push({
          radek: cislo,
          druh: 'datum_text',
          text: upraveno
            ? `„${text}" — takový den v měsíci není, počítám ${datumCesky(iso)} (měsíc platí)`
            : `„${text}" — počítám ${datumCesky(iso)}`,
        });
        datum = iso;
        noveDatum = true;
        psana.push({ radek: cislo, iso, zTextu: true });
      } else if (dm) {
        sporne.push({ radek: cislo, druh: 'datum_text', text: `„${text}" bez data nad ním — nejde určit rok` });
      } else {
        sporne.push({ radek: cislo, druh: 'text_v_datu', text: `„${text}"${datum ? ` — platí ${datumCesky(datum)}` : ''}` });
      }
    }

    if (sOdberatelem && tvar.sloupecOdberatele !== null) {
      const o = textBunky(r[tvar.sloupecOdberatele]);
      if (o) odberatel = o;
      // Jiný den bez odběratele = neuvedený. Stejné datum napsané znovu na dalším řádku
      // (část tabulky ho opakuje na každém řádku) je pořád tatáž objednávka.
      else if (noveDatum && datum !== predchoziDen) odberatel = null;
    }

    // 2) Kusy.
    const kusy: { obal: SloupecObalu; kusu: number }[] = [];
    for (const obal of tvar.vystup) {
      const v = r[obal.sloupec];
      const n = cisloZBunky(v);
      if (n === null) {
        sporne.push({ radek: cislo, druh: 'neplatne_cislo', text: `„${String(v).trim()}" u ${String(obal.objemL).replace('.', ',')} l` });
        continue;
      }
      if (n !== 0) kusy.push({ obal, kusu: n });
    }
    if (kusy.length === 0) continue;
    if (!datum) {
      sporne.push({ radek: cislo, druh: 'bez_data', text: 'nad řádkem ještě není žádné datum' });
      continue;
    }
    if (psana.length > 0) radkySKusyPod.set(psana.length - 1, (radkySKusyPod.get(psana.length - 1) ?? 0) + 1);
    // Řádky po 30. 6. 2026 do archivu nejdou (jsou v appce); přečtou se jen pro porovnání s appkou,
    // bez sporných míst — ta patří k tomu, co se ukládá.
    const poHranici = datum > MEZ_ARCHIVU;
    if (poHranici) poMezi++;
    const spor = (s: Spor) => { if (!poHranici) sporne.push(s); };

    // 3) Pivo.
    const pivoBunka = textBunky(r[tvar.sloupecPiva]);
    let pivo: string;
    let limonada = false;
    let pivoText: string | null = pivoBunka;
    if (pivoBunka && pivoBunka !== '0') {
      const p = prirazeniPiva(pivoBunka);
      if (p) { pivo = p.pivo; limonada = p.limonada; }
      else {
        pivo = pivoBunka.slice(0, 120);
        spor({ radek: cislo, druh: 'nezname_pivo', text: `„${pivoBunka}"` });
      }
    } else {
      const poznamky = r.slice(tvar.poznamkyOd).map(textBunky).filter((t): t is string => !!t && t !== 'Zapíš!');
      const kde = [...poznamky.map((t) => ({ t, odkud: 'poznámky' })), ...(sOdberatelem && odberatel ? [{ t: odberatel, odkud: 'odběratele' }] : [])];
      let nalez: { pivo: string; limonada: boolean; t: string; odkud: string } | null = null;
      for (const k of kde) {
        const p = najdiPivoVTextu(k.t);
        if (p) { nalez = { ...p, ...k }; break; }
      }
      if (nalez) {
        pivo = nalez.pivo;
        limonada = nalez.limonada;
        pivoText = nalez.t;
        spor({ radek: cislo, druh: 'pivo_odjinud', text: `${nalez.pivo} — z ${nalez.odkud} „${nalez.t}"` });
      } else {
        pivo = NEUVEDENE_PIVO;
        pivoText = poznamky[0] ?? null;
        spor({ radek: cislo, druh: 'neuvedene_pivo', text: poznamky.length ? `poznámka „${poznamky.join(' ')}"` : 'bez piva i poznámky' });
      }
    }

    // 4) Lahve: víc lahví, než kolik piva šlo ze sudů?
    if (zdroj === 'lahve') {
      const zeSuduL = tvar.zeSudu.reduce((s, o) => s + (cisloZBunky(r[o.sloupec]) ?? 0) * o.objemL, 0);
      const lahveL = kusy.reduce((s, k) => s + k.kusu * k.obal.objemL, 0);
      // 20 % rezerva: drobné rozdíly (zbytek z akce, přelité lahve) nejsou spor.
      if (zeSuduL > 0 && lahveL > zeSuduL * 1.2) {
        spor({ radek: cislo, druh: 'vic_lahvi', text: `${zaokr(lahveL)} l v lahvích, ze sudů jen ${zaokr(zeSuduL)} l` });
      }
    }

    for (const k of kusy) {
      (poHranici ? poMeziRadky : radky).push({
        zdroj,
        den: datum,
        radek: cislo,
        pivo,
        pivoText,
        limonada,
        odberatelText: sOdberatelem ? odberatel : null,
        druhObalu: k.obal.druh,
        objemL: k.obal.objemL,
        kusu: k.kusu,
        litry: zaokr(k.kusu * k.obal.objemL),
      });
    }
  }

  // 5) Překlep v roce: napsané datum daleko od běžícího sledu tabulky.
  const preklepy = new Set<number>();
  const posledni: number[] = [];
  for (const p of psana) {
    if (p.zTextu) continue;
    const t = casIso(p.iso);
    if (posledni.length >= 3) {
      const serazene = [...posledni].sort((a, b) => a - b);
      const median = serazene[Math.floor(serazene.length / 2)];
      if (Math.abs(t - median) > 150 * DEN_MS) {
        sporne.push({ radek: p.radek, druh: 'rok', text: `${datumCesky(p.iso)} mezi daty kolem ${datumCesky(new Date(median).toISOString().slice(0, 10))}` });
        preklepy.add(p.radek);
        continue;
      }
    }
    posledni.push(t);
    if (posledni.length > 5) posledni.shift();
  }

  // 6) Dlouhá mezera: pod jedním datem je víc řádků a nejbližší pozdější datum
  // v tabulce (kdekoli — data nejdou vždy popořadě; překlepy v roce se
  // nepočítají) je až za víc než 3 týdny. Tak vypadá např. chybějící měsíc.
  const platna = psana.filter((p) => !preklepy.has(p.radek)).map((p) => p.iso).sort();
  psana.forEach((p, k) => {
    const pod = radkySKusyPod.get(k) ?? 0;
    if (preklepy.has(p.radek) || p.iso > MEZ_ARCHIVU || pod < 2) return;
    const dalsi = platna.find((d) => d > p.iso);
    if (!dalsi) return;
    const dnu = (casIso(dalsi) - casIso(p.iso)) / DEN_MS;
    if (dnu > 21) {
      sporne.push({ radek: p.radek, druh: 'mezera', text: `pod datem ${datumCesky(p.iso)} ${pod <= 4 ? `jsou ${pod} řádky` : `je ${pod} řádků`}, další datum až ${datumCesky(dalsi)}` });
    }
  });

  sporne.sort((a, b) => a.radek - b.radek);
  const dny = radky.map((x) => x.den).sort();
  return { zdroj, radky, poMezi, poMeziRadky, sporne, od: dny[0] ?? null, do: dny[dny.length - 1] ?? null };
}

const zaokr = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Souhrn k náhledu před uložením

export type SouhrnArchivu = {
  radku: number;
  /** Bez limonád. */
  litry: number;
  limonadyLitry: number;
  poMesicich: { mesic: string; litry: number }[];
  podlePiv: { pivo: string; litry: number; limonada: boolean }[];
  sporu: Partial<Record<DruhSporu, number>>;
};

export function souhrnTabulky(v: VysledekTabulky): SouhrnArchivu {
  const mesice = new Map<string, number>();
  const piva = new Map<string, { litry: number; limonada: boolean }>();
  let litry = 0;
  let limonadyLitry = 0;
  for (const r of v.radky) {
    const p = piva.get(r.pivo) ?? { litry: 0, limonada: r.limonada };
    p.litry += r.litry;
    piva.set(r.pivo, p);
    if (r.limonada) { limonadyLitry += r.litry; continue; }
    litry += r.litry;
    mesice.set(r.den.slice(0, 7), (mesice.get(r.den.slice(0, 7)) ?? 0) + r.litry);
  }
  const sporu: Partial<Record<DruhSporu, number>> = {};
  for (const s of v.sporne) sporu[s.druh] = (sporu[s.druh] ?? 0) + 1;
  return {
    radku: v.radky.length,
    litry: zaokr(litry),
    limonadyLitry: zaokr(limonadyLitry),
    poMesicich: [...mesice.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([mesic, l]) => ({ mesic, litry: zaokr(l) })),
    podlePiv: [...piva.entries()]
      .map(([pivo, p]) => ({ pivo, litry: zaokr(p.litry), limonada: p.limonada }))
      .sort((a, b) => Number(a.limonada) - Number(b.limonada) || b.litry - a.litry || a.pivo.localeCompare(b.pivo, 'cs')),
    sporu,
  };
}

// ---------------------------------------------------------------------------
// Pro databázi (funkce archiv_tabulek_pridej)

export type RadekProDb = {
  den: string;
  radek: number;
  pivo: string;
  pivo_text: string | null;
  beer_id: string | null;
  limonada: boolean;
  odberatel_text: string | null;
  druh_obalu: DruhObalu;
  objem_l: number;
  kusu: number;
};

/** Řádky pro databázi; pivo z katalogu appky (i neaktivní) podle jména dostane jeho id. */
export function radkyProDb(radky: RadekArchivu[], katalog: { id: string; name: string | null }[]): RadekProDb[] {
  const podleJmena = new Map<string, string>();
  for (const b of katalog) {
    const k = normalizuj(b.name);
    if (k && !podleJmena.has(k)) podleJmena.set(k, b.id);
  }
  return radky.map((r) => ({
    den: r.den,
    radek: r.radek,
    pivo: r.pivo,
    pivo_text: r.pivoText ? r.pivoText.slice(0, 300) : null,
    beer_id: podleJmena.get(normalizuj(r.pivo)) ?? null,
    limonada: r.limonada,
    odberatel_text: r.odberatelText ? r.odberatelText.slice(0, 300) : null,
    druh_obalu: r.druhObalu,
    objem_l: r.objemL,
    kusu: r.kusu,
  }));
}

/** Rozdělí na dávky po `velikost` (funkce v databázi bere nejvýš 2000). */
export function davky<T>(seznam: T[], velikost = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < seznam.length; i += velikost) out.push(seznam.slice(i, i + velikost));
  return out;
}
