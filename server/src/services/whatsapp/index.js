'use strict';

const config = require('../../config');
const logger = require('../../logger');
const loggerProvider = require('./logger');
const metaProvider = require('./metaCloud');

/**
 * Chooses the WhatsApp provider from configuration.
 *
 * The adapter exists so the switch from "we do not have a WhatsApp Business
 * account yet" to "we do" is a line in .env rather than a code change.
 */

const PROVIDERS = {
  logger: loggerProvider,
  meta: metaProvider,
};

function resolveProvider() {
  const name = String(config.whatsapp.provider || 'logger').toLowerCase();
  const provider = PROVIDERS[name];

  if (!provider) {
    logger.warn(`Unknown WHATSAPP_PROVIDER "${name}", falling back to "logger"`);
    return loggerProvider;
  }
  return provider;
}

async function send(payload) {
  return resolveProvider().send(payload);
}

function providerName() {
  return resolveProvider().name;
}

module.exports = { send, providerName, PROVIDERS };
