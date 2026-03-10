import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import QRCode from "qrcode";
import { SessionCookie, SessionState } from "./types";
import {
  clearQrLoginState,
  getAppPaths,
  initAppHome,
  loadQrLoginState,
  loadSession,
  saveQrLoginState,
  saveSession
} from "./state";
import { sleep } from "./utils";

const MAC_BROWSER_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
];

export function resolveBrowserPath(browserPath?: string): string {
  const session = loadSession();
  const candidates = [
    browserPath,
    session?.browserPath,
    process.env.XHS_CLI_BROWSER_PATH,
    ...MAC_BROWSER_CANDIDATES
  ].filter(Boolean) as string[];
  const existing = candidates.find((candidate) => fs.existsSync(candidate));
  if (!existing) {
    throw new Error(
      "未找到可用的 Chromium 浏览器，请通过 --browser-path 或 XHS_CLI_BROWSER_PATH 指定"
    );
  }
  return existing;
}

const EXTENSION_DIR = path.resolve(__dirname, "../assets/xhs-extension");

async function persistCookies(
  context: Awaited<ReturnType<typeof chromium.launchPersistentContext>>,
  browserPath: string
): Promise<SessionCookie[]> {
  const cookies = (await context.cookies([
    "https://www.xiaohongshu.com",
    "https://creator.xiaohongshu.com"
  ])) as SessionCookie[];
  saveSession({
    savedAt: new Date().toISOString(),
    browserPath,
    cookies
  });
  return cookies;
}

