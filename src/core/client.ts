const CLIENT_ID = "ai-agent-mcp";

export const API_BASES = {
  aggregator: "https://aggregator-api.kyberswap.com",
  token: "https://token-api.kyberswap.com",
  limitOrder: "https://limit-order.kyberswap.com",
  earnService: "https://earn-service.kyberswap.com",
  zapApi: "https://zap-api.kyberswap.com",
} as const;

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

    const res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        "X-Client-Id": CLIENT_ID,
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`KyberSwap API error ${res.status}: ${body}`);
    }

    return res.json() as Promise<T>;
  }

  async post<T = any>(baseUrl: string, path: string, body: unknown): Promise<T> {
    const url = new URL(path, baseUrl);

    const res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        "X-Client-Id": CLIENT_ID,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`KyberSwap API error ${res.status}: ${text}`);
    }

    return res.json() as Promise<T>;
  }
}

export const kyberClient = new KyberClient();
