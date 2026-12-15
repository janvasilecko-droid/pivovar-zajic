// Auta → záložky. Kniha jízd tu bývala třetí záložkou; od 15. 12. 2026 je celá v úschově (archiv/kniha-jizd/),
// takže zůstaly dvě: Vozový park a Historie tras (zavezené objednávky).
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('./Catalogs', () => ({ VehiclesScreen: () => 'OBSAH-VOZOVY-PARK' }));
vi.mock('../components/ZavozHistory', () => ({ default: () => 'OBSAH-HISTORIE-TRAS' }));

import VehiclesTabbed from './VehiclesTabbed';

describe('Auta (VehiclesTabbed)', () => {
  it('má jen dvě záložky — Vozový park a Historie tras; Kniha jízd tu není', () => {
    render(<VehiclesTabbed />);
    expect(screen.getByText('Vozový park (Auta)')).toBeTruthy();
    expect(screen.getByText('Historie tras')).toBeTruthy();
    expect(screen.queryByText(/Kniha jízd/i)).toBeNull();
    expect(screen.getByText('OBSAH-VOZOVY-PARK')).toBeTruthy();
    expect(screen.queryByText('OBSAH-HISTORIE-TRAS')).toBeNull();
  });

  it('záložka Historie tras otevře zavezené objednávky a vozový park zmizí', () => {
    render(<VehiclesTabbed />);
    fireEvent.click(screen.getByText('Historie tras'));
    expect(screen.getByText('OBSAH-HISTORIE-TRAS')).toBeTruthy();
    expect(screen.queryByText('OBSAH-VOZOVY-PARK')).toBeNull();
  });

  it('otevře se rovnou na zvolené záložce (odkaz na Historii tras)', () => {
    render(<VehiclesTabbed initialTab="historie_tras" />);
    expect(screen.getByText('OBSAH-HISTORIE-TRAS')).toBeTruthy();
  });

  it('s setPage zapíše přepnutí do historie stránek, ať tlačítko Zpět vrátí předchozí záložku', () => {
    const setPage = vi.fn();
    render(<VehiclesTabbed setPage={setPage} />);
    fireEvent.click(screen.getByText('Historie tras'));
    expect(setPage).toHaveBeenCalledWith('historie_tras');
  });
});
