'use strict';

const { ApiError } = require('./errors');

/**
 * A small declarative validator.
 *
 *   router.post('/', validate({ body: { title: V.string({ required: true, max: 200 }) } }), handler)
 *
 * The cleaned values land on `req.valid.body`, `req.valid.query` and
 * `req.valid.params`. Anything not declared in the schema is dropped, so a
 * client cannot smuggle extra columns into an update.
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function fail(field, message) {
  throw ApiError.badRequest(message, { field });
}

function isMissing(value) {
  return value === undefined || value === null || value === '';
}

const V = {
  string(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      if (typeof value !== 'string') fail(field, `${options.label || field} must be text.`);

      let result = options.trim === false ? value : value.trim();
      if (options.lowercase) result = result.toLowerCase();

      if (result === '' && options.required) {
        fail(field, `${options.label || field} is required.`);
      }
      if (result === '') return options.default !== undefined ? options.default : null;

      if (options.min && result.length < options.min) {
        fail(field, `${options.label || field} must be at least ${options.min} characters.`);
      }
      if (options.max && result.length > options.max) {
        fail(field, `${options.label || field} must be ${options.max} characters or fewer.`);
      }
      if (options.pattern && !options.pattern.test(result)) {
        fail(field, options.patternMessage || `${options.label || field} is not in a valid format.`);
      }
      return result;
    };
  },

  int(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      const parsed = typeof value === 'number' ? value : Number(String(value).trim());
      if (!Number.isInteger(parsed)) {
        fail(field, `${options.label || field} must be a whole number.`);
      }
      if (options.min !== undefined && parsed < options.min) {
        fail(field, `${options.label || field} must be at least ${options.min}.`);
      }
      if (options.max !== undefined && parsed > options.max) {
        fail(field, `${options.label || field} must be at most ${options.max}.`);
      }
      return parsed;
    };
  },

  id(options = {}) {
    return V.int({ ...options, min: 1, max: 4294967295 });
  },

  bool(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      if (typeof value === 'boolean') return value;
      const text = String(value).toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(text)) return true;
      if (['false', '0', 'no', 'off'].includes(text)) return false;
      return fail(field, `${options.label || field} must be true or false.`);
    };
  },

  /** A calendar date as YYYY-MM-DD. Never a timestamp. */
  date(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      const text = String(value).trim().slice(0, 10);
      if (!DATE_PATTERN.test(text)) {
        fail(field, `${options.label || field} must be a date like 2026-03-15.`);
      }
      const parsed = new Date(`${text}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(text)) {
        fail(field, `${options.label || field} is not a real date.`);
      }
      return text;
    };
  },

  enum(values, options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      const text = String(value).trim().toUpperCase();
      if (!values.includes(text)) {
        fail(field, `${options.label || field} must be one of: ${values.join(', ')}.`);
      }
      return text;
    };
  },

  /** Comma-separated list or repeated query param, validated item by item. */
  list(itemValidator, options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      const raw = Array.isArray(value) ? value : String(value).split(',');
      const items = raw.map((item) => itemValidator(item, field)).filter((item) => item !== null);
      if (options.max && items.length > options.max) {
        fail(field, `${options.label || field} accepts at most ${options.max} values.`);
      }
      return items;
    };
  },

  /** JSON array body field. Items are left as-is unless itemValidator is set. */
  array(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      if (!Array.isArray(value)) {
        fail(field, `${options.label || field} must be a list.`);
      }
      if (options.max && value.length > options.max) {
        fail(field, `${options.label || field} accepts at most ${options.max} values.`);
      }
      if (options.item) {
        return value.map((item, index) => options.item(item, `${field}[${index}]`));
      }
      return value;
    };
  },

  money(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return options.default !== undefined ? options.default : null;
      }
      const parsed = typeof value === 'number' ? value : Number(String(value).trim());
      if (!Number.isFinite(parsed) || parsed < 0) {
        fail(field, `${options.label || field} must be a cost of 0 or more.`);
      }
      if (options.max !== undefined && parsed > options.max) {
        fail(field, `${options.label || field} must be at most ${options.max}.`);
      }
      return Math.round(parsed * 100) / 100;
    };
  },

  /** Indian mobile numbers, stored as digits only with a country code. */
  phone(options = {}) {
    return (value, field) => {
      if (isMissing(value)) {
        if (options.required) fail(field, `${options.label || field} is required.`);
        return null;
      }
      const digits = String(value).replace(/[^\d]/g, '');
      if (digits.length < 10 || digits.length > 15) {
        fail(field, 'Enter a valid mobile number, for example 9876543210.');
      }
      // A bare 10-digit number is assumed to be Indian.
      return digits.length === 10 ? `${options.countryCode || '91'}${digits}` : digits;
    };
  },
};

function validateObject(schema, source, location) {
  const output = {};
  for (const [field, validator] of Object.entries(schema)) {
    try {
      const hasKey = source != null && Object.prototype.hasOwnProperty.call(source, field);
      const value = validator(hasKey ? source[field] : undefined, field);
      // Omit optional fields the client did not send. Validators return null for
      // missing optionals; including those nulls made PATCH treat "unset" as
      // "clear" and wipe NOT NULL columns (e.g. dealer_name). Defaults still apply.
      if (!hasKey && (value === null || value === undefined)) continue;
      output[field] = value;
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        error.details.in = location;
      }
      throw error;
    }
  }
  return output;
}

function validate(schema) {
  return function validateMiddleware(req, res, next) {
    try {
      req.valid = {
        body: schema.body ? validateObject(schema.body, req.body, 'body') : {},
        query: schema.query ? validateObject(schema.query, req.query, 'query') : {},
        params: schema.params ? validateObject(schema.params, req.params, 'params') : {},
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { V, validate };
