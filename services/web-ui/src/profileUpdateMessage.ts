// The message shown after a successful profile save. A changed email address needs confirming:
// the API says with `email_verification_sent` whether the confirmation email went out, and the person must hear it
// either way (true: a link is on its way; false: sending failed, so no link is coming).
export interface ProfileUpdateResponse {
  message?: string;
  email_verification_sent?: boolean;
}

export const profileUpdateMessage = (data: ProfileUpdateResponse | null | undefined, usernameChanged: boolean): string => {
  const parts = ['Profile updated.'];
  if (usernameChanged) parts.push('Your username has changed. Refresh the page to see it everywhere.');
  if (data?.email_verification_sent === true) {
    parts.push('Check your new email address for a link to confirm it.');
  } else if (data?.email_verification_sent === false) {
    parts.push('We could not send the confirmation email to your new address. Ask your admin to check the email settings: you need to confirm the new address before you can sign in again.');
  }
  return parts.join(' ');
};

// A message about the confirmation email stays on screen until the next save; others clear after a few seconds.
export const profileMessageStays = (data: ProfileUpdateResponse | null | undefined): boolean =>
  typeof data?.email_verification_sent === 'boolean';
