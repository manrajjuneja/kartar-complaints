'use strict';

/**
 * Rebuild server/db/data/dealer-catalog.json from the KVPL Excel workbook.
 *
 *   node scripts/rebuild-dealer-catalog.js [path/to/KVPL Dealer List.xlsx]
 */

const fs = require('fs');
const path = require('path');
const {
  DEFAULT_CATALOG_PATH,
  parseExcelBuffer,
} = require('../src/services/dealerCatalog');

const defaultCandidates = [
  path.resolve(
    __dirname,
    '../../../..',
    'AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-08bc20fb-7a77-452e-9201-136b679a0c29/files/uploads/KVPL Dealer List.xlsx'
  ),
  'C:/Users/manra/AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-08bc20fb-7a77-452e-9201-136b679a0c29/files/uploads/KVPL Dealer List.xlsx',
  'C:/Users/manra/Downloads/KVPL Dealer List.xlsx',
];

const input = process.argv[2] || defaultCandidates.find((p) => fs.existsSync(p));
if (!input || !fs.existsSync(input)) {
  console.error('Usage: node scripts/rebuild-dealer-catalog.js <KVPL Dealer List.xlsx>');
  process.exit(1);
}

const catalog = parseExcelBuffer(fs.readFileSync(input));
catalog.source = path.basename(input);
catalog.generatedAt = new Date().toISOString();

fs.writeFileSync(DEFAULT_CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.log(`Wrote ${DEFAULT_CATALOG_PATH}`);
console.log(`  dealers: ${catalog.dealers.length}`);
console.log(`  source : ${catalog.source}`);
