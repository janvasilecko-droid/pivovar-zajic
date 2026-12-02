import { Beer, Package, Place, supabase } from './supabase';
import { normPlaceName, stripSenderName, resolvePlace, odberatelZHistorie, preferujExaktniOdberatele, wantsOwnOrder as textWantsOwnOrder } from '../../supabase/functions/_shared/place-match';
import { odberatelZVety } from '../../supabase/functions/_shared/odberatel-z-vety';
import { nactiHistorii } from '../../supabase/functions/_shared/historie-objednavek';
import { nactiZvykLahve } from '../../supabase/functions/_shared/zvyk-lahve';
import { lahevBezUdaneVelikosti, obalVyslovneVRadku } from '../../supabase/functions/_shared/beer-match';
import { nactiNauceneOpravy, najdiOpravu, lahevZOprav, prikladyProAI } from '../../supabase/functions/_shared/naucene-opravy';
import { textRikaPristiTyden } from '../../supabase/functions/_shared/den-zavozu';
import { jeDocasnaChyba, UPOZORNENI_ZALOZNI_CTENI } from '../../supabase/functions/_shared/opakovani-cteni';
import { parseGeminiItems, detectOrderNotes, parseOrderText, emptyAliasMap, loadPlaceAliasMap, ParserAliasMap, ParsedLine, GeminiItem } from './orderParser';
import { parseExplicitDate } from './orderDates';
import { businessNow } from './businessDate';
import { authenticatedFunctionHeaders } from './functionAuth';
import { zalogujANahlas, nahlasChybu } from './chybyHlaseni';
import { hlaseniZaloznihoCteniFotky } from '../../supabase/functions/_shared/duvod-neprecteni';
import { mistoZCitace } from '../../supabase/functions/_shared/citovana-zprava';

// 📷 Stažení fotky z WhatsApp (media_url ze Supabase Storage) a převod na base64
// pro AI čtení. Velké fotky zmenšíme na max. 1600 px (JPEG), aby se request
// vešel do limitu edge funkce a AI nemusela zpracovávat megapixelová data.
// Selhání jen zalogujeme a vrátíme null — zpráva se zpracuje i bez fotky (z textu).
// Blob.arrayBuffer(), pokud existuje (moderní prohlížeče i Node.js nativní fetch
// Blob) — jinak FileReader (jsdom vlastní Blob v testovacím prostředí arrayBuffer
// nemá, ale jeho vlastní FileReader ho čte v pořádku). Které API je k dispozici,
// se liší i mezi verzemi Node.js, proto obojí, ne jen jedno nebo druhé.
async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Blob nelze přečíst'));
    reader.readAsDataURL(blob);
  });
}

function downscaleImageBlob(blob: Blob, maxDim = 1600): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D není dostupný');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const comma = dataUrl.indexOf(',');
        resolve({ base64: dataUrl.slice(comma + 1), mimeType: 'image/jpeg' });
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Fotku nelze načíst'));
    };
    img.src = url;
  });
}

async function loadWhatsAppImageForAI(
  imageUrl: string
): Promise<{ base64: string; mimeType: string } | null> {
  try {
    const resp = await fetch(imageUrl);
    if (!resp.ok) {
      console.warn(`Fotku z WhatsApp nelze stáhnout pro AI čtení (HTTP ${resp.status})`);
      return null;
    }
    const blob = await resp.blob();
    if (!blob || blob.size === 0) return null;

    // Velké fotky zmenšíme — menší payload = rychlejší čtení i nižší riziko
    // překročení limitu edge funkce.
    if (blob.size > 2_500_000) {
      return await downscaleImageBlob(blob);
    }
    return { base64: await blobToBase64(blob), mimeType: blob.type || 'image/jpeg' };
  } catch (e) {
    console.warn('Chyba při zpracování fotky z WhatsApp pro AI čtení:', e);
    return null;
  }
}

export type ParsedWhatsAppResult = {
  placeId: string | null;
  placeName: string | null;
  deliveryDay: string | null;
  deliveryDate: string | null;
  note: string | null;
  items: ParsedLine[];
  /** Doslovný přepis textu od AI (raw_text) — pro kontrolu čtení. */
  raw_text?: string | null;
  /** ❓ Co si AI nebyla jistá — vidí to obsluha v kontrole objednávky. */
  otazky?: string[];
};

// Rozdělí vložený text (může obsahovat VÍCE WhatsApp zpráv od různých
// odběratelů) na jednotlivé zprávy. Podporuje běžné formáty exportu:
//   A) s časovými razítky:  "[12:00, 1.1.2026] Hospoda: text"
//   B) oddělené prázdným řádkem
//   C) s prefixem odesílatele na samostatném řádku
export function splitWhatsAppMessages(rawText: string): string[] {
  const text = (rawText || '').replace(/\r\n/g, '\n');
  if (!text.trim()) return [];

  // A) WhatsApp export s časovými razítky — podporuje více formátů:
  //    "[HH:MM, DD.MM.YYYY]", "[DD.MM.YYYY, HH:MM]", "DD.MM.YYYY, HH:MM -",
  //    "DD.MM.YYYY HH:MM -", "HH:MM, DD.MM.YYYY -"
  const tsRe = /(?:\[\d{1,2}:\d{2}(?::\d{2})?,\s*\d{1,2}\.\d{1,2}\.\d{2,4}\]|\[\d{1,2}\.\d{1,2}\.\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?\]|\d{1,2}[./]\d{1,2}[./]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?\s*-|\d{1,2}[./]\d{1,2}[./]\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?\s*-|\d{1,2}:\d{2}(?::\d{2})?,\s*\d{1,2}\.\d{1,2}\.\d{2,4}\s*-)/g;
  const tsMatches = text.match(tsRe);
  if (tsMatches && tsMatches.length > 1) {
    const parts: string[] = [];
    let lastIdx = 0;
    let m: RegExpExecArray | null;
    const re = new RegExp(tsRe.source, 'g');
    while ((m = re.exec(text)) !== null) {
      if (m.index > 0) parts.push(text.slice(lastIdx, m.index).trim());
      lastIdx = m.index;
    }
    parts.push(text.slice(lastIdx).trim());
    return parts.filter((p) => p.length > 0);
  }

  // B) Oddělené prázdným řádkem (2+ prázdné řádky = nová zpráva)
  const blankSplit = text.split(/\n\s*\n\s*\n/).map((s) => s.trim()).filter((s) => s.length > 0);
  if (blankSplit.length > 1) return blankSplit;

  // C) Prefix odesílatele na samostatném řádku, za nímž následuje obsah.
  //    Rozpoznáme řádek, který je sám o sobě názvem místa (odběratele).
  //    Toto je heuristika — pokud selže, vrátíme celý text jako jednu zprávu.
  return [text.trim()];
}

