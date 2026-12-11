/**
 * Automated Refactor Verification Guardrail (Ponytail Single Runnable Check)
 * Verifies:
 * 1. Zero broken inline HTML/template handlers (on*=... vs window.* registrations)
 * 2. Zero circular ES module imports & strict layer boundaries (src/core cannot import src/modules)
 * 3. Exact preservation of all 9 caffe1966_pos_* localStorage keys
 * 4. Pure cashbook 2-shift financial math regression assertions (when cashbook-calc.js exists)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();

function listJsFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listJsFiles(full, acc);
    else if (entry.name.endsWith('.js')) acc.push(full);
  }
  return acc;
}

const appJsFiles = [
  path.join(ROOT, 'main.js'),
  ...listJsFiles(path.join(ROOT, 'src')),
].filter(f => fs.existsSync(f));

// ------------------------------------------------------------------
// 1. Inline Handler Integrity Check (index.html + all JS templates)
// ------------------------------------------------------------------
const windowGlobals = new Set(['print']);
for (const file of appJsFiles) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/window\.([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=/g)) {
    windowGlobals.add(m[1]);
  }
  // Support Object.assign(window, { fnA, fnB: ... })
  for (const m of src.matchAll(/Object\.assign\(\s*window\s*,\s*\{([\s\S]*?)\}\s*\)/g)) {
    const body = m[1];
    for (const keyMatch of body.matchAll(/(?:^|,|\n)\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(?::|,|\n|$)/g)) {
      windowGlobals.add(keyMatch[1]);
    }
  }
}

function collectInlineHandlerCalls(text) {
  const calls = new Set();
  const re = /\bon[a-z]+\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let m;
  while ((m = re.exec(text))) {
    // Strip JS template interpolations ${...} which run at render time, not click time
    const expr = (m[1] || m[2] || '').replace(/\$\{[^}]*\}/g, '');
    for (const cm of expr.matchAll(/(?:window\.)?([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/g)) {
      const fn = cm[1];
      if (['document', 'event', 'this', 'console', 'alert', 'confirm', 'parseInt', 'parseFloat', 'Number', 'String'].includes(fn)) continue;
      if (expr.includes('.' + fn + '(') && !expr.includes('window.' + fn + '(')) continue;
      calls.add(fn);
    }
  }
  return calls;
}

const htmlText = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const allInlineCalls = collectInlineHandlerCalls(htmlText);
for (const file of appJsFiles) {
  const src = fs.readFileSync(file, 'utf8');
  for (const fn of collectInlineHandlerCalls(src)) allInlineCalls.add(fn);
}

const missingHandlers = [...allInlineCalls].filter(fn => !windowGlobals.has(fn)).sort();
assert.equal(
  missingHandlers.length,
  0,
  `Broken inline HTML/template handlers missing from window.*: ${missingHandlers.join(', ')}`
);
console.log(`[PASS] 1. Inline handlers verified (${allInlineCalls.size} handlers -> ${windowGlobals.size} window.* globals)`);

// ------------------------------------------------------------------
// 2. Strict DAG / Zero Circular Imports & Layer Boundary Check
// ------------------------------------------------------------------
const graph = new Map();
for (const file of appJsFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const src = fs.readFileSync(file, 'utf8');
  const deps = [];
  const importSpecs = [
    ...Array.from(src.matchAll(/^\s*import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/gm), m => m[1]),
    ...Array.from(src.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g), m => m[1]),
  ];
  for (const spec of importSpecs) {
    if (!spec.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(file), spec);
    const depRel = path.relative(ROOT, resolved).replace(/\\/g, '/');
    deps.push(depRel);
    // Layer 0 guard: src/core/* must NEVER import src/modules/*
    if (rel.startsWith('src/core/') && depRel.startsWith('src/modules/')) {
      assert.fail(`Layer violation: ${rel} imports ${depRel}`);
    }
  }
  graph.set(rel, deps);
}

const visiting = new Set();
const visited = new Set();
function dfs(node, stack) {
  if (visiting.has(node)) {
    const cycleStart = stack.indexOf(node);
    assert.fail(`Circular ES module import detected: ${[...stack.slice(cycleStart), node].join(' -> ')}`);
  }
  if (visited.has(node)) return;
  visiting.add(node);
  for (const dep of graph.get(node) || []) {
    if (graph.has(dep)) dfs(dep, [...stack, node]);
  }
  visiting.delete(node);
  visited.add(node);
}
for (const node of graph.keys()) dfs(node, []);
console.log(`[PASS] 2. Strict DAG verified (${graph.size} local ES modules, 0 cycles, 0 layer violations)`);

// ------------------------------------------------------------------
// 3. localStorage Key Preservation Check
// ------------------------------------------------------------------
const storePath = path.join(ROOT, 'src', 'core', 'store.js');
if (fs.existsSync(storePath)) {
  const memStore = new Map();
  globalThis.localStorage = {
    getItem: k => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => memStore.set(k, String(v)),
    removeItem: k => memStore.delete(k),
    clear: () => memStore.clear(),
  };

  const storeMod = await import(pathToFileURL(storePath).href);
  const EXPECTED_KEYS = {
    HISTORY: 'caffe1966_pos_history_v1',
    PRODUCTS: 'caffe1966_pos_products_v1',
    EXPENSES: 'caffe1966_pos_expenses_v1',
    CASHBOOK: 'caffe1966_pos_cashbook_v1',
    TAXES: 'caffe1966_pos_taxes_v1',
    USERS: 'caffe1966_pos_users_v1',
    SESSION: 'caffe1966_pos_session_v1',
    ATTENDANCE: 'caffe1966_pos_attendance_v1',
    CLEAN_INITIAL: 'caffe1966_pos_clean_slate_v1',
  };
  assert.deepEqual(storeMod.STORAGE_KEYS, EXPECTED_KEYS, 'STORAGE_KEYS mismatch — would break existing store data!');
  console.log('[PASS] 3. All 9 caffe1966_pos_* localStorage keys preserved verbatim');

  // ------------------------------------------------------------------
  // 4. Pure Cashbook Financial Math Regression Check (Phase 2+)
  // ------------------------------------------------------------------
  const calcPath = path.join(ROOT, 'src', 'modules', 'cashbook-calc.js');
  if (fs.existsSync(calcPath)) {
    const calcMod = await import(pathToFileURL(calcPath).href);
    const { state } = storeMod;

    // 4a. Denomination calculator
    const denomSum = calcMod.calcDenomTotal({ 100000: 2, 50000: 1, 20000: 3, 10000: 0, 5000: 2, 2000: 0, 1000: 4 }, 3500);
    assert.equal(denomSum, 200000 + 50000 + 60000 + 10000 + 4000 + 3500);

    // 4b. Built-in verifyCashbookMath()
    const mathRes = calcMod.verifyCashbookMath();
    assert.equal(mathRes.pass, true, `verifyCashbookMath failed: ${JSON.stringify(mathRes)}`);

    // 4c. Cross-date carry-over + 2-shift daily summary
    state.cashbook = {
      '2026-10-01': {
        isoDate: '2026-10-01',
        shifts: {
          SHIFT_1: { ...calcMod.createEmptyShiftEntry('SHIFT_1'), modalAwal: 100000, modalEsok: 150000, isSaved: true, closeAsFullDay: true },
          SHIFT_2: calcMod.createEmptyShiftEntry('SHIFT_2'),
        }
      },
      '2026-10-02': {
        isoDate: '2026-10-02',
        shifts: {
          SHIFT_1: {
            ...calcMod.createEmptyShiftEntry('SHIFT_1'),
            modalAwal: null,
            isSaved: true,
            closeAsFullDay: false,
            denominations: { 100000: 2, 50000: 1, 20000: 0, 10000: 0, 5000: 0, 2000: 0, 1000: 0 }
          },
          SHIFT_2: {
            ...calcMod.createEmptyShiftEntry('SHIFT_2'),
            modalAwal: null,
            saveAmount: 180000,
            modalEsok: 120000,
            isSaved: false,
            denominations: { 100000: 3, 50000: 0, 20000: 0, 10000: 0, 5000: 0, 2000: 0, 1000: 0 }
          },
        }
      }
    };
    state.history = [
      { id: 'TRX-1', isoDate: '2026-10-02', method: 'TUNAI', total: 100000, shiftSlot: 'SHIFT_1' },
      { id: 'TRX-2', isoDate: '2026-10-02', method: 'QRIS', total: 75000, shiftSlot: 'SHIFT_1' },
      { id: 'TRX-3', isoDate: '2026-10-02', method: 'TUNAI', total: 50000, shiftSlot: 'SHIFT_2' },
    ];
    state.expenses = [];

    const carryS1 = calcMod.getCarryOverModalForDate('2026-10-02', 'SHIFT_1');
    assert.equal(carryS1.amount, 150000, 'Shift 1 carry-over should inherit previous day modalEsok');

    const s1Calc = calcMod.getCashbookCalculation('2026-10-02', 'SHIFT_1');
    assert.equal(s1Calc.omsetTunai, 100000, 'POS omsetTunai counts TUNAI only');
    assert.equal(s1Calc.posOnline, 75000, 'posOnline tracks QRIS');
    assert.equal(s1Calc.totalTunai, 250000, '150k carry-over + 100k cash omset');
    assert.equal(s1Calc.denomDiff, 0, '250k physical matches 250k target');

    const carryS2 = calcMod.getCarryOverModalForDate('2026-10-02', 'SHIFT_2');
    assert.equal(carryS2.handoverTotal, 250000, 'Shift 2 inherits full 250k handover from Shift 1');
    assert.equal(carryS2.amount, 150000, 'Shift 2 sisa modal carry is 150k');
    assert.equal(carryS2.titipanOmsetS1, 100000, 'Shift 2 titipan omset S1 is 100k');

    const s2Calc = calcMod.getCashbookCalculation('2026-10-02', 'SHIFT_2');
    assert.equal(s2Calc.totalTunai, 300000, '250k handover + 50k S2 cash omset');
    assert.equal(s2Calc.denomDiff, 0, '300k physical matches 300k target');

    const summary = calcMod.getDailyCashbookSummary('2026-10-02');
    assert.equal(summary.omsetTunai, 150000, 'Daily cash omset = 100k + 50k');
    assert.equal(summary.online, 75000, 'Daily online omset = 75k');
    assert.equal(summary.saveAmount, 180000, 'Daily saveAmount = 180k');

    const utilsMod = await import(pathToFileURL(path.join(ROOT, 'src', 'core', 'utils.js')).href);
    assert.equal(utilsMod.formatDurationMinutes(18, true), '18 mnt');
    assert.equal(utilsMod.formatDurationMinutes(60, true), '1 jam');
    assert.equal(utilsMod.formatDurationMinutes(737, true), '12 jam 17 mnt');
    assert.equal(utilsMod.formatDurationMinutes(737, false), '12 jam 17 menit');
    console.log('[PASS] 4. Pure cashbook 2-shift financial math & duration formatter verified');
  } else {
    console.log('[SKIP] 4. cashbook-calc.js not extracted yet (runs in Phase 2+)');
  }
}

console.log('\nALL REFACTOR GUARDRAILS PASSED.');
