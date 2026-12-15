'use strict';

/**
 * Load the KVPL dealer catalog into MySQL.
 *
 *   npm run seed:dealers
 *
 * Reads server/db/data/dealer-catalog.json (generated from Manraj's Excel).
 * Safe to re-run on production: upserts dealers by match key and deactivates
 * rows no longer in the file.
 *
 * Optional:
 *   DEALER_CATALOG_JSON=/path/to/file.json npm run seed:dealers
 */

const path = require('path');
const fs = require('fs');
const db = require('../src/db/pool');
const {
  DEFAULT_CATALOG_PATH,
  loadBundledCatalog,
  importCatalog,
} = require('../src/services/dealerCatalog');

async function main() {
  const override = process.env.DEALER_CATALOG_JSON;
  let catalog;
  if (override) {
    const resolved = path.resolve(override);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Catalog file not found: ${resolved}`);
    }
    catalog = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    console.log(`Loading catalog from ${resolved}`);
  } else {
    catalog = loadBundledCatalog();
    console.log(`Loading bundled catalog from ${DEFAULT_CATALOG_PATH}`);
  }

  const summary = await importCatalog(catalog, { deactivateMissing: true });
  console.log('\nDealer catalog import complete');
  console.log(`  Dealers upserted : ${summary.dealersUpserted}`);
  console.log(`  Deactivated old  : ${summary.deactivated}`);
  console.log(`  Dealer count     : ${summary.dealerCount}`);
  console.log('');
}

main()
  .then(async () => {
    await db.close();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('\nseed:dealers failed:', error.message, '\n');
    await db.close().catch(() => {});
    process.exit(1);
  });
