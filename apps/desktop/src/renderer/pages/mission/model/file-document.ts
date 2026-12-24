import { desktop, userMessage } from "../../../shared/api";
import { monaco } from "../lib/monaco";
import { fileKey, useFileEdits, type FileEdit, type FileTarget } from "./file-edits";

export type DiskText = { text: string; version: string };

const documents = new Map<string, FileDocument>();

export function openDocument(target: FileTarget, disk: DiskText): FileDocument {
  const key = fileKey(target);
  const file = documents.get(key) ?? new FileDocument(target, disk);

  documents.set(key, file);
  file.attached = true;

  return file;
}

export class FileDocument {
  readonly model;
  attached = false;
  private version: string;
  private savedState: number;
  private saving = false;
  private conflict: FileEdit["conflict"] = null;
  private error: string | undefined;

  constructor(
    private readonly target: FileTarget,
    disk: DiskText,
  ) {
    this.version = disk.version;
    this.model = monaco.editor.createModel(
      disk.text,
      undefined,
      monaco.Uri.from({ scheme: "workspace", path: `/${crypto.randomUUID()}/${target.path}` }),
    );

    this.savedState = this.model.getAlternativeVersionId();
    this.model.onDidChangeContent(() => this.publish());
  }

  private get dirty(): boolean {
    return this.model.getAlternativeVersionId() !== this.savedState;
  }

  private publish() {
    const { editing, settled } = useFileEdits.getState();
    const key = fileKey(this.target);

    if (this.dirty)
      editing(key, { saving: this.saving, conflict: this.conflict, error: this.error });
    else settled(key);
  }

  receive({ text, version }: DiskText): boolean {
    if (this.saving) return false;

    if (version === this.version) {
      if (this.conflict !== null) {
        this.conflict = null;
        this.publish();
      }

      return false;
    }

    const same = this.model.getValue() === text;

    if (this.dirty && !same) {
      this.conflict = "changed";
      this.publish();

      return false;
    }

    if (!same) this.model.setValue(text);
    this.settle(version, this.model.getAlternativeVersionId());

    return !same;
  }

  private settle(version: string, savedState: number) {
    this.version = version;
    this.savedState = savedState;
    this.conflict = null;
    this.error = undefined;
    this.publish();
  }

  async save(overwrite: boolean): Promise<boolean> {
    if (this.saving || !this.dirty) return false;
    const text = this.model.getValue();
    const state = this.model.getAlternativeVersionId();

    this.saving = true;
    this.error = undefined;
    this.publish();

    try {
      const result = await desktop.saveWorkspaceFile({
        ...this.target,
        text,
        version: overwrite ? null : this.version,
      });

      if (result.kind === "saved") this.settle(result.version, state);
      else this.conflict = result.reason;

      return result.kind === "saved";
    } catch (cause) {
      this.error = userMessage(cause);

      return false;
    } finally {
      this.saving = false;
      this.publish();
      this.release();
    }
  }

  discard() {
    this.settle("discarded", this.model.getAlternativeVersionId());
  }

  detach() {
    this.attached = false;
    this.release();
  }

  private release() {
    if (this.attached || this.dirty || this.saving) return;
    documents.delete(fileKey(this.target));
    this.model.dispose();
  }
}
