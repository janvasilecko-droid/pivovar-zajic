// ✍️ Zpráva z WhatsAppu vložená ručně, když most nejede (4. 12. 2026).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  vlozeno: [] as unknown[],
  odpoved: { data: [{ id: 'z1' }] as unknown, error: null as null | { message: string } },
}));

vi.mock('./supabase', () => ({
  supabase: {
    from: (tabulka: string) => ({
      insert: (radek: unknown) => {
        h.vlozeno.push({ tabulka, radek });
        return { select: () => Promise.resolve(h.odpoved) };
      },
    }),
  },
}));

import { chybaRucniZpravy, datetimeLocal, jeRucneVlozena, radekRucniZpravy, vlozRucniZpravu } from './rucniZpravaWhatsApp';

const ZPRAVA = { odesilatel: 'Objednávky pivovar', kdoPsal: 'Míla', text: '  7x50l 12sv na pátek  ', kdy: '2026-12-04T09:15' };

beforeEach(() => {
  h.vlozeno = [];
  h.odpoved = { data: [{ id: 'z1' }], error: null };
});

describe('radekRucniZpravy', () => {
  it('stejná pole jako zpráva z mostu, stav pending a značka rucne-', () => {
    const r = radekRucniZpravy(ZPRAVA, 'abc', new Date('2026-12-04T09:20:00Z'));
    expect(r).toMatchObject({
      sender_name: 'Objednávky pivovar',
      participant_name: 'Míla',
      message_text: '7x50l 12sv na pátek',
      message_type: 'text',
      webhook_id: 'rucne-abc',
      webhook_timestamp: '2026-12-04T09:20:00.000Z',
      status: 'pending',
      from_me: false,
    });
    expect(r.message_timestamp).toBe(new Date('2026-12-04T09:15').toISOString());
    expect(jeRucneVlozena(r)).toBe(true);
  });

  it('pisatel stejný jako odesílatel (soukromá zpráva) se neukládá — jako u webhooku', () => {
    expect(radekRucniZpravy({ ...ZPRAVA, kdoPsal: 'Objednávky pivovar' }, 'x', new Date()).participant_name).toBeNull();
    expect(radekRucniZpravy({ ...ZPRAVA, kdoPsal: '' }, 'x', new Date()).participant_name).toBeNull();
  });
});

describe('jeRucneVlozena', () => {
  it('zpráva z mostu ani bez webhook_id ruční není', () => {
    expect(jeRucneVlozena({ webhook_id: '3EB0C1' })).toBe(false);
    expect(jeRucneVlozena({ webhook_id: null })).toBe(false);
    expect(jeRucneVlozena({})).toBe(false);
  });
});

describe('chybaRucniZpravy', () => {
  it('chce odesílatele, text a čas', () => {
    expect(chybaRucniZpravy({ ...ZPRAVA, odesilatel: ' ' })).toMatch(/od koho/);
    expect(chybaRucniZpravy({ ...ZPRAVA, text: '' })).toMatch(/text/);
    expect(chybaRucniZpravy({ ...ZPRAVA, kdy: '' })).toMatch(/kdy/);
    expect(chybaRucniZpravy(ZPRAVA)).toBeNull();
  });
});

describe('vlozRucniZpravu', () => {
  it('vloží řádek do whatsapp_incoming a vrátí jeho id', async () => {
    expect(await vlozRucniZpravu(ZPRAVA)).toEqual({ ok: true, id: 'z1' });
    expect(h.vlozeno).toHaveLength(1);
    expect(h.vlozeno[0]).toMatchObject({ tabulka: 'whatsapp_incoming', radek: { status: 'pending' } });
  });

  it('brána odesílatelů řádek zahodila (prázdná odpověď) → srozumitelná chyba, ne „uloženo“', async () => {
    h.odpoved = { data: [], error: null };
    const v = await vlozRucniZpravu(ZPRAVA);
    expect(v.ok).toBe(false);
    expect(!v.ok && v.chyba).toMatch(/není mezi povolenými odesílateli/);
  });

  it('chyba databáze se ukáže', async () => {
    h.odpoved = { data: null, error: { message: 'permission denied' } };
    const v = await vlozRucniZpravu(ZPRAVA);
    expect(!v.ok && v.chyba).toMatch(/permission denied/);
  });

  it('neúplná zpráva se do databáze vůbec nepošle', async () => {
    expect((await vlozRucniZpravu({ ...ZPRAVA, text: ' ' })).ok).toBe(false);
    expect(h.vlozeno).toHaveLength(0);
  });
});

describe('datetimeLocal', () => {
  it('místní čas bez sekund pro pole datetime-local', () => {
    expect(datetimeLocal(new Date(2026, 11, 4, 7, 5))).toBe('2026-12-04T07:05');
  });
});
