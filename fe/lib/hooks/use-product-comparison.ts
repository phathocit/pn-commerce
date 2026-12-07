"use client";

import { useSyncExternalStore } from "react";
import type { CatalogCardProduct } from "@/lib/catalog-card-product";

const STORAGE_KEY = "vnx-product-comparison";
const CHANGE_EVENT = "vnx-product-comparison-change";

function getSnapshot() {
  return typeof window === "undefined" ? "[]" : window.localStorage.getItem(STORAGE_KEY) || "[]";
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

export function saveComparedProducts(products: CatalogCardProduct[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useProductComparison() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => "[]");
  let products: CatalogCardProduct[] = [];
  try {
    products = JSON.parse(snapshot) as CatalogCardProduct[];
  } catch {
    saveComparedProducts([]);
  }
  return [products, saveComparedProducts] as const;
}
