// The message shown after a successful profile save. A changed email address needs confirming:
// the API says so with `email_verification_sent`, and the person must hear it.
export interface ProfileUpdateResponse {
  message?: string;
  email_verification_sent?: boolean;
}

export const profileUpdateMessage = (data: ProfileUpdateResponse | null | undefined, usernameChanged: boolean): string => {
  const parts = ['Profile updated.'];
  if (usernameChanged) parts.push('Your username has changed. Refresh the page to see it everywhere.');
  if (data?.email_verification_sent) {
    parts.push('Check your new email address for a link to confirm it.');
  }
  return parts.join(' ');
};
