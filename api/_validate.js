/**
 * _validate.js — schema-based input validation and sanitisation
 *
 * Provides a small set of type-check helpers and a validate() function that:
 *   1. Confirms required fields are present
 *   2. Type-checks and length-limits every value
 *   3. Strips fields not in the schema (whitelist approach)
 *   4. Returns { ok, errors, data } — data contains only the safe whitelisted values
 *
 * Usage:
 *   const { ok, errors, data } = validate(SCHEMA, req.body);
 *   if (!ok) return res.status(400).json({ error: errors[0] });
 */

// ── Type guards ────────────────────────────────────────────────────────────────

const isStr  = (v) => typeof v === "string";
const isNum  = (v) => typeof v === "number" && isFinite(v);
const isArr  = (v) => Array.isArray(v);
const isObj  = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isBool = (v) => typeof v === "boolean";

// ── Primitive validators ───────────────────────────────────────────────────────

/**
 * String validator. Trims before length check.
 * @param {number} max   - max allowed length after trim
 * @param {number} [min] - min allowed length (default 0)
 */
function str(max, min = 0) {
  return (v) => {
    if (!isStr(v))     return `must be a string`;
    const t = v.trim();
    if (t.length < min) return `must be at least ${min} characters`;
    if (t.length > max) return `exceeds maximum length of ${max} characters`;
    return null;
  };
}

/**
 * Number validator with inclusive range check.
 */
function num(min, max) {
  return (v) => {
    if (!isNum(v))       return `must be a number`;
    if (v < min || v > max) return `must be between ${min} and ${max}`;
    return null;
  };
}

/**
 * Enum validator — value must be one of the provided strings.
 */
function oneOf(...values) {
  return (v) => {
    if (!values.includes(v)) return `must be one of: ${values.join(", ")}`;
    return null;
  };
}

/**
 * Array validator with per-item check.
 * @param {number}   maxItems   - max array length
 * @param {function} itemCheck  - validator applied to each element
 */
function arr(maxItems, itemCheck) {
  return (v) => {
    if (!isArr(v)) return `must be an array`;
    if (v.length > maxItems) return `exceeds maximum of ${maxItems} items`;
    for (let i = 0; i < v.length; i++) {
      const err = itemCheck(v[i]);
      if (err) return `item[${i}]: ${err}`;
    }
    return null;
  };
}

// ── Core validate() ────────────────────────────────────────────────────────────

/**
 * Validate and sanitise a plain object against a schema.
 *
 * Schema shape:
 *   {
 *     fieldName: {
 *       required: boolean,
 *       check:    (value) => string | null   // return error string or null
 *       trim:     boolean                    // optional: trim string value
 *     }
 *   }
 *
 * Returns:
 *   { ok: boolean, errors: string[], data: object }
 *   data contains only fields declared in the schema (unexpected fields stripped).
 */
function validate(schema, raw) {
  const errors = [];
  const data   = {};
  const input  = isObj(raw) ? raw : {};

  for (const [field, rule] of Object.entries(schema)) {
    const value = input[field];
    const missing = value === undefined || value === null || value === "";

    if (missing) {
      if (rule.required) errors.push(`"${field}" is required`);
      continue;
    }

    const err = rule.check(value);
    if (err) {
      errors.push(`"${field}": ${err}`);
      continue;
    }

    data[field] = (rule.trim && isStr(value)) ? value.trim() : value;
  }

  return { ok: errors.length === 0, errors, data };
}

module.exports = { validate, str, num, oneOf, arr, isStr, isNum, isArr, isObj, isBool };
