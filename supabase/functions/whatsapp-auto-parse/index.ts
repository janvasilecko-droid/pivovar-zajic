import { createClient } from "npm:@supabase/supabase-js@2";
import { requireApprovedUser } from "../_shared/require-user.ts";
import { normText, matchBeerId, matchPackageId, obalVyslovneVRadku, jeLitrPsanyJakoJedenact, jeLahevBezObjemu } from "../_shared/beer-match.ts";
import { nactiZvykLahve } from "../_shared/zvyk-lahve.ts";
import { nactiNauceneOpravy, najdiOpravu, lahevZOprav, prikladyProAI } from "../_shared/naucene-opravy.ts";
import { poradiPodlePrepisu } from "../_shared/prepis-fotky.ts";
import { pivaZNadpisu } from "../_shared/nadpisy-piv.ts";
import { hlaseniZaloznihoCteniFotky } from "../_shared/duvod-neprecteni.ts";
import { normPlaceName, stripSenderName, resolvePlace, odberatelZHistorie, preferujExaktniOdberatele, wantsOwnOrder as textWantsOwnOrder } from "../_shared/place-match.ts";
import { nactiHistorii } from "../_shared/historie-objednavek.ts";
import { odberatelZVety } from "../_shared/odberatel-z-vety.ts";
import { popisZminkyVycepu } from "../_shared/vycep-z-textu.ts";
import { bezPolozekZCitace, radekJeZCitace } from "../_shared/citace-polozky.ts";
import { vypadaJakoVraceni } from "../_shared/vraceni-detekce.ts";
import { jeVlastniHlaseniObjednavky } from "../_shared/vlastni-hlaseni-objednavky.ts";
import { datumDne, datumPraha, textRikaPristiTyden } from "../_shared/den-zavozu.ts";
import { datumZeZpravy, relativniDen } from "../_shared/datum-ze-zpravy.ts";
import { normCitace, vyberRodice, mistoZCitace } from "../_shared/citovana-zprava.ts";
import {
  casProCteni, jeNaRade, koloCteni, poChybeCteni, poradiZpracovani, rezimCteniFotky,
  jeUvizla, UPOZORNENI_ZALOZNI_CTENI, ZNACKA_CTE_SE, znackaCteSe,
} from "../_shared/opakovani-cteni.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const MAX_MEDIA_BYTES = 6_000_000;

function isAllowedMediaUrl(rawUrl: string, supabaseUrl: string): boolean {
  try {
    const candidate = new URL(rawUrl);
    const expected = new URL(supabaseUrl);
    const path = decodeURIComponent(candidate.pathname);
    return candidate.protocol === "https:" &&
      candidate.origin === expected.origin &&
      /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/whatsapp-media(?:\/|$)/.test(path);
  } catch {
    return false;
  }
}

// Interface for parsed order items
interface ParsedItem {
  beer_id?: string;
  pkg_id?: string;
  qty?: number;
  degree?: string;
  beer_name?: string;
  package_label?: string;
  raw_line?: string;
}

// Interface for parsed message
interface ParsedMessage {
  place_id?: string;
  place_name?: string;
  delivery_day?: string;
  delivery_date?: string;
  note?: string;
  items?: ParsedItem[];
}

// ── Přiřazování položek ke katalogu (názvy od AI → beer_id / pkg_id) ────────

