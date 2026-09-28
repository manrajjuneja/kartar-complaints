'use strict';

/**
 * Generates the VAPID key pair that web push needs.
 *
 *   npm run vapid
 *
 * Paste both values into server/.env. Changing them later invalidates every
 * existing subscription, so every user has to re-enable notifications.
 */

const webpush = require('web-push');

const keys = webpush.generateVAPIDKeys();

console.log('\n' + '='.repeat(72));
console.log('  Web push (VAPID) key pair');
console.log('='.repeat(72));
console.log('\nAdd these two lines to server/.env:\n');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('\nKeep the private key secret. Rotating these keys signs every');
console.log('device out of notifications until each person re-enables them.');
console.log('='.repeat(72) + '\n');
