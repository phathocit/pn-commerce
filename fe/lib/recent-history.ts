import {
  getCustomerHistory,
  mergeCustomerHistory,
  type CustomerHistory,
} from "@/lib/api/customer-history";

export function recentHistoryStorageKey(name: string, userId?: string | null) {
  return `${name}:${userId || "guest"}`;
}

export function readRecentHistory(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function rememberRecentHistory(key: string, value: string, limit: number) {
  const normalized = value.trim();
  if (typeof window === "undefined" || !normalized) return readRecentHistory(key);
  const next = [
    normalized,
    ...readRecentHistory(key).filter(
      (item) => item.toLocaleLowerCase("vi") !== normalized.toLocaleLowerCase("vi"),
    ),
  ].slice(0, limit);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Keep the current interaction usable when browser storage is unavailable.
  }
  return next;
}

export function removeRecentHistory(key: string, value: string) {
  const next = readRecentHistory(key).filter((item) => item !== value);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Keep the current interaction usable when browser storage is unavailable.
  }
  return next;
}

export function clearRecentHistory(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Keep the current interaction usable when browser storage is unavailable.
  }
}

function writeRecentHistory(key: string, values: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Keep the current interaction usable when browser storage is unavailable.
  }
}

function combineRecentHistory(first: string[], second: string[], limit: number) {
  const seen = new Set<string>();
  return [...first, ...second].filter((value) => {
    const key = value.toLocaleLowerCase("vi");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

const syncRequests = new Map<string, Promise<CustomerHistory>>();

async function syncCustomerHistoryRequest(userId: string): Promise<CustomerHistory> {
  const searchesKey = recentHistoryStorageKey("vnx-recent-searches-v1", userId);
  const viewedKey = recentHistoryStorageKey("vnx-recently-viewed-v1", userId);
  const guestSearchesKey = recentHistoryStorageKey("vnx-recent-searches-v1");
  const guestViewedKey = recentHistoryStorageKey("vnx-recently-viewed-v1");
  const syncedKey = recentHistoryStorageKey("vnx-customer-history-synced-v1", userId);
  const guestSearches = readRecentHistory(guestSearchesKey);
  const guestViewed = readRecentHistory(guestViewedKey);
  let needsInitialMerge = true;
  try {
    needsInitialMerge = window.localStorage.getItem(syncedKey) !== "1";
  } catch {
    // Merge local history when the sync marker cannot be read.
  }

  const history = needsInitialMerge || guestSearches.length || guestViewed.length
      ? await mergeCustomerHistory({
        searches: combineRecentHistory(guestSearches, needsInitialMerge ? readRecentHistory(searchesKey) : [], 8),
        viewedProducts: combineRecentHistory(guestViewed, needsInitialMerge ? readRecentHistory(viewedKey) : [], 5),
      })
    : await getCustomerHistory();

  writeRecentHistory(searchesKey, history.searches);
  writeRecentHistory(viewedKey, history.viewedProducts);
  clearRecentHistory(guestSearchesKey);
  clearRecentHistory(guestViewedKey);
  try {
    window.localStorage.setItem(syncedKey, "1");
  } catch {
    // The server remains the source of truth if local storage is unavailable.
  }
  return history;
}

export function syncCustomerHistory(userId: string) {
  const pending = syncRequests.get(userId);
  if (pending) return pending;
  const request = syncCustomerHistoryRequest(userId).finally(() => syncRequests.delete(userId));
  syncRequests.set(userId, request);
  return request;
}

export function markCustomerHistoryUnsynced(userId: string) {
  try {
    window.localStorage.removeItem(recentHistoryStorageKey("vnx-customer-history-synced-v1", userId));
  } catch {
    // Retry syncing on a later page visit when browser storage is available.
  }
}

export function storeCustomerHistory(userId: string, history: CustomerHistory) {
  writeRecentHistory(recentHistoryStorageKey("vnx-recent-searches-v1", userId), history.searches);
  writeRecentHistory(recentHistoryStorageKey("vnx-recently-viewed-v1", userId), history.viewedProducts);
}
