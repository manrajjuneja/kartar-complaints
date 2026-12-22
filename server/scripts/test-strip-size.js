'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  stripSize,
  parseExcelBuffer,
  SIZE_IN_NAME_RE,
  namesStillContainSize,
} = require('../src/services/productCatalog');

function check(code, name, expectName, expectSize) {
  const got = stripSize(code, name);
  assert.strictEqual(got.name, expectName, `${code} name\n got: ${got.name}\n want: ${expectName}`);
  assert.strictEqual(got.size, expectSize, `${code} size\n got: ${got.size}\n want: ${expectSize}`);
  assert.ok(!SIZE_IN_NAME_RE.test(got.name), `${code} still matches size pattern: ${got.name}`);
}

check('AF664', 'Kartar Isi Marked Di A/F Tee 150mmx 100mm.', 'Kartar Isi Marked Di A/F Tee', '150 x 100 mm');
check('FHT102', 'KARTAR DI FH TEE 250MM X 50MM', 'KARTAR DI FH TEE', '250 x 50 mm');
check('STP104', 'KARTAR DI D/S TAPER 250MMX100MM', 'KARTAR DI D/S TAPER', '250 x 100 mm');
check('AF332', 'KARTAR DI A/F TEE 80MMX 50MM', 'KARTAR DI A/F TEE', '80 x 50 mm');
check('K.1109.20', 'KARTAR TWO WAY WITH ACTUATOR SCREWED END SIZE 20MM', 'KARTAR TWO WAY WITH ACTUATOR SCREWED END', '20 mm');
check(
  'K709',
  'KARTAR GEAR FOR BUTTERFLY VALVE FOR SIZE 250MM TO 300MM',
  'KARTAR GEAR FOR BUTTERFLY VALVE',
  '250–300 mm'
);
check('K709.150', 'KARTAR GEAR FOR BUTTERFLY VALVE SIZE 150MM', 'KARTAR GEAR FOR BUTTERFLY VALVE', '150 mm');
check(
  'K709.250',
  'Kartar Gear For Butterfly Valve For Size 250mm To 250mm',
  'Kartar Gear For Butterfly Valve',
  '250 mm'
);
check(
  'K909-CG15',
  'KARTAR 63MM (CP) FIRE HOSE PIPE AS PER IS:8423 ISI MARKED WITH GM COUPLING',
  'KARTAR (CP) FIRE HOSE PIPE AS PER IS:8423 ISI MARKED WITH GM COUPLING',
  '63 mm'
);
check(
  'K912C.ALL.40',
  'KARTAR FIRE HOSE REEL (COMPACT TYPE) WITH 20MM X 40MTR LONG THERMOPLASTIC HOSE AS PER IS:12585',
  'KARTAR FIRE HOSE REEL (COMPACT TYPE) WITH LONG THERMOPLASTIC HOSE AS PER IS:12585',
  '20 mm'
);
check(
  'K909-CG30',
  'KARTAR (CP) FIRE HOSE PIPE 30 MTR AS PER IS:8423 ISI MARKED WITH GM COUPLING',
  'KARTAR (CP) FIRE HOSE PIPE AS PER IS:8423 ISI MARKED WITH GM COUPLING',
  '30 mtr'
);
check(
  'K909-R20G',
  'KARTAR RRL FIRE HOSE (TYPE 1) ISI MARKED 20MTR WITH GM COUPLING & COPPER BINDING',
  'KARTAR RRL FIRE HOSE (TYPE 1) ISI MARKED WITH GM COUPLING & COPPER BINDING',
  '20 mtr'
);
check(
  'K909-RT-2.15G',
  'KARTAR RRL HOSE PIPE 15 MTR LONG WITH GM COUPLING & COPPER BINDING (TYPE-2)',
  'KARTAR RRL HOSE PIPE WITH GM COUPLING & COPPER BINDING (TYPE-2)',
  '15 mtr'
);
check(
  'K912M-36MTR',
  'KARTAR MS HOSE REEL DRUM SWINGING TYPE (WALL MOUNTABLE) WITH 36 MTR LONG THERMO PLASTIC HOSE AS PER IS:12585 ISI MARKED & 3/4" SHUT OFF NOZZLE (MALAYSIAN TYPE)',
  'KARTAR MS HOSE REEL DRUM SWINGING TYPE (WALL MOUNTABLE) WITH THERMO PLASTIC HOSE AS PER IS:12585 ISI MARKED & 3/4" SHUT OFF NOZZLE (MALAYSIAN TYPE)',
  '36 mtr'
);
check(
  'K912M-40MTR',
  'KARTAR MS HOSE REEL DRUM SWINGING TYPE (WALL MOUNTABLE) WITH 40 Mtr. Long THERMO PLASTIC HOSE AS PER IS: 12585 ISI MARKED & 3/4" SHUT OFF NOZZLE (MALAYSIAN TYPE)',
  'KARTAR MS HOSE REEL DRUM SWINGING TYPE (WALL MOUNTABLE) WITH THERMO PLASTIC HOSE AS PER IS: 12585 ISI MARKED & 3/4" SHUT OFF NOZZLE (MALAYSIAN TYPE)',
  '40 mtr'
);
check(
  'K918D-FRP',
  'KARTAR FRP HOSE BOX DOUBLE DOOR (FOR TWO 15MTR HOSES)',
  'KARTAR FRP HOSE BOX DOUBLE DOOR (FOR TWO HOSES)',
  'N/A'
);
check(
  'K918F-S15',
  'KARTAR FRP HOSE BOX SINGLE DOOR (FOR 15MTR HOSE)',
  'KARTAR FRP HOSE BOX SINGLE DOOR',
  'N/A'
);
check(
  'KSPL.535',
  'KARTAR FIRE HOSE REEL DRUM SWINGING TYPE WITH RUBBER HOSE IS:444 ALONG WITH CONNECTING PIPE 1 MTR LONG',
  'KARTAR FIRE HOSE REEL DRUM SWINGING TYPE WITH RUBBER HOSE IS:444 ALONG WITH CONNECTING PIPE',
  '1 mtr'
);
check(
  'K909-R15G',
  'Kartar Rrl Fire Hose (Type A) Isi Marked 15mts With Gm Coupling & Copper Binding',
  'Kartar Rrl Fire Hose (Type A) Isi Marked With Gm Coupling & Copper Binding',
  '15 mtr'
);
check(
  'K913-H20(I)',
  'KARTAR THERMO PLASTIC HOSE (TYPE I) AS PER IS:12585 ISI MARKED 30MTS LENGTH',
  'KARTAR THERMO PLASTIC HOSE (TYPE I) AS PER IS:12585 ISI MARKED',
  '30 mtr'
);
check(
  'K980.WET.10KG',
  'KARTAR MODULAR K TYPE WET CHEMICAL STORED PRESSURE CEILING MOUNTED KITCHEN FIRE EXTINGUISHER SIZE 10KG',
  'KARTAR MODULAR K TYPE WET CHEMICAL STORED PRESSURE CEILING MOUNTED KITCHEN FIRE EXTINGUISHER',
  '10 kg'
);
check(
  'K987.2LTR',
  'KARTAR WET CHEMICL (CLASS F) STORED PRESSURE TYPE PORTABLE K TYPE KITCHEN FIRE EXTINGUISHER SIZE 2LTR',
  'KARTAR WET CHEMICL (CLASS F) STORED PRESSURE TYPE PORTABLE K TYPE KITCHEN FIRE EXTINGUISHER',
  '2 ltr'
);
check(
  'KVS-80 001',
  'KARTAR SIGNAGE - FIRE EXIT (MAN RUNNING RIGHT SIDE UP ARROW) 30 X 10 CM',
  'KARTAR SIGNAGE - FIRE EXIT (MAN RUNNING RIGHT SIDE UP ARROW)',
  '30 x 10 cm'
);
check(
  'K924-100-16',
  'KARTAR PRESSURE GAUGE (BOURDON TYPE - GLYCERIN FILLED) SS BODY & BRASS INTERNALS,CONNECTION 3/8" BSP (M) (PRESSURE 0 TO 16 KG)',
  'KARTAR PRESSURE GAUGE (BOURDON TYPE - GLYCERIN FILLED) SS BODY & BRASS INTERNALS,CONNECTION 3/8" BSP (M) (PRESSURE 0 TO 16)',
  'N/A'
);
check(
  'K982-1',
  'KARTAR FIRE SAFETY KIT - BASIC (K970.MAP50 - 1KG + K985.450ML + FIRE BLANKET)',
  'KARTAR FIRE SAFETY KIT - BASIC (K970.MAP50 - 1-kg + K985.450ML + FIRE BLANKET)',
  'N/A'
);
check(
  'K503.100',
  'Kartar Ci D/F Sluice Valve Isi Pn 1.6 Pd With Ssp & Cap 100mm',
  'Kartar Ci D/F Sluice Valve Isi Pn 1.6 Pd With Ssp & Cap',
  '100 mm'
);
check(
  'K914-B',
  'Kartar Brass Shutt Off Nozzle With 15mm Brass Ball Valve 3/4',
  'Kartar Brass Shutt Off Nozzle With Brass Ball Valve 3/4',
  '15 mm'
);
check(
  'K988.BKT',
  'KARTAR FIRE BLANKET- FIBREGLASS MATERIAL WHITE COLORED SIZE (1M X 2M)',
  'KARTAR FIRE BLANKET- FIBREGLASS MATERIAL WHITE COLORED',
  '1 x 2 m'
);

const xlsxCandidates = [
  path.resolve(
    __dirname,
    '../../../../AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-08bc20fb-7a77-452e-9201-136b679a0c29/files/uploads/KVPL PRODUCT list.xlsx'
  ),
  'C:/Users/manra/AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-08bc20fb-7a77-452e-9201-136b679a0c29/files/uploads/KVPL PRODUCT list.xlsx',
  'C:/Users/manra/Downloads/KVPL PRODUCT list.xlsx',
];
const xlsxPath = xlsxCandidates.find((p) => fs.existsSync(p));
if (!xlsxPath) {
  console.error('Excel source not found');
  process.exit(1);
}

const catalog = parseExcelBuffer(fs.readFileSync(xlsxPath));
const bad = namesStillContainSize(catalog);
console.log(
  JSON.stringify(
    {
      ok: bad.length === 0,
      products: catalog.products.length,
      sizes: catalog.sizes.length,
      bad: bad.length,
      samples: bad.slice(0, 15).map((p) => ({ code: p.code, name: p.name, sizes: p.sizes })),
    },
    null,
    2
  )
);
if (bad.length) process.exit(1);
console.log('strip-size tests passed');