// Jedna zpráva z WhatsApp exportu s rozpoznaným odesílatelem a datem.
export type WhatsAppMessage = {
  sender: string | null;   // název odesílatele (odběratele), pokud je rozpoznán
  date: string | null;     // datum z časového razítka ve formátu YYYY-MM-DD
  time: string | null;     // čas z časového razítka HH:MM
  text: string;            // samotný obsah zprávy (bez razítka a odesílatele)
};

// Rozparsuje celý export z WhatsApp (např. celý měsíc konverzace) na jednotlivé
// zprávy s rozpoznaným odesílatelem a datem. Podporuje běžné formáty exportu:
//   A) "[12:00, 1.1.2026] Hospoda U Zajíce: Ahoj, na čtvrtek 2x 12° 50l"
//   B) "1.1.2026, 12:00 - Hospoda U Zajíce: Ahoj, na čtvrtek 2x 12° 50l"
//   C) "1/1/2026, 12:00 - Hospoda U Zajíce: Ahoj, na čtvrtek 2x 12° 50l"
// Pokud text neobsahuje časová razítka, rozdělí zprávy podle prázdných řádků.
export function parseWhatsAppExport(rawText: string): WhatsAppMessage[] {
  const text = (rawText || '').replace(/\r\n/g, '\n');
  if (!text.trim()) return [];

  // Formát A: [HH:MM(:SS), DD.MM.YYYY] Odesílatel: obsah
  // Formát A2: [DD.MM.YYYY, HH:MM] Odesílatel: obsah  (datum před časem)
  // Formát B/C: DD.MM.YYYY, HH:MM - Odesílatel: obsah  (nebo MM/DD/YYYY)
  // Formát D: DD.MM.YYYY HH:MM - Odesílatel: obsah  (bez čárky)
  // Formát E: HH:MM, DD.MM.YYYY - Odesílatel: obsah  (čas před datem bez závorek)
  // Pozor: datum může být "5.7.2026" i "5. 7. 2026" (s mezerami).
  const bracketRe = /^\[(\d{1,2}:\d{2}(?::\d{2})?),\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{2,4})\]\s*(.*)$/;
  // [DD.MM.YYYY, HH:MM] — datum v závorce před časem
  const bracketDateFirstRe = /^\[(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(.*)$/;
  // Datum na začátku řádku: "1.1.2026, 12:00 - " nebo "1/1/2026, 12:00 - "
  const dashRe = /^(\d{1,2})[./]\s*(\d{1,2})[./]\s*(\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*-\s*(.*)$/;
  // "1.1.2026 12:00 - " (bez čárky mezi datem a časem)
  const dashNoCommaRe = /^(\d{1,2})[./]\s*(\d{1,2})[./]\s*(\d{2,4})\s+(\d{1,2}:\d{2}(?::\d{2})?)\s*-\s*(.*)$/;
  // "12:00, 1.1.2026 - " (čas před datem bez závorek)
  const timeFirstRe = /^(\d{1,2}:\d{2}(?::\d{2})?),\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{2,4})\s*-\s*(.*)$/;

  const messages: WhatsAppMessage[] = [];
  let current: WhatsAppMessage | null = null;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    let date: string | null = null;
    let time: string | null = null;
    let rest: string | null = null;

    const m = bracketRe.exec(line);
    if (m) {
      time = m[1];
      const dd = m[2].padStart(2, '0');
      const mm = m[3].padStart(2, '0');
      let yyyy = m[4];
      if (yyyy.length === 2) yyyy = '20' + yyyy;
      date = `${yyyy}-${mm}-${dd}`;
      rest = m[5];
    } else {
      // [DD.MM.YYYY, HH:MM] — datum v závorce před časem
      const mDateFirst = bracketDateFirstRe.exec(line);
      if (mDateFirst) {
        const dd = mDateFirst[1].padStart(2, '0');
        const mm = mDateFirst[2].padStart(2, '0');
        let yyyy = mDateFirst[3];
        if (yyyy.length === 2) yyyy = '20' + yyyy;
        date = `${yyyy}-${mm}-${dd}`;
        time = mDateFirst[4];
        rest = mDateFirst[5];
      } else {
        const m2 = dashRe.exec(line);
        if (m2) {
          time = m2[4];
          // Rozlišíme formát DD.MM vs MM/DD podle oddělovače
          const sep = line.match(/^(\d{1,2})([./])/)?.[2];
          let dd = m2[1];
          let mm = m2[2];
          if (sep === '/') {
            // MM/DD/YYYY (americký formát)
            dd = m2[2];
            mm = m2[1];
          }
          let yyyy = m2[3];
          if (yyyy.length === 2) yyyy = '20' + yyyy;
          date = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
          rest = m2[5];
        } else {
          // "1.1.2026 12:00 - " (bez čárky mezi datem a časem)
          const mNoComma = dashNoCommaRe.exec(line);
          if (mNoComma) {
            time = mNoComma[4];
            const sep = line.match(/^(\d{1,2})([./])/)?.[2];
            let dd = mNoComma[1];
            let mm = mNoComma[2];
            if (sep === '/') {
              dd = mNoComma[2];
              mm = mNoComma[1];
            }
            let yyyy = mNoComma[3];
            if (yyyy.length === 2) yyyy = '20' + yyyy;
            date = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
            rest = mNoComma[5];
          } else {
            // "12:00, 1.1.2026 - " (čas před datem bez závorek)
            const mTimeFirst = timeFirstRe.exec(line);
            if (mTimeFirst) {
              time = mTimeFirst[1];
              const dd = mTimeFirst[2].padStart(2, '0');
              const mm = mTimeFirst[3].padStart(2, '0');
              let yyyy = mTimeFirst[4];
              if (yyyy.length === 2) yyyy = '20' + yyyy;
              date = `${yyyy}-${mm}-${dd}`;
              rest = mTimeFirst[5];
            }
          }
        }
      }
    }

    if (rest !== null) {
      // Nová zpráva s časovým razítkem
      // Odesílatel je text mezi "]" (nebo "-") a ":" (pokud existuje)
      let sender: string | null = null;
      let content = rest;
      const colonIdx = rest.indexOf(':');
      if (colonIdx > 0) {
        const candidate = rest.slice(0, colonIdx).trim();
        // Odesílatel nesmí být jen číslo (telefon) — ale i tak ho necháme, je to lepší než nic
        // Vynecháme běžné pozdravy, které nejsou názvy míst
        const isGreeting = /^(ahoj|dobr[ýy]|zdrav[ií]m|cau|čau|pros[ií]m|d[eě]kuji|diky|díky|nazdar|hello|hi|dobr[ýy]\s+den|dobr[ýy]\s+vecer|dobr[ýy]\s+r[áa]no)\b/i.test(candidate);
        // Pokud je odesílatel telefonní číslo (obsahuje + a číslice), zkus najít
        // název místa v obsahu zprávy (např. "pro Hospodu U Zajíce")
        const isPhone = /^\+?\d[\d\s\-()]*$/.test(candidate);
        if (candidate.length > 0 && candidate.length < 60 && !isGreeting && !isPhone) {
          sender = candidate;
          content = rest.slice(colonIdx + 1).trim();
        } else if (isPhone) {
          // Telefonní číslo jako odesílatel — zkus najít název místa v obsahu
          const placeMatch = content.match(/\b(?:pro|do|na)\s+([A-Za-zÁ-Žá-ž][^,;]+?)(?=[,;]|$)/i);
          if (placeMatch && placeMatch[1].trim().length > 2) {
            sender = placeMatch[1].trim();
          }
        }
      }

      current = { sender, date, time, text: content };
      messages.push(current);
    } else if (current) {
      // Pokračování předchozí zprávy (víceřádková zpráva)
      current.text = current.text ? `${current.text}\n${line}` : line;
    } else {
      // Text bez razítka na začátku — vytvoř zprávu bez odesílatele
      current = { sender: null, date: null, time: null, text: line };
      messages.push(current);
    }
  }

  // Pokud nebyly nalezeny ŽÁDNÉ časové razítka, znamená to, že uživatel vložil
  // text bez exportu (např. zkopírované zprávy). V takovém případě rozdělíme
  // text podle prázdných řádků (2+ prázdné řádky = nová zpráva).
  const hasTimestamps = messages.some((m) => m.date !== null);
  if (!hasTimestamps && messages.length > 0) {
    const parts = splitWhatsAppMessages(text);
    if (parts.length > 1) {
      return parts.map((p) => {
        // Zkus rozpoznat odesílatele na prvním řádku: "Hospoda U Zajíce: obsah"
        let sender: string | null = null;
        let content = p;
        const firstLine = p.split('\n')[0];
        const colonIdx = firstLine.indexOf(':');
        if (colonIdx > 0) {
          const candidate = firstLine.slice(0, colonIdx).trim();
          if (candidate.length > 0 && candidate.length < 60 && !/\d/.test(candidate)) {
            sender = candidate;
            content = p.slice(firstLine.indexOf(':') + 1).trim();
          }
        }
        return { sender, date: null, time: null, text: content };
      });
    }
  }

  return messages;
}

