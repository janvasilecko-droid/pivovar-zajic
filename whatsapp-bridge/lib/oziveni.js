/**
 * 🫀 Oživení mostu — ať se „proces žije, ale spojení je mrtvé" spraví samo.
 *
 * Z provozu 21.–22. 9. 2026 (už podruhé): appka hlásila „Most běží, ale 9
 * pracovních hodin nedorazila žádná zpráva", tep mostu byl čerstvý (právě teď)
 * a poznámka zamrzlá na „spojení zavřeno (kód 428)". Tedy: proces žil, HTTP
 * server odpovídal, tep se zapisoval každou minutu — ale k WhatsAppu už se
 * nikdy nepřipojil.
 *
 * Proč: znovupřipojení bylo slepá ulička.
 *
 *   setTimeout(() => { start().catch((e) => logger.error(e)) }, 3000)
 *
 * `start()` čeká na `useSupabaseAuthState()` (síťové volání do Supabase).
 * Když to jednou selže — výpadek sítě, restart Supabase, cokoli — chyba se
 * jen zaloguje a TÍM TO KONČÍ. Žádný další pokus se nenaplánuje, proces se
 * neukončí (drží ho HTTP server a interval tepu), takže Render nemá co
 * restartovat: spadlý proces by nahodil, zaseknutý nepozná.
 *
 * Druhá past: „Srovnat s WhatsAppem" v appce volalo `sock.end()` a spoléhalo,
 * že z toho přijde `connection.update` → close → nové připojení. Jenže socket
 * už byl mrtvý, žádná událost nepřišla — jediná ruční záchrana byla přesně
 * v tom stavu, kde je potřeba, bez efektu.
 *
 * Tenhle modul drží ROZHODOVÁNÍ (kdy zkusit znovu, kdy to vzdát a nechat se
 * restartovat) mimo index.js, aby šlo otestovat bez socketu a bez sítě.
 */

/** Odpojeno déle než tohle (minuty) → zkusit obnovu. */
export const MRTVO_MINUT = 5;

/**
 * Připojeno, ale z WhatsAppu celé hodiny nic (ani historie, ani zpráva) →
 * „přihlášená, ale hluchá" session. Detekce už v mostu byla (psala se jen do
 * poznámky v tepu), ale nikdo podle ní nic nedělal. Práh zůstává stejný, ať
 * se chování nezmění na něco, co tu ještě nebylo.
 */
export const HLUCHO_MINUT = 180;

/**
 * Po kolika marných pokusech o obnovu se proces radši ukončí (exit 1).
 * Render spadlou instanci nahodí znovu a ta si session načte z databáze —
 * čistý start je spolehlivější než donekonečna opravovat rozbitý stav
 * uvnitř běžícího procesu.
 */
export const MAX_POKUSU = 5;

/**
 * Odstup dalšího pokusu. Roste, ať se při delším výpadku Supabase/WhatsAppu
 * most nezahltí vlastními pokusy — ale strop je minuta, aby se po návratu
 * sítě připojil rychle.
 */
export function odstupMs(pokus) {
  const RADA = [3_000, 6_000, 12_000, 30_000, 60_000];
  const i = Math.max(0, Math.min(pokus, RADA.length - 1));
  return RADA[i];
}

/** Kódy, se kterými WhatsApp zavírá spojení (shodné s `DisconnectReason` knihovny, viz test). */
export const KOD_ODHLASENO = 401;
export const KOD_KONFLIKT = 440;
/**
 * WhatsApp odmítl verzi klienta, kterou most ohlásil. V knihovně pro to jméno
 * není; změřeno 1. 12. 2026 zkouškou nanečisto (viz verzeWa.js).
 */
export const KOD_ODMITNUTA_VERZE = 405;

/** Odmítnutou verzi další pokus za 3 s nespraví — zkouší se jednou za 5 minut. */
export const ODSTUP_ODMITNUTO_MS = 5 * 60_000;

