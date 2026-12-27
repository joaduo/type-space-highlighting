// ============================================================================
// TYPE SPACE HIGHLIGHT — VISUAL SHOWCASE (.cts)
// ----------------------------------------------------------------------------
// This file is NOT compiled or type-checked. It exists so you can open it in
// the editor and eyeball exactly which regions get the type-space background.
// .cts = explicit CommonJS TypeScript: `import = require()` and `export =`
// are allowed alongside regular type syntax. Specifiers are illustrative only.
// ============================================================================

// ---------------------------------------------------------------------------
// 1. CJS-specific syntax — `import =` / `export =` stay clean,
//    annotations around them tint
// ---------------------------------------------------------------------------

import dep = require("./dep"); // runtime require — stays clean
import type { Options } from "./dep"; // whole statement tints

const settings: Options = dep.defaults; // `: Options` tints
const merged = { ...dep.defaults, ...settings } as Options; // `as Options` tints

// export-assignment — `export = dep` is runtime, stays clean
export = dep;

// ---------------------------------------------------------------------------
// 2. Interfaces and type aliases — same coverage as .ts
// ---------------------------------------------------------------------------

interface Config {
  name: string;
  port: number;
  tls?: boolean;
}

type Handler<E = Error> = (err: E | null, result?: unknown) => void;
type Maybe<T> = T | null | undefined;

// ---------------------------------------------------------------------------
// 3. Functions and typed bindings (CJS module scope)
// ---------------------------------------------------------------------------

function createServer(cfg: Config): { start: () => void; port: number } {
  const state = { port: cfg.port };
  return {
    start: (): void => {
      console.log(`listening on ${state.port}`);
    },
    port: state.port,
  };
}

const server = createServer({ name: "app", port: 8080 });
server.start();

// generics on functions — same as .ts
function pick<T extends object, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}

// ---------------------------------------------------------------------------
// 4. Type-only imports / exports (CJS-legal forms)
// ---------------------------------------------------------------------------

import { type Options as OptsT } from "./dep"; // only `type Options as OptsT`
export type { OptsT }; // whole statement

// ---------------------------------------------------------------------------
// 5. Things that should stay CLEAN (runtime code)
// ---------------------------------------------------------------------------

const VERSION = "2.0.0";
function log(level: "info" | "warn", msg: string): void {
  //          ^^^^^^^^^^^^^^^^   ^^^^^^  <- only these tint
  console.log(`[${level}] ${msg}`);
}

log("info", `server on ${server.port}`);
