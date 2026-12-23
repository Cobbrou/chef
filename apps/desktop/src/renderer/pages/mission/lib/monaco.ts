import "monaco-editor/features/register.all";
import "monaco-editor/languages/definitions/register.all";
import * as monaco from "monaco-editor/editor/editor.api";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import { jsonDefaults } from "monaco-editor/languages/features/json/register";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

jsonDefaults.setModeConfiguration({ tokens: true });

monaco.languages.register({ id: "json", extensions: [".jsonc"] });

export { monaco };
