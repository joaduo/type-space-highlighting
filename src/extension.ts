import * as vscode from "vscode";
import { TypeSpaceHighlighter } from "./highlighter";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(new TypeSpaceHighlighter(context));
}

export function deactivate(): void {}
