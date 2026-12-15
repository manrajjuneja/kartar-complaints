'use strict';

/**
 * Load / refresh the dealers catalog from the bundled KVPL JSON
 * (or a freshly parsed Excel workbook). Safe to re-run: upserts by match_key
 * and deactivates dealers that are no longer in the file.
 */

const fs = require('fs');
const path = require('path');
const db = require('../db/pool');
const { ApiError } = require('../middleware/errors');

const DEFAULT_CATALOG_PATH = path.join(__dirname, '..', '..', 'db', 'data', 'dealer-catalog.json');

function tidy(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildMatchKey({ name, state, station, smName }) {
  return [name, state, station, smName]
    .map((part) => tidy(part).toUpperCase())
    .join('|');
}

function shapeDealer(row, index) {
  const name = tidy(row.name).slice(0, 160);
  const state = tidy(row.state).slice(0, 80);
  const station = tidy(row.station).slice(0, 80);
  const rsh = tidy(row.rsh).slice(0, 80);
  const smName = tidy(row.smName ?? row.sm_name).slice(0, 80);
  if (!name) return null;
  return {
    matchKey: tidy(row.matchKey || row.match_key) || buildMatchKey({ name, state, station, smName }),
    name,
    state,
    station,
    rsh,
    smName,
    sortOrder: Number(row.sortOrder ?? row.sort_order) || (index + 1) * 10,
  };
}

/**
 * Turn Excel / JSON rows into the bundled dealer-catalog.json shape.
 */
function catalogFromRows(rows, source = 'dealer-rows') {
  const dealers = [];
  const seen = new Set();
  for (const row of rows || []) {
    if (!row) continue;
    const shaped = shapeDealer(
      {
        name: row.name ?? row['Dealer Name'],
        state: row.state ?? row.State,
        station: row.station ?? row.Station,
        rsh: row.rsh ?? row.RSH,
        smName: row.smName ?? row.sm_name ?? row['SM Name'],
        matchKey: row.matchKey ?? row.match_key,
        sortOrder: row.sortOrder ?? row.sort_order,
      },
      dealers.length
    );
    if (!shaped) continue;
    if (seen.has(shaped.matchKey)) continue;
    seen.add(shaped.matchKey);
    dealers.push(shaped);
  }

  dealers.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  dealers.forEach((dealer, index) => {
    dealer.sortOrder = (index + 1) * 10;
  });

  return {
    source,
    dealers,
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
        .toLowerCase() === 'dealer name'
  );
  if (headerIndex < 0) headerIndex = 0;

  const header = (matrix[headerIndex] || []).map((cell) => tidy(cell).toLowerCase());
  const col = (label) => header.findIndex((cell) => cell === label);

  const nameCol = col('dealer name');
  const stateCol = col('state');
  const stationCol = col('station');
  const rshCol = col('rsh');
  const smCol = col('sm name');

  if (nameCol < 0) {
    throw ApiError.badRequest('Expected a "Dealer Name" column in the first sheet.');
  }

  const rows = [];
  for (const row of matrix.slice(headerIndex + 1)) {
    if (!row || !row[nameCol]) continue;
    rows.push({
      name: row[nameCol],
      state: stateCol >= 0 ? row[stateCol] : '',
      station: stationCol >= 0 ? row[stationCol] : '',
      rsh: rshCol >= 0 ? row[rshCol] : '',
      smName: smCol >= 0 ? row[smCol] : '',
    });
  }
  if (!rows.length) throw ApiError.badRequest('No dealer rows found in the spreadsheet.');
  return catalogFromRows(rows, 'excel-upload');
}

function loadBundledCatalog() {
  if (!fs.existsSync(DEFAULT_CATALOG_PATH)) {
    throw new Error(`Bundled catalog missing: ${DEFAULT_CATALOG_PATH}`);
  }
  const payload = JSON.parse(fs.readFileSync(DEFAULT_CATALOG_PATH, 'utf8'));
  if (!payload.dealers || !Array.isArray(payload.dealers)) {
    throw new Error('dealer-catalog.json must include a dealers array.');
  }
  return catalogFromRows(payload.dealers, payload.source || 'dealer-catalog.json');
}

async function importCatalog(catalog, { deactivateMissing = true } = {}) {
  const dealers = (catalog?.dealers || []).map((row, index) => shapeDealer(row, index)).filter(Boolean);
  if (!dealers.length) {
    throw ApiError.badRequest('Catalog has no dealers.');
  }

  const summary = await db.transaction(async (tx) => {
    const importedKeys = [];
    let dealersUpserted = 0;

    for (const dealer of dealers) {
      importedKeys.push(dealer.matchKey);
      const existing = await tx.queryOne('SELECT id FROM dealers WHERE match_key = ?', [dealer.matchKey]);
      if (existing) {
        await tx.execute(
          `UPDATE dealers
              SET name = ?, state = ?, station = ?, rsh = ?, sm_name = ?, sort_order = ?, is_active = 1
            WHERE id = ?`,
          [dealer.name, dealer.state, dealer.station, dealer.rsh, dealer.smName, dealer.sortOrder, existing.id]
        );
      } else {
        await tx.insert(
          `INSERT INTO dealers (match_key, name, state, station, rsh, sm_name, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
          [
            dealer.matchKey,
            dealer.name,
            dealer.state,
            dealer.station,
            dealer.rsh,
            dealer.smName,
            dealer.sortOrder,
          ]
        );
      }
      dealersUpserted += 1;
    }

    let deactivated = 0;
    if (deactivateMissing && importedKeys.length) {
      const placeholders = importedKeys.map(() => '?').join(',');
      const result = await tx.execute(
        `UPDATE dealers SET is_active = 0 WHERE match_key NOT IN (${placeholders}) AND is_active = 1`,
        importedKeys
      );
      deactivated = result.affectedRows || 0;
    }

    return {
      dealersUpserted,
      deactivated,
      dealerCount: importedKeys.length,
    };
  });

  return summary;
}

module.exports = {
  DEFAULT_CATALOG_PATH,
  loadBundledCatalog,
  importCatalog,
  parseExcelBuffer,
  catalogFromRows,
  buildMatchKey,
};