export async function launchXhsContext(browserPath?: string) {
  const paths = initAppHome();
  const executablePath = resolveBrowserPath(browserPath);
  const context = await chromium.launchPersistentContext(paths.profileDir, {
    executablePath,
    headless: false,
    viewport: null,
    args: [
      "--disable-blink-features=AutomationControlled",
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`
    ]
  });
  return { context, executablePath };
}

export async function launchTemporaryHeadlessXhsContext(browserPath?: string) {
  const executablePath = resolveBrowserPath(browserPath);
  const tempProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), "xhs-cli-qr-"));
  const context = await chromium.launchPersistentContext(tempProfileDir, {
    executablePath,
    headless: true,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    viewport: {
      width: 1280,
      height: 800
    },
    args: ["--disable-blink-features=AutomationControlled"]
  });
  return { context, executablePath, tempProfileDir };
}

async function ensureApiPage(
  context: Awaited<ReturnType<typeof chromium.launchPersistentContext>>
) {
  const page = context.pages()[0] ?? (await context.newPage());
  if (!page.url().startsWith("https://www.xiaohongshu.com")) {
    await page.goto("https://www.xiaohongshu.com/explore", {
      waitUntil: "domcontentloaded"
    });
  }
  await page.waitForFunction(
    () =>
      typeof (window as typeof window & { AicuXHSApi?: unknown }).AicuXHSApi !==
      "undefined",
    undefined,
    { timeout: 15_000 }
  );
  return page;
}

async function applyHeadlessStealth(page: any) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => false
    });
  });
}

async function getLoginState(page: any): Promise<{
  loggedIn: boolean;
  payload: unknown;
}> {
  const result = await page.evaluate(async () => {
    const response = await fetch(
      "https://edith.xiaohongshu.com/api/sns/web/v2/user/me",
      {
        credentials: "include"
      }
    );
    const text = await response.text();
    try {
      return {
        status: response.status,
        body: JSON.parse(text)
      };
    } catch {
      return {
        status: response.status,
        body: text
      };
    }
  });
  const payload = result.body as
    | { data?: { guest?: boolean } }
    | string;
  const loggedIn =
    typeof payload === "object" &&
    payload !== null &&
    "data" in payload &&
    Boolean(payload.data) &&
    payload.data?.guest !== true;
  return {
    loggedIn,
    payload
  };
}

export async function invokeWebApi(options: {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  browserPath?: string;
}) {
  const session = loadSession();
  if (!session || session.cookies.length === 0) {
    throw new Error("未找到可用会话，请先执行 xhs-cli session login 或二维码登录");
  }
  const { context, executablePath, tempProfileDir } =
    await launchTemporaryHeadlessXhsContext(options.browserPath);
  try {
    await context.addCookies(session.cookies);
    const page = context.pages()[0] ?? (await context.newPage());
    await applyHeadlessStealth(page);
    await page.goto("https://www.xiaohongshu.com", {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    await page.waitForTimeout(4_000);
    const result = await page.evaluate(
      async (payload) => {
        (
          window as typeof window & {
            webpackChunkxhs_pc_web: unknown[];
            __xhs_require__?: (id: number) => any;
          }
        ).webpackChunkxhs_pc_web.push([
          [Symbol("xhs-cli")],
          {},
          function(require: (id: number) => any) {
            (window as typeof window & { __xhs_require__?: (id: number) => any }).__xhs_require__ =
              require;
          }
        ]);
        const requireFn = (
          window as typeof window & { __xhs_require__: (id: number) => any }
        ).__xhs_require__;
        const client = requireFn(64732).dJ;
        const [cleanPath, queryString] = payload.path.split("?");
        if (payload.method === "POST") {
          return client.post(cleanPath, payload.body ?? {});
        }
        const params = Object.fromEntries(new URLSearchParams(queryString ?? ""));
        if (Object.keys(params).length > 0) {
          return client.get(cleanPath, { params });
        }
        return client.get(cleanPath);
      },
      {
        method: options.method,
        path: options.path,
        body: options.body
      }
    );
    const cookies = (await context.cookies([
      "https://www.xiaohongshu.com",
      "https://creator.xiaohongshu.com"
    ])) as SessionCookie[];
    saveSession({
      savedAt: new Date().toISOString(),
      browserPath: executablePath,
      cookies
    });
    return result;
  } finally {
    await context.close().catch(() => undefined);
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

export async function loginWithBrowser(options: {
  browserPath?: string;
  waitSeconds: number;
  keepOpen?: boolean;
}): Promise<{
  browserPath: string;
  loggedIn: boolean;
  cookies: SessionCookie[];
}> {
  const { context, executablePath } = await launchXhsContext(options.browserPath);
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto("https://www.xiaohongshu.com/explore", {
      waitUntil: "domcontentloaded"
    });
    const deadline = Date.now() + options.waitSeconds * 1000;
    while (Date.now() < deadline) {
      const cookies = (await context.cookies([
        "https://www.xiaohongshu.com",
        "https://creator.xiaohongshu.com"
      ])) as SessionCookie[];
      const loginState = await getLoginState(page);
      if (loginState.loggedIn) {
        saveSession({
          savedAt: new Date().toISOString(),
          browserPath: executablePath,
          cookies
        });
        if (!options.keepOpen) {
          await context.close();
        }
        return {
          browserPath: executablePath,
          loggedIn: true,
          cookies
        };
      }
      await sleep(2_000);
    }
    const cookies = (await context.cookies()) as SessionCookie[];
    return {
      browserPath: executablePath,
      loggedIn: false,
      cookies
    };
  } finally {
    if (!options.keepOpen) {
      await context.close().catch(() => undefined);
    }
  }
}

export async function createHeadlessQrLogin(options?: {
  browserPath?: string;
  qrPngPath?: string;
}) {
  const { context, executablePath, tempProfileDir } =
    await launchTemporaryHeadlessXhsContext(
      options?.browserPath
    );
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await applyHeadlessStealth(page);

    const qrResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/sns/web/v1/login/qrcode/create") &&
        response.request().method() === "POST",
      { timeout: 30_000 }
    );

    await page.goto("https://www.xiaohongshu.com", {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });

    const qrResponse = await qrResponsePromise;
    const qrPayload = (await qrResponse.json()) as {
      code: number;
      success: boolean;
      msg: string;
      data: {
        qr_id: string;
        code: string;
        url: string;
        multi_flag: number;
      };
    };

    const qrData = qrPayload.data;
    const qrPngPath =
      options?.qrPngPath ??
      path.join(getAppPaths().homeDir, `qr-login-${qrData.qr_id}.png`);
    await QRCode.toFile(qrPngPath, qrData.url, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 360
    });
    const qrDataUrl = await QRCode.toDataURL(qrData.url, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 360
    });
    const cookies = (await context.cookies([
      "https://www.xiaohongshu.com",
      "https://edith.xiaohongshu.com"
    ])) as SessionCookie[];
    saveQrLoginState({
      savedAt: new Date().toISOString(),
      browserPath: executablePath,
      qrId: qrData.qr_id,
      code: qrData.code,
      loginUrl: qrData.url,
      pngPath: qrPngPath,
      cookies
    });

    return {
      browser_path: executablePath,
      qr_id: qrData.qr_id,
      code: qrData.code,
      login_url: qrData.url,
      png_path: qrPngPath,
      png_data_url: qrDataUrl
    };
  } finally {
    await context.close().catch(() => undefined);
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

export async function getHeadlessQrStatus(options: {
  qrId: string;
  code: string;
  browserPath?: string;
  waitSeconds?: number;
}) {
  const { context, executablePath, tempProfileDir } =
    await launchTemporaryHeadlessXhsContext(
      options.browserPath
    );
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await applyHeadlessStealth(page);
    const qrState = loadQrLoginState();
    if (
      qrState &&
      qrState.qrId === options.qrId &&
      qrState.code === options.code &&
      qrState.cookies.length > 0
    ) {
      await context.addCookies(qrState.cookies);
    }
    await page.goto("https://www.xiaohongshu.com", {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    const result = await page.evaluate(async (payload) => {
      const response = await fetch(
        `https://edith.xiaohongshu.com/api/sns/web/v1/login/qrcode/status?qr_id=${encodeURIComponent(
          payload.qrId
        )}&code=${encodeURIComponent(payload.code)}`,
        {
          credentials: "include"
        }
      );
      return {
        status: response.status,
        body: await response.json()
      };
    }, options);
    let qrcodeUserinfo: unknown = null;
    try {
      qrcodeUserinfo = await page.evaluate(async (payload) => {
        const response = await fetch(
          "https://edith.xiaohongshu.com/api/qrcode/userinfo",
          {
            method: "POST",
            credentials: "include",
            headers: {
              "content-type": "application/json;charset=UTF-8",
              "Service-Tag": "webcn"
            },
            body: JSON.stringify({
              qrId: payload.qrId,
              code: payload.code
            })
          }
        );
        const text = await response.text();
        try {
          return {
            status: response.status,
            body: JSON.parse(text)
          };
        } catch {
          return {
            status: response.status,
            body: text
          };
        }
      }, options);
    } catch {
      qrcodeUserinfo = null;
    }
    const deadline = Date.now() + (options.waitSeconds ?? 20) * 1000;
    let loginState = await getLoginState(page);
    while (!loginState.loggedIn && Date.now() < deadline) {
      await sleep(2_000);
      loginState = await getLoginState(page);
    }
    if (loginState.loggedIn) {
      const cookies = (await context.cookies([
        "https://www.xiaohongshu.com",
        "https://creator.xiaohongshu.com"
      ])) as SessionCookie[];
      saveSession({
        savedAt: new Date().toISOString(),
        browserPath: executablePath,
        cookies
      });
      clearQrLoginState();
    }
    return {
      browser_path: executablePath,
      qr_id: options.qrId,
      code: options.code,
      http_status: result.status,
      body: result.body,
      qrcode_userinfo: qrcodeUserinfo,
      authenticated: loginState.loggedIn,
      auth_state: loginState.payload
    };
  } finally {
    await context.close().catch(() => undefined);
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

async function parseJsonishResponse(response: Response) {
  const text = await response.text();
  try {
    return {
      status: response.status,
      body: JSON.parse(text)
    };
  } catch {
    return {
      status: response.status,
      body: text
    };
  }
}

function toCookieHeader(cookies: SessionCookie[]): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

export async function inspectSessionAuth(
  sessionState?: SessionState | null
): Promise<{
  hasSession: boolean;
  authenticated: boolean;
  authState: unknown;
}> {
  const state = sessionState ?? loadSession();
  if (!state || state.cookies.length === 0) {
    return {
      hasSession: false,
      authenticated: false,
      authState: null
    };
  }
  const response = await fetch("https://edith.xiaohongshu.com/api/sns/web/v2/user/me", {
    headers: {
      cookie: toCookieHeader(state.cookies)
    }
  });
  const payload = await parseJsonishResponse(response);
  const body = payload.body as
    | { success?: boolean; data?: { guest?: boolean } }
    | string;
  const authenticated =
    response.status === 200 &&
    typeof body === "object" &&
    body !== null &&
    body.success === true &&
    Boolean(body.data) &&
    body.data?.guest === false;
  return {
    hasSession: true,
    authenticated,
    authState: body
  };
}

export async function getLoginZones(options?: { browserPath?: string }) {
  const { context, executablePath, tempProfileDir } =
    await launchTemporaryHeadlessXhsContext(options?.browserPath);
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await applyHeadlessStealth(page);
    await page.goto("https://www.xiaohongshu.com", {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    const result = await page.evaluate(async () => {
      const response = await fetch(
        "https://edith.xiaohongshu.com/api/sns/web/v1/zones",
        {
          credentials: "include",
          headers: {
            "Service-Tag": "webcn"
          }
        }
      );
      const text = await response.text();
      try {
        return {
          status: response.status,
          body: JSON.parse(text)
        };
      } catch {
        return {
          status: response.status,
          body: text
        };
      }
    });
    return {
      browser_path: executablePath,
      http_status: result.status,
      body: result.body
    };
  } finally {
    await context.close().catch(() => undefined);
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

export async function sendSmsCode(options: {
  phone: string;
  zone?: string;
  type?: string;
  browserPath?: string;
}) {
  const { context, executablePath, tempProfileDir } =
    await launchTemporaryHeadlessXhsContext(options.browserPath);
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await applyHeadlessStealth(page);
    await page.goto("https://www.xiaohongshu.com", {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    const result = await page.evaluate(async (payload) => {
      const params = new URLSearchParams({
        phone: payload.phone,
        zone: payload.zone ?? "86",
        type: payload.type ?? "login"
      });
      const response = await fetch(
        `https://edith.xiaohongshu.com/api/sns/web/v2/login/send_code?${params.toString()}`,
        {
          credentials: "include",
          headers: {
            "Service-Tag": "webcn"
          }
        }
      );
      const text = await response.text();
      try {
        return {
          status: response.status,
          body: JSON.parse(text)
        };
      } catch {
        return {
          status: response.status,
          body: text
        };
      }
    }, options);
    const cookies = (await context.cookies([
      "https://www.xiaohongshu.com",
      "https://edith.xiaohongshu.com"
    ])) as SessionCookie[];
    return {
      browser_path: executablePath,
      phone: options.phone,
      zone: options.zone ?? "86",
      type: options.type ?? "login",
      http_status: result.status,
      body: result.body,
      note:
        result.status === 406
          ? "通常表示还需要通过风控验证码，当前命令只负责尝试发码并返回原始结果"
          : undefined,
      cookie_count: cookies.length
    };
  } finally {
    await context.close().catch(() => undefined);
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

export async function loginWithSmsCode(options: {
  phone: string;
  code: string;
  zone?: string;
  type?: string;
  browserPath?: string;
}) {
  const { context, executablePath, tempProfileDir } =
    await launchTemporaryHeadlessXhsContext(options.browserPath);
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await applyHeadlessStealth(page);
    await page.goto("https://www.xiaohongshu.com", {
      waitUntil: "domcontentloaded",
      timeout: 30_000
    });
    const result = await page.evaluate(async (payload) => {
      const response = await fetch(
        "https://edith.xiaohongshu.com/api/sns/web/v2/login/security_code",
        {
          method: "POST",
          credentials: "include",
          headers: {
            "content-type": "application/json;charset=UTF-8",
            "Service-Tag": "webcn"
          },
          body: JSON.stringify({
            phone: payload.phone,
            zone: payload.zone ?? "86",
            code: payload.code,
            type: payload.type ?? "login"
          })
        }
      );
      const text = await response.text();
      try {
        return {
          status: response.status,
          body: JSON.parse(text)
        };
      } catch {
        return {
          status: response.status,
          body: text
        };
      }
    }, options);
    const loginState = await getLoginState(page);
    const loginSucceeded = result.status === 200 && loginState.loggedIn;
    const cookies = (await context.cookies([
      "https://www.xiaohongshu.com",
      "https://creator.xiaohongshu.com"
    ])) as SessionCookie[];
    if (loginSucceeded) {
      saveSession({
        savedAt: new Date().toISOString(),
        browserPath: executablePath,
        cookies
      });
      clearQrLoginState();
    }
    return {
      browser_path: executablePath,
      phone: options.phone,
      zone: options.zone ?? "86",
      type: options.type ?? "login",
      http_status: result.status,
      body: result.body,
      logged_in: loginSucceeded,
      auth_state: loginState.payload,
      note:
        !loginSucceeded && result.status === 406
          ? "通常表示短信验证码登录前还有风控验证未完成；当前命令保留了服务端原始响应"
          : undefined
    };
  } finally {
    await context.close().catch(() => undefined);
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}
