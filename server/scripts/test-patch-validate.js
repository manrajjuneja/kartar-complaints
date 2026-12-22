'use strict';

/**
 * Ensure optional PATCH body fields that were not sent stay omitted (not null),
 * so updateDetails cannot wipe NOT NULL columns like dealer_name.
 */

const assert = require('assert');
const { V, validate } = require('../src/middleware/validate');

function run(schema, body) {
  const req = { body, query: {}, params: {} };
  let err = null;
  validate({ body: schema })(req, {}, (error) => {
    err = error || null;
  });
  if (err) throw err;
  return req.valid.body;
}

const patchSchema = {
  dealerName: V.string({ min: 2, max: 160, label: 'Dealer' }),
  customerName: V.string({ max: 160, label: 'Customer' }),
  customerPhone: V.phone({ label: 'Customer phone' }),
  originalInvoiceNumber: V.string({ max: 80, label: 'Original invoice number' }),
  city: V.string({ max: 120, label: 'City' }),
  details: V.string({ min: 5, max: 8000, label: 'Details' }),
  suggestedResolution: V.string({ max: 4000, label: 'Suggested resolution' }),
};

const partial = run(patchSchema, {
  details: 'Updated early complaint details for retest',
  originalInvoiceNumber: 'INV-UAT-EDIT-1',
});

assert.strictEqual(partial.details, 'Updated early complaint details for retest');
assert.strictEqual(partial.originalInvoiceNumber, 'INV-UAT-EDIT-1');
assert.ok(!Object.prototype.hasOwnProperty.call(partial, 'dealerName'), 'dealerName must be omitted');
assert.ok(!Object.prototype.hasOwnProperty.call(partial, 'customerName'), 'customerName must be omitted');
assert.ok(!Object.prototype.hasOwnProperty.call(partial, 'city'), 'city must be omitted');
assert.ok(
  !Object.prototype.hasOwnProperty.call(partial, 'suggestedResolution'),
  'suggestedResolution must be omitted'
);

const cleared = run(patchSchema, {
  details: 'Keep details long enough',
  customerName: '',
});
assert.strictEqual(cleared.customerName, null, 'explicit empty should clear optional fields');
assert.ok(Object.prototype.hasOwnProperty.call(cleared, 'customerName'));
assert.ok(!Object.prototype.hasOwnProperty.call(cleared, 'dealerName'));

const withDefault = run(
  { limit: V.int({ min: 1, max: 100, default: 50 }), search: V.string({ max: 80 }) },
  {}
);
assert.strictEqual(withDefault.limit, 50, 'defaults still apply when key is absent');
assert.ok(!Object.prototype.hasOwnProperty.call(withDefault, 'search'));

console.log('patch-validate tests passed');
