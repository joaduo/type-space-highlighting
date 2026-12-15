# TypeScript Type Space Highlight

A VS Code extension that paints a **subtle background color** over
TypeScript *type space* — the regions of source code that only exist at
compile time and are erased from the emitted JavaScript.

The goal: make compile-time-only code visually distinguishable from
executable code at a glance, without recoloring keywords or identifiers.

```ts
function createUser(data: UserData): User {
//                 ^^^^^^^^        ^^^^      ^^^^   <- tinted background
  const user: User = new User(data);
//            ^^^^                        <- tinted; the rest stays clean
  return user;
}
```

The highlighting follows real TypeScript AST boundaries — it covers type
expressions, never whole lines or enclosing declarations.

## What gets highlighted

- Entire `interface` and `type` alias declarations (including `export`
  handling — the `export` keyword itself stays clean)
- Type annotations: variables (`const user: User`), parameters
  (`data: UserData`), return types (`): User`), properties
- Generic type parameters and constraints (`<T extends Foo = Bar>`)
- Nested type expressions: `Map<string, User[]>`, unions, tuples,
  conditional types, mapped types, indexed access, `infer`
- Type operators: `keyof`, `typeof` in type position, `readonly`, `unique`
- Keyword types: `string`, `number`, `boolean`, `any`, `void`, ...
- Type assertions: `as User`, `satisfies User`, `<User>expr`, `x!`
- Type-only imports/exports: `import type { A }`, `export type { A }`,
  and inline specifiers (`import { type A, b }`)
- `implements` types and type arguments on `extends` heritage clauses
- Index signatures and definite-assignment `!`

Runtime code stays untouched: `class`/`enum`/`function` declarations,
`new User(data)`, `return user`, runtime `typeof x`, `null` literals.

## Requirements

- VS Code `^1.85.0` or a compatible fork (developed and tested on
  Devin Desktop / Windsurf).
- Works on `.ts` and `.tsx` files (`.mts`/`.cts` are not handled yet).

## Installation

### From the packaged `.vsix`

```sh
npm install
npm run package        # produces typescript-type-space-highlight-<version>.vsix
```

Then install it in the editor:

```sh
# Devin Desktop (this IDE)
devin-desktop --install-extension typescript-type-space-highlight-0.0.1.vsix

# Regular VS Code
code --install-extension typescript-type-space-highlight-0.0.1.vsix
```

Or use the GUI: **Extensions** view → `...` menu → **Install from VSIX** →
pick the `.vsix` file. Reload the window afterwards
(`Cmd/Ctrl+Shift+P` → **Developer: Reload Window**) if it does not
activate immediately.

### Development mode

```sh
npm install
npm run watch          # esbuild watch -> dist/extension.js
```

Open this folder in the editor and press **F5** (uses
`.vscode/launch.json`), or launch an Extension Development Host directly:

```sh
devin-desktop --extensionDevelopmentPath=/path/to/typescript-vs-extension /path/to/a/test-folder
```

## Configuration

All settings live under `typescript.typeSpaceHighlight.*` and can be set
per-workspace in `.vscode/settings.json` — no global user settings needed.

| Setting | Type | Default | Description |
|---|---|---|---|
| `typescript.typeSpaceHighlight.enabled` | boolean | `true` | Master on/off switch |
| `typescript.typeSpaceHighlight.background` | string | `""` | Background color as hex (`#rgb`, `#rrggbb`, `#rrggbbaa`). Empty = automatic per theme kind |
| `typescript.typeSpaceHighlight.backgroundLight` | string | `""` | Optional override used only on light themes |
| `typescript.typeSpaceHighlight.intensity` | number | `100` | Highlight strength, 0–100. Scales the tint's alpha — lower values blend more with the editor background (0 = invisible) |
| `typescript.typeSpaceHighlight.tint` | string | `""` | Optional hue tint (hex). Recolors the highlight toward that hue while keeping its subtlety. Black/gray/white = no tint |
| `typescript.typeSpaceHighlight.camouflage` | number | `0` | Camouflage percentage (0–100): interpolates each type-space token color toward the editor background, like frosted glass. `0` = normal highlight, `50` = half-faded, `100` = type space completely invisible |
| `typescript.typeSpaceHighlight.camouflageTypeColor` | string | `""` | Base color for type identifiers (`User`, `T`, `Map`) in camouflage mode. Empty = theme-aware default |
| `typescript.typeSpaceHighlight.camouflageKeywordColor` | string | `""` | Base color for keywords (`string`, `as`, `keyof`, ...) in camouflage mode. Empty = theme-aware default |
| `typescript.typeSpaceHighlight.camouflagePunctuationColor` | string | `""` | Base color for punctuation (`:`, `<`, `>`, `,`, `|`, ...) in camouflage mode. Empty = theme-aware default |
| `typescript.typeSpaceHighlight.camouflageLiteralColor` | string | `""` | Base color for literals inside types (`"str"`, `42`, ...) in camouflage mode. Empty = theme-aware default |

When no color is configured, a subtle default is picked automatically for
dark and light themes. Example workspace override:

```json
{
  "typescript.typeSpaceHighlight.background": "#3d4160",
  "typescript.typeSpaceHighlight.intensity": 30
}
```

## Scripts

| Command | What it does |
|---|---|
| `npm run compile` | Bundle `src/` to `dist/extension.js` (esbuild) |
| `npm run watch` | Rebuild on every change |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests for the AST→ranges engine |
| `npm run package` | Build + `vsce package` → `.vsix` |

## Project layout

```
src/
├── typeRanges.ts    # Pure AST → source ranges (TypeScript compiler API).
│                    # No vscode imports — fully unit-testable.
├── decorations.ts   # TextEditorDecorationType management, settings,
│                    # range merging → vscode.Range conversion.
└── extension.ts     # Activation, debounced event wiring.
test/
└── typeRanges.test.ts
```

## How it works

1. On every debounced document change (~150 ms), the active TypeScript
   document's text is parsed with `ts.createSourceFile` — a single-file
   syntax parse, no project-wide language service.
2. The AST is walked once; nodes that represent compile-time type
   expressions produce half-open source ranges.
3. Ranges are merged (overlaps and `,`-separated type arguments collapse
   into contiguous spans) and applied as background decorations to every
   visible `.ts`/`.tsx` editor.

## Publishing

See [docs/publishing.md](docs/publishing.md) for the full runbook:
Open VSX (Devin Desktop / Windsurf / Cursor), VS Marketplace (VS Code),
metadata checklist, and CI/CD options.

## Known limitations (v1)

- Syntax-only analysis — no cross-file semantic information (by design;
  keeps it fast and self-contained).
- `.mts`/`.cts`/`.js` files are not highlighted.
- Ambient `declare` blocks are only covered through their inner type
  annotations; `const enum` and namespaces get partial coverage.
- Punctuation around types (`:`, `as`, `extends`) is intentionally not
  tinted — only type expressions (and whole interface/type-alias/type-only
  statements) are.
- In `.tsx` files, angle-bracket assertions (`<T>expr`) are parsed as JSX —
  an inherent TypeScript limitation, not specific to this extension.

## Screenshot

![Type-space background highlighting in action](media/screenshot.png)
