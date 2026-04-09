const CLIENT_ID = "ai-agent-mcp";
const REQUEST_TIMEOUT_MS = 15_000;

export const API_BASES = {
  aggregator: "https://aggregator-api.kyberswap.com",
  token: "https://token-api.kyberswap.com",
  limitOrder: "https://limit-order.kyberswap.com",
  earnService: "https://earn-service.kyberswap.com",
  zapApi: "https://zap-api.kyberswap.com",
} as const;

function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(id));
}

export class KyberClient {
  async get<T = any>(baseUrl: string, path: string, params?: Record<string, string>): Promise<T> {
    const url = new URL(path, baseUrl);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") {
          url.searchParams.set(key, value);
        }
      }
    }

    let res: Response;
    try {
      res = await fetchWithTimeout(url.toString(), {
        method: "GET",
        headers: {
          "X-Client-Id": CLIENT_ID,
          Accept: "application/json",
        },
      });
    } catch (e: any) {
      if (e.name === "AbortError") {
        throw new Error(`KyberSwap API timed out after ${REQUEST_TIMEOUT_MS / 1000}s (${url.pathname})`);
      }
      throw e;
    }

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`KyberSwap API error ${res.status}: ${body}`);
    }

    return res.json() as Promise<T>;
  }

  async post<T = any>(baseUrl: string, path: string, body: unknown): Promise<T> {
    const url = new URL(path, baseUrl);

    let res: Response;
    try {
      res = await fetchWithTimeout(url.toString(), {
        method: "POST",
        headers: {
          "X-Client-Id": CLIENT_ID,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (e: any) {
      if (e.name === "AbortError") {
        throw new Error(`KyberSwap API timed out after ${REQUEST_TIMEOUT_MS / 1000}s (${url.pathname})`);
      }
      throw e;
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`KyberSwap API error ${res.status}: ${text}`);
    }

    return res.json() as Promise<T>;
  }
}

export const kyberClient = new KyberClient();
