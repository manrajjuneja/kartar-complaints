'use strict';

/**
 * Rebuild server/db/data/product-catalog.json from the KVPL Excel workbook.
 *
 *   node scripts/rebuild-product-catalog.js [path/to/KVPL PRODUCT list.xlsx]
 */

const fs = require('fs');
const path = require('path');
const {
  DEFAULT_CATALOG_PATH,
  parseExcelBuffer,
  namesStillContainSize,
} = require('../src/services/productCatalog');

const defaultCandidates = [
  path.resolve(
    __dirname,
    '../../../..',
    'AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-08bc20fb-7a77-452e-9201-136b679a0c29/files/uploads/KVPL PRODUCT list.xlsx'
  ),
  'C:/Users/manra/AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-08bc20fb-7a77-452e-9201-136b679a0c29/files/uploads/KVPL PRODUCT list.xlsx',
  'C:/Users/manra/Downloads/KVPL PRODUCT list.xlsx',
];

const input = process.argv[2] || defaultCandidates.find((p) => fs.existsSync(p));
if (!input || !fs.existsSync(input)) {
  console.error('Usage: node scripts/rebuild-product-catalog.js <KVPL PRODUCT list.xlsx>');
  process.exit(1);
}

const catalog = parseExcelBuffer(fs.readFileSync(input));
catalog.source = path.basename(input);
catalog.generatedAt = new Date().toISOString();

const bad = namesStillContainSize(catalog);
if (bad.length) {
  console.error(`Refusing to write catalog: ${bad.length} names still contain size text`);
  bad.slice(0, 20).forEach((p) => console.error(`  ${p.code}: ${p.name}`));
  process.exit(1);
}

fs.writeFileSync(DEFAULT_CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.log(`Wrote ${DEFAULT_CATALOG_PATH}`);
console.log(`  products: ${catalog.products.length}`);
console.log(`  sizes   : ${catalog.sizes.length}`);
console.log(`  source  : ${catalog.source}`);
