export interface SessionCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "Strict" | "Lax" | "None";
}

export interface SessionState {
  savedAt: string;
  browserPath?: string;
  cookies: SessionCookie[];
}

export interface QrLoginState {
  savedAt: string;
  browserPath?: string;
  qrId: string;
  code: string;
  loginUrl: string;
  pngPath?: string;
  cookies: SessionCookie[];
}

export interface CliResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    message: string;
    details?: unknown;
  };
}

export interface RequestOptions {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
}
