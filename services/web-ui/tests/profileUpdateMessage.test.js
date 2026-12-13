// Run with: npm test (Node 22.18+ runs the .ts module directly)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { profileMessageStays, profileUpdateMessage } from '../src/profileUpdateMessage.ts';

test('a plain save says the profile was updated', () => {
  assert.equal(profileUpdateMessage({ message: 'Profile updated successfully' }, false), 'Profile updated.');
});

test('a changed email asks the person to confirm the new address', () => {
  const text = profileUpdateMessage({ message: 'x', email_verification_sent: true }, false);
  assert.match(text, /Check your new email address/);
});

test('no confirmation line when the email did not change', () => {
  assert.equal(profileUpdateMessage({ message: 'Profile updated successfully' }, false), 'Profile updated.');
  assert.doesNotMatch(profileUpdateMessage(null, false), /confirm/);
});

test('a failed confirmation email is reported, not promised', () => {
  const text = profileUpdateMessage({ email_verification_sent: false }, false);
  assert.match(text, /could not send the confirmation email/);
  assert.doesNotMatch(text, /Check your new email address/);
  assert.doesNotMatch(text, /try again later/i);  // saving again sends nothing: the address is no longer a change
  assert.match(text, /before you can sign in again/);
});

test('messages about the confirmation email stay on screen; a plain save clears', () => {
  assert.equal(profileMessageStays({ email_verification_sent: true }), true);
  assert.equal(profileMessageStays({ email_verification_sent: false }), true);
  assert.equal(profileMessageStays({ message: 'Profile updated successfully' }), false);
  assert.equal(profileMessageStays(null), false);
});

test('a username change and an email change are both mentioned', () => {
  const text = profileUpdateMessage({ email_verification_sent: true }, true);
  assert.match(text, /username has changed/);
  assert.match(text, /confirm it/);
});
