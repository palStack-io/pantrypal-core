import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { UsersTab } from './UsersTab';

// Found by the stranger walk (catch-up Task 17): with email off, a member the admin added could never sign in.
const admin = { id: 'a', username: 'admin', is_admin: true, is_active: true };
const jordan = { id: 'j', username: 'jordan', email: 'jordan@example.com', is_admin: false, is_active: true, last_login_at: null };
const sam = { id: 's', username: 'sam', email: 'sam@example.com', is_admin: false, is_active: true, last_login_at: null };

function mount(emailConfigured: boolean, handleSetPassword = vi.fn(async () => null as string | null)) {
  render(
    <ThemeProvider><PreferencesProvider>
      <UsersTab
        currentUser={admin as never}
        users={[admin, jordan, sam]}
        adminLoading={false}
        inviteFormExpanded
        setInviteFormExpanded={() => {}}
        inviteData={{ username: '', email: '', full_name: '', send_welcome_email: true }}
        setInviteData={() => {}}
        inviteMessage=""
        setInviteMessage={() => {}}
        inviteLoading={false}
        handleInviteUser={() => {}}
        handleToggleUserStatus={() => {}}
        handleResendInvite={() => {}}
        handleDeleteUser={() => {}}
        emailConfigured={emailConfigured}
        handleSetPassword={handleSetPassword}
      />
    </PreferencesProvider></ThemeProvider>,
  );
  return handleSetPassword;
}

describe('Settings, User management', () => {
  it('with email off asks for a first password and offers no invite email', () => {
    mount(false);
    expect(screen.getByLabelText('First password *')).toBeInTheDocument();
    expect(screen.getByText(/Email isn't set up on this server/)).toBeInTheDocument();
    expect(screen.queryByText('Send welcome email')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resend invite' })).toBeNull();
  });

  it('with email on keeps the welcome email and the invite button', () => {
    mount(true);
    expect(screen.getByText('Send welcome email')).toBeInTheDocument();
    expect(screen.queryByLabelText('First password *')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Resend invite' })).toHaveLength(2);
  });

  it('sets a member password and says to tell them', async () => {
    const set = mount(false);
    fireEvent.click(screen.getByRole('button', { name: 'Set password for jordan' }));
    fireEvent.change(screen.getByLabelText('New password for jordan'), { target: { value: 'Kitchen-table-7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() => expect(set).toHaveBeenCalledWith('j', 'Kitchen-table-7'));
    expect(await screen.findByText(/jordan can sign in with the new password now/)).toBeInTheDocument();
  });

  it('shows why a password was refused', async () => {
    mount(false, vi.fn(async () => 'Password must be at least 8 characters long'));
    fireEvent.click(screen.getByRole('button', { name: 'Set password for jordan' }));
    fireEvent.change(screen.getByLabelText('New password for jordan'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText(/at least 8 characters/)).toBeInTheDocument();
  });

  it('never offers to set your own password here', () => {
    mount(false);
    expect(screen.queryByRole('button', { name: 'Set password for admin' })).toBeNull();
  });

  it('Cancel closes the row and puts focus back on Set password', async () => {
    mount(false);
    const open = screen.getByRole('button', { name: 'Set password for jordan' });
    fireEvent.click(open);
    fireEvent.change(screen.getByLabelText('New password for jordan'), { target: { value: 'half typed' } });
    const form = screen.getByLabelText('New password for jordan').closest('form') as HTMLElement;
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByLabelText('New password for jordan')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(open));
    fireEvent.click(open);
    expect((screen.getByLabelText('New password for jordan') as HTMLInputElement).value).toBe('');
  });

  it("saving one member's password then opening another keeps the new row open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mount(false);
      fireEvent.click(screen.getByRole('button', { name: 'Set password for jordan' }));
      fireEvent.change(screen.getByLabelText('New password for jordan'), { target: { value: 'Kitchen-table-7' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
      await screen.findByText(/jordan can sign in with the new password now/);
      fireEvent.click(screen.getByRole('button', { name: 'Set password for sam' }));
      await vi.advanceTimersByTimeAsync(5000);
      expect(screen.getByLabelText('New password for sam')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
