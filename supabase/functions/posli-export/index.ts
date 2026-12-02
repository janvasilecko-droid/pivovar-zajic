import { createClient } from "npm:@supabase/supabase-js@2";
import { readJsonWithLimit, requireApprovedUser } from "../_shared/require-user.ts";
import { TYP_XLSX, slozZpravu } from "../_shared/email-zprava.ts";
import { SmtpChyba, posliPresSmtp, type SpojeniSmtp } from "../_shared/smtp.ts";
import {
  KLIC_HESLA, KLIC_NASTAVENI, hlaskaChybySmtp, nactiNastaveni, predmetExportu, srovnejHeslo, textExportu, zkontrolujNastaveni,
  type NastaveniExportu,
} from "../_shared/export-email.ts";

/**
 * 📧 Export do Excelu → e-mail účetní a majiteli.
 *
 * Majitel 2. 12. 2026: „udělej tam tlačítko rovnou odeslat email, ať to
 * nemusím ukládat, ale rovnou poslat na mail účetní a sobě". Prohlížeč
 * přílohu poslat neumí, takže sešit (base64) přijde sem a odejde přes
 * poštovní server majitelovy schránky (SMTP, port 465 — Supabase nepouští
 * 25 ani 587). Nastavení a heslo pro aplikace leží v app_secrets; heslo se
 * nikdy nevrací.
 *
 * Akce (POST JSON { akce, … }):
 *   stav     — kdo smí posílat, vidí Komu a Kopie; admin i schránku a server
 *   nastav   — jen admin: schránka, server, Komu, Kopie (+ heslo, když se mění)
 *   zkouska  — jen admin: krátký e-mail jen na vlastní schránku (ověří přihlášení)
 *   posli    — sešit { nazev, base64 } za období { od, do } na Komu + Kopie
 *
 * Selhání nese krok, kód a odpověď serveru (bez hesla) a zapíše se do
 * app_errors s obrazovkou „posli-export".
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** Sešit za měsíc má desítky kB; strop s velkou rezervou, ať se nic neposílá omylem obří. */
const MAX_TELO = 10 * 1024 * 1024;

type Telo = {
  akce?: string;
  odesilatel?: string;
  server?: string;
  komu?: string | string[];
  kopie?: string | string[];
  heslo?: string;
  soubor?: { nazev?: string; base64?: string };
  od?: string;
  do?: string;
  listy?: string[];
  radku?: number;
};

