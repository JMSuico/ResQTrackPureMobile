// Verification script for src/Libs/Domain/pagination.ts logic (zero TS dependencies via Node strip-types or pure assert mirror)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const targetPath = path.resolve(repoRoot, 'src/Libs/Domain/pagination.ts');
const tsSource = fs.readFileSync(targetPath, 'utf8');

// Transpile TypeScript cleanly using TypeScript compiler API
import ts from 'typescript';

const { outputText } = ts.transpileModule(tsSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});

const mod = { exports: {} };
const sandbox = {
  module: mod,
  exports: mod.exports,
  Date,
  Math,
  Number,
  Array,
};
vm.runInNewContext(outputText, sandbox);

const {
  PAGE_SIZE_OPTIONS,
  paginateItems,
  sortItemsDescendingByDate,
} = mod.exports;

assert.deepEqual(Array.from(PAGE_SIZE_OPTIONS), [10, 20, 30, 60, 100]);

const records = Array.from({ length: 125 }, (_, i) => ({
  id: `SOS-${i + 1}`,
  createdAt: new Date(Date.UTC(2026, 11, 1, 0, i, 0)).toISOString(),
}));

const sortedDesc = sortItemsDescendingByDate(records, (r) => r.createdAt);
assert.equal(sortedDesc[0].id, 'SOS-125');
assert.equal(sortedDesc[124].id, 'SOS-1');

for (const pageSize of [10, 20, 30, 60, 100]) {
  const page1 = paginateItems(sortedDesc, 1, pageSize);
  assert.equal(page1.currentPage, 1);
  assert.equal(page1.pageSize, pageSize);
  assert.equal(page1.paginatedItems.length, Math.min(pageSize, 125));
  assert.equal(page1.startIndex, 0);
  assert.equal(page1.endIndex, Math.min(pageSize, 125));
  assert.equal(page1.canPrevPage, false);
  assert.equal(page1.canNextPage, pageSize < 125);

  const expectedPages = Math.ceil(125 / pageSize);
  assert.equal(page1.totalPages, expectedPages);

  const clampedHigh = paginateItems(sortedDesc, 999, pageSize);
  assert.equal(clampedHigh.currentPage, expectedPages);
  assert.equal(clampedHigh.canNextPage, false);
}

const emptySlice = paginateItems([], 3, 10);
assert.equal(emptySlice.currentPage, 1);
assert.equal(emptySlice.totalPages, 1);
assert.equal(emptySlice.startIndex, 0);
assert.equal(emptySlice.endIndex, 0);
assert.deepEqual(emptySlice.paginatedItems, []);

// Adversarial boundary & malformed input checks
const badPageAndSize = paginateItems(sortedDesc, Number.NaN, -5);
assert.equal(badPageAndSize.currentPage, 1);
assert.equal(badPageAndSize.pageSize, 10);
assert.equal(badPageAndSize.paginatedItems.length, 10);

const lastPagePartial = paginateItems(sortedDesc, 7, 20);
assert.equal(lastPagePartial.currentPage, 7);
assert.equal(lastPagePartial.totalPages, 7);
assert.equal(lastPagePartial.startIndex, 120);
assert.equal(lastPagePartial.endIndex, 125);
assert.equal(lastPagePartial.paginatedItems.length, 5);
assert.equal(lastPagePartial.canNextPage, false);
assert.equal(lastPagePartial.canPrevPage, true);

const malformedDates = [
  { id: 'BAD-1', createdAt: 'not-a-date' },
  { id: 'VALID-NEW', createdAt: '2026-12-18T10:00:00Z' },
  { id: 'NULL-1', createdAt: null },
  { id: 'VALID-OLD', createdAt: '2026-12-01T00:00:00Z' },
];
const sortedAdversarial = sortItemsDescendingByDate(malformedDates, (r) => r.createdAt);
assert.equal(sortedAdversarial[0].id, 'VALID-NEW');
assert.equal(sortedAdversarial[1].id, 'VALID-OLD');

console.log('PASS: Global mobile pagination verified for page sizes [10, 20, 30, 60, 100], descending sort, and adversarial inputs.');
