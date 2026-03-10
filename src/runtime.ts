import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const MAC_BROWSER_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
];

const LINUX_BROWSER_CANDIDATES = [
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser",
  "/usr/bin/chromium",
  "/snap/bin/chromium",
  "/usr/bin/microsoft-edge-stable",
  "/usr/bin/brave-browser"
];

const WINDOWS_BROWSER_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
];

const PATH_BROWSER_CANDIDATES = [
  "google-chrome-stable",
  "google-chrome",
  "chromium-browser",
  "chromium",
  "microsoft-edge-stable",
  "brave-browser"
];

export function getDefaultHomeDir(): string {
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "xhs-cli");
  }
  if (process.platform === "linux") {
    const xdg = process.env.XDG_DATA_HOME;
    return xdg
      ? path.join(xdg, "xhs-cli")
      : path.join(os.homedir(), ".local", "share", "xhs-cli");
  }
  return path.join(os.homedir(), ".xhs-cli");
}

export function getPlatformBrowserCandidates(): string[] {
  if (process.platform === "darwin") {
    return MAC_BROWSER_CANDIDATES;
  }
  if (process.platform === "linux") {
    return LINUX_BROWSER_CANDIDATES;
  }
  if (process.platform === "win32") {
    return WINDOWS_BROWSER_CANDIDATES;
  }
  return [];
}

function isExecutable(filePath: string): boolean {
  return Boolean(filePath) && fs.existsSync(filePath);
}

function findExecutableInPath(name: string): string | null {
  const pathEnv = process.env.PATH ?? "";
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) {
      continue;
    }
    const candidate = path.join(dir, name);
    if (isExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function getBundledBrowserPath(): string | null {
  try {
    const executablePath = chromium.executablePath();
    return isExecutable(executablePath) ? executablePath : null;
  } catch {
    return null;
  }
}

export function resolveBrowserPathSync(
  explicit?: string,
  stored?: string
): string | null {
  const candidates = [
    explicit,
    stored,
    process.env.XHS_CLI_BROWSER_PATH,
    getBundledBrowserPath(),
    ...getPlatformBrowserCandidates(),
    ...PATH_BROWSER_CANDIDATES.map(findExecutableInPath)
  ].filter(Boolean) as string[];
  return candidates.find(isExecutable) ?? null;
}

export function installPlaywrightBrowser(options?: {
  withDeps?: boolean;
}): {
  attempted: boolean;
  command: string[];
} {
  const command = ["playwright", "install"];
  if (options?.withDeps && process.platform === "linux") {
    command.push("--with-deps");
  }
  command.push("chromium");
  execFileSync("npx", command, {
    cwd: process.cwd(),
    stdio: "inherit"
  });
  return {
    attempted: true,
    command
  };
}

export async function ensureBrowserPath(options?: {
  explicit?: string;
  stored?: string;
  autoInstall?: boolean;
  withDeps?: boolean;
}): Promise<{
  browserPath: string;
  source: "explicit" | "stored" | "env" | "bundled" | "system" | "installed";
}> {
  const first = resolveBrowserPathSync(options?.explicit, options?.stored);
  if (first) {
    const envPath = process.env.XHS_CLI_BROWSER_PATH;
    if (options?.explicit && first === options.explicit) {
      return { browserPath: first, source: "explicit" };
    }
    if (options?.stored && first === options.stored) {
      return { browserPath: first, source: "stored" };
    }
    if (envPath && first === envPath) {
      return { browserPath: first, source: "env" };
    }
    if (first === getBundledBrowserPath()) {
      return { browserPath: first, source: "bundled" };
    }
    return { browserPath: first, source: "system" };
  }
  if (!options?.autoInstall) {
    throw new Error(
      "未找到可用的 Chromium 浏览器。请先运行 `bash scripts/setup.sh`，或手动设置 XHS_CLI_BROWSER_PATH。"
    );
  }
  installPlaywrightBrowser({ withDeps: options.withDeps });
  const installed = resolveBrowserPathSync(options?.explicit, options?.stored);
  if (!installed) {
    throw new Error("Playwright 浏览器安装后仍未找到 Chromium 可执行文件。");
  }
  return {
    browserPath: installed,
    source: "installed"
  };
}

export function getRuntimeDoctorReport(): {
  platform: NodeJS.Platform;
  nodeVersion: string;
  browserPath: string | null;
  browserCandidates: string[];
  appHome: string;
} {
  return {
    platform: process.platform,
    nodeVersion: process.version,
    browserPath: resolveBrowserPathSync(),
    browserCandidates: getPlatformBrowserCandidates(),
    appHome: getDefaultHomeDir()
  };
}