const jeDen = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Otevře spojení s TLS od začátku (port 465) a obalí ho pro rozhovor v _shared/smtp.ts. */
async function pripoj(server: string, port: number): Promise<SpojeniSmtp> {
  let casovac: ReturnType<typeof setTimeout> | undefined;
  const pripojeni = Deno.connectTls({ hostname: server, port });
  const vyprsi = new Promise<never>((_, odmitni) => {
    casovac = setTimeout(() => odmitni(new Error(`server ${server}:${port} neodpověděl do 15 s`)), 15000);
  });
  // TLS se dojedná hned tady (handshake), ne až při prvním čtení — špatný
  // certifikát nebo server bez TLS je pak chyba připojení s jasným důvodem.
  const conn = await Promise.race([
    pripojeni.then(async (c) => { await c.handshake(); return c; }),
    vyprsi,
  ]).finally(() => clearTimeout(casovac));
  const bufer = new Uint8Array(16384);
  return {
    async cti() {
      const n = await conn.read(bufer);
      return n === null ? null : bufer.slice(0, n);
    },
    async pis(data: Uint8Array) {
      let odeslano = 0;
      while (odeslano < data.length) odeslano += await conn.write(data.subarray(odeslano));
    },
    zavri() {
      try { conn.close(); } catch { /* už zavřené */ }
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Jen POST." });

  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

  const zapisChybu = async (zprava: string) => {
    try {
      await supabase.from("app_errors").insert({ druh: "odchycena", obrazovka: "posli-export", zprava: zprava.slice(0, 1000) });
    } catch { /* záznam chyby nesmí shodit odpověď */ }
  };

  try {
    const auth = await requireApprovedUser(req, supabase, corsHeaders, { bucket: "posli-export", limit: 30, windowSeconds: 600 });
    if (!auth.ok) return auth.response;

    let telo: Telo;
    try {
      telo = await readJsonWithLimit<Telo>(req, MAX_TELO);
    } catch (e) {
      return json(413, { error: e instanceof Error ? e.message : "Požadavek se nepodařilo přečíst." });
    }

    const { data: profil } = await supabase.from("profiles").select("role, display_name").eq("id", auth.user.id).maybeSingle();
    const jeAdmin = profil?.role === "admin";

    const { data: radky, error: chybaCteni } = await supabase.from("app_secrets").select("key, value").in("key", [KLIC_NASTAVENI, KLIC_HESLA]);
    if (chybaCteni) return json(500, { error: `Nastavení e-mailu se nepodařilo načíst: ${chybaCteni.message}` });
    const hodnota = (klic: string) => (radky ?? []).find((r: { key: string }) => r.key === klic)?.value ?? null;
    let nastaveni: NastaveniExportu | null = nactiNastaveni(hodnota(KLIC_NASTAVENI));
    const heslo = srovnejHeslo(hodnota(KLIC_HESLA));

    const stav = () => ({
      nastaveno: !!nastaveni && heslo.length > 0,
      komu: nastaveni?.komu ?? [],
      kopie: nastaveni?.kopie ?? [],
      ...(jeAdmin ? { odesilatel: nastaveni?.odesilatel ?? "", server: nastaveni?.server ?? "", maHeslo: heslo.length > 0, jeAdmin: true } : { jeAdmin: false }),
    });

    const akce = telo.akce ?? "stav";

    if (akce === "stav") return json(200, stav());

    if (akce === "nastav") {
      if (!jeAdmin) return json(403, { error: "Nastavení e-mailu mění jen správce." });
      const r = zkontrolujNastaveni(telo);
      if (!r.ok) return json(400, { error: r.chyba });
      const ted = new Date().toISOString();
      const zapisy: { key: string; value: string; updated_at: string }[] = [{ key: KLIC_NASTAVENI, value: JSON.stringify(r.nastaveni), updated_at: ted }];
      const noveHeslo = srovnejHeslo(telo.heslo);
      if (noveHeslo) zapisy.push({ key: KLIC_HESLA, value: noveHeslo, updated_at: ted });
      else if (!heslo) return json(400, { error: "Vyplň heslo pro aplikace (u Gmailu: https://myaccount.google.com/apppasswords)." });
      const { error } = await supabase.from("app_secrets").upsert(zapisy, { onConflict: "key" });
      if (error) return json(500, { error: `Nastavení se nepodařilo uložit: ${error.message}` });
      nastaveni = r.nastaveni;
      return json(200, { ...stav(), maHeslo: true, nastaveno: true });
    }

    if (akce !== "zkouska" && akce !== "posli") return json(400, { error: `Neznámá akce „${akce}".` });
    if (!nastaveni || !heslo) {
      return json(409, { error: "E-mail ještě není nastavený — nastaví ho správce v Exportu do Excelu (Nastavit e-mail)." });
    }

    const kdo = String(profil?.display_name ?? "").trim();
    let zprava: string;
    let prijemci: string[];
    if (akce === "zkouska") {
      if (!jeAdmin) return json(403, { error: "Zkušební e-mail posílá jen správce." });
      prijemci = [nastaveni.odesilatel];
      zprava = slozZpravu({
        od: nastaveni.odesilatel, odJmeno: "Pivovar Zajíc", komu: prijemci,
        predmet: "Zkouška e-mailu z aplikace Pivovar Zajíc",
        text: `Tohle je zkouška z aplikace Pivovar Zajíc.\n\nPřihlášení ke schránce funguje — sešit z Exportu do Excelu půjde na: ${[...nastaveni.komu, ...nastaveni.kopie].join(", ")}.`,
      });
    } else {
      const soubor = telo.soubor ?? {};
      const nazev = String(soubor.nazev ?? "").trim();
      const base64 = String(soubor.base64 ?? "").replace(/\s+/g, "");
      if (!/^[^\\/:*?"<>|\r\n]{1,120}\.xlsx$/i.test(nazev)) return json(400, { error: "Chybí název sešitu (.xlsx)." });
      if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return json(400, { error: "Sešit chybí nebo je poškozený." });
      if (!jeDen(telo.od) || !jeDen(telo.do)) return json(400, { error: "Chybí období (od–do)." });
      const listy = Array.isArray(telo.listy) ? telo.listy.map((l) => String(l).slice(0, 60)).slice(0, 20) : [];
      const radku = Number.isFinite(Number(telo.radku)) ? Math.max(0, Math.round(Number(telo.radku))) : 0;
      const predmet = predmetExportu(telo.od, telo.do);
      prijemci = [...nastaveni.komu, ...nastaveni.kopie];
      zprava = slozZpravu({
        od: nastaveni.odesilatel, odJmeno: "Pivovar Zajíc", komu: nastaveni.komu, kopie: nastaveni.kopie,
        predmet, text: textExportu(predmet, listy, radku, kdo || undefined),
        prilohy: [{ nazev, typ: TYP_XLSX, base64 }],
      });
    }

    let spojeni: SpojeniSmtp;
    try {
      spojeni = await pripoj(nastaveni.server, nastaveni.port);
    } catch (e) {
      const proc = e instanceof Error ? e.message : String(e);
      await zapisChybu(`Export e-mailem: připojení k ${nastaveni.server}:${nastaveni.port} selhalo | ${proc}`);
      return json(502, { error: `Nepodařilo se připojit k poštovnímu serveru ${nastaveni.server} (port ${nastaveni.port}): ${proc}`, krok: "pripojeni" });
    }

    try {
      const vysledek = await posliPresSmtp(spojeni, {
        uzivatel: nastaveni.odesilatel, heslo, od: nastaveni.odesilatel, prijemci, zprava,
      });
      return json(200, { ok: true, prijemci, odpoved: vysledek.odpoved });
    } catch (e) {
      if (e instanceof SmtpChyba) {
        await zapisChybu(`Export e-mailem (${akce}): ${e.krok} ${e.kod ?? "-"} ${e.odpoved}${e.adresa ? ` | ${e.adresa}` : ""}`);
        return json(502, { error: hlaskaChybySmtp(e, nastaveni.server), krok: e.krok, kod: e.kod, odpoved: e.odpoved });
      }
      throw e;
    }
  } catch (e) {
    const proc = e instanceof Error ? e.message : String(e);
    await zapisChybu(`Export e-mailem: ${proc}`);
    return json(500, { error: `Odeslání se nepovedlo: ${proc}` });
  }
});
