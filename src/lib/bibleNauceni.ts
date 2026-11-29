// 🎓 Naučit AI sládka (R40) — čisté funkce k jednoduchému zápisu toho, co si má pamatovat.
// ---------------------------------------------------------------------------
// Majitel 29. 11. 2026: „chci, abys pracoval na tom vlastním chatbotovi, kterého si můžu
// natrénovat pivovarskými věcmi“. Učí se tak, že člověk z pivovaru napíše (nebo nadiktuje),
// jak to u nich chodí, a AI sládek to přiloží ke každé otázce (server: _shared/nauceno.ts).
// Záznamy leží mezi Zkušenostmi sládků (bible_zkusenosti) — tohle je jen jednodušší vstup:
// jedno pole s textem, tři volby „jak moc to platí“ a název, který se složí sám.
//
// Ukládá vždy člověk svými slovy (R27, R28, R34: chatbot v appce jen čte). Úroveň 1–3 smí
// nastavit jen správce — hlídá to i databáze, appka ji jen předem nenabídne.
import { smiSpravovat, type BibleRole } from './bibleOpravneni';
import type { DruhZkusenosti, ZkusenostVstup } from './bibleZkusenostiApi';

export const NAUCENI_MAX_TEXT = 8000;
export const NAUCENI_MAX_NAZEV = 200;
/** Název složený z textu: nejvýš tolik znaků. */
const NAZEV_Z_TEXTU = 80;
/** Kratší „věta“ než tohle není název (např. „Ano.“) — vezme se i ta další. */
const NAZEV_MIN = 12;

export type Jistota = 'pravidlo' | 'zkusenost' | 'neovereno';

export type VolbaJistoty = {
  id: Jistota; nazev: string; popis: string; typ: DruhZkusenosti; uroven: number;
  /** Úroveň 3 (ověřené) smí nastavit jen správce. */
  jenSpravce: boolean;
};

/** Jak moc naučená věc platí → druh a úroveň důvěryhodnosti zkušenosti. */
export const JISTOTY: readonly VolbaJistoty[] = [
  { id: 'pravidlo', nazev: 'Takhle to děláme u nás', popis: 'ověřený postup nebo pravidlo pivovaru', typ: 'postup', uroven: 3, jenSpravce: true },
  { id: 'zkusenost', nazev: 'Moje zkušenost', popis: 'stalo se a tohle pomohlo', typ: 'provozni_zkusenost', uroven: 4, jenSpravce: false },
  { id: 'neovereno', nazev: 'Slyšel jsem, nejsem si jistý', popis: 'rada odjinud, neověřené', typ: 'provozni_zkusenost', uroven: 5, jenSpravce: false },
];

/** Volby, které smí daná role použít (přispěvatel nemá „Takhle to děláme u nás“). */
export function jistotyProRoli(role: BibleRole | null): VolbaJistoty[] {
  return JISTOTY.filter((j) => !j.jenSpravce || smiSpravovat(role));
}

/** Výchozí volba: správce učí pravidla pivovaru, přispěvatel svou zkušenost. */
export function vychoziJistota(role: BibleRole | null): Jistota {
  return smiSpravovat(role) ? 'pravidlo' : 'zkusenost';
}

const jedenRadek = (t: string): string => t.replace(/\s+/g, ' ').trim();

/** Zkrácení na celá slova s „…“ (nikdy uprostřed slova, když to jde). */
function zkrat(t: string, max: number): string {
  if (t.length <= max) return t;
  const kus = t.slice(0, max - 1);
  // Řez přesně na konci slova (za ním je mezera) nic neusekl; jinak se vrátí k poslední mezeře.
  const mezera = t[max - 1] === ' ' ? kus.length : kus.lastIndexOf(' ');
  return `${(mezera >= max / 2 ? kus.slice(0, mezera) : kus).replace(/[\s,;:–-]+$/, '')}…`;
}

/**
 * Název záznamu z jeho textu: první věta (nebo první řádek), bez tečky na konci, nejvýš 80 znaků.
 * Je vidět v seznamu naučeného a AI sládek podle něj pozná, čeho se záznam týká — proto celá
 * první myšlenka, ne useknutý začátek.
 */
export function nazevZTextu(text: string): string {
  const prvniRadek = jedenRadek((text.split(/\r?\n/).find((r) => r.trim()) ?? ''));
  if (!prvniRadek) return '';
  // Konec věty: vykřičník, otazník nebo tečka před mezerou — ne tečka za číslicí („12. 11.“, „tank 7. dvakrát“).
  // Bere se první konec, po kterém má věta aspoň NAZEV_MIN znaků („Ano. U nás to děláme jinak. …“ → celé dvě věty).
  const konecVety = /(?:[^\d\s]\.|[!?])(?=\s)/g;
  let veta = prvniRadek;
  for (let m = konecVety.exec(prvniRadek); m; m = konecVety.exec(prvniRadek)) {
    const delka = m.index + m[0].length;
    if (delka >= NAZEV_MIN) { veta = prvniRadek.slice(0, delka); break; }
  }
  return zkrat(veta.replace(/[.\s]+$/, ''), NAZEV_Z_TEXTU);
}

export type NauceniVstup = { text: string; nazev: string; jistota: Jistota; zdroj?: string };

/** Smí se tohle uložit? (Text je povinný; název se dá složit z textu.) */
export function jdeNaucit(v: Pick<NauceniVstup, 'text' | 'nazev'>): boolean {
  return v.text.trim().length > 0 && (v.nazev.trim() || nazevZTextu(v.text)).length > 0;
}

/**
 * Vstup formuláře „Naučit“ → zkušenost k uložení. Volbu, kterou role nesmí (úroveň 3 u přispěvatele),
 * změní na „Moje zkušenost“ — databáze by ji jinak odmítla.
 */
export function vstupNauceni(v: NauceniVstup, role: BibleRole | null): ZkusenostVstup {
  const povolene = jistotyProRoli(role);
  const volba = povolene.find((j) => j.id === v.jistota) ?? povolene.find((j) => j.id === 'zkusenost') ?? JISTOTY[1];
  const text = v.text.trim().slice(0, NAUCENI_MAX_TEXT);
  const nazev = (jedenRadek(v.nazev) || nazevZTextu(text)).slice(0, NAUCENI_MAX_NAZEV);
  return { typ: volba.typ, nazev, text, oblasti: [], uroven: volba.uroven, zdroj: jedenRadek(v.zdroj ?? '').slice(0, 500) };
}

/** Otázka, kterou si člověk hned po naučení ověří, že to AI sládek ví. */
export function otazkaNaZkousku(nazev: string): string {
  const n = jedenRadek(nazev).replace(/[.?!…\s]+$/, '');
  return n ? `Co jsme tě naučili o tomhle: ${n}?` : 'Co všechno jsme tě o našem pivovaru naučili?';
}

/** Název opravy odpovědi: otázka, na kterou AI sládek odpověděl špatně — podle ní se oprava příště najde. */
export function nazevOpravy(otazka: string | null | undefined): string {
  const q = jedenRadek(otazka ?? '').replace(/[.\s]+$/, '');
  return q ? zkrat(q, NAUCENI_MAX_NAZEV) : '';
}

/** Odkud záznam je — ať je v seznamu vidět, že vznikl opravou odpovědi nebo přímo v AI sládkovi. */
export const ZDROJ_NAUCENI = 'naučeno v AI sládkovi';
export const ZDROJ_OPRAVY = 'oprava odpovědi AI sládka';
