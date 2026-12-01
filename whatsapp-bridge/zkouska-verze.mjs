#!/usr/bin/env node
/**
 * 🧪 Zkouška NANEČISTO: přijme WhatsApp verzi klienta, kterou most hlásí?
 *
 * Vznikla 1. 12. 2026, kdy WhatsApp začal odmítat verzi zabudovanou v knihovně
 * (kód 405) a z provozu nebylo poznat proč. Skript otevře spojení s ČERSTVÝMI,
 * nikdy nespárovanými údaji vytvořenými v paměti a podívá se, co WhatsApp
 * odpoví: nabídne QR (verzi přijímá), nebo spojení zavře (a s jakým kódem).
 *
 * Bezpečné: nesahá do databáze, nečte session z `whatsapp_session`, nic
 * nepáruje, QR nevypisuje a po první odpovědi spojení zavře. Běžící most
 * neruší (jde o jinou, novou identitu).
 *
 * Použití (v whatsapp-bridge/, po `npm ci --omit=dev --ignore-scripts`):
 *   npm run zkouska-verze                # tak, jak se připojuje most (verze z webu)
 *   npm run zkouska-verze -- --zaloha    # web schválně vypnutý → záložní verze z kódu
 *   npm run zkouska-verze -- --knihovna  # jen verze zabudovaná v knihovně
 *
 * Za proxy (HTTPS_PROXY) pusť Node s NODE_USE_ENV_PROXY=1, ať přes ni jde
 * i zjištění verze z webu.
 */
import makeWASocket, { initAuthCreds, DEFAULT_CONNECTION_CONFIG } from '@whiskeysockets/baileys';
import pino from 'pino';
import { zjistiVerziWa, verzeText } from './lib/verzeWa.js';
import { poZavreni } from './lib/oziveni.js';

const rezim = process.argv.includes('--knihovna') ? 'knihovna' : process.argv.includes('--zaloha') ? 'zaloha' : 'web';
const t0 = Date.now();
const cas = () => `[${((Date.now() - t0) / 1000).toFixed(1)} s]`;

// Spojení s WhatsAppem přes proxy, když ji prostředí má (knihovna si ji sama nevezme).
let agent;
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
if (proxy) {
  try {
    const m = await import('https-proxy-agent');
    const Agent = m.HttpsProxyAgent || m.default?.HttpsProxyAgent || m.default;
    agent = new Agent(proxy);
  } catch {
    console.log('Proxy je nastavená, ale balíček https-proxy-agent chybí — zkouším napřímo.');
  }
}

const verze = rezim === 'knihovna'
  ? { version: DEFAULT_CONNECTION_CONFIG.version, zdroj: 'knihovna', proc: '' }
  : await zjistiVerziWa({
      knihovni: DEFAULT_CONNECTION_CONFIG?.version,
      ...(rezim === 'zaloha' ? { nacti: async () => { throw new Error('web schválně vypnutý'); } } : {}),
    });
console.log(`${cas()} hlásím verzi ${verzeText(verze.version) || '(výchozí z knihovny)'} — zdroj: ${verze.zdroj}${verze.proc ? ` (${verze.proc})` : ''}`);

const pamet = {};
const sock = makeWASocket({
  auth: {
    creds: initAuthCreds(),
    keys: {
      get: async (typ, ids) => Object.fromEntries(ids.map((id) => [id, pamet[`${typ}:${id}`]]).filter(([, v]) => v)),
      set: async (data) => {
        for (const typ of Object.keys(data)) for (const id of Object.keys(data[typ])) pamet[`${typ}:${id}`] = data[typ][id];
      },
    },
  },
  logger: pino({ level: 'silent' }),
  // Stejné nastavení jako v index.js — jen bez session.
  browser: ['WhatsApp Bridge', 'Chrome', '24.0.0'],
  printQRInTerminal: false,
  syncFullHistory: true,
  markOnlineOnConnect: false,
  ...(verze.version ? { version: verze.version } : {}),
  emitOwnEvents: false,
  ...(agent ? { agent, fetchAgent: agent } : {}),
});

let hotovo = false;
const konec = (text, kod) => {
  if (hotovo) return;
  hotovo = true;
  console.log(`${cas()} ${text}`);
  try { sock.end(new Error('konec zkoušky')); } catch { /* už zavřeno */ }
  setTimeout(() => process.exit(kod), 300);
};

sock.ev.on('connection.update', (u) => {
  if (u.qr) return konec('WhatsApp nabídl QR → tuhle verzi PŘIJÍMÁ. (QR nevypisuji, nic se nepáruje.)', 0);
  if (u.connection === 'close') {
    const kod = u.lastDisconnect?.error?.output?.statusCode;
    const plan = poZavreni(kod, { verze: verzeText(verze.version) });
    return konec(`WhatsApp spojení ZAVŘEL, kód ${kod ?? '?'}. Most by do tepu zapsal: „${plan.poznamka}“ a zkusil to znovu za ${plan.zaMs / 1000} s.`, 2);
  }
});
setTimeout(() => konec('Do 40 s nepřišla žádná odpověď (síť? proxy?).', 3), 40000);
