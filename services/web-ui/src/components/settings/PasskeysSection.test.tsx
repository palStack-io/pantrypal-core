import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { ThemeProvider } from '../../context/ThemeContext';

const api = vi.hoisted(() => ({
  supported: vi.fn(() => true), server: vi.fn(async () => true), reason: vi.fn((): string | null => null), list: vi.fn(), add: vi.fn(), remove: vi.fn(), rename: vi.fn(),
}));
vi.mock('../../utils/passkeys', async (orig) => ({
  ...(await orig<typeof import('../../utils/passkeys')>()),
  passkeysSupported: () => api.supported(),
  passkeysOnServer: () => api.server(),
  passkeysUnavailableReason: () => api.reason(),
  listPasskeys: () => api.list(),
  addPasskey: (pw: string | null, name: string) => api.add(pw, name),
  removePasskey: (id: number) => api.remove(id),
  renamePasskey: (id: number, name: string) => api.rename(id, name),
}));

import { PasskeysSection } from './PasskeysSection';

const mount = () => render(<PreferencesProvider><ThemeProvider><PasskeysSection /></ThemeProvider></PreferencesProvider>);
const one = { id: 4, name: 'Mac, Safari', created_at: '2026-11-20T10:00:00', last_used_at: null, synced: true };

describe('Settings > Security: Passkeys', () => {
  beforeEach(() => { vi.clearAllMocks(); api.supported.mockReturnValue(true); api.server.mockResolvedValue(true); api.reason.mockReturnValue(null); });

  it('adds a passkey after the password', async () => {
    api.list.mockResolvedValueOnce({ passkeys: [], needs: 'password' }).mockResolvedValueOnce({ passkeys: [one], needs: 'password' });
    api.add.mockResolvedValueOnce(one);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a passkey' }));
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'pw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(api.add).toHaveBeenCalledWith('pw', expect.any(String)));
    expect(await screen.findByText('Mac, Safari')).toBeInTheDocument();
  });

  it('a Google account adds without a password', async () => {
    api.list.mockResolvedValue({ passkeys: [], needs: 'recent_sign_in' });
    api.add.mockResolvedValueOnce(one);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a passkey' }));
    expect(screen.queryByLabelText('Your password')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(api.add).toHaveBeenCalledWith(null, expect.any(String)));
  });

  it('shows the server reason, and nothing for a closed prompt', async () => {
    api.list.mockResolvedValue({ passkeys: [], needs: 'password' });
    api.add.mockRejectedValueOnce({ response: { data: { detail: { code: 'reauth_failed', message: 'That password is not right. Try again.' } } } });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Add a passkey' }));
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That password is not right');
    api.add.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(api.add).toHaveBeenCalledTimes(2));
  });

  it('removing asks first', async () => {
    api.list.mockResolvedValue({ passkeys: [one], needs: 'password' });
    api.remove.mockResolvedValueOnce(undefined);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Mac, Safari' }));
    expect(api.remove).not.toHaveBeenCalled();
    expect(screen.getByText(/Remove Mac, Safari\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(4));
  });

  it('renders nothing without browser passkeys', () => {
    api.supported.mockReturnValue(false);
    mount();
    expect(screen.queryByTestId('passkeys-section')).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('passkeys hide on an insecure context, and say why', async () => {
    api.supported.mockReturnValue(false);
    api.reason.mockReturnValue('Passkeys need a secure (https) address. Open pantryPal over https to use them.');
    mount();
    expect(await screen.findByText(/Passkeys need a secure \(https\) address/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a passkey' })).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
  });
});
