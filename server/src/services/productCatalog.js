'use strict';

/**
 * Load / refresh the products + sizes catalogs from the bundled KVPL JSON
 * (or a freshly parsed Excel workbook). Safe to re-run: upserts by code/label,
 * rebuilds product_sizes for imported products, and deactivates products that
 * are no longer in the file (rows stay for historical complaints).
 */

const fs = require('fs');
const path = require('path');
const db = require('../db/pool');
const { ApiError } = require('../middleware/errors');

const DEFAULT_CATALOG_PATH = path.join(__dirname, '..', '..', 'db', 'data', 'product-catalog.json');

const CODE_DOT_NUM = /^(?<base>.+)\.(?<num>\d+)$/;
const NA = 'N/A';

/** Patterns used to flag leftover size text in product names (seed / retest). */
const SIZE_IN_NAME_RE =
  /\d+(?:\.\d+)?\s*mm|\d+\s*[xX]\s*\d+|\bSIZE\s+\d+|\d+(?:\.\d+)?\s*kg\b|\d+(?:\.\d+)?\s*mtr?s?\.?\b|\d+(?:\.\d+)?\s*mts\b/i;

function fmtSize(size, unit) {
  const u = String(unit).toUpperCase();
  if (u === 'MM') return `${size} mm`;
  if (u === 'KG') return `${size} kg`;
  if (u === 'LTR') return `${size} ltr`;
  if (u === 'BSP') return `${size}" BSP`;
  if (u === 'CM') return `${size} cm`;
  if (u === 'M') return `${size} m`;
  if (u === 'MTR' || u === 'MTRS' || u === 'MTS') return `${size} mtr`;
  return `${size} ${u.toLowerCase()}`;
}

function fmtCompoundMm(a, b) {
  return `${a} x ${b} mm`;
}

function normName(name) {
  return String(name)
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^A-Z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bPN\s*/g, 'PN');
}

function preferName(a, b) {
  const score = (s) => [s.length, -[...s].filter((c) => c === c.toLowerCase() && c !== c.toUpperCase()).length];
  const sa = score(a);
  const sb = score(b);
  if (sa[0] !== sb[0]) return sa[0] >= sb[0] ? a : b;
  return sa[1] >= sb[1] ? a : b;
}

