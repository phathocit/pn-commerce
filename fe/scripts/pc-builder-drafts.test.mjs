import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PC_BUILDER_DRAFTS, parsePcBuilderDrafts } from '../lib/pc-builder-drafts.ts';

const draft = (id, parts = { cpu: { slug: 'cpu-a', variantId: 'variant-a' } }) => ({
  id,
  name: `Cấu hình ${id}`,
  savedAt: '2026-10-26T09:00:00.000Z',
  parts,
});

test('reads valid drafts and keeps only supported product/variant references', () => {
  const result = parsePcBuilderDrafts(JSON.stringify([{ ...draft('one'), parts: { ...draft('one').parts, unknown: { slug: 'x', variantId: 'y' } } }]));
  assert.equal(result.length, 1);
  assert.deepEqual(Object.keys(result[0].parts), ['cpu']);
});

test('limits restored drafts to three and ignores malformed storage', () => {
  const result = parsePcBuilderDrafts(JSON.stringify(Array.from({ length: 5 }, (_, index) => draft(String(index)))));
  assert.equal(result.length, MAX_PC_BUILDER_DRAFTS);
  assert.deepEqual(parsePcBuilderDrafts('{broken'), []);
});

test('drops drafts without a usable saved part or timestamp', () => {
  assert.deepEqual(parsePcBuilderDrafts(JSON.stringify([
    draft('empty', {}),
    { ...draft('bad-date'), savedAt: 'not a date' },
  ])), []);
});
