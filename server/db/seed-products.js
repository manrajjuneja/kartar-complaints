'use strict';

/**
 * Load the KVPL product / size catalog into MySQL.
 *
 *   npm run seed:products
 *
 * Reads server/db/data/product-catalog.json (generated from Manraj's Excel).
 * Safe to re-run on production: upserts products and sizes, rebuilds
 * product_sizes links, and deactivates product codes no longer in the file.
 *
 * Optional:
 *   PRODUCT_CATALOG_JSON=/path/to/file.json npm run seed:products
 */

const path = require('path');
const fs = require('fs');
const db = require('../src/db/pool');
const {
  DEFAULT_CATALOG_PATH,
  loadBundledCatalog,
  importCatalog,
} = require('../src/services/productCatalog');

async function main() {
  const override = process.env.PRODUCT_CATALOG_JSON;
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
  console.log('\nProduct catalog import complete');
  console.log(`  Products upserted : ${summary.productsUpserted}`);
  console.log(`  Sizes upserted    : ${summary.sizesUpserted}`);
  console.log(`  Product↔size links: ${summary.links}`);
  console.log(`  Deactivated old   : ${summary.deactivated}`);
  console.log('');
}

main()
  .then(async () => {
    await db.close();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('\nseed:products failed:', error.message, '\n');
    await db.close().catch(() => {});
    process.exit(1);
  });
