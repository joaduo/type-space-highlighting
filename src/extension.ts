import * as vscode from "vscode";
import {
  SECTION,
  isHighlightableDocument,
  refreshAll,
  resetDecorationTypes,
} from "./decorations";

const DEBOUNCE_MS = 150;

export function activate(context: vscode.ExtensionContext): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      refreshAll();
    }, DEBOUNCE_MS);
  };

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (isHighlightableDocument(e.document)) scheduleRefresh();
    }),
    vscode.window.onDidChangeVisibleTextEditors(scheduleRefresh),
    vscode.window.onDidChangeActiveTextEditor(scheduleRefresh),
    vscode.window.onDidChangeActiveColorTheme(scheduleRefresh),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(SECTION)) {
        resetDecorationTypes();
        scheduleRefresh();
      }
    }),
    new vscode.Disposable(() => {
      if (timer) clearTimeout(timer);
      resetDecorationTypes();
    }),
  );

  refreshAll();
}

export function deactivate(): void {}
