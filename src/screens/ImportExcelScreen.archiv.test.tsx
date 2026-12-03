// Excel → Import: karta „Starší data do statistik" jen pro správce (2. 12. 2026).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const auth = vi.hoisted(() => ({ hodnota: {} as Record<string, unknown> }));
vi.mock('../lib/auth', () => ({ useAuth: () => auth.hodnota }));
vi.mock('../lib/supabase', async () => {
  const skutecny = await vi.importActual<Record<string, unknown>>('../lib/supabase');
  return { ...skutecny, supabase: { from: () => ({ select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }), order: () => Promise.resolve({ data: [], error: null }) }) }) } };
});
vi.mock('../lib/toast', () => ({ oznam: vi.fn() }));
vi.mock('../components/ArchivTabulekNahrani', () => ({
  default: ({ open }: { open: boolean }) => (open ? <div data-testid="okno-archiv">okno archivu</div> : null),
}));
vi.mock('../components/ArchivOdberateleOkno', () => ({
  default: ({ open, onClose }: { open: boolean; onClose: (zmeneno: boolean) => void }) => (open
    ? <div data-testid="okno-odberatelu"><button type="button" onClick={() => onClose(true)}>Zavřít okno</button></div>
    : null),
}));

import ImportExcelScreen from './ImportExcelScreen';

describe('Import: starší data do statistik', () => {
  it('správce kartu vidí a otevře okno nahrání', async () => {
    auth.hodnota = { profile: { role: 'admin' }, user: { email: 'nekdo@example.com' } };
    render(<ImportExcelScreen />);
    expect(screen.getByTestId('karta-archiv').textContent).toContain('Starší data do statistik (do 30. 6. 2026)');
    fireEvent.click(screen.getByRole('button', { name: 'Nahrát tabulky' }));
    expect(await screen.findByTestId('okno-archiv')).toBeTruthy();
  });

  it('správce otevře i „Odběratelé z tabulek" (přiřazení jmen z tabulky objednávek) a okno zase zavře', async () => {
    auth.hodnota = { profile: { role: 'admin' }, user: { email: 'nekdo@example.com' } };
    render(<ImportExcelScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Odběratelé z tabulek' }));
    expect(await screen.findByTestId('okno-odberatelu')).toBeTruthy();
    expect(screen.queryByTestId('okno-archiv')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zavřít okno' }));
    expect(screen.queryByTestId('okno-odberatelu')).toBeNull();
  });

  it('kolega (ne správce) ani nepřihlášený kartu nevidí', () => {
    auth.hodnota = { profile: { role: 'user' }, user: { email: 'nekdo@example.com' } };
    const { unmount } = render(<ImportExcelScreen />);
    expect(screen.queryByTestId('karta-archiv')).toBeNull();
    unmount();
    auth.hodnota = {};
    render(<ImportExcelScreen />);
    expect(screen.queryByTestId('karta-archiv')).toBeNull();
  });
});