// Normalizace názvu odesílatele/skupiny: malá písmena, ořezané mezery, bez
// diakritiky. "objednavky pivovar" == "Objednávky pivovar".
function normName(s: string): string {
  return (s || "").toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Kontrola čtení (readback): spočítá položky, jejichž raw_line (to, co AI tvrdí,
// že přečetla) se v originálním textu zprávy nenašel. Číslo se ukládá do
// readback_unmatched_count a v UI slouží pro ⚠ odznaky a filtry.
function readbackUnmatchedCount(
  items: Array<{ raw_line?: string | null }>,
  messageText: string
): number {
  const text = normText(messageText || "");
  if (!text) return 0;
  return (items || []).filter((item) => {
    const raw = normText(item.raw_line || "");
    if (!raw || raw.length < 2) return false;
    return !text.includes(raw);
  }).length;
}

// ── Pomocné funkce pro fuzzy párování s databází aplikace ──────────────────

// Kód dne (po/ut/st/ct/pa/so/ne) pro zadané ISO datum.
function weekdayCode(dateStr: string): string {
  const dow = new Date(dateStr + "T00:00:00Z").getUTCDay();
  return ["ne", "po", "ut", "st", "ct", "pa", "so"][dow];
}

// 🗓️ Konkrétní datum ve zprávě („25.8.", „13 .11.30l", „13. listopadu") — jedno
// pravidlo s appkou: ../_shared/datum-ze-zpravy.ts (6. 11. 2026: „Na 13 .11.30l
// 12sv" nepřečetla dřív ani appka, ani tahle funkce, každá měla vlastní kopii).
// Rok se doplní podle dne, kdy zpráva přišla (v Praze).
function parseExplicitDate(text: string, dnes: string): { dateStr: string; display: string; matched: string } | null {
  const d = datumZeZpravy(text, dnes);
  return d ? { dateStr: d.datum, display: d.zobrazeni, matched: d.nalezeno } : null;
}

// ── Bezpečné přiřazení odběratele (místa) ──────────────────────────────────
// Vytaženo do ../_shared/place-match.ts (normPlaceName, stripSenderName,
// matchPlaceSafely, resolvePlace…), aby to šlo testovat vitestem — dokud to
// sedělo tady, nedalo se to z testů vůbec zavolat.

// Bezpečný update zprávy: když se plný update nepovede (např. chybějící sloupec
// v DB), zkusí se alespoň minimální update jen na status + error_message. Cíl:
// zpráva NIKDY nesmí uvíznout ve stavu 'processing' (původní bug — tichý fail
// update nechal zprávu viset navždy). fallbackStatus říká, kam zprávu vrátit,
// když se plný update nepovede: "error" (viditelné, bez automatického retry)
// nebo "pending" (zpráva se zkusí zpracovat znova).
async function safeUpdateMessage(
  supabase: any,
  id: string,
  patch: Record<string, unknown>,
  fallbackStatus: "error" | "pending" = "error"
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("whatsapp_incoming")
    .update(patch)
    .eq("id", id);
  if (!error) return { ok: true };

  console.error(`Update whatsapp_incoming ${id} selhal:`, error);
  const { error: fallbackError } = await supabase
    .from("whatsapp_incoming")
    .update({
      status: fallbackStatus,
      error_message: `store-failed: ${error.message || "update failed"}`,
    })
    .eq("id", id);
  if (fallbackError) {
    console.error(`Fallback update ${id} selhal taky:`, fallbackError);
    return { ok: false, error: error.message };
  }
  return { ok: false, error: error.message };
}

/** Čtecí funkce (parse-order-text) neodpověděla OK; `status` = HTTP kód, null = neodpověděla vůbec. */
class ChybaCteni extends Error {
  status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

/**
 * Vezme si z fronty čekající zprávy (stav pending → processing), nejvýš `limit`,
 * od nejstarší. Zprávu, která čeká na další pokus čtení a ještě jí neuplynul
 * odstup, nechá být — viz jeNaRade v ../_shared/opakovani-cteni.ts.
 *
 * Dřív to dělala databázová funkce claim_pending_whatsapp_messages, ta ale
 * bere všechno čekající naráz a odstup mezi pokusy nezná. Proti dvojímu
 * zpracování chrání podmínka `status = 'pending'` v samotném zápisu: když si
 * tutéž zprávu vyberou dva běhy, databáze ji přepíše jen prvnímu a druhému
 * ji nevrátí.
 */
async function prevezmiCekajici(supabase: any, ted: number, limit = 10): Promise<{ data: any[]; error: any }> {
  // Zpráva, která zůstala viset „ve zpracování" (běh funkce skončil dřív, než
  // ji dočetl), se po pěti minutách vrací do fronty — v seznamu ke kontrole
  // totiž není vidět a sama by se už nikdy nepřečetla. Pozná se podle značky
  // s časem převzetí (níž); zprávy bez značky se nechávají být.
  const { data: veZpracovani, error: uvizleError } = await supabase
    .from("whatsapp_incoming")
    .select("id, error_message")
    .eq("status", "processing")
    .like("error_message", `${ZNACKA_CTE_SE}%`)
    .limit(50);
  if (uvizleError) console.error("Hledání uvízlých zpráv selhalo:", uvizleError);
  const uvizle = (veZpracovani ?? []).filter((z: any) => jeUvizla(z.error_message, ted)).map((z: any) => z.id);
  if (uvizle.length > 0) {
    const { error } = await supabase
      .from("whatsapp_incoming")
      .update({ status: "pending", error_message: null })
      .in("id", uvizle)
      .eq("status", "processing");
    if (error) console.error("Vrácení uvízlých zpráv do fronty selhalo:", error);
  }

  const { data: kandidati, error } = await supabase
    .from("whatsapp_incoming")
    .select("id, error_message")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) return { data: [], error };
  const naRade = (kandidati ?? []).filter((z: any) => jeNaRade(z.error_message, ted)).slice(0, limit);
  if (naRade.length === 0) return { data: [], error: null };

  // Převzetí: stav + značka s časem (podle ní se pozná uvízlá zpráva).
  const { data, error: zapisError } = await supabase
    .from("whatsapp_incoming")
    .update({ status: "processing", error_message: znackaCteSe(ted) })
    .in("id", naRade.map((z: any) => z.id))
    .eq("status", "pending")
    .select("*");
  // Dál se pracuje s poznámkou, jakou zpráva měla PŘED převzetím — zpráva,
  // na kterou v tomhle běhu nezbude čas, se s ní vrací do fronty.
  const puvodni = new Map<string, string | null>(naRade.map((z: any) => [z.id, z.error_message ?? null]));
  return {
    data: (data ?? []).map((z: any) => ({ ...z, error_message: puvodni.get(z.id) ?? null })),
    error: zapisError,
  };
}

Deno.serve(async (req: Request) => {
  // Od kdy běh trvá — jeden běh má jistých jen 75 s (../_shared/cas-cteni.ts).
  const zacatekBehu = Date.now();
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    // Initialize Supabase client with service role
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Supabase configuration missing" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Limit zvednut z 5 na 15/60s (10. 9. 2026) — volání sráží klient
    // (Layout.tsx, triggerAutoParseDebounced), ale bucket je sdílený mezi
    // víc otevřenými zařízeními stejného uživatele; 5 při shluku zpráv
    // opakovaně padalo na "Příliš mnoho požadavků" (app_errors, 9. 9. 2026).
    const auth = await requireApprovedUser(req, supabase, corsHeaders, {
      bucket: "whatsapp-auto-parse",
      limit: 15,
      windowSeconds: 60,
    });
    if (!auth.ok) return auth.response;
    const callerAuthorization = req.headers.get("Authorization") ?? "";
    // Pokud volání přišlo z pg_cron (interní secret, ne uživatelský JWT),
    // přeposíláme dál stejný secret místo Authorization — parse-order-text má
    // stejnou pojistku v requireApprovedUser a secret rozpozná stejně.
    const cronSecretHeader = req.headers.get("X-Internal-Cron-Secret");

    // Převzít čekající zprávy tak, aby tutéž zprávu nezpracovaly dva běhy
    // (víc otevřených zařízení, cron) — viz prevezmiCekajici výš.
    const { data: pendingMessages, error: fetchError } = await prevezmiCekajici(supabase, zacatekBehu);

    if (fetchError) {
      console.error("Error fetching pending messages:", fetchError);
      return new Response(
        JSON.stringify({ error: "Failed to fetch pending messages", details: fetchError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!pendingMessages || pendingMessages.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No pending messages to process",
          processed: 0
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get current catalog data for AI parsing
    const [beersRes, packagesRes, placesRes] = await Promise.all([
      supabase.from("beers").select("id, name, degree, short_name").order("name"),
      supabase.from("packages").select("id, label, volume_l").order("label"),
      supabase.from("places").select("id, name").order("name"),
    ]);

    const beers = beersRes.data || [];
    const packages = packagesRes.data || [];
    const places = placesRes.data || [];

    // 🧠 „Naučené zkratky" (tabulka parser_aliases) čtečka NEPOUŽÍVÁ.
    // Appka je do 23. 11. 2026 ukládala potichu z každé ruční změny piva nebo
    // obalu — i když šlo o záměnu jen pro tu jednu objednávku. Vzniklo tak
    // 184 „pravidel" typu „30l → 1 l", „0.33l → 0,5 l" nebo „keg 15l → 20 l",
    // která AI dostávala jako spolehlivou nápovědu a podle kterých se obaly
    // četly špatně (6. 10. 2026 Maneo: „3x 15l" → 20 l; 9. 11. 2026 Lužec).
    // Data v tabulce zůstávají, jen se nečtou. Co v řádku stojí výslovně, řeší
    // obalVyslovneVRadku; lahve bez velikosti zvyk odběratele (zvyk-lahve.ts).
    const aliasMap = {
      beer: new Map<string, string>(),
      package: new Map<string, string>(),
    };

    // 🧠 Pamatuje se jen oprava, u které uživatel v kontrole zprávy zaškrtl
    // „Naučit" (tabulka naucene_opravy, ../_shared/naucene-opravy.ts). Patří
    // odběrateli, u kterého vznikla: stejně napsaný řádek se u něj přečte
    // stejně najisto a AI ji dostane jako příklad pro podobné řádky. Bez tabulky
    // (migrace ještě neběžela) je seznam prázdný a čte se jako dosud.
    const nauceneOpravy = await nactiNauceneOpravy(supabase);
    const prikladyOprav = prikladyProAI(nauceneOpravy, beers as any[], packages as any[]);

    // Get place aliases
    const { data: placeAliasRows } = await supabase
      .from("place_aliases")
      .select("wrong_name, correct_name");

    const placeAliases = placeAliasRows || [];

    // Povolení odesílatelé (whitelist): pokud je seznam neprázdný, zpracujeme
    // jen zprávy, které prošly bránou — odesílatel podle názvu (bez diakritiky)
    // NEBO chat_id odpovídá zaregistrovanému. Název-filtr funguje vždy, chat_id
    // je dobrovolná pojistka (Tasker %anwhatsappchatid často neposílá).
    // Ostatní se označí 'ignored', aby neležely v aplikaci jako 'pending'.
    // Platí i na vlastní zprávy majitele (from_me) — viz isSenderAllowed.
    const { data: senderRows } = await supabase
      .from("whatsapp_senders")
      .select("sender_name, chat_id");
    const allowedNames = (senderRows || [])
      .map((s: any) => normName(s.sender_name))
      .filter(Boolean);
    const allowedChatIds = (senderRows || [])
      .map((s: any) => (s.chat_id || "").trim().toLowerCase())
      .filter(Boolean);
    const isSenderAllowed = (message: any): boolean => {
      // `from_me` tu bránu NEOBCHÁZÍ. Obcházelo — a do appky se tím dostaly
      // všechny majitelovy zprávy, i soukromé. Objednávka napsaná z vlastního
      // telefonu do objednávkové skupiny projde podle chat_id nebo názvu
      // skupiny, výjimku k tomu nepotřebuje.
      // Prázdný whitelist = povoleno vše (zpětně kompatibilní chování).
      if ((senderRows || []).length === 0) return true;
      const chat = (message.chat_id || "").trim().toLowerCase();
      // Povolené chat_id (stabilní identifikátor skupiny)…
      if (chat !== "" && allowedChatIds.includes(chat)) return true;
      // …nebo název skupiny z whitelistu (bez diakritiky/velikosti). Název-filtr
      // funguje i po zaregistrování chat_id — Tasker %anwhatsappchatid často neposílá,
      // a bez toho by se zprávy ze skupiny tiše označily 'ignored'.
      return allowedNames.includes(normName(message.sender_name));
    };

    // Process each pending message — napřed texty, pak fotky (fotka umí sníst
    // celý běh, viz poradiZpracovani).
    const results = [];
    for (const message of poradiZpracovani(pendingMessages as any[])) {
      try {
        // Whitelist odesílatelů — do aplikace smí projít jen zprávy ze skupiny
        // „Objednávky pivovar" (webhook jiné zprávy už ani neuloží). Starší
        // zprávy od nepovolených odesílatelů označíme 'ignored', aby neležely
        // v aplikaci jako 'pending' a nezvětšovaly počítadlo.
        if (!isSenderAllowed(message)) {
          await safeUpdateMessage(
            supabase,
            message.id,
            {
              status: "ignored",
              error_message: "Odesílatel není povolený (povolena je jen skupina Objednávky pivovar)",
            },
            "pending"
          );
          results.push({
            id: message.id,
            status: "ignored",
            reason: "sender not allowed",
          });
          continue;
        }

        // ✅ Vlastní hlášení appky o vytvořené objednávce (whatsapp-send-order),
        // ozvěnou vrácené jako from_me zpráva do téže skupiny — bez týhle
        // pojistky by AI přečetla objednávku, kterou appka sama nahlásila,
        // jako DALŠÍ novou objednávku a čekala by v Kontrole na potvrzení.
        // Z provozu 24. 9. 2026: „uz se mi to stalo, ze ve vice obednavek
        // sem potvrdil i obednavku vytvorenou aplikaci a pak sem ji tam
        // mel 2x."
        if (jeVlastniHlaseniObjednavky(message.message_text, !!message.from_me)) {
          await safeUpdateMessage(
            supabase,
            message.id,
            {
              status: "ignored",
              error_message: "Vlastní hlášení appky o už vytvořené objednávce — není to nová objednávka",
            },
            "pending"
          );
          results.push({
            id: message.id,
            status: "ignored",
            reason: "own order confirmation echo",
          });
          continue;
        }

        // ⏱️ Vejde se čtení téhle zprávy ještě do tohohle běhu? Když ne, vrátí
        // se do fronty a přečte ji další běh (cron do 3 minut, otevřená appka
        // hned). Bez toho by server běh ukončil uprostřed čtení (HTTP 546)
        // a zpráva by zůstala viset „ve zpracování".
        if (casProCteni({ ubehloMs: Date.now() - zacatekBehu, fotka: !!message.media_url }) === null) {
          await safeUpdateMessage(supabase, message.id, { status: "pending", error_message: message.error_message ?? null }, "pending");
          results.push({ id: message.id, status: "skipped", reason: "no time left in this run" });
          continue;
        }

        // Načteme CELOU předešlou konverzaci ze stejné skupiny/chatu (chat_id) před
        // touto zprávou. Uživatel na předchozí objednávku často ODPOVÍDÁ — odpověď
        // navazuje na původní zprávu, takže AI musí vidět VŠECHNY předchozí zprávy
        // až k té původní (poslední odpověď může obsahovat finální úpravu objednávky).
        // Okno a maximální počet zpráv jsou konfigurovatelné env proměnnými.
        const contextMaxDays = Math.max(1, Number(Deno.env.get("CONTEXT_MAX_DAYS") || 7) || 7);
        const contextMaxMessages = Math.max(1, Number(Deno.env.get("CONTEXT_MAX_MESSAGES") || 200) || 200);
        let chatContext: Array<{
          sender: string;
          date: string | null;
          text: string;
          fromMe: boolean;
        }> = [];
        if (message.chat_id) {
          const since = new Date(
            new Date(message.created_at).getTime() - contextMaxDays * 24 * 60 * 60 * 1000
          ).toISOString();
          const { data: contextData } = await supabase
            .from("whatsapp_incoming")
            .select("id, sender_name, participant_name, message_timestamp, message_text, from_me, created_at")
            .eq("chat_id", message.chat_id)
            .lt("created_at", message.created_at)
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(contextMaxMessages);

          if (contextData && contextData.length > 0) {
            chatContext = [...contextData].reverse().map((m: any) => ({
              // Skutečné jméno pisatele (participant_name) má přednost — když text
              // zprávy říká "pro mě", je odběratelem PRÁVĚ tento odesílatel.
              sender: m.participant_name || m.sender_name,
              date: m.message_timestamp ?
                    new Date(m.message_timestamp).toISOString().split('T')[0] :
                    null,
              text: m.message_text,
              fromMe: !!m.from_me
            }));
          }
        }

        // Celá konverzace v jednom textu — readback kontrola čtení ji používá,
        // protože raw_line položky může pocházet z PŘEDCHOZÍ zprávy, na kterou
        // se v poslední zprávě odpovídá.
        const contextReadbackText = [
          ...chatContext.map((m) => m.text),
          message.message_text,
        ].filter(Boolean).join("\n");

        // 📷 Fotka v příloze → stáhneme ji a pošleme AI, aby objednávku přečetla
        // i z fotky (Gemini vision). Selhání jen zalogujeme — text se zpracuje taky.
        let imageBase64: string | null = null;
        let imageMimeType: string | null = null;
        if (message.media_url) {
          try {
            if (!isAllowedMediaUrl(message.media_url, supabaseUrl)) {
              throw new Error("Media URL is outside the configured WhatsApp storage bucket");
            }
            const imgResp = await fetch(message.media_url, { redirect: "error" });
            if (imgResp.ok) {
              const declaredLength = Number(imgResp.headers.get("content-length") ?? "0");
              if (Number.isFinite(declaredLength) && declaredLength > MAX_MEDIA_BYTES) {
                throw new Error("WhatsApp media is too large");
              }
              const imgBuf = new Uint8Array(await imgResp.arrayBuffer());
              // Ochrana před moc velkými fotkami (limit requestu edge funkce).
              if (imgBuf.length > 0 && imgBuf.length <= MAX_MEDIA_BYTES) {
                let binary = "";
                const CHUNK = 0x8000;
                for (let i = 0; i < imgBuf.length; i += CHUNK) {
                  binary += String.fromCharCode(...imgBuf.subarray(i, i + CHUNK));
                }
                imageBase64 = btoa(binary);
                imageMimeType = imgResp.headers.get("content-type") || "image/jpeg";
              }
            }
          } catch (e) {
            console.error(`Chyba při stahování fotky zprávy ${message.id}:`, e);
          }
        }

        // ↩️ Je tahle zpráva ODPOVĚĎ, která upravuje dřívější objednávku?
        // Ve skupině se běžně odpovídá „Bez summera", „nakonec 9x30", „plus
        // 3x10 11sv" — dřív z toho vznikla samostatná objednávka pro téhož
        // odběratele, nebo se zpráva zahodila. Párování viz
        // src/lib/whatsappAmendment.ts (findQuotedMessage) — stejná pravidla.
        let amendsOrderId: string | null = null;
        let amendsMessageId: string | null = null;
        let amendedItems: { beer_name: string | null; package_label: string | null; quantity: number }[] = [];
        let amendedPlaceName: string | null = null;
        // Citovaná zpráva, i když sama nezaložila objednávku (amendsOrderId
        // zůstane null) — pořád může nést svého ROZPOZNANÉHO odběratele. Reply
        // typu „60x0,5l. Grep a 40x0,5l. Citrón" na zprávu, kde byl odběratel
        // napsaný, žádnou položku PŮVODNÍ objednávky nemění (není to doplnění
        // ani oprava — je to VLASTNÍ, jinak znějící objednávka), takže
        // amendsOrderId správně zůstává null. Ale bez odběratele z citace se
        // založí jako „Neznámý odběratel", ačkoli appka přesně ví, na koho
        // odpovídá (z provozu 17. 9. 2026: odpověď na Radkovu zprávu).
        let quotedPlaceId: string | null = null;
        let quotedPlaceName: string | null = null;

        if (message.quoted_text) {
          if (normCitace(message.quoted_text).length >= 3) {
            const { data: drivejsi } = await supabase
              .from("whatsapp_incoming")
              .select("id, created_at, message_text, status, imported_order_id, parsed_place_id, parsed_place_name")
              .lt("created_at", message.created_at)
              .order("created_at", { ascending: false })
              .limit(200);
            // Ke které zprávě odpověď patří: NEJNOVĚJŠÍ shoda citace. Objednávky
            // se posílají pořád stejným zněním, takže citaci splní i zprávy
            // z minulých týdnů — dřív vyhrála ta, ze které už objednávka vznikla,
            // a odpověď na novou, ještě neschválenou zprávu se napojila na
            // objednávku z minulého týdne. Čekající novější zpráva je teď rodič
            // BEZ objednávky (amendsOrderId zůstane null; po jejím schválení
            // odpověď přepojí kontrola v aplikaci). Jedno pravidlo s aplikací:
            // _shared/citovana-zprava.ts.
            const rodic = vyberRodice(message, drivejsi ?? []);
            if (rodic.zprava) {
              amendsMessageId = rodic.zprava.id;
              amendsOrderId = rodic.objednavkaId;
              if (rodic.ceka) {
                console.log(`Odpověď ${message.id} patří k novější zprávě ${rodic.zprava.id}, která ještě nemá objednávku — nenapojuje se na starší.`);
              }
            }
            const mistoCitace = mistoZCitace(message, drivejsi ?? []);
            if (mistoCitace) {
              quotedPlaceId = mistoCitace.placeId;
              quotedPlaceName = mistoCitace.placeName;
            }
          }
        }

        if (amendsOrderId) {
          const { data: ord } = await supabase
            .from("orders")
            .select("place_id, place_name, status, items:order_items(beer_name, package_label, quantity)")
            .eq("id", amendsOrderId)
            .maybeSingle();
          // Stornovanou objednávku nemá smysl upravovat.
          if (ord && ord.status !== "storno") {
            amendedPlaceName = ord.place_name ?? null;
            amendedItems = (ord.items ?? []) as any[];
            // Skutečně založená objednávka je spolehlivější zdroj odběratele
            // než rozpoznání jedné zprávy — přednost před quotedPlace* výš.
            quotedPlaceId = ord.place_id ?? quotedPlaceId;
            quotedPlaceName = ord.place_name ?? quotedPlaceName;
          } else {
            amendsOrderId = null;
          }
        }

        // Call the existing parse-order-text edge function
        // 🧠 HISTORIE — co už víme z dřívějších objednávek.
        // Posel posílá objednávky pořád pro tytéž hospody a hospoda bere pořád
        // dokola totéž — to je v téhle skupině nejsilnější nápověda a AI ji
        // dosud vůbec neviděla. Slouží jen k ROZHODNUTÍ MEZI VÝKLADY, nikdy
        // k doplnění položek (viz _shared/historie-objednavek.ts).
        //
        // Dotazy jsou ve sdíleném modulu, ne tady: totéž potřebuje i „Přečíst
        // znovu" v aplikaci (whatsappParser.ts) a dvě kopie se vždycky rozešly —
        // právě proto celý _shared/ vznikl.
        const { text: historieText, odberatele: historieOdberatelu } = await nactiHistorii(supabase, {
          odesilatel: message.participant_name || message.sender_name,
          kdy: message.created_at,
        });

        const parseUrl = `${supabaseUrl}/functions/v1/parse-order-text`;

        // Kolik času čtení dostane (načítání výš mohlo chvíli trvat — počítá
        // se znovu) a jak se má číst fotka: čerstvá čeká jen na nejlepší
        // čtení, starší se čte vším (../_shared/opakovani-cteni.ts).
        const casCteniMs = casProCteni({ ubehloMs: Date.now() - zacatekBehu, fotka: !!imageBase64 });
        if (casCteniMs === null) {
          await safeUpdateMessage(supabase, message.id, { status: "pending", error_message: message.error_message ?? null }, "pending");
          results.push({ id: message.id, status: "skipped", reason: "no time left in this run" });
          continue;
        }
        const stariZpravyMs = Date.now() - new Date(message.created_at).getTime();

        const parseBody = {
          maxMs: casCteniMs,
          ...(imageBase64 ? { cteniFotky: rezimCteniFotky(stariZpravyMs), kolo: koloCteni(stariZpravyMs) } : {}),
          rawText: message.message_text,
          beers,
          packages,
          places: places.map(p => p.name),
          opravy: prikladyOprav,
          placeAliases,
          historie: historieText,
          // Když jde o úpravu, dostane AI SOUČASNÝ obsah objednávky a má vrátit
          // VÝSLEDNÝ stav po zapracování odpovědi — ne jen to, co je v odpovědi
          // napsané. Jinak by z „Bez summera" vyšla prázdná objednávka.
          //
          // Ale VRÁCENÍ piva („Vrací jednu plnou 30tku" jako odpověď na
          // potvrzení objednávky) není úprava té objednávky — AI by z
          // „SOUČASNÝ obsah, vrať výsledný stav" spočítala nesmysl (z provozu
          // 21. 9. 2026: prázdné/nesmyslné parsed_items). amendsOrderId níž
          // zůstává nastavený beze změny (posílá se s vrácením propojit),
          // jen se s ním AI netváří jako s úpravou objednávky.
          ...(amendsOrderId && !vypadaJakoVraceni(message.message_text) ? {
            amendOrder: {
              place_name: amendedPlaceName,
              items: amendedItems.map((i) => ({
                beer_name: i.beer_name,
                package_label: i.package_label,
                quantity: Number(i.quantity || 0),
              })),
            },
          } : {}),
          ...(imageBase64 ? { imageBase64, imageMimeType } : {}),
          messages: [
            ...chatContext,
            {
              // Skutečné jméno pisatele má přednost před názvem skupiny — AI tak
              // u "pro mě"/"mi"/"mně" pozná, že odběratelem je tento odesílatel.
              sender: message.participant_name || message.sender_name,
              date: message.message_timestamp ?
                    new Date(message.message_timestamp).toISOString().split('T')[0] :
                    null,
              text: message.message_text,
              fromMe: !!message.from_me,
              // Text zprávy, na kterou tahle odpovídá (WhatsApp "reply"/citace) —
              // jasný signál, KTERÉ dřívější objednávky se odpověď týká, místo
              // hádání podle pořadí zpráv v chatu.
              ...(message.quoted_text ? { quotedText: message.quoted_text } : {})
            }
          ]
        };

        let parseResponse: Response;
        try {
          parseResponse = await fetch(parseUrl, {
            method: "POST",
            // Čtecí funkce si čas hlídá sama (maxMs); tohle je pojistka, kdyby
            // neodpověděla vůbec — běh nesmí čekat přes svůj vlastní čas.
            signal: AbortSignal.timeout(casCteniMs + 6_000),
            headers: {
              "Content-Type": "application/json",
              ...(cronSecretHeader
                ? { "X-Internal-Cron-Secret": cronSecretHeader }
                : { "Authorization": callerAuthorization }),
              "Apikey": Deno.env.get("SUPABASE_ANON_KEY") ?? "",
            },
            body: JSON.stringify(parseBody),
          });
        } catch (err) {
          throw new ChybaCteni(`Čtení neodpovědělo (${err instanceof Error ? err.name : "chyba"})`, null);
        }

        if (!parseResponse.ok) {
          throw new ChybaCteni(`Parse API error: ${parseResponse.status}`, parseResponse.status);
        }

        const parseResult = await parseResponse.json();

        if (parseResult.error) {
          // If AI parsing fails, mark as error (fallback 'pending', ať zpráva
          // neuvízne v 'processing', kdyby selhal i tenhle update).
          await safeUpdateMessage(
            supabase,
            message.id,
            { status: "error", error_message: parseResult.error },
            "pending"
          );

          results.push({
            id: message.id,
            status: "error",
            error: parseResult.error
          });
          continue;
        }

        // Extract parsed items and find place matches
        // Odpověď (citace) bez úpravy objednávky: položky přečtené z textu citace se zahodí
        // (_shared/citace-polozky.ts). U úpravy (amendsOrderId) AI vrací celý výsledný
        // stav, tam raw_line z původní zprávy patří k věci.
        const parsedItems = amendsOrderId
          ? (parseResult.items || [])
          : bezPolozekZCitace(parseResult.items || [], message.message_text, message.quoted_text);
        let parsedPlaceId: string | null = null;
        let parsedPlaceName: string | null = null;

        // Try to match place from parsed items, top-level place_name (stejné
        // ladění jako u čtení z fotek), nebo celý text zprávy. Odesílatel se
        // jako odběratel NIKDY nepoužívá — je to jen posel. Proto vyřadíme
        // kandidáty odpovídající jménu odesílatele a z textu zprávy odstraníme
        // jeho jméno (např. pozdrav "Ahoj, tady Miláček" nesmí zastínit
        // skutečného odběratele "U Dubu"). O výběr se stará resolvePlace
        // (../_shared/place-match.ts): nejdřív zkusí DATABÁZI odběratelů
        // (matchPlaceSafely), a když tam nic není, ale AI přesto přečetla
        // jméno přímo z textu (nový odběratel, v katalogu ještě není), použije
        // se jako nezávazný název — MÍSTO "Neznámý odběratel". Z provozu
        // 9. 9. 2026: "objednávka pro Tomáše od Marušky" (Maruška posílá,
        // Tomáš objednává) dřív skončila jako Neznámý odběratel, přestože
        // "Tomáš" bylo v textu jasně napsané.
        const topLevelPlaceName: string | null = parseResult.place_name || null;
        const firstItemPlaceName: string | null =
          (parsedItems.length > 0 && parsedItems[0].place_name) || null;

        // Jméno odesílatele (posla) se normálně nikdy nepoužije jako odběratele.
        // VÝJIMKA: když text zprávy říká "pro mě"/"mi"/"mně"/"pro mne" (objednávka
        // pro pisatele), je odběratelem PRÁVĚ odesílatel (jeho participant_name
        // nebo sender_name).
        const wantsOwnOrder = textWantsOwnOrder(message.message_text);
        const senderNormPlace = normPlaceName(
          message.participant_name || message.sender_name
        );
        const isSameAsSender = (name: string | null | undefined): boolean =>
          !!name &&
          !!senderNormPlace &&
          normPlaceName(name) === senderNormPlace;

        // Z textu zprávy odstraníme jméno odesílatele, aby nemohlo zastínit
        // odběratele, který je napsaný uvnitř zprávy.
        const cleanTextForPlace = stripSenderName(
          message.message_text,
          message.participant_name || message.sender_name
        );

        // ↩️ UKOTVENÍ jména smí vycházet i z CITOVANÉ zprávy. `matchPlaceSafely`
        // požaduje, aby jméno bylo opravdu ve zprávě (jinak by ho AI mohla vymýlet)
        // — jenže u ODPOVĚDI je odběratel napsaný v té zprávě, na kterou se
        // odpovídá, ne v odpovědi samé. Bez tohohle „Radek: ..." v citaci a holyčké
        // „60x0,5l. Grep" v odpovědi skončilo jako neznámý odběratel, i když AI
        // „Radek" přečetla správně (z provozu 17. 9. 2026). Citace je skutečný text
        // zprávy, ne vymyšlený text — ukotvit se o ni proto smí.
        const ukotveniText = stripSenderName(
          [message.message_text, message.quoted_text].filter(Boolean).join('\n'),
          message.participant_name || message.sender_name
        );

        const jePlatnyKandidat = (c: string | null | undefined): c is string => {
          if (!c || c.trim().length === 0) return false;
          // "pro mě" → odesílatel je platný odběratel (nesmíme ho zahodit).
          if (wantsOwnOrder) return true;
          return !isSameAsSender(c);
        };

        // K PÁROVÁNÍ S KATALOGEM zkusíme i celý vyčištěný text zprávy —
        // chytí to i případ, kdy AI jméno odběratele nevrátila do vlastního
        // pole, ale v textu je (shoda podstatných slov, viz matchPlaceSafely).
        const matchCandidates = [
          firstItemPlaceName,
          topLevelPlaceName,
          cleanTextForPlace,
        ].filter(jePlatnyKandidat);

        // PRO NEZÁVAZNÝ NÁZEV (když katalog nic nenajde) se celý text zprávy
        // nesmí použít — to není jméno, ale odstavec. Jen strukturovaná pole
        // od AI (viz resolvePlace v ../_shared/place-match.ts).
        const freeformCandidates = [firstItemPlaceName, topLevelPlaceName].filter(jePlatnyKandidat);

        // "pro mě" bez jména v textu (typický případ): ukotvením není výskyt
        // jména odesílatele v textu (to by skoro nikdy nebylo, jméno se naopak
        // z textu odstraňuje), ale sama fáze "pro mě" — viz matchOwnOrderPlace
        // v ../_shared/place-match.ts. Díky tomu odesílatel "Petr Bednář" najde
        // odběratele "petr", i když se v textu zprávy vůbec nevyskytuje
        // (z provozu 16. 9. 2026: "Lucka jede zitra do skoly... pro me prosim").
        const ownOrderCandidate = wantsOwnOrder ? (message.participant_name || message.sender_name) : null;
        // 🗣️ Záloha, když AI jméno nevrátila: „Na pristi tyden na Patejdovku:" /
        // „pro Pohodu" přímo ve VLASTNÍM textu zprávy (ne v citaci) — viz
        // _shared/odberatel-z-vety.ts (z provozu 5. 11. 2026: Neznámý odběratel).
        const resolved = resolvePlace(matchCandidates, freeformCandidates, ukotveniText, places, placeAliases, ownOrderCandidate, odberatelZVety(message.message_text));
        parsedPlaceId = resolved.id;
        parsedPlaceName = resolved.name;

        // ↩️ Zpráva sama žádného odběratele nejmenuje, ale je to ODPOVĚĎ na
        // zprávu, která ho měla (viz quotedPlaceId/quotedPlaceName výš) —
        // zdědit ho. Bez tohohle appka zprávu jako „60x0,5l. Grep a
        // 40x0,5l. Citrón" v odpovědi na Radkovu objednávku založila jako
        // Neznámého odběratele, i když appka přesně ví, komu ta odpověď
        // patří (z provozu 17. 9. 2026). Vlastní odběratel v téhle zprávě
        // (matchCandidates) má vždy přednost — zdědění platí jen jako záloha.
        if (!parsedPlaceId && !parsedPlaceName && !wantsOwnOrder && (quotedPlaceId || quotedPlaceName)) {
          parsedPlaceId = quotedPlaceId;
          parsedPlaceName = quotedPlaceName;
        }

        // 🧠 Ani text, ani citace odběratele neurčily — poslední nápověda je
        // HISTORIE. Prompt (ODBERATEL_A_HISTORIE v ../_shared/order-rules.ts) AI
        // říká, že v takovém případě má vzít odběratele, pro kterého tenhle
        // odesílatel objednává pořád — a `odberatelZHistorie` pak ověří, že to
        // jméno v jeho historii OPRAVDU je. Co AI vrátí mimo ten seznam, se
        // zahodí: objednávka u špatného zákazníka je horší než neznámý odběratel.
        if (!parsedPlaceId && !parsedPlaceName && !wantsOwnOrder && historieOdberatelu.length > 0) {
          const zHistorie = odberatelZHistorie(
            [firstItemPlaceName, topLevelPlaceName],
            historieOdberatelu,
            places,
            placeAliases,
          );
          if (zHistorie.id || zHistorie.name) {
            parsedPlaceId = zHistorie.id;
            parsedPlaceName = zHistorie.name;
          }
        }

        // „Petr moravcik prodejna" není jiný odběratel než „petr" — když odesílatel
        // má v katalogu odběratele přesně pod svým jménem, platí on (viz
        // preferujExaktniOdberatele v ../_shared/place-match.ts).
        {
          const upraveny = preferujExaktniOdberatele(
            { id: parsedPlaceId, name: parsedPlaceName },
            message.participant_name || message.sender_name,
            places,
            ukotveniText,
          );
          parsedPlaceId = upraveny.id;
          parsedPlaceName = upraveny.name;
        }

        // Extract delivery day/date from message text — nejdřív konkrétní datum
        // (např. "25.8." → objednávka se přesune do týdne 25.8.), pak zítra/dnes,
        // pak název dne.
        let deliveryDay: string | null = null;
        let deliveryDate: string | null = null;

        // „Dnes" zprávy = den, kdy přišla, v Praze — ne čas zpracování v UTC
        // (dřív „zítra" ve zprávě zpracované po půlnoci UTC skočilo o den).
        const dnesZpravy = datumPraha(message.message_timestamp);
        const dateInfo = parseExplicitDate(message.message_text, dnesZpravy);
        const relativni = dateInfo ? null : relativniDen(message.message_text, dnesZpravy);
        if (dateInfo) {
          deliveryDate = dateInfo.dateStr;
          deliveryDay = weekdayCode(dateInfo.dateStr);
        } else {
          if (relativni) {
            // zítra / pozítří / dnes
            deliveryDate = relativni.datum;
            deliveryDay = relativni.den;
          } else {
            const dayPatterns = [
              { regex: /(?:na\s+)?pond[eě]l[ií]/i, code: "po" },
              { regex: /(?:na\s+)?[uú]ter[yý]/i, code: "ut" },
              { regex: /(?:na\s+)?st[rř]ed[auy]/i, code: "st" },
              { regex: /(?:na\s+)?[cč]tvrtek/i, code: "ct" },
              { regex: /(?:na\s+)?p[aá]tek/i, code: "pa" },
              { regex: /(?:na\s+)?sobot[au]/i, code: "so" },
              { regex: /(?:na\s+)?ned[eě]l[ei]/i, code: "ne" },
            ];
            for (const pattern of dayPatterns) {
              if (pattern.regex.test(message.message_text)) {
                deliveryDay = pattern.code;
                break;
              }
            }
            // 📅 „Na příští týden na středu" (14. 10. 2026, Hladík Dobřichovice):
            // středa PŘÍŠTÍHO týdne. Bez dopočtu tady zůstalo datum prázdné
            // a kontrolní okno vzalo nejbližší středu od dneška — tedy dnešek.
            // Datum se vyplní jen u „příští…"; u holého „na středu" ho dál
            // určuje kontrola podle toho, kdy se zpráva schvaluje.
            // Dnešek se bere z času zprávy, podle Prahy (viz _shared/den-zavozu.ts).
            if (deliveryDay && textRikaPristiTyden(message.message_text)) {
              deliveryDate = datumDne(deliveryDay, datumPraha(message.message_timestamp), true);
            }
          }
        }

        // Extract note — řádky, které nevypadají jako položky objednávky,
        // plus klíčová slova (výčep, sklo, etikety…) hledaná v celém textu,
        // plus konkrétní datum zprávy (např. "Datum: 25.8.").
        let note: string | null = null;
        const noteParts: string[] = [];
        const lines = message.message_text.split('\n').map(l => l.trim()).filter(Boolean);
        const noteLines = lines.filter(line => {
          const isGreeting = /^(ahoj|dobrý den|dobry den|zdravim|zdravím|cau|čau|prosím|prosim)/i.test(line);
          const containsItem = /\d+\s*(?:x|ks|keg|l|lity?r|sud)/i.test(line);
          return !isGreeting && !containsItem;
        });
        if (noteLines.length > 0) {
          noteParts.push(noteLines.join('; ').replace(/pro\s+[^;]+/gi, '').trim());
        }

        // Klíčová slova poznámek — i když jsou na stejném řádku jako položky.
        // Pozor: label může být funkce (vrací nalezený text) NEBO statický string
        // (např. 'faktura', 'sleva') — viz použití níže.
        // 🍺 Výčep (pípa, kohout, výčep, chlazení, narážeč) — jedno pravidlo s appkou, kontrolou
        // rezervace a úkoly k závozu (_shared/vycep-z-textu.ts). Dřív tu bylo vlastní,
        // které z „plus pipa jednokohout" nechalo holé „pipa" (druh se ztratil) a „pípu"
        // s diakritikou nepoznalo vůbec.
        const vycepVPoznamce = popisZminkyVycepu(message.message_text);
        if (vycepVPoznamce && !noteParts.some((p) => p.toLowerCase().includes(vycepVPoznamce.toLowerCase()))) {
          noteParts.push(vycepVPoznamce);
        }
        const noteKeywords: { re: RegExp; label: ((m: RegExpMatchArray) => string) | string }[] = [
          { re: /\b(?:pridat\s+|jeste\s+|ještě\s+|a\s+|i\s+|take\s+|také\s+)(?:sklo\b|podtacky\b|podtácky\b)|\bsklenic[eí]?\b/i, label: (m) => m[0].trim() },
          { re: /\bbez\s*etiket\b|\bbez\s*etiket[a]?\b/i, label: 'bez etikety' },
          { re: /\betiket\w*\s*(?:mm|m\b|xxl)?/i, label: (m) => m[0].trim() },
          { re: /\bvratne\s*lahve\b|\bvraceni\s*lahvi\b|\bvratné\s*lahve\b|\bvrácení\s*lahví\b/i, label: 'vrácení lahví' },
          { re: /\bzaplaceno\b|\bplaceno\b/i, label: 'zaplaceno' },
          { re: /\bfaktur/i, label: 'faktura' },
          { re: /\bsleva\b/i, label: 'sleva' },
          { re: /\bspotak(y)?\b/i, label: (m) => m[0].trim() },
        ];
        for (const kw of noteKeywords) {
          const m = message.message_text.match(kw.re);
          if (m) {
            // label je buď funkce (zpracuje nalezený match) nebo statický string
            const t = (typeof kw.label === 'function' ? kw.label(m) : kw.label).trim();
            if (t && !noteParts.some((p) => p.toLowerCase().includes(t.toLowerCase()))) noteParts.push(t);
          }
        }

        // Konkrétní datum (např. "25.8.") se zapíše do poznámky.
        if (dateInfo) {
          const dnote = `Datum: ${dateInfo.display}`;
          if (!noteParts.some((p) => p.includes(dnote) || p.includes(dateInfo.dateStr))) noteParts.push(dnote);
        }

        note = noteParts.filter(Boolean).join('; ') || null;
        if (note && note.length < 3) note = null;

        // Spárovat položky s katalogem (beer_id, pkg_id) podle názvu/stupně/balení,
        // aby objednávka odkazovala na skutečná piva a obaly.
        // Odpověď upravující objednávku: AI dostala současný obsah a vrací
        // VÝSLEDNÝ stav celé objednávky, ne jen to, co zpráva říká.
        const jeVyslednyStav = !!amendsOrderId && !vypadaJakoVraceni(message.message_text);
        // 🍾 Lahve/bedny bez udané velikosti („5 beden světlého"): rozhodne, co
        // odběratel bere — viz ../_shared/zvyk-lahve.ts. Dotaz jen když je potřeba.
        // Velikost, kterou uživatel odběrateli výslovně naučil, má přednost před zvykem z historie.
        const mistoOprav = { placeId: parsedPlaceId, placeName: parsedPlaceName };
        const jeOLahvich = (item: any) => jeLahevBezObjemu(item.raw_line) || /0[.,](?:33|5)/.test(String(item.package_label || ""));
        const lahevOdberatele = lahevZOprav(nauceneOpravy, mistoOprav, packages as any[])
          ?? (parsedItems.some(jeOLahvich)
            ? await nactiZvykLahve(supabase, { placeId: parsedPlaceId, placeName: parsedPlaceName, kdy: message.created_at, packages })
            : null);
        // 🍺 Nadpis piva nad řádky bez piva („Winter" a pod ním „3x 30l keg"; 8. 12. 2026 z toho
        // vyšla 12° Světlá) — viz _shared/nadpisy-piv.ts. Jen u textu: u fotky jsou řádky z přepisu
        // a zpráva má jiný tvar. Stejné pravidlo používá kontrola čtení v appce.
        const pivaZNadpisuZpravy = message.media_url ? [] : pivaZNadpisu(parsedItems, message.message_text, beers as any[], aliasMap);
        const itemsForStorage = parsedItems.map((item: any, poradiPolozky: number) => {
          // Řádek výsledného stavu, ke kterému AI přiložila text CITOVANÉ zprávy
          // (jen ho opakuje, nebo v něm odpověď něco změnila): platí pivo od AI,
          // ne jméno vyčtené z původní zprávy — ta může jmenovat víc piv
          // (17. 11. 2026, Malešice: „Jantar" z druhého řádku citace se propsal
          // i do sudů 12° Světlé; viz _shared/beer-match.ts).
          const zCitace = jeVyslednyStav && radekJeZCitace(item.raw_line, message.message_text, message.quoted_text);
          const polozka = zCitace ? { ...item, z_citace: true } : item;
          // 🧠 Naučená oprava pro tenhle řádek u tohohle odběratele (zaškrtnuté
          // „Naučit") — vyplněné je jen to, co uživatel tehdy opravil.
          const oprava = zCitace ? null : najdiOpravu(nauceneOpravy, mistoOprav, item.raw_line);
          // Pořadí: výslovně naučená oprava → pivo z nadpisu nad řádkem → běžné párování. Řádek
          // z citace nadpis nemá sám od sebe: v textu odpovědi není (radekJeZCitace to vyžaduje),
          // takže mu pivaZNadpisu nic nepřiřadí.
          const beerId = oprava?.beer_id ?? pivaZNadpisuZpravy[poradiPolozky] ?? matchBeerId(polozka, beers, aliasMap);
          // Obal: co v řádku stojí výslovně („15l", „0,33"), přebije i obal od AI
          // i naučenou opravu — kromě řádku z citace, kde ho odpověď mohla změnit
          // (stejně jako pivo).
          const pkgId = obalVyslovneVRadku(polozka, packages)
            ?? oprava?.package_id
            ?? matchPackageId(polozka, packages, aliasMap, { lahevOdberatele });
          // ⚠️ beer_name MUSÍ odpovídat beer_id. Dřív se určovaly dvěma
          // nezávislými cestami (id párováním s katalogem, název od AI) a nic
          // je nesrovnávalo — 25. 8. 2026 tak vznikla položka s beer_id
          // 10° Desítky a beer_name "11° Světlá": obsluha na obrazovce viděla
          // jedenáctku, do objednávky se ale založila desítka. Rozhoduje
          // beer_id (páruje se s původním textem zákazníka, ne s tím, co si
          // přečetla AI) a název se k němu dopočítá z katalogu.
          const beer = beerId ? (beers as any[]).find((b) => b.id === beerId) : null;
          const pkg = pkgId ? (packages as any[]).find((p) => p.id === pkgId) : null;
          return {
            beer_id: beerId,
            pkg_id: pkgId,
            qty: item.quantity || null,
            degree: item.degree || null,
            beer_name: beer?.name ?? item.beer_name ?? null,
            package_label: pkg?.label ?? item.package_label ?? null,
            raw_line: item.raw_line || null,
            // Výsledný stav (viz jeVyslednyStav výš). Aplikace to pozná podle
            // téhle značky a „plus 1x50" k objednávce nepřičte celou odpověď
            // znovu (12. 10. 2026: Malešice 2x50 + „ještě plus 1x50l" dalo 5x50
            // a zdvojené všechny ostatní řádky).
            ...(jeVyslednyStav ? { plny_stav: true } : {}),
          };
        });

        // 📷 Fotka: řádky přepisu, které AI nevložila do položek, se doplní
        // (12. 10. 2026: z 22 přečtených řádků skončilo v položkách 13).
        // Pořadí jako na fotce, doplněné řádky na svém místě (poradiPodlePrepisu).
        const poradi = message.media_url
          ? poradiPodlePrepisu(parseResult.raw_text, itemsForStorage as any, { beers: beers as any, packages: packages as any, aliasMap })
          : [];
        const doplneno = poradi.filter((r) => r.nova);
        if (poradi.length) {
          const serazene = poradi.map((r) => (r.nova ? (r.nova as any) : itemsForStorage[r.index!]));
          itemsForStorage.splice(0, itemsForStorage.length, ...serazene);
        }
        const otazkyZpravy: string[] = Array.isArray(parseResult?.otazky) ? [...parseResult.otazky] : [];
        // Fotku nepřečetl Gemini, ale slabší čtení — obsluha to má vědět první.
        if (message.media_url && parseResult?._zalozni === true) {
          otazkyZpravy.unshift(UPOZORNENI_ZALOZNI_CTENI);
          // A proč ji Gemini nepřečetl, ať jde dohledat (app_errors): do 2. 12. 2026
          // to u zpráv z WhatsAppu nezůstalo nikde. Zápis je jen stopa — když se
          // nepovede, zpráva se zpracuje dál.
          try {
            const { error: chybaStopy } = await supabase.from("app_errors").insert({
              druh: "odchycena",
              obrazovka: "whatsapp-auto-parse",
              zprava: hlaseniZaloznihoCteniFotky(parseResult),
            });
            if (chybaStopy) console.warn("whatsapp-auto-parse: stopa o záložním čtení se nezapsala:", chybaStopy.message);
          } catch (e) {
            console.warn("whatsapp-auto-parse: stopa o záložním čtení se nezapsala:", e instanceof Error ? e.message : e);
          }
        }
        if (doplneno.length) {
          otazkyZpravy.push(`Z přepisu fotky se doplnilo ${doplneno.length} řádků, které AI nevložila do položek — zkontroluj je (jsou na svém místě podle fotky).`);
        }

        // „Nx 11 12°" z ručního písma = 1l, nebo 1,5l? Z textu se to nepozná
        // (AI čte obojí jako „11") — obal 1 l je výchozí, obsluha se na to zeptá.
        const nejasnyLitr = itemsForStorage.filter((i: any) => jeLitrPsanyJakoJedenact(i.raw_line || "") && /(?:^|\s)\d{1,3}\s*x\s+11\s/i.test(i.raw_line || "")).length;
        if (nejasnyLitr) {
          otazkyZpravy.push(`${nejasnyLitr} řádků má ručně psaný objem „11" — dosadil jsem PET 1 l, ale může to být i 1,5 l. Porovnej s fotkou.`);
        }

        // ✅ Zdroj objednávek je jediná WhatsApp skupina „Objednávky pivovar"
        // (whitelist odesílatelů — webhook jiné zprávy neuloží). Všechny zprávy
        // z ní jsou objednávky, takže se uloží jako 'parsed' a v aplikaci se
        // zobrazí ke schválení — i když AI z textu nepřečetla žádnou položku
        // (chybějící položky se doplní ručně v kontrolním modálu).

        // Update message with parsed data — když se uložení nepovede (např.
        // chybějící sloupec v DB), zpráva skončí ve stavu 'error' s popisem
        // chyby a NIKDY neuvízne v 'processing' (původní tichý bug).
        const { ok: storeOk, error: storeError } = await safeUpdateMessage(
          supabase,
          message.id,
          {
            status: "parsed",
            error_message: null, // smaže případnou starou chybu z minulého pokusu
            parsed_place_id: parsedPlaceId,
            parsed_place_name: parsedPlaceName,
            parsed_delivery_day: deliveryDay,
            parsed_delivery_date: deliveryDate,
            parsed_note: note,
            parsed_raw_text: parseResult.raw_text || null,
            parsed_items: itemsForStorage,
            // ❓ Otázky AI k téhle zprávě — uklidí se do kontroly objednávky,
            // ať obsluha ví, co si model nebyl jistý, místo aby to uhádl.
            // POZOR na název proměnné: odpověď z parse-order-text je
            // `parseResult`. Od 18. 9. 2026 tu stálo `parsedData`, což v téhle
            // funkci neexistuje — každá zpráva tak spadla na ReferenceError
            // („parsedData is not defined"), skončila ve stavu 'error' a
            // musela se číst ručně. Nezachytil to ani typescript (funkce se
            // nekontrolují s appkou), ani test — proto `deno check` v CI.
            parsed_otazky: otazkyZpravy,
            // U fotoobjednávek nemá kontrola čtení (diff popisku zprávy vs.
            // přepisu fotky) smysl — popisek typu "Maneo" nikdy neobsahuje
            // text položek, takže by vždy hlásil nesoulady. Tam kontrolu
            // řeší UI tlačítko "Zkontrolovat fotku a potvrdit" u konkrétní
            // zprávy, ne tenhle textový diff.
            readback_unmatched_count: message.media_url
              ? 0
              : readbackUnmatchedCount(itemsForStorage, contextReadbackText),
            // Odpověď, která upravuje dřívější objednávku — kontrola pak
            // nabídne úpravu té objednávky místo založení nové.
            amends_order_id: amendsOrderId,
            amends_message_id: amendsMessageId,
          },
          "error"
        );
        if (!storeOk) {
          results.push({
            id: message.id,
            status: "error",
            error: storeError,
          });
          continue;
        }

        results.push({
          id: message.id,
          status: "parsed",
          place_id: parsedPlaceId,
          place_name: parsedPlaceName,
          items_count: parsedItems.length,
        });

      } catch (error: any) {
        console.error(`Error processing message ${message.id}:`, error);

        // Dočasná chyba čtení (AI přetížená, server čtení ukončil — 546, síť)
        // → zpráva zůstane čekat a za pár minut se zkusí znovu. Jen první
        // hodinu — pak 'error' a „Znovu parsovat" ručně. Pravidla jsou
        // v ../_shared/opakovani-cteni.ts (12. 10. 2026: „ať to zkouší
        // víckrát, po nějaké době"; 17. 11. 2026: 546 se neopakovalo vůbec).
        // Jiná chyba (pád v téhle funkci, špatný požadavek) = 'error' hned.
        const ted = Date.now();
        const poChybe = error instanceof ChybaCteni
          ? poChybeCteni({
            status: error.status,
            chyba: error.message,
            stariMs: ted - new Date(message.created_at).getTime(),
            ted,
          })
          : { status: "error" as const, error_message: error?.message || "Unknown processing error" };
        await safeUpdateMessage(supabase, message.id, poChybe, "pending");

        results.push({
          id: message.id,
          status: "error",
          error: error.message
        });
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Processed ${results.length} messages`,
        matcher_version: 4,
        results,
        summary: {
          parsed: results.filter(r => r.status === "parsed").length,
          ignored: results.filter(r => r.status === "ignored").length,
          skipped: results.filter(r => r.status === "skipped").length,
          error: results.filter(r => r.status === "error").length,
          total: results.length
        }
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err: any) {
    console.error("Unexpected error:", err);
    return new Response(
      JSON.stringify({
        error: "Internal server error",
        details: err?.message || String(err)
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
