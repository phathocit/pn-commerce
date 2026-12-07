const API_URL =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:3002/api/v1";

export function withApiTrailingSlash(path: string): string {
  const queryIndex = path.indexOf("?");
  const pathname = queryIndex < 0 ? path : path.slice(0, queryIndex);
  const query = queryIndex < 0 ? "" : path.slice(queryIndex);
  return `${pathname.endsWith("/") ? pathname : `${pathname}/`}${query}`;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit & { revalidate?: number }): Promise<T> {
  const { revalidate = 60, ...requestInit } = init ?? {};
  const response = await fetch(`${API_URL}${withApiTrailingSlash(path)}`, {
    ...requestInit,
    headers: { Accept: "application/json", ...requestInit.headers },
    next: { revalidate }
  });

  if (!response.ok) {
    throw new ApiError(response.status, `API request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}
