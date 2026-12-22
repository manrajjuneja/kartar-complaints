'use strict';

/**
 * Demo data for trying the app out.
 *
 *   npm run seed:demo
 *   npm run seed:demo -- --wipe
 *
 * Refuses to run in production unless you pass --force.
 */

const bcrypt = require('bcryptjs');
const config = require('../src/config');
const db = require('../src/db/pool');

const DEMO_PASSWORD = 'Kartar@Demo1';
const DEMO_TAG = '[demo]';

const DEPARTMENTS = ['Sales North', 'Sales West', 'Quality', 'Back Office', 'Works'];

const PEOPLE = [
  { username: 'demo.mgmt', fullName: 'Ravinder Singh', role: 'MANAGEMENT', department: 'Works', designation: 'Works Manager' },
  { username: 'demo.qc', fullName: 'Simran Kaur', role: 'QC', department: 'Quality', designation: 'QA Head' },
  { username: 'demo.bo', fullName: 'Neha Sharma', role: 'BACK_OFFICE', department: 'Back Office', designation: 'Coordinator' },
  { username: 'demo.rsh1', fullName: 'Harpreet Singh', role: 'RSH', department: 'Sales North', designation: 'RSH North' },
  { username: 'demo.rsh2', fullName: 'Amit Kumar', role: 'RSH', department: 'Sales West', designation: 'RSH West' },
  {
    username: 'demo.sm1',
    fullName: 'Gurpreet Singh',
    role: 'SM',
    department: 'Sales North',
    designation: 'SM North',
    reportsTo: 'demo.rsh1',
  },
];

const DEALERS = ['Ludhiana Traders', 'Pune Valves Mart', 'Chennai Pipe House', 'Jaipur Sanitary'];
const CITIES = ['Ludhiana', 'Pune', 'Chennai', 'Jaipur', 'Ahmedabad'];
const DETAILS = [
  'Seat leakage reported after hydro test at site.',
  'Body casting porosity on the flange face.',
  'Stem not rotating freely, excess torque.',
  'Paint peel on the body after one monsoon.',
  'Wrong size supplied against the PO.',
];

let seedValue = 20260401;
function random() {
  seedValue = (seedValue * 1103515245 + 12345) % 2147483648;
  return seedValue / 2147483648;
}
function pick(list) {
  return list[Math.floor(random() * list.length)];
}
function between(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}
function daysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

async function wipeDemo(peopleIds) {
  if (!peopleIds.length) return;
  const placeholders = peopleIds.map(() => '?').join(',');
  await db.execute(
    `DELETE FROM complaints WHERE created_by IN (${placeholders})`,
    peopleIds
  );
  await db.execute(`DELETE FROM users WHERE id IN (${placeholders})`, peopleIds);
}

