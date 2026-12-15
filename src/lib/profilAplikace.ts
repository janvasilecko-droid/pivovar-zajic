// 📱 Druhá instalace aplikace („Zajíc 2“) s vlastním přihlášením.
// ---------------------------------------------------------------------------
// Majitel 18. 10. 2026: „dej mi možnost stáhnout na plochu aplikaci Zajíc 2,
// kde budu přihlášen pod jiným než admin účtem a můžu kontrolovat, jak se
// popisují ženy / běžní uživatelé“.
//
// Obě aplikace jsou na téže adrese, a tak by sdílely přihlášení (token leží
// v úložišti prohlížeče pod jedním klíčem). Druhá proto běží na vlastní cestě
// `/zajic2/` (vlastní manifest s vlastním rozsahem, takže se s hlavní nepřekrývá
// a jde nainstalovat samostatně) a přihlášení ukládá pod JINÝ klíč — dá se být
// v jedné jako správce a ve druhé jako běžný uživatel zároveň.
//
// (Do 15. 12. 2026 tu byl i třetí profil, samostatná aplikace „AI sládek“ na `/sladek/` — patřila
// k Pivovarské bibli, která je v úschově: `archiv/pivovarska-bible/`, viz archiv/README.md.)
//
// Profil se pozná jednou při startu z adresy: cesta /zajic2/ (nebo starší ?profil=2).
// Nic se nepamatuje v úložišti karty — jinak by hlavní aplikace v téže
// kartě po návštěvě druhé aplikace omylem převzala její profil.
/** Povolené jméno profilu: pár písmen/číslic, ať se nedá podstrčit cokoli do klíče úložiště. */
export function platnyProfil(v: unknown): string {
  return typeof v === 'string' && /^[a-z0-9]{1,8}$/i.test(v) ? v.toLowerCase() : '';
}

/** Druhá aplikace žije na vlastní cestě /zajic2/ (vlastní rozsah = vlastní instalace, žádné překrývání s hlavní). */
export const CESTA_DRUHE_APLIKACE = '/zajic2/';

function zjistiProfil(): string {
  try {
    if (/^\/zajic2(\/|$)/.test(window.location.pathname)) return '2';
    return platnyProfil(new URLSearchParams(window.location.search).get('profil'));
  } catch {
    return '';
  }
}

/** '' = běžná aplikace, '2' = Zajíc 2. */
export const PROFIL_APLIKACE: string = typeof window === 'undefined' ? '' : zjistiProfil();

export const JE_DRUHA_APLIKACE = PROFIL_APLIKACE === '2';

/** Cesta, na které aplikace běží — sem se vrací přihlášení odkazem z e-mailu i přes Google. */
export function cestaAplikace(profil: string = PROFIL_APLIKACE): string {
  if (profil === '2') return CESTA_DRUHE_APLIKACE;
  return '/';
}

/** Klíč úložiště pro přihlášení Supabase; `undefined` = výchozí klíč běžné aplikace. */
export function klicUlozistePrihlaseni(profil: string = PROFIL_APLIKACE): string | undefined {
  return profil ? `sb-zajic-${profil}-auth-token` : undefined;
}

/** Adresa, na které se druhá aplikace instaluje z prohlížeče. */
export function adresaDruheAplikace(origin: string = typeof window === 'undefined' ? '' : window.location.origin): string {
  return `${origin}${CESTA_DRUHE_APLIKACE}`;
}

