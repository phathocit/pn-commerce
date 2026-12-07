import { getCachedPublicApi } from "./public-cache";

export type NavigationCategory = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  status: "ACTIVE" | "INACTIVE";
  sortOrder: number;
  imageStorageKey?: string | null;
  imageAlt?: string | null;
};

export async function getNavigationCategories(): Promise<NavigationCategory[]> {
  const response = await getCachedPublicApi<{ data: NavigationCategory[] }>("/catalog/categories/navigation", 300);
  return response.data ?? [];
}
