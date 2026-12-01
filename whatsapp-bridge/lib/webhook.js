/**
 * Odeslání zprávy na Supabase edge funkci `whatsapp-webhook`
 * (POST, hlavička x-webhook-token, payload přesně ve formátu Tasker).
 */

export function getWebhookConfig() {
  const webhookUrl =
    process.env.WEBHOOK_URL ||
    (process.env.SUPABASE_URL
      ? `${process.env.SUPABASE_URL}/functions/v1/whatsapp-webhook`
      : '');
  const secret = process.env.WEBHOOK_SECRET || '';
  if (!webhookUrl) {
    throw new Error('Chybí WEBHOOK_URL (nebo SUPABASE_URL). Nastav je jako environment variables.');
  }
  return { webhookUrl, secret };
}

const pockej = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Pošle payload na webhook s retry (exponenciální backoff, max. 4 pokusy).
 * 4xx se neopakují (webhook zprávu odmítl — retry nepomůže).
 *
 * Třetí parametr je jen pro testy (napodobený webhook, žádné čekání).
 */
export async function forwardToWebhook(payload, logger, { fetchImpl = fetch, cekej = pockej } = {}) {
  const { webhookUrl, secret } = getWebhookConfig();
  const headers = { 'Content-Type': 'application/json' };
  if (secret) headers['x-webhook-token'] = secret;

  let lastErr = null;

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const text = await res.text();

      if (res.ok) {
        logger.info(`[webhook] HTTP ${res.status} (pokus ${attempt}): ${text.slice(0, 160)}`);
        return { ok: true, status: res.status, body: text };
      }

      lastErr = new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      if (res.status < 500) {
        // 4xx = trvalé odmítnutí (401 token, 400 payload apod.) — bez retry
        logger.error(`[webhook] HTTP ${res.status} — bez retry: ${text.slice(0, 200)}`);
        return { ok: false, status: res.status, body: text };
      }
    } catch (e) {
      lastErr = e; // síťová chyba / timeout
    }

    const wait = Math.min(2 ** attempt * 1000, 10000) + Math.floor(Math.random() * 500);
    logger.warn(`[webhook] pokus ${attempt} selhal (${lastErr?.message}) — opakuji za ${wait} ms`);
    await cekej(wait);
  }

  logger.error(
    `[webhook] VŠECHNY pokusy selhaly (${lastErr?.message}) — zpráva se NEULOŽILA: ${JSON.stringify(payload)}`
  );
  return { ok: false, error: lastErr?.message };
}

/**
 * 🧠 Zprávy, které se nepodařilo předat webhooku ANI odložit do databáze.
 *
 * Webhook i fronta `whatsapp_neodeslane` běží na Supabase. Když má Supabase
 * chvilkový výpadek, selže obojí naráz — a zpráva, kterou most od WhatsAppu
 * už převzal (podruhé ji nedostane), končila jen v logu na Renderu s poznámkou
 * „TEĎ je opravdu ztracená". Teď zůstane v paměti mostu a zkouší se po minutě
 * znovu, dokud ji webhook nevezme nebo se nepodaří zapsat ji do fronty.
 *
 * Paměť nepřežije restart procesu — je to pojistka na minuty, ne úložiště.
 * Strop chrání paměť při dlouhém výpadku; co se nevejde, je v logu.
 */
const V_PAMETI = new Map(); // webhookId → { payload, chyba }
export const V_PAMETI_MAX = 500;
/** Za jak dlouho se zprávy z paměti zkusí znovu. */
export const PAMET_ZNOVU_MS = 60_000;
let casovacPameti = null;

/** Kolik zpráv teď čeká jen v paměti mostu (ukazuje ho veřejný stav mostu). */
export function pocetVPameti() {
  return V_PAMETI.size;
}

/** Jen pro testy: vyprázdní paměť a zruší naplánovaný pokus. */
export function vycistiPametProTesty() {
  V_PAMETI.clear();
  if (casovacPameti) clearTimeout(casovacPameti);
  casovacPameti = null;
}

