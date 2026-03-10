import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { URL } from "node:url";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function readJsonFile<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

export function writeJsonFile(filePath: string, value: unknown): void {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export function randomTraceId(length = 16): string {
  return crypto.randomBytes(length).toString("hex").slice(0, length);
}

export function createSearchId(): string {
  let timestamp = Date.now().toString();
  if (timestamp.length < 13) {
    timestamp = timestamp.padEnd(13, "0");
  }
  let value = BigInt(timestamp);
  value <<= BigInt(64);
  value += BigInt(Math.ceil(2147483646 * Math.random()));
  return value.toString(36);
}

export function parseNoteUrl(noteUrl: string): {
  noteId: string;
  xsecToken: string;
  xsecSource: string;
} {
  const url = new URL(noteUrl);
  const noteId = url.pathname.split("/").filter(Boolean).pop();
  const xsecToken = url.searchParams.get("xsec_token");
  const xsecSource = url.searchParams.get("xsec_source") ?? "pc_feed";
  if (!noteId || !xsecToken) {
    throw new Error("无法从笔记链接中解析出 note_id 或 xsec_token");
  }
  return { noteId, xsecToken, xsecSource };
}

export function parseUserUrl(userUrl: string): {
  userId: string;
  xsecToken: string;
  xsecSource: string;
} {
  const url = new URL(userUrl);
  const userId = url.pathname.split("/").filter(Boolean).pop();
  const xsecToken = url.searchParams.get("xsec_token") ?? "";
  const xsecSource = url.searchParams.get("xsec_source") ?? "pc_feed";
  if (!userId) {
    throw new Error("无法从用户链接中解析出 user_id");
  }
  return { userId, xsecToken, xsecSource };
}

export function sanitizeFileName(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
}
