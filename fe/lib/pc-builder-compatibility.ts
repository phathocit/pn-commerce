import type { ApiProduct, ApiVariant } from '@/lib/api/products';

export type PcPartKey = 'cpu' | 'mainboard' | 'ram' | 'ssd' | 'hdd' | 'case' | 'psu' | 'gpu' | 'cooler' | 'monitor' | 'keyboardMouse' | 'windows';
export type PcPartSelection = { product: ApiProduct; variant: ApiVariant };
export type CompatibilityCheck = { key: string; label: string; status: 'ok' | 'warning' | 'error'; detail: string };

function valueFor(part: PcPartSelection | undefined, keys: string[]): string | null {
  if (!part) return null;
  const all = [...(part.variant.specifications ?? []), ...(part.product.specifications ?? [])];
  for (const key of keys) {
    const spec = all.find((item) => item.definition.key === key);
    if (!spec) continue;
    const value = spec.optionValues?.map((item) => item.specificationOption.value).join(', ')
      || spec.selectOption?.value || spec.valueText || spec.valueNumber;
    if (value !== null && value !== undefined && String(value).trim()) return String(value).trim();
  }
  return null;
}

function socket(value: string | null) {
  return value?.replace(/\s+/g, '').toUpperCase() ?? null;
}

function memoryGenerations(value: string | null) {
  return new Set((value?.toUpperCase().match(/DDR[3-5]/g) ?? []));
}

function formFactors(value: string | null) {
  const result = new Set<string>();
  for (const token of (value ?? '').toLowerCase().split(/[,;|]/).map((part) => part.trim())) {
    if (/e[- ]?atx|extended atx/.test(token)) result.add('E-ATX');
    else if (/micro[- ]?atx|m[- ]?atx|\bmatx\b/.test(token)) result.add('Micro-ATX');
    else if (/mini[- ]?itx|\bmitx\b|\bitx\b/.test(token)) result.add('Mini-ITX');
    else if (/\batx\b/.test(token)) result.add('ATX');
    else if (/\bsfx(?:-l)?\b/.test(token)) result.add(token.includes('sfx-l') ? 'SFX-L' : 'SFX');
    else if (/\btfx\b/.test(token)) result.add('TFX');
  }
  return result;
}

function supportedSockets(value: string | null) {
  const normalized = value ?? '';
  const intel = normalized.split(/amd/i)[0];
  const amd = normalized.match(/amd\s+(.+)/i)?.[1] ?? '';
  const result = new Set<string>();
  for (const match of intel.matchAll(/(?:LGA\s*)?(\d{4})(?:-v\d+)?/gi)) result.add(`LGA${match[1]}`);
  for (const match of amd.matchAll(/\bAM\d+\b/gi)) result.add(match[0].toUpperCase());
  return result;
}

