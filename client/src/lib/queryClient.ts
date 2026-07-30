import { QueryClient } from "@tanstack/react-query";

// __PORT_5000__ is replaced at deploy time by deploy_website
const _PORT = '__PORT_5000__';
const API_BASE = _PORT.startsWith('__') ? '' : _PORT;

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown
): Promise<Response> {
  const res = await fetch(`${API_BASE}${url}`, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  return res;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: async ({ queryKey }) => {
        const url = Array.isArray(queryKey) ? queryKey[0] : queryKey;
        const res = await fetch(`${API_BASE}${url}`);
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: res.statusText }));
          throw new Error(err.error || `HTTP ${res.status}`);
        }
        return res.json();
      },
      retry: false,
      staleTime: 5000,
    },
  },
});
