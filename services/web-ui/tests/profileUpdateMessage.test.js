// Run with: npm test (Node 22.18+ runs the .ts module directly)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { profileUpdateMessage } from '../src/profileUpdateMessage.ts';

test('a plain save says the profile was updated', () => {
  assert.equal(profileUpdateMessage({ message: 'Profile updated successfully' }, false), 'Profile updated.');
});

test('a changed email asks the person to confirm the new address', () => {
  const text = profileUpdateMessage({ message: 'x', email_verification_sent: true }, false);
  assert.match(text, /Check your new email address/);
});

test('no confirmation line when the API sent no email', () => {
  assert.doesNotMatch(profileUpdateMessage({ email_verification_sent: false }, false), /confirm/);
  assert.doesNotMatch(profileUpdateMessage(null, false), /confirm/);
});

test('a username change and an email change are both mentioned', () => {
  const text = profileUpdateMessage({ email_verification_sent: true }, true);
  assert.match(text, /username has changed/);
  assert.match(text, /confirm it/);
});