// \b v JS regexu bere za "slovní" znak jen [A-Za-z0-9_] — u slov končících
// českým znakem s diakritikou (úterý, pondělí) tak koncová \b vůbec nesedne
// (přechod diakritika→mezera/konec řetězce se nebere jako hranice slova) a
// pattern nikdy nenajde shodu. Proto vlastní unicode-aware hranice přes
// \p{L}/\p{N} (flag "u"), co diakritiku počítá jako písmeno správně.
const WB_BEFORE = '(?<![\\p{L}\\p{N}])';
const WB_AFTER = '(?![\\p{L}\\p{N}])';
function dayRegex(...alts: string[]): RegExp {
  return new RegExp(alts.map((a) => `${WB_BEFORE}${a}${WB_AFTER}`).join('|'), 'iu');
}

// „po" a „ne" jsou zkratky dnů, ale taky úplně běžná česká slova: „po Normě",
// „po 30 litrech", „ne, tenhle týden ne". Zkratka se proto bere jen tam, kde
// nemůže být ničím jiným — po předložce („v po") nebo jako popisek řádku
// („Po: 5x30"). Bez toho se z „na příští týden úterý PO Normě" stalo
// pondělí a objednávka spadla o den (a o týden) vedle.
const ZKRATKA_PO = '(?:(?:v|na)\\s+po|(?:^|\\n)\\s*po\\s*(?=[:\\-–]))';