function numeric(value: string | null) {
  if (!value) return null;
  const parsed = Number(value.replace(/,/g, '.').match(/-?\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function checkPcCompatibility(parts: Partial<Record<PcPartKey, PcPartSelection>>): CompatibilityCheck[] {
  const checks: CompatibilityCheck[] = [];
  const add = (key: string, label: string, a: string | null, b: string | null, matches: (left: string, right: string) => boolean) => {
    if (!a || !b) return;
    const ok = matches(a, b);
    checks.push({ key, label, status: ok ? 'ok' : 'error', detail: ok ? `Phù hợp: ${a} · ${b}` : `Không khớp: ${a} · ${b}` });
  };

  const cpuSocket = valueFor(parts.cpu, ['cpu_socket']);
  const boardSocket = valueFor(parts.mainboard, ['mainboard_socket']);
  if (parts.cpu && parts.mainboard) {
    if (!cpuSocket || !boardSocket) checks.push({ key: 'cpu-board-socket', label: 'CPU và mainboard', status: 'warning', detail: 'Thiếu socket ở CPU hoặc mainboard để xác nhận.' });
    else add('cpu-board-socket', 'CPU và mainboard', cpuSocket, boardSocket, (a, b) => socket(a) === socket(b));
  }
  if (cpuSocket && boardSocket && socket(cpuSocket) === socket(boardSocket)) {
    checks.push({ key: 'cpu-board-bios', label: 'Phiên bản BIOS', status: 'warning', detail: 'Socket trùng; cần kiểm tra danh sách CPU hỗ trợ và BIOS tối thiểu theo đúng model mainboard.' });
  }

  const cpuMemory = memoryGenerations(valueFor(parts.cpu, ['cpu_supported_memory']));
  const boardMemory = memoryGenerations(valueFor(parts.mainboard, ['mainboard_memory_type']));
  const ramMemory = memoryGenerations(valueFor(parts.ram, ['ram_generation']));
  if (parts.ram && parts.mainboard) {
    const supported = [...boardMemory].filter((generation) => !cpuMemory.size || cpuMemory.has(generation));
    const selected = [...ramMemory];
    if (!selected.length || !boardMemory.size || (parts.cpu && !cpuMemory.size)) {
      checks.push({ key: 'memory-data', label: 'Chuẩn RAM', status: 'warning', detail: 'Thiếu dữ liệu chuẩn RAM ở CPU, mainboard hoặc RAM để xác nhận.' });
    } else if (!supported.length) {
      checks.push({ key: 'memory-generation', label: 'Chuẩn RAM', status: 'error', detail: `CPU và mainboard không có chuẩn RAM giao nhau (${[...cpuMemory].join('/')} · ${[...boardMemory].join('/')}).` });
    } else {
      const ok = selected.some((generation) => supported.includes(generation));
      checks.push({ key: 'memory-generation', label: 'Chuẩn RAM', status: ok ? 'ok' : 'error', detail: ok ? `RAM ${selected.join('/')} khớp với CPU và mainboard.` : `RAM ${selected.join('/')} không khớp với chuẩn CPU/mainboard (${supported.join('/')}).` });
    }
  }
  const ramCapacity = numeric(valueFor(parts.ram, ['ram_capacity_gb']));
  const boardMaxMemory = numeric(valueFor(parts.mainboard, ['mainboard_max_memory_gb']));
  if (parts.ram && parts.mainboard) {
    if (ramCapacity !== null && boardMaxMemory !== null) {
      const ok = ramCapacity <= boardMaxMemory;
      checks.push({ key: 'ram-capacity', label: 'Dung lượng RAM', status: ok ? 'ok' : 'error', detail: ok ? `${ramCapacity} GB không vượt mức ${boardMaxMemory} GB mainboard hỗ trợ.` : `RAM ${ramCapacity} GB vượt mức ${boardMaxMemory} GB mainboard hỗ trợ.` });
    } else checks.push({ key: 'ram-capacity', label: 'Dung lượng RAM', status: 'warning', detail: 'Thiếu dung lượng RAM hoặc giới hạn mainboard.' });
  }

  const boardSize = valueFor(parts.mainboard, ['mainboard_form_factor']);
  const caseBoardSizes = valueFor(parts.case, ['case_motherboard_support']);
  if (parts.mainboard && parts.case && boardSize && caseBoardSizes) {
    const supported = formFactors(caseBoardSizes);
    const selected = formFactors(boardSize);
    if (selected.size && supported.size) {
      const ok = [...selected].some((size) => supported.has(size));
      checks.push({ key: 'case-mainboard-size', label: 'Kích thước mainboard và case', status: ok ? 'ok' : 'error', detail: ok ? `${boardSize} nằm trong chuẩn case hỗ trợ.` : `Case hỗ trợ ${[...supported].join(', ')}, không thấy ${boardSize}.` });
    } else checks.push({ key: 'case-mainboard-size', label: 'Kích thước mainboard và case', status: 'warning', detail: 'Chưa chuẩn hóa được kích thước mainboard/case để xác nhận.' });
  } else if (parts.mainboard && parts.case) checks.push({ key: 'case-mainboard-size', label: 'Kích thước mainboard và case', status: 'warning', detail: 'Thiếu thông số kích thước mainboard hoặc chuẩn mainboard case hỗ trợ.' });

  const gpuLength = numeric(valueFor(parts.gpu, ['gpu_length_mm']));
  const caseGpuLength = numeric(valueFor(parts.case, ['case_max_gpu_length_mm']));
  if (gpuLength !== null && caseGpuLength !== null) {
    const ok = gpuLength <= caseGpuLength;
    checks.push({ key: 'case-gpu-length', label: 'Chiều dài VGA và case', status: ok ? 'ok' : 'error', detail: ok ? `${gpuLength} mm vừa giới hạn ${caseGpuLength} mm của case.` : `VGA ${gpuLength} mm dài hơn giới hạn ${caseGpuLength} mm của case.` });
  } else if (parts.gpu && parts.case) checks.push({ key: 'case-gpu-length', label: 'Chiều dài VGA và case', status: 'warning', detail: 'Thiếu thông số chiều dài VGA hoặc giới hạn case.' });

  const coolerHeight = numeric(valueFor(parts.cooler, ['cooler_height_mm']));
  const caseCoolerHeight = numeric(valueFor(parts.case, ['case_max_cpu_cooler_height_mm']));
  if (coolerHeight !== null && caseCoolerHeight !== null) {
    const ok = coolerHeight <= caseCoolerHeight;
    checks.push({ key: 'case-cooler-height', label: 'Chiều cao tản nhiệt và case', status: ok ? 'ok' : 'error', detail: ok ? `${coolerHeight} mm vừa giới hạn ${caseCoolerHeight} mm của case.` : `Tản nhiệt ${coolerHeight} mm cao hơn giới hạn ${caseCoolerHeight} mm của case.` });
  } else if (parts.cooler && parts.case) checks.push({ key: 'case-cooler-height', label: 'Chiều cao tản nhiệt và case', status: 'warning', detail: 'Thiếu chiều cao tản nhiệt hoặc giới hạn case.' });

  const coolerSockets = supportedSockets(valueFor(parts.cooler, ['cooler_socket_support']));
  if (parts.cpu && parts.cooler && cpuSocket) {
    const target = socket(cpuSocket);
    const ok = target ? coolerSockets.has(target) : false;
    checks.push({ key: 'cpu-cooler-socket', label: 'Socket CPU và tản nhiệt', status: ok ? 'ok' : coolerSockets.size ? 'error' : 'warning', detail: ok ? `Tản nhiệt có hỗ trợ ${cpuSocket}.` : coolerSockets.size ? `Tản nhiệt chưa ghi nhận hỗ trợ ${cpuSocket}.` : 'Chưa đọc được danh sách socket tản nhiệt.' });
  } else if (parts.cpu && parts.cooler) checks.push({ key: 'cpu-cooler-socket', label: 'Socket CPU và tản nhiệt', status: 'warning', detail: 'Thiếu socket CPU để xác nhận tản nhiệt.' });

  const psuForm = valueFor(parts.psu, ['pc_psu_form_factor']);
  const casePsuForm = valueFor(parts.case, ['case_psu_form_factor_support']);
  if (parts.psu && parts.case) {
    const psuSizes = formFactors(psuForm);
    const caseSizes = formFactors(casePsuForm);
    if (!psuSizes.size || !caseSizes.size) checks.push({ key: 'case-psu-form', label: 'Kích thước nguồn và case', status: 'warning', detail: 'Thiếu hoặc chưa chuẩn hóa được kích thước nguồn/case.' });
    else {
      const ok = [...psuSizes].some((size) => caseSizes.has(size));
      checks.push({ key: 'case-psu-form', label: 'Kích thước nguồn và case', status: ok ? 'ok' : 'error', detail: ok ? `Nguồn ${[...psuSizes].join('/')} thuộc chuẩn case hỗ trợ.` : `Case hỗ trợ ${[...caseSizes].join(', ')}, không thấy chuẩn nguồn ${[...psuSizes].join('/')}.` });
    }
  }

  const recommendedPsu = numeric(valueFor(parts.gpu, ['gpu_recommended_psu_w']));
  const psuWattage = numeric(valueFor(parts.psu, ['pc_psu_wattage_w']));
  if (recommendedPsu !== null && psuWattage !== null) {
    const ok = psuWattage >= recommendedPsu;
    checks.push({ key: 'gpu-psu-wattage', label: 'Công suất nguồn', status: ok ? 'ok' : 'error', detail: ok ? `Nguồn ${psuWattage} W đạt mức ${recommendedPsu} W VGA khuyến nghị.` : `VGA khuyến nghị nguồn ${recommendedPsu} W; nguồn đã chọn ${psuWattage} W.` });
  } else if (parts.gpu && parts.psu) checks.push({ key: 'gpu-psu-wattage', label: 'Công suất nguồn', status: 'warning', detail: 'Thiếu công suất khuyến nghị của VGA hoặc công suất nguồn.' });
  if (parts.gpu && parts.psu) checks.push({ key: 'gpu-psu-connectors', label: 'Đầu cấp nguồn VGA', status: 'warning', detail: 'Cần đối chiếu đầu cắm VGA với đúng phiên bản nguồn; dữ liệu đầu cắm hiện là mô tả văn bản tự do.' });

  if (parts.ssd && parts.mainboard) checks.push({ key: 'ssd-mainboard-interface', label: 'Ổ lưu trữ và khe mainboard', status: 'warning', detail: 'Chưa đối chiếu đủ chuẩn khe và giao tiếp ổ lưu trữ theo đúng model mainboard.' });

  return checks;
}
