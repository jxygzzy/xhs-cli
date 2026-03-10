import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

interface WebSignerResult {
  xs: string;
  xt: number;
  xs_common: string;
}

interface CreatorSignerResult {
  xs: string;
  xt: number;
}

function createBaseSandbox() {
  const sandbox: Record<string, unknown> = {
    require,
    Buffer,
    process,
    module: { exports: {} },
    exports: {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance: {
      now: () => Date.now()
    },
    btoa: (value: string) => Buffer.from(value, "binary").toString("base64"),
    atob: (value: string) => Buffer.from(value, "base64").toString("binary")
  };
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  return sandbox;
}

class ScriptInvoker {
  private readonly sandbox: Record<string, unknown>;

  constructor(scriptPath: string) {
    const code = fs.readFileSync(scriptPath, "utf8");
    this.sandbox = createBaseSandbox();
    vm.createContext(this.sandbox);
    vm.runInContext(code, this.sandbox, {
      filename: scriptPath,
      timeout: 15_000
    });
  }

  call<T>(functionName: string, ...args: unknown[]): T {
    const fn = this.sandbox[functionName];
    if (typeof fn !== "function") {
      throw new Error(`签名脚本缺少函数: ${functionName}`);
    }
    return (fn as (...innerArgs: unknown[]) => T)(...args);
  }
}

const assetsDir = path.resolve(__dirname, "../assets/signers");
let webSigner: ScriptInvoker | null = null;
let creatorSigner: ScriptInvoker | null = null;

function getWebSigner(): ScriptInvoker {
  if (!webSigner) {
    webSigner = new ScriptInvoker(path.join(assetsDir, "xhs_xs_xsc_56.js"));
  }
  return webSigner;
}

function getCreatorSigner(): ScriptInvoker {
  if (!creatorSigner) {
    creatorSigner = new ScriptInvoker(
      path.join(assetsDir, "xhs_creator_xs.js")
    );
  }
  return creatorSigner;
}

export function signWebRequest(
  apiPath: string,
  body: unknown,
  a1: string,
  method: "GET" | "POST"
): WebSignerResult {
  return getWebSigner().call<WebSignerResult>(
    "get_request_headers_params",
    apiPath,
    body ?? "",
    a1,
    method
  );
}

export function signCreatorRequest(
  apiPath: string,
  body: unknown,
  a1: string
): CreatorSignerResult {
  return getCreatorSigner().call<CreatorSignerResult>(
    "get_request_headers_params",
    apiPath,
    body ?? "",
    a1
  );
}