function naplanujPamet(supabase, logger) {
  if (casovacPameti || V_PAMETI.size === 0) return;
  casovacPameti = setTimeout(() => {
    casovacPameti = null;
    posliOdlozene(supabase, logger);
  }, PAMET_ZNOVU_MS);
  casovacPameti.unref?.();
}

/** Zapíše zprávu do fronty v databázi. Vrací, jestli se to povedlo; chybu nevyhazuje. */
async function zapisDoFronty(supabase, payload, chyba, logger) {
  try {
    const { data: stary } = await supabase
      .from('whatsapp_neodeslane')
      .select('pokusu')
      .eq('webhook_id', payload.webhookId)
      .maybeSingle();
    const { error } = await supabase.from('whatsapp_neodeslane').upsert(
      {
        webhook_id: payload.webhookId,
        payload,
        sender_name: payload.sender ?? null,
        message_preview: (payload.message || '').slice(0, 200),
        chyba: (chyba || '').slice(0, 500),
        pokusu: (stary?.pokusu ?? 0) + 1,
        posledni_pokus: new Date().toISOString(),
      },
      { onConflict: 'webhook_id' },
    );
    if (error) throw error;
    return true;
  } catch (e) {
    logger?.error?.({ err: e }, '[fronta] zprávu se nepodařilo zapsat do whatsapp_neodeslane');
    return false;
  }
}

/**
 * Odloží zprávu, kterou se nepodařilo předat webhooku, do fronty
 * `whatsapp_neodeslane` (migrace 20261226060000).
 *
 * Do téhle chvíle končila taková zpráva jen v logu na Renderu — ten nikdo
 * nečte a po čase zmizí, takže objednávka se ztratila beze stopy a v aplikaci
 * to vypadalo, že ji zákazník nikdy neposlal.
 *
 * `upsert` podle webhook_id: opakovaně padající zpráva má pořád jeden řádek,
 * jen se zvyšuje počítadlo pokusů.
 *
 * Když nejde ani databáze, zpráva zůstane v paměti mostu a zkusí se znovu
 * (viz `V_PAMETI` výš). Vrací `true`, když je zpráva bezpečně ve frontě
 * v databázi, `false`, když je (zatím) jen v paměti nebo se nevešla.
 */
export async function odloZpravu(supabase, payload, chyba, logger) {
  if (await zapisDoFronty(supabase, payload, chyba, logger)) {
    logger?.warn?.(`[fronta] zpráva ${payload.webhookId} odložena do whatsapp_neodeslane — pošle se znovu`);
    return true;
  }
  // Odkladiště je záchranná síť; když selže i ono, nesmí to shodit most —
  // a zpráva se nesmí ztratit.
  if (!V_PAMETI.has(payload.webhookId) && V_PAMETI.size >= V_PAMETI_MAX) {
    logger?.error?.(`[fronta] paměť je plná (${V_PAMETI_MAX}) — zpráva ${payload.webhookId} je ztracená: ${JSON.stringify(payload)}`);
    return false;
  }
  V_PAMETI.set(payload.webhookId, { payload, chyba });
  logger?.error?.(`[fronta] nejde webhook ani databáze — zprávu ${payload.webhookId} držím v paměti (${V_PAMETI.size}) a zkusím to za minutu`);
  naplanujPamet(supabase, logger);
  return false;
}

/**
 * Kódy, u kterých za odmítnutí nemůže zpráva sama: špatné tajemství, přetížení,
 * vypršení. Ty postihnou všechny zprávy stejně, takže nemá cenu zkoušet další.
 */
const ODMITNUTI_NE_KVULI_ZPRAVE = new Set([401, 403, 407, 408, 425, 429]);

/**
 * Odmítl webhook právě TUHLE zprávu natrvalo (příliš velká — 413, chybí pole —
 * 400…)? Taková se opakováním nespraví a nesmí držet ostatní.
 */
export function jeTrvaleOdmitnuta(vysledek) {
  const kod = vysledek?.status;
  return Number.isInteger(kod) && kod >= 400 && kod < 500 && !ODMITNUTI_NE_KVULI_ZPRAVE.has(kod);
}