async function main() {
  if (config.isProduction && !process.argv.includes('--force')) {
    throw new Error('Refusing to seed demo data in production. Pass --force if you mean it.');
  }

  const wipe = process.argv.includes('--wipe');
  const existingDemo = await db.query(
    "SELECT id FROM users WHERE username LIKE 'demo.%'"
  );
  if (wipe) {
    await wipeDemo(existingDemo.map((row) => row.id));
    console.log('Wiped previous demo users and their complaints.');
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, config.auth.bcryptRounds);
  const deptIds = new Map();
  for (const name of DEPARTMENTS) {
    const existing = await db.queryOne('SELECT id FROM departments WHERE name = ?', [name]);
    if (existing) deptIds.set(name, existing.id);
    else {
      const id = await db.insert('INSERT INTO departments (name) VALUES (?)', [name]);
      deptIds.set(name, id);
    }
  }

  const people = [];
  // Insert RSH (and other non-SM) first so SM reports_to can resolve.
  const orderedPeople = [
    ...PEOPLE.filter((person) => person.role !== 'SM'),
    ...PEOPLE.filter((person) => person.role === 'SM'),
  ];
  for (const person of orderedPeople) {
    const existing = await db.queryOne('SELECT id, username, role FROM users WHERE username = ?', [
      person.username,
    ]);
    if (existing) {
      if (person.role === 'SM' && person.reportsTo) {
        const manager = people.find((p) => p.username === person.reportsTo);
        if (manager) {
          await db.execute(
            'UPDATE users SET reports_to_user_id = ? WHERE id = ? AND role = ?',
            [manager.id, existing.id, 'SM']
          );
        }
      }
      people.push({ ...person, id: existing.id });
      continue;
    }
    let reportsToId = null;
    if (person.role === 'SM' && person.reportsTo) {
      const manager =
        people.find((p) => p.username === person.reportsTo) ||
        (await db.queryOne('SELECT id FROM users WHERE username = ? AND role = ?', [
          person.reportsTo,
          'RSH',
        ]));
      reportsToId = manager?.id || null;
      if (!reportsToId) {
        throw new Error(`Demo SM ${person.username} needs RSH ${person.reportsTo} first.`);
      }
    }
    const id = await db.insert(
      `INSERT INTO users (username, full_name, password_hash, role, department_id, designation,
                          reports_to_user_id, must_change_password, is_active, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, UTC_TIMESTAMP())`,
      [
        person.username,
        `${DEMO_TAG} ${person.fullName}`,
        passwordHash,
        person.role,
        deptIds.get(person.department),
        person.designation,
        reportsToId,
      ]
    );
    people.push({ ...person, id });
  }

  const productSizes = await db.query(
    `SELECT ps.product_id, ps.size_id
       FROM product_sizes ps
       INNER JOIN products p ON p.id = ps.product_id AND p.is_active = 1
       INNER JOIN sizes s ON s.id = ps.size_id AND s.is_active = 1`
  );
  if (!productSizes.length) {
    throw new Error('No product↔size links found. Run npm run seed:products first.');
  }
  const types = await db.query('SELECT id FROM complaint_types WHERE is_active = 1');
  const rsh = people.filter((p) => p.role === 'RSH');
  const sm = people.filter((p) => p.role === 'SM');
  const raisers = [...rsh, ...sm];
  const qc = people.find((p) => p.role === 'QC');
  const bo = people.find((p) => p.role === 'BACK_OFFICE');
  const mgmt = people.find((p) => p.role === 'MANAGEMENT');

  const stages = [
    'AWAITING_MATERIAL',
    'AWAITING_OBSERVATIONS',
    'OBSERVATIONS',
    'AWAITING_BO_RSH_CONFIRM',
    'AWAITING_CLOSURE',
    'CLOSED',
  ];

  let created = 0;
  for (let i = 0; i < 18; i += 1) {
    const creator = pick(raisers.length ? raisers : rsh);
    const sending = i % 3 !== 0;
    const stage = stages[i % stages.length];
    const initial = sending ? 'AWAITING_MATERIAL' : 'AWAITING_OBSERVATIONS';
    const createdAt = daysAgo(between(2, 40));

    const catalogPick = pick(productSizes);
    const id = await db.insert(
      `INSERT INTO complaints (
         created_by, sending_material, status, dealer_name, customer_name, city,
         product_id, size_id, complaint_type_id, details, suggested_resolution, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        creator.id,
        sending ? 1 : 0,
        initial,
        pick(DEALERS),
        'Site engineer',
        pick(CITIES),
        catalogPick.product_id,
        catalogPick.size_id,
        pick(types).id,
        `${DEMO_TAG} ${pick(DETAILS)}`,
        'Replace / rework and advise.',
        createdAt,
      ]
    );
    await db.execute(
      `INSERT INTO complaint_events (complaint_id, actor_id, event, to_status, created_at)
       VALUES (?, ?, 'CREATED', ?, ?)`,
      [id, creator.id, initial, createdAt]
    );

    async function setStatus(status, extraSql = '', extraParams = []) {
      await db.execute(
        `UPDATE complaints SET status = ? ${extraSql} WHERE id = ?`,
        [status, ...extraParams, id]
      );
    }

    if (sending && stage !== 'AWAITING_MATERIAL') {
      const at = daysAgo(between(1, 20));
      await setStatus(
        'AWAITING_OBSERVATIONS',
        ', material_received_at = ?, material_received_by = ?',
        [at, bo.id]
      );
      await db.execute(
        `INSERT INTO complaint_events (complaint_id, actor_id, event, from_status, to_status, created_at)
         VALUES (?, ?, 'MATERIAL_RECEIVED', 'AWAITING_MATERIAL', 'AWAITING_OBSERVATIONS', ?)`,
        [id, bo.id, at]
      );
    }

    const afterMaterial = sending ? 'AWAITING_OBSERVATIONS' : initial;
    if (['OBSERVATIONS', 'AWAITING_BO_RSH_CONFIRM', 'AWAITING_CLOSURE', 'CLOSED'].includes(stage)) {
      const at = daysAgo(between(1, 15));
      await setStatus(
        'OBSERVATIONS',
        ', observations = ?, observations_at = ?, observations_by = ?',
        [`${DEMO_TAG} Leak path confirmed on seat.`, at, qc.id]
      );
      await db.execute(
        `INSERT INTO complaint_events (complaint_id, actor_id, event, from_status, to_status, created_at)
         VALUES (?, ?, 'OBSERVATIONS_RECORDED', ?, 'OBSERVATIONS', ?)`,
        [id, qc.id, afterMaterial, at]
      );
    }

    if (['AWAITING_BO_RSH_CONFIRM', 'AWAITING_CLOSURE', 'CLOSED'].includes(stage)) {
      const at = daysAgo(between(1, 10));
      await setStatus(
        'AWAITING_BO_RSH_CONFIRM',
        ', solution = ?, solution_at = ?, solution_by = ?',
        [`${DEMO_TAG} Rework seat and re-hydro.`, at, qc.id]
      );
      await db.execute(
        `INSERT INTO complaint_events (complaint_id, actor_id, event, from_status, to_status, created_at)
         VALUES (?, ?, 'SOLUTION_RECORDED', 'OBSERVATIONS', 'AWAITING_BO_RSH_CONFIRM', ?)`,
        [id, qc.id, at]
      );
    }

    if (['AWAITING_CLOSURE', 'CLOSED'].includes(stage)) {
      const at = daysAgo(between(1, 6));
      await db.execute(
        `UPDATE complaints SET bo_confirmed_at = ?, bo_confirmed_by = ?,
                               rsh_confirmed_at = ?, rsh_confirmed_by = ?, status = 'AWAITING_CLOSURE'
         WHERE id = ?`,
        [at, bo.id, at, creator.id, id]
      );
    }

    if (stage === 'CLOSED') {
      const at = daysAgo(between(0, 4));
      await db.execute(
        `UPDATE complaints SET status = 'CLOSED', closed_at = ?, closed_by = ?,
                               cost_amount = ?, cost_updated_at = ?, cost_updated_by = ?
         WHERE id = ?`,
        [at, mgmt.id, between(1500, 18000), at, bo.id, id]
      );
    }

    created += 1;
  }

  const [{ total }] = await db.query('SELECT COUNT(*) AS total FROM complaints');
  console.log('\nDemo data ready.');
  console.log(`  Password for every demo.* account: ${DEMO_PASSWORD}`);
  console.log(`  ${people.length} people, ${created} complaints (${total} in total).`);
  console.log('  Usernames: demo.mgmt, demo.qc, demo.bo, demo.rsh1, demo.rsh2\n');
}

main()
  .then(async () => {
    await db.close();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('\nDemo seed failed:', error.message, '\n');
    await db.close().catch(() => {});
    process.exit(1);
  });
