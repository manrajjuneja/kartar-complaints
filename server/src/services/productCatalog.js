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

const SIZE_AT_END = [
  /^(?<base>.+?)\s+(?<size>\d+(?:\.\d+)?)\s*(?<unit>MM)\s*$/i,
  /^(?<base>.+?)\s+(?<size>\d+(?:\.\d+)?)\s*(?<unit>KG)\s*$/i,
  /^(?<base>.+?)\s+(?<size>\d+(?:\.\d+)?)\s*(?<unit>LTR)\s*$/i,
  /^(?<base>.+?)\s+(?<size>\d+\/\d+)\s*"?\s*(?<unit>BSP)\s*$/i,
];
const CODE_DOT_NUM = /^(?<base>.+)\.(?<num>\d+)$/;
const NA = 'N/A';

function fmtSize(size, unit) {
  const u = String(unit).toUpperCase();
  if (u === 'MM') return `${size} mm`;
  if (u === 'KG') return `${size} kg`;
  if (u === 'LTR') return `${size} ltr`;
  if (u === 'BSP') return `${size}" BSP`;
  return `${size} ${u.toLowerCase()}`;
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

function stripSize(code, name) {
  const cleaned = String(name).replace(/\s+/g, ' ').trim();
  const rawCode = String(code).trim();
  for (const pattern of SIZE_AT_END) {
    const match = cleaned.match(pattern);
    if (!match || !match.groups) continue;
    const base = match.groups.base.trim();
    if (/\b(TO|FROM|SIZE|X)\s*$/i.test(base)) continue;
    const size = fmtSize(match.groups.size, match.groups.unit);
    let sizeCodeBase = null;
    const codeMatch = rawCode.match(CODE_DOT_NUM);
    if (codeMatch && String(match.groups.unit).toUpperCase() === 'MM') {
      const num = codeMatch.groups.num;
      const raw = match.groups.size;
      const asInt = Number(raw);
      const sizeNum = Number.isInteger(asInt) ? String(asInt) : raw;
      if (num === sizeNum || num === raw) {
        sizeCodeBase = codeMatch.groups.base.toUpperCase();
      }
    }
    return { name: base, size, sizeCodeBase };
  }
  return { name: cleaned, size: NA, sizeCodeBase: null };
}

function sizeSortKey(label) {
  if (label === NA) return [1, 99999, label];
  const match = String(label).match(/^(\d+(?:\.\d+)?)/);
  return [0, match ? Number(match[1]) : 9999, label];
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
      return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]));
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
    return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]));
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
  loadBundledCatalog,
  importCatalog,
  parseExcelBuffer,
  catalogFromExcelRows,
  assertProductSize,
};