/**
 * Po kolika odmítnutích se zpráva přestane zkoušet. Řádek ve frontě zůstává
 * (neodeslaný), takže je dál vidět v hloubkovém auditu i s důvodem.
 */
export const MAX_ODMITNUTI = 12;

/** Běží právě doposílání? Dvě najednou by posílaly tytéž zprávy dvakrát. */
let doposilaniBezi = null;

/**
 * Zkusí znovu odeslat, co ve frontě čeká. Volá se po připojení a pak
 * pravidelně — výpadek webhooku (nasazení edge funkce, výpadek Supabase)
 * trvá typicky minuty, takže se zprávy doženou samy, bez zásahu člověka.
 *
 * Vrací počet úspěšně doposlaných.
 */
export function posliOdlozene(supabase, logger, moznosti = {}) {
  if (doposilaniBezi) return doposilaniBezi;
  doposilaniBezi = (async () => {
    try {
      return await doposli(supabase, logger, moznosti);
    } finally {
      doposilaniBezi = null;
      // Co zůstalo jen v paměti, se zkusí za minutu znovu.
      naplanujPamet(supabase, logger);
    }
  })();
  return doposilaniBezi;
}

async function doposli(supabase, logger, moznosti) {
  let hotovo = 0;

  // 1) Zprávy, které se nepodařilo ani odložit (nešel webhook ani databáze).
  //    Napřed rovnou na webhook; když pořád nejde, aspoň do fronty v databázi.
  for (const [id, { payload }] of [...V_PAMETI]) {
    const res = await forwardToWebhook(payload, logger, moznosti);
    if (res.ok) {
      V_PAMETI.delete(id);
      hotovo += 1;
      continue;
    }
    if (await zapisDoFronty(supabase, payload, res.body || res.error || 'neznámá chyba', logger)) {
      V_PAMETI.delete(id);
      logger?.warn?.(`[fronta] zpráva ${id} přesunuta z paměti do whatsapp_neodeslane`);
      continue;
    }
    break; // nejde webhook ani databáze — zbytek nemá cenu zkoušet
  }

  // 2) Fronta v databázi.
  try {
    const { data, error } = await supabase
      .from('whatsapp_neodeslane')
      .select('id, payload, pokusu')
      .is('odeslano_at', null)
      .lt('pokusu', MAX_ODMITNUTI)
      .order('created_at', { ascending: true })
      .limit(50);
    if (error) throw error;
    if (!data?.length) return hotovo;

    logger?.info?.(`[fronta] ve frontě čeká ${data.length} zpráv — zkouším doposlat`);
    for (const radek of data) {
      const res = await forwardToWebhook(radek.payload, logger, moznosti);
      if (res.ok) {
        await supabase
          .from('whatsapp_neodeslane')
          .update({ odeslano_at: new Date().toISOString() })
          .eq('id', radek.id);
        hotovo += 1;
        continue;
      }
      if (jeTrvaleOdmitnuta(res)) {
        // Jedna zpráva, kterou webhook nevezme nikdy, dřív zastavila celou
        // frontu: smyčka u ní skončila a všechno za ní čekalo napořád.
        // Zapíše se důvod, započítá pokus a jde se dál.
        const pokusu = (radek.pokusu ?? 1) + 1;
        await supabase
          .from('whatsapp_neodeslane')
          .update({
            chyba: `webhook zprávu odmítl (HTTP ${res.status}): ${(res.body || '').slice(0, 400)}`,
            pokusu,
            posledni_pokus: new Date().toISOString(),
          })
          .eq('id', radek.id);
        logger?.error?.(`[fronta] zprávu ${radek.id} webhook odmítl (HTTP ${res.status}), pokus ${pokusu}/${MAX_ODMITNUTI} — pokračuji další`);
        continue;
      }
      break; // webhook pořád nefunguje, zbytek nemá cenu zkoušet
    }
    if (hotovo) logger?.info?.(`[fronta] doposláno ${hotovo} zpráv`);
  } catch (e) {
    logger?.warn?.({ err: e }, '[fronta] doposlání selhalo');
  }
  return hotovo;
}
