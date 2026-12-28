# TypeScript Type Space Highlight

A VS Code extension that paints a **subtle background color** over
TypeScript *type space* — the regions of source code that only exist at
compile time and are erased from the emitted JavaScript.

The goal: make compile-time-only code visually distinguishable from
executable code at a glance, without recoloring keywords or identifiers.

```ts
function createUser(data: UserData): User {
//                      ^^^^^^^^^^ ^^^^^^   <- tinted background
  const user: User = new User(data);
//          ^^^^^^                        <- tinted; the rest stays clean
  return user;
}
```

The highlighting follows real TypeScript AST boundaries — it covers
type-space regions (type expressions plus the erased syntax that
introduces them), never arbitrary whole lines. Fully type-only
declarations are tinted end to end.

## Screenshot

![Type-space background highlighting in action](media/screenshot.png)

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

## What gets highlighted

- Whole type-only declarations, minus the trailing `;`:
  - `interface` and `type` alias declarations — `export`/`default`
    modifiers stay clean, the declaration keyword onward is tinted
  - type-only imports/exports — `import type { A }`, `import type B`,
    `export type { A }`, `export type * as ns`, `import type A = ...`
    are tinted end to end, keywords and module specifier included
  - inline `type` specifiers in mixed statements:
    `import { type A, b }` → only `type A`
  - index signatures: `[key: string]: number`
- Type annotations and return types — the introducing `:`, `?` and `!`
  are part of the tinted region: `x: T` → `: T`, `x?: T` → `?: T`,
  `x!: T` → `!: T`; optional methods tint the `?` on its own since it
  sits before the parameter list (`m?(x: T): U` → `?`, `: T`, `: U`)
- Generic parameter/argument lists, brackets included:
  `<T extends Foo = Bar>` on declarations and `foo<User>()`,
  `new Box<T>()`, `class C<T>`
- Nested type expressions: `Map<string, User[]>`, unions, tuples,
  conditional types, mapped types, indexed access, `infer`, template
  literal types, `import(...)` types, type predicates (`x is T`)
- Type operators in type position: `keyof`, `typeof`, `readonly`,
  `unique`; keyword types `string`, `number`, `any`, `void`, ...
- Type assertions: `as T` and `satisfies T` tint keyword + type together,
  `<T>expr` tints only `T`, and postfix non-null `!` tints just the `!`
- Heritage clauses: `implements I` is tinted entirely (keyword + types);
  on `extends` the base expression stays clean but its type arguments
  tint — `class D extends Base<T>` → `<T>`
- Erased modifiers that produce no JS emit: `declare`, `abstract`,
  `override`, `public`/`private`/`protected`/`readonly` — including
  constructor parameter properties (`constructor(private id: string)`)
- Comments inside highlighted regions are never tinted

Runtime code stays untouched: the runtime parts of `class`/`enum`/
`function` declarations, `new User(data)`, `return user`, the `extends`
base expression, runtime `typeof x`, `null` literals, and runtime
modifiers (`static`, `async`, `export`, `default`).

## Requirements

- VS Code `^1.85.0` or a compatible fork (developed and tested on
  Devin Desktop / Windsurf).
- TypeScript `^6.0.3` (bundled as a runtime dependency). The test suite
  runs in CI against the last patch of every supported 6.x minor.
  TypeScript 7 (the native port, with a different API) is not supported.
- Works on `.ts`, `.tsx`, `.mts`, `.cts` and `.d.*` files (language ids
  `typescript`/`typescriptreact`), including untitled or extensionless
  TypeScript documents. `.js`/`.jsx`/`.mjs`/`.cjs` are not handled yet.

## Installation

### From the packaged `.vsix`

```sh
npm install
npm run package        # produces typescript-type-space-highlight-<version>.vsix
```

Then install it in the editor:

```sh
# Devin Desktop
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

### Camouflage mode

With `camouflage` > 0 the flat background is replaced by per-token
coloring: every token inside a type-space region is painted with its
category's base color at `(100 − camouflage)%` alpha, so the colors
dissolve toward the editor background — frosted glass. The background
tint fades by the camouflage percentage as well, so `100` leaves only
the plain editor background.

Token categories: `type` (identifiers like `User`, `T`, `Map`),
`keyword` (`string`, `as`, `keyof`, `interface`, ...), `punctuation`
(`:`, `?`, `<`, `>`, `,`, `|`, ...), and `literal` (`"str"`, `42`, ...).
Each category's base color comes from its `camouflage*Color` setting;
empty means a theme-aware default approximating the Dark+/Light+
syntax palettes.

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
├── camoTokens.ts    # Splits type-space blocks into camouflage-category
│                    # tokens (type / keyword / punctuation / literal).
├── colorUtils.ts    # Hex color math: normalize, tint, intensity, alpha.
├── decorations.ts   # TextEditorDecorationType management, settings,
│                    # range → vscode.Range conversion.
└── extension.ts     # Activation, debounced event wiring.
test/
├── typeRanges.test.ts
├── camoTokens.test.ts
└── colorUtils.test.ts
```

## How it works

1. On every debounced document change (~150 ms), each visible TypeScript
   document's text is parsed with `ts.createSourceFile` — a single-file
   syntax parse, no project-wide language service.
2. The AST is walked once; nodes that represent compile-time type
   space (type nodes, erased modifiers, type-only statements, ...)
   produce half-open source ranges, and comment ranges are subtracted
   afterwards so comments never get tinted.
3. Ranges are merged — overlaps and gaps containing only whitespace or
   commas collapse into contiguous spans (which is why `as User` or
   `implements I, J` read as single regions) — and applied as
   background decorations to every visible TypeScript editor. With
   `camouflage` > 0, per-token foreground colors are applied instead.

## Known limitations (v1)

- Syntax-only analysis — no cross-file semantic information (by design;
  keeps it fast and self-contained).
- `.js`/`.jsx`/`.mjs`/`.cjs` files are not highlighted, and documents
  larger than ~1 MB are skipped.
- Ambient `declare` blocks are covered only through the `declare`
  keyword and their inner type annotations; `enum` and `namespace`
  bodies are not highlighted as units (`const enum` gets no coverage
  unless `declare`d).
- In `.tsx` files, angle-bracket assertions (`<T>expr`) are parsed as JSX —
  an inherent TypeScript limitation, not specific to this extension.
