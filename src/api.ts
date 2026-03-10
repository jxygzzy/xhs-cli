import { invokeWebApi } from "./browser";
import { getCookieMap, requireSession, toCookieHeader } from "./state";
import { signCreatorRequest } from "./signer";
import { RequestOptions } from "./types";

const WEB_BASE_URL = "https://edith.xiaohongshu.com";

const CREATOR_HEADERS_TEMPLATE = {
  accept: "application/json, text/plain, */*",
  "accept-language": "zh-CN,zh;q=0.9,en;q=0.8,en-US;q=0.7",
  "cache-control": "no-cache",
  origin: "https://creator.xiaohongshu.com",
  pragma: "no-cache",
  referer: "https://creator.xiaohongshu.com/",
  "sec-ch-ua":
    "\"Not)A;Brand\";v=\"8\", \"Chromium\";v=\"138\", \"Microsoft Edge\";v=\"138\"",
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": "\"Windows\"",
  "sec-fetch-dest": "empty",
  "sec-fetch-mode": "cors",
  "sec-fetch-site": "same-site",
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0"
};

async function parseResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return response.text();
}

function unwrapApiPayload<T = unknown>(payload: unknown): T {
  if (
    payload &&
    typeof payload === "object" &&
    "success" in payload &&
    (payload as { success?: boolean }).success === false
  ) {
    const message =
      (payload as { msg?: string; message?: string }).msg ??
      (payload as { msg?: string; message?: string }).message ??
      "小红书接口返回失败";
    throw new Error(message);
  }
  return payload as T;
}

export class XhsApiClient {
  private cookieHeader: string | null = null;
  private a1: string | null = null;

  constructor() {
    this.refreshSessionCache();
  }

  private refreshSessionCache(): void {
    try {
      const session = requireSession();
      this.cookieHeader = toCookieHeader(session.cookies);
      const cookieMap = getCookieMap(session.cookies);
      this.a1 = cookieMap.get("a1") ?? null;
    } catch {
      this.cookieHeader = null;
      this.a1 = null;
    }
  }

  async webRequest<T = unknown>({ method, path, body }: RequestOptions): Promise<T> {
    const payload = await invokeWebApi({ method, path, body });
    this.refreshSessionCache();
    return unwrapApiPayload<T>(payload);
  }

  async creatorRequest<T = unknown>({
    method,
    path,
    body
  }: RequestOptions): Promise<T> {
    this.refreshSessionCache();
    if (!this.a1 || !this.cookieHeader) {
      throw new Error("未找到可用会话，请先执行 xhs-cli session login");
    }
    const sign = signCreatorRequest(path, body ?? "", this.a1);
    const headers: Record<string, string> = {
      ...CREATOR_HEADERS_TEMPLATE,
      cookie: this.cookieHeader,
      "x-s": sign.xs,
      "x-t": String(sign.xt)
    };
    if (method === "POST") {
      headers["content-type"] = "application/json;charset=UTF-8";
    }
    const response = await fetch(`${WEB_BASE_URL}${path}`, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined
    });
    if (!response.ok) {
      const payload = await parseResponse(response);
      throw new Error(
        `Creator 接口失败: ${response.status} ${response.statusText} ${JSON.stringify(payload)}`
      );
    }
    return unwrapApiPayload<T>(await parseResponse(response));
  }
}
