'use strict';

const dates = require('../utils/dates');

function firstName(fullName) {
  return String(fullName || '').trim().split(/\s+/)[0] || 'there';
}

function shorten(text, max = 60) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length <= max ? value : `${value.slice(0, max - 1)}\u2026`;
}

const WHATSAPP_TEMPLATES = {
  complaint_created: {
    name: 'complaint_created',
    category: 'UTILITY',
    body:
      'Hello {{1}}, a new complaint has been raised by {{2}}: "{{3}}". ' +
      'Please open the Kartar Complaints app to take the next step.',
    params: (context) => [
      firstName(context.recipientName),
      shorten(context.actorName, 40),
      shorten(context.complaintTitle),
    ],
  },

  complaint_stage: {
    name: 'complaint_stage',
    category: 'UTILITY',
    body:
      'Hello {{1}}, complaint "{{2}}" is now {{3}}. ' +
      'Please open the Kartar Complaints app.',
    params: (context) => [
      firstName(context.recipientName),
      shorten(context.complaintTitle),
      shorten(context.stageLabel, 80),
    ],
  },

  complaint_closed: {
    name: 'complaint_closed',
    category: 'UTILITY',
    body:
      'Hello {{1}}, complaint "{{2}}" has been closed by {{3}}. ' +
      'Open the Kartar Complaints app to see the final status.',
    params: (context) => [
      firstName(context.recipientName),
      shorten(context.complaintTitle),
      shorten(context.actorName, 40),
    ],
  },
};

function whatsappTemplateSpecs() {
  return Object.values(WHATSAPP_TEMPLATES)
    .map(
      (template) =>
        `Template name: ${template.name}\n` +
        `Category: ${template.category}\n` +
        `Language: English\n` +
        `Body:\n${template.body}\n`
    )
    .join('\n' + '-'.repeat(60) + '\n');
}

function getTemplate(name) {
  return WHATSAPP_TEMPLATES[name] || null;
}

module.exports = { WHATSAPP_TEMPLATES, getTemplate, whatsappTemplateSpecs, firstName, shorten, dates };