function tidyName(name) {
  return String(name)
    .replace(/\s+/g, ' ')
    .replace(/\s+,/g, ',')
    .replace(/\.\s*\(/g, ' (')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/[,\s.\-/]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Pull dimension / capacity tokens out of an Excel product name.
 * Returns a cleaned display name plus one size label (or N/A).
 */
function stripSize(code, name) {
  let cleaned = String(name).replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  const rawCode = String(code).trim();
  let size = null;
  let sizeCodeBase = null;

  const take = (nextName, nextSize) => {
    cleaned = tidyName(nextName);
    if (nextSize && !size) size = nextSize;
  };

  // 1) Compound mm × mm at end (tees / tapers), including glued MMX and trailing junk.
  let match = cleaned.match(
    /^(?<base>.+?)\s+(?<a>\d+(?:\.\d+)?)\s*mm\s*[xX]\s*(?<b>\d+(?:\.\d+)?)\s*mm\.?\s*$/i
  );
  if (!match) {
    match = cleaned.match(/^(?<base>.+?)\s+(?<a>\d+(?:\.\d+)?)mmx(?<b>\d+(?:\.\d+)?)mm\.?\s*$/i);
  }
  if (match?.groups) {
    take(match.groups.base, fmtCompoundMm(match.groups.a, match.groups.b));
  }

  // 2) Explicit SIZE / FOR SIZE … [TO …] with mm/kg/ltr (gears, actuators, extinguishers).
  match = cleaned.match(
    /^(?<base>.*?)\s*\b(?:FOR\s+)?SIZE\s+(?<a>\d+(?:\.\d+)?)\s*(?<unit>MM|KG|LTR)\s*(?:TO\s+(?<b>\d+(?:\.\d+)?)\s*\k<unit>)?\s*$/i
  );
  if (match?.groups) {
    const unit = match.groups.unit.toUpperCase();
    const unitLabel = unit === 'MM' ? 'mm' : unit.toLowerCase();
    let label = fmtSize(match.groups.a, unit);
    if (match.groups.b && match.groups.b !== match.groups.a) {
      label = `${match.groups.a}–${match.groups.b} ${unitLabel}`;
    } else if (match.groups.b) {
      label = fmtSize(match.groups.a, unit);
    }
    take(match.groups.base, label);
  }

  // 3) SIZE (1M X 2M) blankets / panels.
  match = cleaned.match(/^(?<base>.*?)\s*\bSIZE\s*\(\s*(?<a>\d+)\s*M\s*[xX]\s*(?<b>\d+)\s*M\s*\)\s*$/i);
  if (match?.groups) {
    take(match.groups.base, `${match.groups.a} x ${match.groups.b} m`);
  }

  // 4) Signage / panel dims: 30 X 10 CM
  match = cleaned.match(/^(?<base>.+?)\s+(?<a>\d+)\s*[xX]\s*(?<b>\d+)\s*CM\.?\s*$/i);
  if (match?.groups) {
    take(match.groups.base, `${match.groups.a} x ${match.groups.b} cm`);
  }

  // 5) Hose reel mid-name diameter × length: 20MM X 40MTR (also trailing - 20 MM X 30 MTRS)
  match = cleaned.match(
    /^(?<head>.*?)\s*[-–]?\s*(?<a>\d+(?:\.\d+)?)\s*MM\s*[xX]\s*(?<b>\d+(?:\.\d+)?)\s*MTR?S?\b(?<tail>.*)$/i
  );
  if (match?.groups) {
    take(`${match.groups.head} ${match.groups.tail}`, size || fmtSize(match.groups.a, 'MM'));
  }

  // 5b) Parenthetical hose-box capacity: (FOR TWO 15MTR HOSES) / (FOR 15MTR HOSE) / (For One 15mts Hose)
  match = cleaned.match(
    /^(?<head>.*?)\(\s*(?<prefix>FOR\s+(?:TWO|ONE)\s+)\d+(?:\.\d+)?\s*(?:MTR?S?\.?|MTS)\s+(?<hose>HOSES?)\s*\)(?<tail>.*)$/i
  );
  if (match?.groups) {
    take(
      `${match.groups.head}(${match.groups.prefix}${match.groups.hose})${match.groups.tail}`,
      size
    );
  } else {
    match = cleaned.match(
      /^(?<head>.*?)\(\s*FOR\s+\d+(?:\.\d+)?\s*(?:MTR?S?\.?|MTS)\s+HOSE\s*\)(?<tail>.*)$/i
    );
    if (match?.groups) {
      take(`${match.groups.head}${match.groups.tail}`, size);
    }
  }

  // 5c) Hose / pipe length in metres: "30 MTR", "20MTR", "15 MTR LONG", "40 Mtr.", "15mts", "30MTS LENGTH"
  match = cleaned.match(
    /^(?<head>.*?)\b(?<a>\d+(?:\.\d+)?)\s*(?:MTR?S?\.?|MTS)\b\.?\s*(?:LONG|LENGTH)?\b(?<tail>.*)$/i
  );
  if (match?.groups) {
    take(`${match.groups.head}${match.groups.tail}`, size || fmtSize(match.groups.a, 'MTR'));
  }

  // 6) Leading diameter after brand: KARTAR 63MM (CP) …
  match = cleaned.match(/^(?<brand>KARTAR)\s+(?<a>\d+(?:\.\d+)?)\s*MM\b(?<rest>\s*.*)$/i);
  if (match?.groups) {
    take(`${match.groups.brand}${match.groups.rest}`, size || fmtSize(match.groups.a, 'MM'));
  }

  // 7) Pressure gauge range in parentheses — drop KG so names stay distinct without matching size patterns.
  if (/\(\s*PRESSURE\s+0\s+TO\s+\d+(?:\.\d+)?\s*KG\s*\)/i.test(cleaned)) {
    take(cleaned.replace(/\(\s*PRESSURE\s+0\s+TO\s+(\d+(?:\.\d+)?)\s*KG\s*\)/gi, '(PRESSURE 0 TO $1)'), size);
  }

  // 8) Trailing single-unit size (valves, extinguishers, BSP).
  const trailing = [
    /^(?<base>.+?)\s+(?<size>\d+(?:\.\d+)?)\s*(?<unit>MM)\s*$/i,
    /^(?<base>.+?)\s+(?<size>\d+(?:\.\d+)?)\s*(?<unit>KG)\s*$/i,
    /^(?<base>.+?)\s+(?<size>\d+(?:\.\d+)?)\s*(?<unit>LTR)\s*$/i,
    /^(?<base>.+?)\s+(?<size>\d+\/\d+)\s*"?\s*(?<unit>BSP)\s*$/i,
  ];
  for (const pattern of trailing) {
    match = cleaned.match(pattern);
    if (!match?.groups) continue;
    const base = match.groups.base.trim();
    if (/\b(TO|FROM|SIZE|X)\s*$/i.test(base)) continue;
    // Leftover reducing main: "… Tee 150mmx" + trailing branch already handled in (1);
    // if only main× remains with no branch, fold into compound when we already have a size — else treat as mm.
    const orphanMain = base.match(/^(?<stem>.+?)\s+(?<a>\d+(?:\.\d+)?)\s*mmx?$/i);
    if (orphanMain?.groups) {
      take(orphanMain.groups.stem, fmtCompoundMm(orphanMain.groups.a, match.groups.size));
    } else {
      take(base, size || fmtSize(match.groups.size, match.groups.unit));
    }
    if (String(match.groups.unit).toUpperCase() === 'MM') {
      const codeMatch = rawCode.match(CODE_DOT_NUM);
      if (codeMatch) {
        const num = codeMatch.groups.num;
        const raw = match.groups.size;
        const asInt = Number(raw);
        const sizeNum = Number.isInteger(asInt) ? String(asInt) : raw;
        if (num === sizeNum || num === raw) {
          sizeCodeBase = codeMatch.groups.base.toUpperCase();
        }
      }
    }
    break;
  }

  // 9) Orphan trailing "150mmx" / "250MMX" with no branch (shouldn't remain after Excel parse).
  match = cleaned.match(/^(?<base>.+?)\s+(?<a>\d+(?:\.\d+)?)\s*mmx\.?\s*$/i);
  if (match?.groups) {
    take(match.groups.base, size || fmtSize(match.groups.a, 'MM'));
  }

  // 10) Mid-name lone diameter before a word (e.g. "With 15mm Brass").
  match = cleaned.match(/^(?<head>.*?)\b(?<a>\d+(?:\.\d+)?)\s*mm\b(?<tail>\s+.+)$/i);
  if (match?.groups && !SIZE_IN_NAME_RE.test(match.groups.head + match.groups.tail)) {
    take(`${match.groups.head}${match.groups.tail}`, size || fmtSize(match.groups.a, 'MM'));
  }

  // 11) Kit / accessory capacities still written as 1KG / 2KG — hyphenate so they are not size tokens.
  if (/\d+(?:\.\d+)?\s*kg\b/i.test(cleaned)) {
    take(
      cleaned.replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, '$1-kg'),
      size
    );
  }

  // 12) Any remaining mm / NxN / SIZE N / MTR tokens — strip without inventing a size when unsure.
  if (SIZE_IN_NAME_RE.test(cleaned)) {
    let scrubbed = cleaned;
    scrubbed = scrubbed.replace(/\b(?:FOR\s+)?SIZE\s+\d+(?:\.\d+)?\s*(?:MM|KG|LTR)\b/gi, ' ');
    scrubbed = scrubbed.replace(/\b\d+(?:\.\d+)?\s*mmx?(?:\s*\d+(?:\.\d+)?\s*mm)?\b/gi, ' ');
    scrubbed = scrubbed.replace(/\b\d+\s*[xX]\s*\d+(?:\s*(?:CM|M))?\b/g, ' ');
    scrubbed = scrubbed.replace(/\b\d+(?:\.\d+)?\s*kg\b/gi, ' ');
    scrubbed = scrubbed.replace(/\b\d+(?:\.\d+)?\s*(?:MTR?S?\.?|MTS)\b\.?\s*(?:LONG|LENGTH)?\b/gi, ' ');
    take(scrubbed, size);
  }

  cleaned = tidyName(cleaned);
  if (!cleaned) cleaned = tidyName(String(name));

  return {
    name: cleaned,
    size: size || NA,
    sizeCodeBase,
  };
}

function sizeSortKey(label) {
  if (label === NA) return [1, 99999, label];
  const compound = String(label).match(/^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/i);
  if (compound) return [0, Number(compound[1]), Number(compound[2]), label];
  const match = String(label).match(/^(\d+(?:\.\d+)?)/);
  return [0, match ? Number(match[1]) : 9999, 0, label];
}

function pickCode(items, usedCodes) {
  const bases = items.map((it) => it.sizeCodeBase).filter(Boolean);
  if (bases.length && new Set(bases).size === 1) {
    return bases[0];
  }
  if (items.length === 1) return items[0].excelCode;

  let prefix = items[0].excelCode;
  for (const item of items.slice(1)) {
    while (prefix && !item.excelCode.startsWith(prefix)) {
      prefix = prefix.slice(0, -1);
    }
  }
  prefix = prefix.replace(/[.\-_]+$/g, '');
  if (prefix.length >= 3 && !usedCodes.has(prefix)) return prefix;
  return items[0].excelCode;
}

/**
 * Turn Excel rows [{code, name}] into the same shape as product-catalog.json.
 */
function catalogFromExcelRows(rows) {
  const parsed = [];
  for (const row of rows) {
    if (!row || !row.code || !row.name) continue;
    const excelCode = String(row.code).trim().toUpperCase();
    const excelName = String(row.name).replace(/\s+/g, ' ').trim();
    if (!excelCode || !excelName) continue;
    const stripped = stripSize(excelCode, excelName);
    parsed.push({
      excelCode,
      name: stripped.name,
      size: stripped.size,
      sizeCodeBase: stripped.sizeCodeBase,
      norm: normName(stripped.name),
    });
  }

  const clusters = new Map();
  for (const item of parsed) {
    if (!clusters.has(item.norm)) clusters.set(item.norm, []);
    clusters.get(item.norm).push(item);
  }

  const usedCodes = new Set();
  const products = [];
  for (const items of [...clusters.values()].sort((a, b) => a[0].norm.localeCompare(b[0].norm))) {
    let name = items[0].name;
    for (const item of items.slice(1)) name = preferName(name, item.name);
    let code = pickCode(items, usedCodes);
    if (usedCodes.has(code)) {
      code = items[0].excelCode;
      let n = 2;
      while (usedCodes.has(code)) {
        code = `${items[0].excelCode}-${n}`;
        n += 1;
      }
    }
    usedCodes.add(code);
    const sizes = [...new Set(items.map((it) => it.size))].sort((a, b) => {
      const ka = sizeSortKey(a);
      const kb = sizeSortKey(b);
      for (let i = 0; i < Math.max(ka.length, kb.length); i += 1) {
        const av = ka[i];
        const bv = kb[i];
        if (av === bv) continue;
        if (typeof av === 'number' && typeof bv === 'number') return av - bv;
        return String(av).localeCompare(String(bv));
      }
      return 0;
    });
    products.push({ code, name: name.slice(0, 255), sizes });
  }

  products.sort((a, b) => a.code.localeCompare(b.code));
  products.forEach((product, index) => {
    product.sortOrder = (index + 1) * 10;
  });

  const allSizes = [...new Set(products.flatMap((p) => p.sizes))].sort((a, b) => {
    const ka = sizeSortKey(a);
    const kb = sizeSortKey(b);
    for (let i = 0; i < Math.max(ka.length, kb.length); i += 1) {
      const av = ka[i];
      const bv = kb[i];
      if (av === bv) continue;
      if (typeof av === 'number' && typeof bv === 'number') return av - bv;
      return String(av).localeCompare(String(bv));
    }
    return 0;
  });

  return {
    source: 'excel-upload',
    products,
    sizes: allSizes.map((label, index) => ({ label, sortOrder: (index + 1) * 10 })),
  };
}

function parseExcelBuffer(buffer) {
  let XLSX;
  try {
    XLSX = require('xlsx');
  } catch (error) {
    throw ApiError.badRequest('Excel import is not available on this server (xlsx package missing).');
  }
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  if (!matrix.length) throw ApiError.badRequest('The spreadsheet is empty.');

  let headerIndex = matrix.findIndex(
    (row) =>
      Array.isArray(row) &&
      String(row[0] || '')
        .trim()
        .toUpperCase() === 'ITEM CODE'
  );
  if (headerIndex < 0) headerIndex = 3;

  const rows = [];
  for (const row of matrix.slice(headerIndex + 1)) {
    if (!row || (!row[0] && !row[1])) continue;
    rows.push({ code: row[0], name: row[1] });
  }
  if (!rows.length) throw ApiError.badRequest('No product rows found in the spreadsheet.');
  return catalogFromExcelRows(rows);
}

function loadBundledCatalog() {
  if (!fs.existsSync(DEFAULT_CATALOG_PATH)) {
    throw new Error(`Bundled catalog missing: ${DEFAULT_CATALOG_PATH}`);
  }
  const payload = JSON.parse(fs.readFileSync(DEFAULT_CATALOG_PATH, 'utf8'));
  if (!payload.products || !payload.sizes) {
    throw new Error('product-catalog.json must include products and sizes arrays.');
  }
  return payload;
}

function namesStillContainSize(catalog) {
  return (catalog.products || []).filter((p) => SIZE_IN_NAME_RE.test(String(p.name || '')));
}

async function importCatalog(catalog, { deactivateMissing = true } = {}) {
  if (!catalog?.products?.length) {
    throw ApiError.badRequest('Catalog has no products.');
  }

  const sizeLabels = new Map();
  for (const size of catalog.sizes || []) {
    if (!size?.label) continue;
    sizeLabels.set(String(size.label).trim(), Number(size.sortOrder) || 0);
  }
  for (const product of catalog.products) {
    for (const label of product.sizes || []) {
      if (!sizeLabels.has(label)) sizeLabels.set(label, 0);
    }
  }

  const summary = await db.transaction(async (tx) => {
    const sizeIdByLabel = new Map();
    let sizesUpserted = 0;
    for (const [label, sortOrder] of [...sizeLabels.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const existing = await tx.queryOne('SELECT id FROM sizes WHERE label = ?', [label]);
      if (existing) {
        await tx.execute('UPDATE sizes SET sort_order = ?, is_active = 1 WHERE id = ?', [
          sortOrder || 0,
          existing.id,
        ]);
        sizeIdByLabel.set(label, existing.id);
      } else {
        const id = await tx.insert('INSERT INTO sizes (label, sort_order, is_active) VALUES (?, ?, 1)', [
          label,
          sortOrder || 0,
        ]);
        sizeIdByLabel.set(label, id);
      }
      sizesUpserted += 1;
    }

    const importedCodes = [];
    let productsUpserted = 0;
    let links = 0;

    for (const product of catalog.products) {
      const code = String(product.code || '')
        .trim()
        .toUpperCase();
      const name = String(product.name || '').trim().slice(0, 255);
      if (!code || !name) continue;
      importedCodes.push(code);
      const sortOrder = Number(product.sortOrder) || 0;

      let productId;
      const existing = await tx.queryOne('SELECT id FROM products WHERE code = ?', [code]);
      if (existing) {
        await tx.execute('UPDATE products SET name = ?, sort_order = ?, is_active = 1 WHERE id = ?', [
          name,
          sortOrder,
          existing.id,
        ]);
        productId = existing.id;
      } else {
        productId = await tx.insert(
          'INSERT INTO products (code, name, sort_order, is_active) VALUES (?, ?, ?, 1)',
          [code, name, sortOrder]
        );
      }
      productsUpserted += 1;

      await tx.execute('DELETE FROM product_sizes WHERE product_id = ?', [productId]);
      const labels = [...new Set((product.sizes || []).map((label) => String(label).trim()).filter(Boolean))];
      let sizeSort = 0;
      for (const label of labels) {
        const sizeId = sizeIdByLabel.get(label);
        if (!sizeId) continue;
        sizeSort += 10;
        await tx.execute(
          'INSERT INTO product_sizes (product_id, size_id, sort_order) VALUES (?, ?, ?)',
          [productId, sizeId, sizeSort]
        );
        links += 1;
      }
    }

    let deactivated = 0;
    if (deactivateMissing && importedCodes.length) {
      const placeholders = importedCodes.map(() => '?').join(',');
      const result = await tx.execute(
        `UPDATE products SET is_active = 0 WHERE code NOT IN (${placeholders}) AND is_active = 1`,
        importedCodes
      );
      deactivated = result.affectedRows || 0;
    }

    return {
      productsUpserted,
      sizesUpserted,
      links,
      deactivated,
      productCount: importedCodes.length,
    };
  });

  return summary;
}

async function assertProductSize(productId, sizeId) {
  const row = await db.queryOne(
    `SELECT ps.product_id
       FROM product_sizes ps
       INNER JOIN products p ON p.id = ps.product_id
       INNER JOIN sizes s ON s.id = ps.size_id
      WHERE ps.product_id = ? AND ps.size_id = ? AND p.is_active = 1 AND s.is_active = 1`,
    [productId, sizeId]
  );
  if (!row) {
    throw ApiError.badRequest('That size is not available for the selected product.', { field: 'sizeId' });
  }
}

module.exports = {
  DEFAULT_CATALOG_PATH,
  SIZE_IN_NAME_RE,
  loadBundledCatalog,
  importCatalog,
  parseExcelBuffer,
  catalogFromExcelRows,
  stripSize,
  namesStillContainSize,
  assertProductSize,
};
