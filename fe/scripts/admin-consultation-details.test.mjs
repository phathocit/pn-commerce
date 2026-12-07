import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePcQuoteDetails } from '../lib/admin-consultation-details.ts';

test('parses PC components into rows and leaves summary lines as notes', () => {
  const quote = parsePcQuoteDetails([
    'Yêu cầu báo giá cấu hình PC',
    'CPU: Intel | Core i5 | LGA1700 | SKU CPU-1 | SL 1 | 3.000.000 ₫ chưa VAT',
    'Cần báo giá: VGA.',
  ].join('\n'));

  assert.deepEqual(quote, {
    parts: [{ part: 'CPU', product: 'Intel | Core i5', variant: 'LGA1700', sku: 'CPU-1', quantity: '1', price: '3.000.000 ₫ chưa VAT' }],
    notes: ['Cần báo giá: VGA.'],
  });
});

test('leaves ordinary consultations and malformed quote rows as plain text', () => {
  assert.equal(parsePcQuoteDetails('Cần tư vấn lắp máy tính.'), null);
  assert.equal(parsePcQuoteDetails('Yêu cầu báo giá cấu hình PC\nCPU: thiếu trường'), null);
});
