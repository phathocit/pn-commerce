import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPcCompatibility } from '../lib/pc-builder-compatibility.ts';

const product = (specs) => ({ specifications: Object.entries(specs).map(([key, valueText]) => ({ definition: { key }, valueText })) });
const selection = (specs) => ({ product: product(specs), variant: { specifications: [] } });

test('accepts matching CPU/mainboard socket and still warns BIOS is unverified', () => {
  const checks = checkPcCompatibility({
    cpu: selection({ cpu_socket: 'LGA1700' }),
    mainboard: selection({ mainboard_socket: 'LGA1700' }),
  });
  assert.equal(checks.find((check) => check.key === 'cpu-board-socket')?.status, 'ok');
  assert.equal(checks.find((check) => check.key === 'cpu-board-bios')?.status, 'warning');
});

test('rejects a known socket mismatch', () => {
  const checks = checkPcCompatibility({
    cpu: selection({ cpu_socket: 'LGA1700' }),
    mainboard: selection({ mainboard_socket: 'LGA1851' }),
  });
  assert.equal(checks.find((check) => check.key === 'cpu-board-socket')?.status, 'error');
});

test('checks memory generation, board/case fit, GPU clearance and PSU recommendation', () => {
  const checks = checkPcCompatibility({
    cpu: selection({ cpu_supported_memory: 'DDR5-5600 MT/s' }),
    mainboard: selection({ mainboard_memory_type: 'DDR5', mainboard_form_factor: 'Micro-ATX', mainboard_max_memory_gb: '128' }),
    ram: selection({ ram_generation: 'DDR5', ram_capacity_gb: '32' }),
    case: selection({ case_motherboard_support: 'Mini-ITX, Micro-ATX', case_max_gpu_length_mm: '300', case_psu_form_factor_support: 'Standard PS2 ATX PSU' }),
    gpu: selection({ gpu_length_mm: '320', gpu_recommended_psu_w: '650' }),
    psu: selection({ pc_psu_form_factor: 'ATX', pc_psu_wattage_w: '550' }),
  });
  assert.equal(checks.find((check) => check.key === 'memory-generation')?.status, 'ok');
  assert.equal(checks.find((check) => check.key === 'case-mainboard-size')?.status, 'ok');
  assert.equal(checks.find((check) => check.key === 'case-gpu-length')?.status, 'error');
  assert.equal(checks.find((check) => check.key === 'case-psu-form')?.status, 'ok');
  assert.equal(checks.find((check) => check.key === 'gpu-psu-wattage')?.status, 'error');
});

test('reports missing compatibility data as a warning, not a guessed mismatch', () => {
  const checks = checkPcCompatibility({ cpu: selection({}), mainboard: selection({}) });
  assert.equal(checks.find((check) => check.key === 'cpu-board-socket')?.status, 'warning');
});
