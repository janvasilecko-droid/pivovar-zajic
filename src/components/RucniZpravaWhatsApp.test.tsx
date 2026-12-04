// ✍️ Okno „Vložit zprávu z WhatsAppu ručně“ (4. 12. 2026).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ vysledek: { ok: true, id: 'z1' } as { ok: true; id: string } | { ok: false; chyba: string }, volano: [] as unknown[] }));

vi.mock('../lib/rucniZpravaWhatsApp', async (puvodni) => ({
  ...(await puvodni<typeof import('../lib/rucniZpravaWhatsApp')>()),
  vlozRucniZpravu: async (z: unknown) => {
    h.volano.push(z);
    return h.vysledek;
  },
}));

import { RucniZpravaWhatsApp } from './RucniZpravaWhatsApp';

const ODESILATELE = [
  { id: 's1', sender_name: 'Objednávky pivovar' },
  { id: 's2', sender_name: 'Lokálka Říčany' },
];

function otevri() {
  const onVlozeno = vi.fn();
  render(<RucniZpravaWhatsApp open onClose={() => {}} odesilatele={ODESILATELE} onVlozeno={onVlozeno} />);
  return onVlozeno;
}

describe('RucniZpravaWhatsApp', () => {
  it('odesílatel se vybírá jen ze seznamu povolených', () => {
    otevri();
    const vyber = screen.getByLabelText('Od koho') as HTMLSelectElement;
    expect(Array.from(vyber.options).map((o) => o.textContent)).toEqual(['— vyber —', 'Objednávky pivovar', 'Lokálka Říčany']);
  });

  it('vloží zprávu a dá vědět, že je ve frontě', async () => {
    h.vysledek = { ok: true, id: 'z1' };
    h.volano = [];
    const onVlozeno = otevri();
    fireEvent.change(screen.getByLabelText('Od koho'), { target: { value: 'Lokálka Říčany' } });
    fireEvent.change(screen.getByLabelText('Text zprávy'), { target: { value: '7x50l 12sv' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vložit zprávu' }));
    await waitFor(() => expect(onVlozeno).toHaveBeenCalled());
    expect(h.volano[0]).toMatchObject({ odesilatel: 'Lokálka Říčany', text: '7x50l 12sv' });
  });

  it('chybu nechá v okně (okno se nezavře)', async () => {
    h.vysledek = { ok: false, chyba: '„X“ není mezi povolenými odesílateli' };
    const onVlozeno = otevri();
    fireEvent.click(screen.getByRole('button', { name: 'Vložit zprávu' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/povolenými/));
    expect(onVlozeno).not.toHaveBeenCalled();
  });

  it('bez seznamu povolených se odesílatel napíše', () => {
    render(<RucniZpravaWhatsApp open onClose={() => {}} odesilatele={[]} onVlozeno={() => {}} />);
    expect((screen.getByLabelText('Od koho') as HTMLElement).tagName).toBe('INPUT');
  });
});