const DAY_MAP: { regex: RegExp; code: string }[] = [
  { regex: dayRegex('(?:v\\s+|na\\s+)?pond[eě]l[ií]', ZKRATKA_PO), code: 'po' },
  { regex: dayRegex('(?:v\\s+|na\\s+)?[uú]ter[yý]', '[uú]t'), code: 'ut' },
  { regex: dayRegex('(?:ve\\s+|na\\s+)?st[rř]ed[uuy]', 'st'), code: 'st' },
  { regex: dayRegex('(?:ve\\s+|na\\s+)?[cč]tvrtek', '[cč]t'), code: 'ct' },
  { regex: dayRegex('(?:v\\s+|na\\s+)?p[aá]tek', 'p[aá]tky', 'pa'), code: 'pa' },
  { regex: dayRegex('(?:v\\s+|na\\s+)?sobot[uu]', 'sobota', 'so'), code: 'so' },
  { regex: dayRegex('(?:v\\s+|na\\s+)?ned[eě]li', 'ned[eě]le', 'ne'), code: 'ne' },
];

// „Na příští týden úterý" / „na příští středu" — zákazník myslí den
// NÁSLEDUJÍCÍHO týdne, ne nejbližší takový den. Bez tohohle rozlišení se
// objednávka napsaná v pondělí zavezla hned druhý den, tedy o týden dřív.
// Pravidlo je společné se serverem a kontrolním oknem: textRikaPristiTyden
// v supabase/functions/_shared/den-zavozu.ts.

/**
 * ISO datum z LOKÁLNÍCH getterů (getFullYear/getMonth/getDate), ne z
 * toISOString() (ta čte UTC) — `d` sem chodí buď z businessNow(), nebo
 * z něj odvozené přes setDate(), takže je to vždy "pražský" kalendářní den.
 */
