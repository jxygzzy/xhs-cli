import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { QrLoginState, SessionCookie, SessionState } from "./types";
import { ensureDir, readJsonFile, writeJsonFile } from "./utils";

export interface AppPaths {
  homeDir: string;
  profileDir: string;
  sessionFile: string;
  qrStateFile: string;
  downloadDir: string;
}

export function getAppPaths(): AppPaths {
  const homeDir =
    process.env.XHS_CLI_HOME ??
    path.join(os.homedir(), "Library", "Application Support", "xhs-cli");
  return {
    homeDir,
    profileDir: path.join(homeDir, "profile"),
    sessionFile: path.join(homeDir, "session.json"),
    qrStateFile: path.join(homeDir, "qr-login.json"),
    downloadDir: path.join(homeDir, "downloads")
  };
}

export function initAppHome(): AppPaths {
  const paths = getAppPaths();
  ensureDir(paths.homeDir);
  ensureDir(paths.profileDir);
  ensureDir(paths.downloadDir);
  return paths;
}

export function loadSession(): SessionState | null {
  return readJsonFile<SessionState>(getAppPaths().sessionFile);
}

export function saveSession(state: SessionState): void {
  writeJsonFile(getAppPaths().sessionFile, state);
}

export function clearSession(removeProfile = false): void {
  const paths = getAppPaths();
  if (fs.existsSync(paths.sessionFile)) {
    fs.rmSync(paths.sessionFile, { force: true });
  }
  if (fs.existsSync(paths.qrStateFile)) {
    fs.rmSync(paths.qrStateFile, { force: true });
  }
  if (removeProfile && fs.existsSync(paths.profileDir)) {
    fs.rmSync(paths.profileDir, { recursive: true, force: true });
    ensureDir(paths.profileDir);
  }
}

export function loadQrLoginState(): QrLoginState | null {
  return readJsonFile<QrLoginState>(getAppPaths().qrStateFile);
}

export function saveQrLoginState(state: QrLoginState): void {
  writeJsonFile(getAppPaths().qrStateFile, state);
}

export function clearQrLoginState(): void {
  const paths = getAppPaths();
  if (fs.existsSync(paths.qrStateFile)) {
    fs.rmSync(paths.qrStateFile, { force: true });
  }
}

export function getCookieMap(cookies: SessionCookie[]): Map<string, string> {
  return new Map(cookies.map((cookie) => [cookie.name, cookie.value]));
}

export function isCookieExpired(cookie: SessionCookie): boolean {
  if (!cookie.expires || cookie.expires <= 0) {
    return false;
  }
  return cookie.expires * 1000 <= Date.now();
}

export function filterUsefulCookies(cookies: SessionCookie[]): SessionCookie[] {
  return cookies.filter((cookie) => {
    if (isCookieExpired(cookie)) {
      return false;
    }
    return (
      cookie.domain.includes("xiaohongshu.com") ||
      cookie.domain.includes("xhscdn.com")
    );
  });
}

export function toCookieHeader(cookies: SessionCookie[]): string {
  return filterUsefulCookies(cookies)
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

export function requireSession(): SessionState {
  const session = loadSession();
  if (!session || session.cookies.length === 0) {
    throw new Error("未找到登录会话，请先执行 xhs-cli session login");
  }
  const cookieMap = getCookieMap(session.cookies);
  if (!cookieMap.get("a1")) {
    throw new Error("当前会话缺少 a1 cookie，请重新登录");
  }
  return session;
}
