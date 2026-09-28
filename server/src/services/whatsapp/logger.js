'use strict';

const logger = require('../../logger');

/**
 * The default WhatsApp provider: writes the message to the log instead of
 * sending it.
 *
 * This exists so the whole app can be built, tested and used before the
 * WhatsApp Business account is approved. Every message that would have gone
 * out is visible in the log and marked SKIPPED in the outbox, so nothing looks
 * like it succeeded when it did not. Switch WHATSAPP_PROVIDER to "meta" in
 * .env when the account is live; no code changes are needed.
 */
async function send({ to, template, params, preview }) {
  logger.info('WhatsApp message (not sent: provider is "logger")', {
    to,
    template,
    params,
    preview,
  });

  return { skipped: true, messageId: null, reason: 'WhatsApp provider is set to "logger"' };
}

module.exports = { send, name: 'logger' };
