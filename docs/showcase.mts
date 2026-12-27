// ============================================================================
// TYPE SPACE HIGHLIGHT — VISUAL SHOWCASE (.mts)
// ----------------------------------------------------------------------------
// This file is NOT compiled or type-checked. It exists so you can open it in
// the editor and eyeball exactly which regions get the type-space background.
// .mts = explicit ESM TypeScript: top-level await, import.meta, and the usual
// type syntax all apply. Module specifiers are illustrative only.
// ============================================================================

// ---------------------------------------------------------------------------
// 1. ESM-specific syntax — top-level await + import.meta stay clean,
//    annotations around them tint
// ---------------------------------------------------------------------------

const config: { retries: number; timeoutMs: number } = JSON.parse(
  await (await import("node:fs/promises")).readFile("./config.json", "utf8"),
);
const entryUrl: string = import.meta.url; // `: string` tints, import.meta clean

// ---------------------------------------------------------------------------
// 2. Interfaces and type aliases — same coverage as .ts
// ---------------------------------------------------------------------------

export interface Session {
  id: string;
  user: User;
  expiresAt: Date;
}

interface User {
  id: number;
  name: string;
  role: "admin" | "member";
}

type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

// ---------------------------------------------------------------------------
// 3. Async functions and typed module-level bindings
// ---------------------------------------------------------------------------

async function loadSession(id: string): Promise<Session | null> {
  const res = await fetch(`/api/sessions/${id}`);
  if (!res.ok) return null;
  return (await res.json()) as Session; // `as Session` tints
}

const current: Session | null = await loadSession("s-1"); // top-level await

// generics + constraints
function unwrap<T extends { value: unknown }>(r: Result<T>): T["value"] {
  if (!r.ok) throw r.error;
  return r.value;
}

// ---------------------------------------------------------------------------
// 4. Type-only imports / exports (ESM style)
// ---------------------------------------------------------------------------

import type { Session as SessionT } from "./types"; // whole statement
import { type Result as ResultT } from "./types"; // only `type Result as ResultT`

export type { SessionT }; // whole statement
export { type ResultT }; // only `type ResultT`

// ---------------------------------------------------------------------------
// 5. Things that should stay CLEAN (runtime code)
// ---------------------------------------------------------------------------

const VERSION = "1.0.0";
function format(label: string, value: unknown): string {
  //               ^^^^^^^^        ^^^^^^^  <- only these tint
  return `${label}: ${String(value)}`;
}

console.log(format("entry", entryUrl));
export { config, current, format };
