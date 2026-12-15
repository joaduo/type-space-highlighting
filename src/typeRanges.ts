import * as ts from "typescript";

/**
 * Half-open source range in UTF-16 code units, matching `document.positionAt`
 * offsets in the extension host.
 */
export interface SourceRange {
  start: number;
  end: number;
}

/**
 * Keyword token kinds that only ever appear as types (`string`, `number`, ...).
 * They are not TypeNodes: the parser stores them directly in `.type` slots.
 * `NullKeyword` is deliberately excluded — it is also the `null` literal
 * expression, and `type A = null` is already covered by `LiteralType`.
 */
const KEYWORD_TYPE_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AnyKeyword,
  ts.SyntaxKind.UnknownKeyword,
  ts.SyntaxKind.NumberKeyword,
  ts.SyntaxKind.ObjectKeyword,
  ts.SyntaxKind.BooleanKeyword,
  ts.SyntaxKind.BigIntKeyword,
  ts.SyntaxKind.StringKeyword,
  ts.SyntaxKind.SymbolKeyword,
  ts.SyntaxKind.VoidKeyword,
  ts.SyntaxKind.UndefinedKeyword,
  ts.SyntaxKind.NeverKeyword,
  ts.SyntaxKind.IntrinsicKeyword,
]);

function scriptKindForFileName(fileName: string): ts.ScriptKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (lower.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function isTypeSpaceKind(kind: ts.SyntaxKind): boolean {
  return (
    (kind >= ts.SyntaxKind.FirstTypeNode && kind <= ts.SyntaxKind.LastTypeNode) ||
    KEYWORD_TYPE_KINDS.has(kind)
  );
}

/**
 * Compute the source ranges that belong to TypeScript "type space" — the
 * parts of a file that only exist at compile time. Pure function: no VS Code
 * imports, so it is unit-testable in plain Node.
 *
 * The parser recovers from incomplete syntax, so callers can invoke this on
 * every debounced keystroke safely.
 */
export function computeTypeSpaceRanges(
  text: string,
  fileName = "file.ts",
): SourceRange[] {
  const sf = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    scriptKindForFileName(fileName),
  );

  const ranges: SourceRange[] = [];

  const push = (start: number, end: number): void => {
    if (end > start) ranges.push({ start, end });
  };

  const pushNode = (node: ts.Node): void => push(node.getStart(sf), node.end);

  /** Statement-like ranges exclude the trailing semicolon. */
  const pushStatement = (node: ts.Node, start: number): void => {
    let end = node.end;
    if (end > start && sf.text[end - 1] === ";") {
      end -= 1;
    }
    push(start, end);
  };

  /** Start of a declaration keyword, skipping modifiers like `export`. */
  const keywordStart = (node: ts.Node, kind: ts.SyntaxKind): number => {
    for (const child of node.getChildren(sf)) {
      if (child.kind === kind) return child.getStart(sf);
    }
    return node.getStart(sf);
  };

  /** Highlight a keyword token child (e.g. `as`, `implements`). */
  const pushKeyword = (node: ts.Node, kind: ts.SyntaxKind): void => {
    for (const child of node.getChildren(sf)) {
      if (child.kind === kind) {
        push(child.getStart(sf), child.end);
        return;
      }
    }
  };

  const visit = (node: ts.Node): void => {
    // Whole-declaration type-space regions.
    if (ts.isInterfaceDeclaration(node)) {
      pushStatement(node, keywordStart(node, ts.SyntaxKind.InterfaceKeyword));
      return;
    }
    if (ts.isTypeAliasDeclaration(node)) {
      pushStatement(node, keywordStart(node, ts.SyntaxKind.TypeKeyword));
      return;
    }
    if (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) {
      pushStatement(node, node.getStart(sf));
      return;
    }
    if (ts.isExportDeclaration(node) && node.isTypeOnly) {
      pushStatement(node, node.getStart(sf));
      return;
    }
    if (ts.isImportEqualsDeclaration(node) && node.isTypeOnly) {
      pushStatement(node, node.getStart(sf));
      return;
    }
    // Mixed imports/exports: `import { type A, b }` / `export { type A }`.
    if (
      (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) &&
      node.isTypeOnly
    ) {
      pushNode(node);
      return;
    }
    // Generics: `<T extends Foo = Bar>` — the whole type parameter is erased.
    if (ts.isTypeParameterDeclaration(node)) {
      pushNode(node);
      return;
    }
    // Index signatures have no runtime emit even inside classes.
    if (ts.isIndexSignatureDeclaration(node)) {
      pushStatement(node, node.getStart(sf));
      return;
    }

    // Heritage clauses: `implements I` references a type; `extends B` keeps
    // `B` as a runtime value but its type arguments remain type space.
    if (ts.isExpressionWithTypeArguments(node)) {
      const hc = node.parent;
      if (hc && ts.isHeritageClause(hc)) {
        if (hc.token === ts.SyntaxKind.ImplementsKeyword) {
          pushNode(node);
        } else {
          node.typeArguments?.forEach(visit);
          visit(node.expression);
        }
        return;
      }
    }

    // Erased keywords that introduce type space: `as`/`satisfies` casts and
    // the `implements` heritage keyword (`extends` stays clean — it binds a
    // runtime value). Adjacent type nodes merge with these via the
    // whitespace-gap rule, producing e.g. a single `as User` region.
    if (ts.isHeritageClause(node) && node.token === ts.SyntaxKind.ImplementsKeyword) {
      pushKeyword(node, ts.SyntaxKind.ImplementsKeyword);
    } else if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
      pushKeyword(
        node,
        ts.isAsExpression(node)
          ? ts.SyntaxKind.AsKeyword
          : ts.SyntaxKind.SatisfiesKeyword,
      );
    }

    // Every TypeNode kind (references, unions, conditionals, mapped types,
    // `typeof`/`keyof`/`infer` in type position, import types, ...) plus the
    // keyword types (`string`, `number`, ...) that live in `.type` slots.
    if (isTypeSpaceKind(node.kind)) {
      pushNode(node);
      return;
    }

    // Erased `!`: postfix non-null assertion and definite-assignment `!`.
    if (ts.isNonNullExpression(node)) {
      const bang = node
        .getChildren(sf)
        .find((c) => c.kind === ts.SyntaxKind.ExclamationToken);
      if (bang) {
        push(bang.getStart(sf), bang.end);
      } else {
        push(node.expression.end, node.end);
      }
    }
    if (
      (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
      node.exclamationToken
    ) {
      const t = node.exclamationToken;
      push(t.getStart(sf), t.end);
    }

    node.forEachChild(visit);
  };

  sf.forEachChild(visit);
  return mergeRanges(text, ranges);
}

/**
 * Merge overlapping ranges, and ranges separated only by whitespace/commas
 * (e.g. the `, ` between two type arguments in `foo<A, B>`), so decorations
 * never overlap and type-argument lists read as one continuous region.
 */
function mergeRanges(text: string, ranges: SourceRange[]): SourceRange[] {
  if (ranges.length === 0) return [];
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: SourceRange[] = [];
  let cur = { ...ranges[0]! };
  for (let i = 1; i < ranges.length; i++) {
    const r = ranges[i]!;
    const onlyTriviaGap =
      r.start > cur.end && /^[\s,]*$/.test(text.slice(cur.end, r.start));
    if (r.start <= cur.end || onlyTriviaGap) {
      cur.end = Math.max(cur.end, r.end);
    } else {
      merged.push(cur);
      cur = { ...r };
    }
  }
  merged.push(cur);
  return merged;
}