function isoZMistnihoData(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Pondělí týdne, ve kterém den leží — pro porovnání „je to ještě tenhle týden?". */
function tydenOd(d: Date): string {
  const kopie = new Date(d);
  const posun = (kopie.getDay() + 6) % 7; // 0 = pondělí
  kopie.setDate(kopie.getDate() - posun);
  return `${kopie.getFullYear()}-${kopie.getMonth() + 1}-${kopie.getDate()}`;
}

export function detectDeliveryDay(text: string): { day: string | null; dateStr: string | null; cleanText: string } {
  let dayCode: string | null = null;
  let dateStr: string | null = null;
  let cleanText = text;

  // 0) Konkrétní datum (např. "25.8.") má přednost — objednávka se přesune
  //    do týdne daného data a datum se napíše do poznámky.
  const explicit = parseExplicitDate(text);
  if (explicit) {
    dateStr = explicit.dateStr;
    const dow = new Date(explicit.dateStr + 'T00:00:00Z').getUTCDay();
    dayCode = ['ne', 'po', 'ut', 'st', 'ct', 'pa', 'so'][dow];
    cleanText = cleanText.replace(new RegExp(explicit.matched.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ').replace(/\s+/g, ' ').trim();
    return { day: dayCode, dateStr, cleanText };
  }

  // Check for "zítra" or "dnes"
  // now je "dnešek podle Prahy" s LOKÁLNÍMI gettery (viz businessNow) —
  // dál se s ním pracuje jen přes ně (getDay/getDate/...), nikdy přes
  // toISOString(), aby datum a den v týdnu vyšly ze stejné časové zóny.
  const now = businessNow();
  // „Pozítří" (6. 11. 2026) — dřív se nečetlo vůbec; „zítra" v něm není („zítří").
  const POZITRI = /(?<!\p{L})poz[ií]t[rř][ií](?!\p{L})/giu;
  if (new RegExp(POZITRI.source, 'iu').test(text)) {
    const pozitri = new Date(now);
    pozitri.setDate(now.getDate() + 2);
    dayCode = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne'][(pozitri.getDay() + 6) % 7];
    dateStr = isoZMistnihoData(pozitri);
    cleanText = cleanText.replace(POZITRI, '');
  } else if (/\bz[ií]tra\b/i.test(text)) {
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const dayIdx = (tomorrow.getDay() + 6) % 7; // 0=po, 6=ne
    const dayCodes = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne'];
    dayCode = dayCodes[dayIdx];
    dateStr = isoZMistnihoData(tomorrow);
    cleanText = cleanText.replace(/\bz[ií]tra\b/gi, '');
  } else if (/\bdnes\b/i.test(text)) {
    const dayIdx = (now.getDay() + 6) % 7;
    const dayCodes = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne'];
    dayCode = dayCodes[dayIdx];
    dateStr = isoZMistnihoData(now);
    cleanText = cleanText.replace(/\bdnes\b/gi, '');
  } else {
    for (const d of DAY_MAP) {
      if (d.regex.test(text)) {
        dayCode = d.code;
        cleanText = cleanText.replace(d.regex, '');
        break;
      }
    }
    // Název dne bez konkrétního data ("na úterý") → nejbližší nadcházející
    // výskyt toho dne (dnešek se počítá, pokud sedí). Napsáno v pondělí "na
    // úterý" = zítra (tento týden); napsáno ve středu "na úterý" = úterý už
    // bylo, takže úterý PŘÍŠTÍHO týdne.
    if (dayCode) {
      const dayCodes = ['ne', 'po', 'ut', 'st', 'ct', 'pa', 'so'];
      const targetIdx = dayCodes.indexOf(dayCode);
      const fromIdx = now.getDay();
      const diff = (targetIdx - fromIdx + 7) % 7;
      const target = new Date(now);
      // „na PŘÍŠTÍ TÝDEN úterý" = úterý toho týdne, co přijde po tomhle —
      // ne nejbližší úterý. Napsáno v pondělí by se jinak objednávka
      // zavezla hned zítra, tedy o týden dřív, než zákazník chtěl. Posun
      // se počítá od nejbližšího výskytu dne: když ten padne ještě do
      // tohoto týdne, přidá se sedm dní; když už je v příštím (např.
      // „v pátek na příští týden úterý"), je správně a nepřidává se nic.
      const target0 = new Date(now);
      target0.setDate(now.getDate() + diff);
      const pristiTyden = textRikaPristiTyden(text);
      const jeVTomtoTydnu = tydenOd(now) === tydenOd(target0);
      target.setDate(now.getDate() + diff + (pristiTyden && jeVTomtoTydnu ? 7 : 0));
      dateStr = isoZMistnihoData(target);
    }
  }

  return { day: dayCode, dateStr, cleanText: cleanText.trim() };
}

// 🧠 AI PARSE — STEJNÉ ČTENÍ JAKO Z FOTKY:
// Volá edge funkci parse-order-text (s vyladěným promptem pro WhatsApp), pak
// položky namapuje přes parseGeminiItems (shoda s katalogem aplikace). Tuto
// cestu používá automatické zpracování (whatsapp-auto-parse) i manuální výběr
// v WhatsAppAutoProcessorModal, aby se špatné přiřazení piv/obalů opravilo
// identicky jako u čtení z fotky.
export async function parseWhatsAppOrderMessageWithAI(
  rawMessage: string,
  beers: Beer[],
  packages: Package[],
  places: Place[],
  sender?: string | null,
  messageTimestamp?: string | null,
  aliasMapOverride?: ParserAliasMap,
  placeAliasMapOverride?: Map<string, string>,
  messageId?: string,
  imageUrl?: string | null,
): Promise<ParsedWhatsAppResult> {
  // 1. Aliasy odběratelů jako nápověda pro AI. Naučené zkratky piv a obalů
  //    (parser_aliases) se AI NEPOSÍLAJÍ — ukládaly se potichu z každé ruční
  //    změny a čtení kazily (viz whatsapp-auto-parse/index.ts). Nepoužívá je
  //    ani párování položek níž: bez výslovně předané mapy je prázdná, stejně
  //    jako na serveru — jinak by „Přečíst znovu" četlo jinak než první čtení.
  const aliasMap = aliasMapOverride ?? emptyAliasMap();
  const placeAliasMap = placeAliasMapOverride ?? await loadPlaceAliasMap(places);

  const placeAliasList = [...placeAliasMap.entries()]
    .map(([wrong_name, place_id]) => {
      const place = places.find((pl) => pl.id === place_id);
      return place ? { wrong_name, correct_name: place.name } : null;
    })
    .filter((x): x is { wrong_name: string; correct_name: string } => x !== null)
    .slice(0, 50);

  // Neplatné/částečné časové razítko (např. "2026-08-04T8:41:00" z WhatsApp exportu
  // s jednocifernou hodinou) nesmí shodit celé zpracování — pošleme null.
  const date = messageTimestamp
    ? (() => {
        const d = new Date(messageTimestamp);
        return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
      })()
    : null;

  // Načtení kontextu z předchozích zpráv ve stejném chatu/skupině (chat_id).
  //
  // ⚠️ Okno MUSÍ sedět s automatickým zpracováním (whatsapp-auto-parse, které
  // bere až 200 zpráv / 7 dní zpátky) — dřív tu bylo natvrdo jen `limit(3)`.
  // Cesta "Přečíst znovu (AI)" v Kontrole objednávky (WhatsAppOrderReviewModal)
  // jde přes TUHLE funkci, takže zpráva, kterou automat správně spároval s
  // odběratelem z citace o pár zpráv dřív, po ručním "Přečíst znovu" o
  // odběratele přišla — AI citovanou zprávu v tak úzkém okně prostě neviděla
  // (z provozu 17. 9. 2026: odpověď „Radek" na citovanou objednávku se
  // znovunačtením rozparsovala bez odběratele).
  const CONTEXT_MAX_DAYS = 7;
  const CONTEXT_MAX_MESSAGES = 200;
  // Zároveň zjistíme SKUTEČNÉHO pisatele TÉTO zprávy (participant_name) —
  // u skupinového chatu je `sender` předaný voláním obvykle sender_name
  // (jméno mostu/skupiny, např. "Objednávky pivovar"), ne osoby, která
  // zprávu napsala. Bez tohohle appka u "pro mě" hledala odběratele podle
  // jména skupiny (z provozu 16. 9. 2026, viz whatsapp-auto-parse/index.ts).
  let chatContext: any[] = [];
  let quotedText: string | null = null;
  let effectiveSender = sender ?? null;
  // Citovaná zpráva, i když sama nezaložila objednávku — pořád může nést
  // svého rozpoznaného odběratele (viz fallback po resolvePlace níž, stejná
  // logika jako v supabase/functions/whatsapp-auto-parse/index.ts).
  let quotedPlaceId: string | null = null;
  let quotedPlaceName: string | null = null;
  if (messageId) {
    try {
      const { data: currentMsg } = await supabase
        .from('whatsapp_incoming')
        .select('chat_id, created_at, quoted_text, sender_name, participant_name')
        .eq('id', messageId)
        .maybeSingle();
      quotedText = currentMsg?.quoted_text || null;
      effectiveSender = currentMsg?.participant_name || currentMsg?.sender_name || effectiveSender;

      if (currentMsg?.chat_id) {
        const since = new Date(
          new Date(currentMsg.created_at).getTime() - CONTEXT_MAX_DAYS * 24 * 60 * 60 * 1000
        ).toISOString();
        const { data: contextData } = await supabase
          .from('whatsapp_incoming')
          .select('id, sender_name, participant_name, message_timestamp, message_text, from_me, created_at, status, imported_order_id, parsed_place_id, parsed_place_name')
          .eq('chat_id', currentMsg.chat_id)
          .lt('created_at', currentMsg.created_at)
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(CONTEXT_MAX_MESSAGES);

        if (contextData && contextData.length > 0) {
          chatContext = [...contextData].reverse().map((m: any) => ({
            sender: m.participant_name || m.sender_name,
            date: m.message_timestamp ? new Date(m.message_timestamp).toISOString().split('T')[0] : null,
            text: m.message_text,
            fromMe: !!m.from_me,
          }));

          // Odběratel z citované zprávy — stejné pravidlo jako na serveru
          // (_shared/citovana-zprava.ts): nejnovější shoda citace, ne nejstarší
          // zpráva s objednávkou.
          const nalez = mistoZCitace(
            { id: messageId, created_at: currentMsg.created_at, quoted_text: quotedText },
            contextData as any[],
          );
          if (nalez) {
            quotedPlaceId = nalez.placeId;
            quotedPlaceName = nalez.placeName;
          }
        }
      }
    } catch (e) {
      zalogujANahlas('Chyba při načítání chat kontextu', e);
    }
  }

  // 🧠 HISTORIE — co už víme z dřívějších objednávek tohohle odesílatele.
  // Stejná funkce jako na serveru (whatsapp-auto-parse), žádná vlastní kopie:
  // „Přečíst znovu" musí dát totéž, co dalo první automatické zpracování.
  // Bez tohohle měla AI při ručním přečtení méně informací než při prvním —
  // a táž zpráva se pak přečetla jinak podle toho, kudy šla.
  const { text: historieText, odberatele: historieOdberatelu } = await nactiHistorii(supabase, {
    odesilatel: effectiveSender,
    kdy: messageTimestamp || new Date().toISOString(),
  });

  // 📷 Fotka v příloze → stáhneme ji a pošleme AI, aby objednávku přečetla i z fotky.
  let imageBase64: string | null = null;
  let imageMimeType: string | null = null;
  if (imageUrl) {
    const loaded = await loadWhatsAppImageForAI(imageUrl);
    if (loaded) {
      imageBase64 = loaded.base64;
      imageMimeType = loaded.mimeType;
    }
  }

  const fnUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-order-text`;

  // 🧠 Opravy, které uživatel výslovně potvrdil („Naučit") — stejně jako server
  // (whatsapp-auto-parse): AI je dostane jako příklady a stejně napsaný řádek
  // se u téhož odběratele přečte najisto (níž, až je odběratel znám).
  const nauceneOpravy = await nactiNauceneOpravy(supabase);
  const hlavicky = await authenticatedFunctionHeaders();
  const zavolejCteni = (navic: Record<string, unknown> = {}) => fetch(fnUrl, {
    method: 'POST',
    headers: hlavicky,
    body: JSON.stringify({
      rawText: rawMessage,
      beers: beers.map((b) => ({ id: b.id, name: b.name, degree: b.degree ?? '' })),
      packages: packages.map((p) => ({ id: p.id, label: p.label })),
      places: places.map((pl) => pl.name),
      opravy: prikladyProAI(nauceneOpravy, beers, packages),
      placeAliases: placeAliasList,
      historie: historieText,
      messages: [
        ...chatContext,
        { sender: effectiveSender, date, text: rawMessage, ...(quotedText ? { quotedText } : {}) }
      ],
      ...(imageBase64 ? { imageBase64, imageMimeType } : {}),
      ...navic,
    }),
  });

  let resp = await zavolejCteni();
  // 📷 Fotku teď Gemini nepřečetl (přetížený, server čtení ukončil)? Obsluha
  // u toho čeká — zkusí se to hned ještě jednou a tentokrát vším, co je
  // (slabší čtení startují zároveň s Gemini, viz parse-order-text). Jedno
  // čtení se vejde do minuty; dřív trvalo až 140 s a končilo chybou 546.
  if (imageBase64 && !resp.ok && jeDocasnaChyba(resp.status)) {
    resp = await zavolejCteni({ cteniFotky: 'vse', kolo: 1 });
  }

  const respText = await resp.text();
  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`;
    try { msg += ': ' + (JSON.parse(respText)?.error ?? respText); } catch { msg += ': ' + respText; }
    throw new Error(msg);
  }
  let data: any;
  try { data = JSON.parse(respText); } catch { throw new Error('Neplatná odpověď: ' + respText.slice(0, 200)); }
  if (data?.error) throw new Error(data.error);

  // 2. AI položky → ParsedLine (stejný post-processing jako u fotek).
  const geminiItems: GeminiItem[] = data?.items ?? [];
  const items = parseGeminiItems(geminiItems, beers, packages, aliasMap, undefined, places);


  // 3. Odběratel — top-level place_name z AI má přednost (stejné ladění jako
  //    u čtení z fotek), pak place_name položek, pak celý text zprávy.
  //    ODESÍLATEL se jako odběratel normálně nepoužívá — je to jen posel;
  //    odběratel je vždy napsaný UVNITŘ textu zprávy. VÝJIMKA: "pro mě"/
  //    "mi"/"mně"/"pro mne" — pak je odběratelem PRÁVĚ odesílatel (viz
  //    `resolvePlace`/`matchOwnOrderPlace` v _shared/place-match.ts).
  //
  // Stejná funkce jako u serverového whatsapp-auto-parse (žádná vlastní
  // duplicitní logika) — appka se tak u "Přečíst znovu" chová stejně jako
  // u prvního (automatického) zpracování zprávy.
  const rawTextFromAi: string = data?.raw_text ?? rawMessage;
  const rawPlaceName: string | null = data?.place_name ?? null;
  const wantsOwnOrder = textWantsOwnOrder(rawMessage);
  const senderNorm = normPlaceName(effectiveSender);
  const isSameAsSender = (name?: string | null) => !!name && !!senderNorm && normPlaceName(name) === senderNorm;
  const jePlatnyKandidat = (c: string | null | undefined): c is string => {
    if (!c || !c.trim()) return false;
    if (wantsOwnOrder) return true;
    return !isSameAsSender(c);
  };
  const cleanTextForPlace = stripSenderName(rawTextFromAi || rawMessage, effectiveSender);

  let firstItemPlaceName: string | null = null;
  for (const item of geminiItems) {
    if (item.place_name && jePlatnyKandidat(item.place_name) && !firstItemPlaceName) {
      firstItemPlaceName = item.place_name;
    }
  }
  const topLevelPlaceName = jePlatnyKandidat(rawPlaceName) ? rawPlaceName : null;

  const matchCandidates = [firstItemPlaceName, topLevelPlaceName, cleanTextForPlace].filter(jePlatnyKandidat);
  const freeformCandidates = [firstItemPlaceName, topLevelPlaceName].filter(jePlatnyKandidat);
  const ownOrderCandidate = wantsOwnOrder ? effectiveSender : null;
  // ↩️ UKOTVENÍ jména smí vycházet i z CITOVANÉ zprávy — u odpovědi je
  // odběratel napsaný v té zprávě, na kterou se odpovídá, ne v odpovědi samé.
  // Totéž dělá server (whatsapp-auto-parse), ať se obě cesty chovají stejně.
  const ukotveniText = stripSenderName(
    [rawTextFromAi || rawMessage, quotedText].filter(Boolean).join('\n'),
    effectiveSender,
  );
  // 🗣️ Záloha, když AI jméno nevrátila: „Na pristi tyden na Patejdovku:" / „pro
  // Pohodu" přímo ve VLASTNÍM textu zprávy (ne v citaci) — stejně jako na serveru.
  const resolved = resolvePlace(matchCandidates, freeformCandidates, ukotveniText, places, placeAliasList, ownOrderCandidate, odberatelZVety(rawMessage));

  let placeId = resolved.id;
  let placeName = resolved.name;
  // ↩️ Zpráva sama žádného odběratele nejmenuje, ale je to ODPOVĚĎ na zprávu,
  // která ho měla (quotedPlaceId/quotedPlaceName výš) — zdědit ho. Stejná
  // logika jako v supabase/functions/whatsapp-auto-parse/index.ts; vlastní
  // odběratel v téhle zprávě má vždy přednost, zdědění platí jen jako záloha.
  if (!placeId && !placeName && !wantsOwnOrder && (quotedPlaceId || quotedPlaceName)) {
    placeId = quotedPlaceId;
    placeName = quotedPlaceName;
  }

  // 🧠 Ani text, ani citace odběratele neurčily — poslední nápověda je HISTORIE.
  // `odberatelZHistorie` ověří, že jméno v historii odesílatele OPRAVDU je; co je
  // mimo ní, se zahodí. Stejně jako na serveru (whatsapp-auto-parse).
  if (!placeId && !placeName && !wantsOwnOrder && historieOdberatelu.length > 0) {
    const zHistorie = odberatelZHistorie(
      [firstItemPlaceName, topLevelPlaceName],
      historieOdberatelu,
      places,
      placeAliasList,
    );
    if (zHistorie.id || zHistorie.name) {
      placeId = zHistorie.id;
      placeName = zHistorie.name;
    }
  }

  // „Petr moravcik prodejna" není jiný odběratel než „petr" — když odesílatel
  // má v katalogu odběratele přesně pod svým jménem, platí on (viz
  // preferujExaktniOdberatele v _shared/place-match.ts). Totéž dělá server.
  {
    const upraveny = preferujExaktniOdberatele({ id: placeId, name: placeName }, effectiveSender, places, ukotveniText);
    placeId = upraveny.id;
    placeName = upraveny.name;
  }

  // 4. Den/datum dodání (zítra, dnes, název dne, ...).
  const { day, dateStr } = detectDeliveryDay(rawMessage);

  // 5. Poznámka (pipa, sklo, etikety…) — stejně jako u fotek / importu exportu.
  //    Když je v textu konkrétní datum (např. "25.8."), zapíšeme ho i do poznámky.
  const noteFromText = detectOrderNotes(rawTextFromAi || rawMessage) || null;
  let note = noteFromText;
  const detectedDate = parseExplicitDate(rawMessage);
  if (detectedDate) {
    const dnote = `Datum: ${detectedDate.display}`;
    note = note && note.includes(dnote) ? note : (note ? `${note}, ${dnote}` : dnote);
  }

  // ❓ Otázky od AI — když si nebyla jistá, řekne to místo hádání.
  // Filtruje se tvrdě: jen neprázdné věty, nejvýš tři (dlouhý seznam by
  // obsluha přeskočila stejně jako žádný).
  const otazky: string[] = Array.isArray(data?.otazky)
    ? data.otazky.filter((o: unknown): o is string => typeof o === 'string' && o.trim().length > 0)
        .map((o: string) => o.trim())
        .slice(0, 3)
    : [];
  // Fotku nepřečetl Gemini, ale slabší čtení — obsluha to má vědět první.
  if (imageBase64 && data?._zalozni === true) {
    otazky.unshift(UPOZORNENI_ZALOZNI_CTENI);
    // Stopa do hlášení chyb, proč nečetl Gemini — stejně jako u prvního čtení
    // na serveru (whatsapp-auto-parse). Bez obsahu fotky i objednávky.
    nahlasChybu('odchycena', new Error(hlaseniZaloznihoCteniFotky(data, 'WhatsApp, Přečíst znovu')));
  }

  // 🕸️ ZÁCHRANNÁ SÍŤ: co AI přehlédla, dopočítá lokální parser.
  //
  // Z provozu 22. 9. 2026: objednávka od Malešic obsahovala
  // „24x1,5l 12sv bez etikety" a v aplikaci ta položka vůbec nebyla —
  // AI ji prostě vynechala a nic to nehlásilo. Lokální `parseOrderText`
  // přitom tentýž řádek čte správně (ověřeno testem níž), takže se
  // nabízí použít ho jako kontrolu.
  //
  // Přidává se JEN to, co v AI výsledku chybí (stejné pivo+obal+počet) —
  // ne že by se seznamy slučovaly. Radši položka navíc, kterou obsluha
  // v kontrole smaže, než tiše chybějící sudy: objednávka se stejně
  // schvaluje ručně, takže se přidané řádky nikam nedostanou bez
  // lidského oka. Chyba lokálního parseru nesmí shodit čtení zprávy,
  // proto je celé v try/catch.
  try {
    const zTextu = parseOrderText(rawTextFromAi || rawMessage, beers, packages, aliasMap);
    const klic = (l: { beer_id: string | null; package_id: string | null; quantity: number | null }) =>
      `${l.beer_id ?? '?'}__${l.package_id ?? '?'}__${l.quantity ?? 0}`;
    // Podle POČTU výskytů: stejný řádek ve dvou částech fotky (např. 10× 1l
    // Jantar u Jonáše i ve skladu) jsou dvě položky, ne jedna.
    const uzMame = new Map<string, number>();
    for (const it of items) uzMame.set(klic(it), (uzMame.get(klic(it)) ?? 0) + 1);
    // Fragment řádku bez piva („KEG + 10x0,5l lahev.") zdědí od lokálního
    // parseru špatné pivo — z provozu 12. 10. 2026: u „Jantar 12 = 1x30l KEG +
    // 10x0,5l lahev." přibyla k správným řádkům AI ještě „12° Světlá 10× 0,5l".
    // Pokud AI už přečetla řádek, ve kterém ten fragment stojí, se stejným
    // obalem a počtem, je fragment ten samý údaj — jen s jiným pivem.
    const sNorm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const pokrytyRadkem = (l: { raw?: string; originalLine?: string; package_id: string | null; quantity: number | null }) => {
      const kus = sNorm(l.originalLine ?? l.raw ?? '');
      if (kus.length < 6) return false;
      return items.some((it) => it.package_id === l.package_id && it.quantity === l.quantity
        && sNorm((it as { raw?: string }).raw ?? '').includes(kus));
    };
    // Řádek, u kterého lokální parser množství jen ODHADL (v řádku není „Nx"
    // ani „N ks" a vzal první číslo): když AI tentýž řádek už přečetla — její
    // položka ho cituje a má stejný obal — o množství rozhoduje AI, ne odhad.
    //
    // Z provozu 1. 12. 2026 (Maneo, fotku četla záloha): přepis měl názvy
    // („ajíc 12 světlý ležák 20L keg") a množství ve dvou oddělených
    // sloupcích. AI je spárovala správně (2×), lokální parser vzal z řádku
    // bez množství stupeň (12×) a ke 13 správným řádkům přibylo 11 zdvojených
    // s množstvím 10, 11 a 12.
    //
    // Každá položka od AI pokryje nejvýš JEDEN takový řádek: stojí-li řádek
    // na fotce dvakrát a AI má jen jednu položku, druhý se doplní dál.
    const pocetOdAi = items.length;
    const uzPokryla = new Set<number>();
    const pokrytyOdhad = (l: { raw?: string; originalLine?: string; package_id: string | null }) => {
      const kus = sNorm(l.originalLine ?? l.raw ?? '');
      if (kus.length < 6) return false;
      for (let i = 0; i < pocetOdAi; i++) {
        if (uzPokryla.has(i) || items[i].package_id !== l.package_id) continue;
        if (!sNorm((items[i] as { raw?: string }).raw ?? '').includes(kus)) continue;
        uzPokryla.add(i);
        return true;
      }
      return false;
    };
    for (const l of zTextu) {
      // Jen jednoznačné řádky: bez piva nebo bez obalu by to byl šum.
      if (!l.beer_id || !l.package_id || !l.quantity) continue;
      const mam = uzMame.get(klic(l)) ?? 0;
      if (mam > 0) { uzMame.set(klic(l), mam - 1); continue; }
      if (pokrytyRadkem(l)) continue;
      if (l.mnozstviOdhad && pokrytyOdhad(l)) continue;
      items.push({ ...l, confidence: 'low' });
    }
  } catch (e) {
    console.warn('[whatsappParser] záchranné čtení textu selhalo:', e);
  }

  // 🍾 Lahve/bedny bez udané velikosti („5 beden světlého"): rozhodne, co
  // odběratel bere, jinak 0,5 l — stejně jako server (whatsapp-auto-parse,
  // lahevBezUdaneVelikosti v _shared/beer-match.ts). AI ani místní parser
  // velikost lahve neurčují.
  const mistoOprav = { placeId, placeName };
  // 🧠 Naučená oprava pro tenhle řádek u tohohle odběratele: pivo a obal, které
  // uživatel tehdy opravil. Obal napsaný v řádku výslovně má přednost i před ní.
  for (const l of items) {
    const oprava = najdiOpravu(nauceneOpravy, mistoOprav, l.raw);
    if (!oprava) continue;
    const pivo = oprava.beer_id ? beers.find((b) => b.id === oprava.beer_id) : null;
    if (pivo) { l.beer_id = pivo.id; l.beer_name = pivo.name; }
    const obal = oprava.package_id && !obalVyslovneVRadku({ raw_line: l.raw, quantity: l.quantity }, packages)
      ? packages.find((p) => p.id === oprava.package_id) : null;
    if (obal) { l.package_id = obal.id; l.package_label = obal.label; }
  }

  const jeSklo = (id: string | null) => [0.33, 0.5].includes(Number(packages.find((p) => p.id === id)?.volume_l));
  if (items.some((l) => jeSklo(l.package_id))) {
    // Velikost lahve, kterou uživatel odběrateli výslovně naučil, má přednost před zvykem z historie.
    const zvyk = lahevZOprav(nauceneOpravy, mistoOprav, packages) ?? await nactiZvykLahve(supabase, {
      placeId, placeName, kdy: messageTimestamp || new Date().toISOString(), packages,
    });
    for (const l of items) {
      if (!jeSklo(l.package_id)) continue;
      const velikost = lahevBezUdaneVelikosti(l.raw, zvyk);
      const lahev = velikost ? packages.find((p) => Number(p.volume_l) === velikost) : null;
      if (!lahev) continue;
      l.package_id = lahev.id;
      l.package_label = lahev.label;
    }
  }

  return { placeId, placeName, deliveryDay: day, deliveryDate: dateStr, note, items, raw_text: rawTextFromAi, otazky };
}
