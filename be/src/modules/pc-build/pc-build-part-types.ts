import { PcBuildPartKey } from 'generated/prisma/client';

/** Stable PC Builder keys mapped to the catalog's product type slugs. */
export const pcBuildCatalogPartTypes = {
  CPU: ['pntech-cpu', 'cpu'],
  MAINBOARD: ['pntech-mainboard', 'mainboard'],
  RAM: ['pntech-ram', 'ram'],
  SSD: ['pntech-ssd', 'ssd'],
  HDD: ['pntech-hdd', 'hdd'],
  CASE: ['pntech-case', 'case'],
  PSU: ['pntech-nguon-may-tinh', 'nguon-may-tinh'],
  GPU: ['pntech-vga', 'vga'],
  COOLER: ['pntech-tan-nhiet-cpu', 'tan-nhiet-cpu'],
  MONITOR: ['pntech-monitor', 'man-hinh'],
  KEYBOARD_MOUSE: ['pntech-keyboard-mouse', 'keyboard-mouse'],
  WINDOWS: ['pntech-ban-quyen-phan-mem', 'ban-quyen-phan-mem'],
} as const;

export type PcBuildCatalogPartKey = keyof typeof pcBuildCatalogPartTypes;

export function isPcBuildCatalogPartKey(value: string): value is PcBuildCatalogPartKey {
  return Object.hasOwn(pcBuildCatalogPartTypes, value);
}

export function hasPcBuildPartType(partKey: PcBuildPartKey, slug?: string | null) {
  return slug != null && pcBuildCatalogPartTypes[partKey].includes(slug as never);
}
