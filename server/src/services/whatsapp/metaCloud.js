'use strict';

const config = require('../../config');
const logger = require('../../logger');

/**
 * Meta WhatsApp Cloud API provider.
 *
 * Business-initiated messages must use a template that Meta approved in
 * advance; the four this app uses are defined in services/templates.js. They
 * are all "utility" category, which is the inexpensive tier.
 */

// Errors worth trying again: rate limits, transient Meta faults, network
// trouble. Everything else (a rejected template, a number not on WhatsApp) is
// permanent and retrying only wastes attempts.
const RETRYABLE_CODES = new Set([
  4, // rate limit hit
  80007, // rate limit
  130429, // throughput limit
  131048, // spam rate limit
  131056, // pair rate limit
  133016, // temporarily unavailable
  1, // unknown API error
  2, // service temporarily unavailable
]);

class WhatsAppError extends Error {
  constructor(message, { retryable, code, status }) {
    super(message);
    this.name = 'WhatsAppError';
    this.retryable = retryable;
    this.code = code;
    this.status = status;
  }
}

function assertConfigured() {
  if (!config.whatsapp.phoneNumberId || !config.whatsapp.accessToken) {
    throw new WhatsAppError(
      'WHATSAPP_PROVIDER is "meta" but WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN is missing.',
      { retryable: false }
    );
  }
}

async function send({ to, template, params }) {
  assertConfigured();

  const url =
    `https://graph.facebook.com/${config.whatsapp.apiVersion}` +
    `/${config.whatsapp.phoneNumberId}/messages`;

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: template,
      language: { code: config.whatsapp.templateLanguage },
      components: [
        {
          type: 'body',
          parameters: params.map((value) => ({ type: 'text', text: String(value) })),
        },
      ],
    },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  let response;
  let json;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.whatsapp.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    json = await response.json().catch(() => ({}));
  } catch (error) {
    // Network failure or timeout: always worth another go.
    throw new WhatsAppError(`Could not reach WhatsApp: ${error.message}`, { retryable: true });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const details = json.error || {};
    const retryable = response.status >= 500 || RETRYABLE_CODES.has(Number(details.code));

    logger.warn('WhatsApp send rejected', {
      to,
      template,
      status: response.status,
      code: details.code,
      message: details.message,
      detail: details.error_data ? details.error_data.details : undefined,
    });

    throw new WhatsAppError(
      details.message || `WhatsApp returned HTTP ${response.status}`,
      { retryable, code: details.code, status: response.status }
    );
  }

  const messageId = json.messages && json.messages[0] ? json.messages[0].id : null;
  return { skipped: false, messageId };
}

module.exports = { send, name: 'meta', WhatsAppError };