/**
 * Co po zavření spojení: za jak dlouho zkusit znovu a co napsat do tepu.
 * Poznámku z tepu čte člověk v appce, proto říká i to, co (ne)pomůže.
 *
 * @param {number|undefined} kod  kód, se kterým WhatsApp spojení zavřel
 * @param {object} [o]
 * @param {string} [o.verze]      verze klienta, kterou most ohlásil („2.3000.…")
 * @returns {{druh: 'odhlaseno'|'konflikt'|'odmitnuta-verze'|'jine', zaMs: number, poznamka: string, duvod: string}}
 */
export function poZavreni(kod, { verze = '' } = {}) {
  if (kod === KOD_ODHLASENO) {
    return {
      druh: 'odhlaseno',
      zaMs: 1000,
      poznamka: 'odhlášeno ve WhatsAppu',
      duvod: 'odhlášeno ve WhatsAppu — nové párování',
    };
  }
  if (kod === KOD_KONFLIKT) {
    // Připojit se hned zpátky by vykoplo instanci, která zrovna vyhrála, a ta
    // by za chvíli vykopla nás — viz dlouhý komentář u `connection.update`.
    return {
      druh: 'konflikt',
      zaMs: 60_000,
      poznamka: 'konflikt — připojila se druhá instance, čekám minutu',
      duvod: 'konflikt instancí',
    };
  }
  if (kod === KOD_ODMITNUTA_VERZE) {
    // 1. 12. 2026 most do WhatsAppu bušil každé 3 vteřiny celou noc (a mezi
    // tím se ~380× restartoval). Odmítnutou verzi opakování nespraví; verze
    // se před každým pokusem zjišťuje znovu, takže stačí zkoušet zřídka.
    const kterou = verze ? ` ${verze}` : '';
    return {
      druh: 'odmitnuta-verze',
      zaMs: ODSTUP_ODMITNUTO_MS,
      poznamka: `WhatsApp odmítá verzi mostu${kterou} (kód 405). QR nepomůže — most to zkouší znovu každých 5 minut; když to trvá déle, potřebuje aktualizaci.`,
      duvod: 'WhatsApp odmítl verzi mostu (kód 405)',
    };
  }
  const popis = `spojení zavřeno (kód ${kod ?? '?'})`;
  return { druh: 'jine', zaMs: 3000, poznamka: popis, duvod: popis };
}

/** Minut mezi dvěma časy; null, když čas chybí nebo je nesmyslný. */
function minutOd(casISO, ted) {
  if (!casISO) return null;
  const t = Date.parse(casISO);
  if (Number.isNaN(t)) return null;
  return Math.floor((ted.getTime() - t) / 60_000);
}

/**
 * Co má hlídač udělat.
 *
 * @param {object} stav
 * @param {boolean} stav.pripojeno     hlásí socket otevřené spojení?
 * @param {string|null} stav.odpojenoOd ISO čas posledního `close` (null = teď jsme připojení)
 * @param {string|null} stav.posledniUdalost ISO čas, kdy naposledy něco přišlo z WhatsAppu
 * @param {number} stav.pokusu         kolik obnov po sobě už selhalo
 * @param {Date} stav.ted
 * @returns {{akce: 'nic'|'obnovit'|'restart', duvod: string}}
 */
export function rozhodniOObnove({ pripojeno, odpojenoOd, posledniUdalost, pokusu = 0, ted }) {
  const nic = { akce: 'nic', duvod: '' };

  if (pripojeno) {
    const ticho = minutOd(posledniUdalost, ted);
    // Bez jediné události se hluchost posoudit nedá — čerstvě spárovaný most
    // taky nic nedostal a restartovat ho kvůli tomu by byl nesmysl.
    if (ticho === null || ticho < HLUCHO_MINUT) return nic;
    const duvod = `připojeno, ale ${Math.floor(ticho / 60)} h nic nepřišlo (hluchá session)`;
    return pokusu >= MAX_POKUSU ? { akce: 'restart', duvod } : { akce: 'obnovit', duvod };
  }

  const mrtvo = minutOd(odpojenoOd, ted);
  if (mrtvo === null || mrtvo < MRTVO_MINUT) return nic;
  const duvod = `odpojeno ${mrtvo} min`;
  return pokusu >= MAX_POKUSU ? { akce: 'restart', duvod } : { akce: 'obnovit', duvod };
}
