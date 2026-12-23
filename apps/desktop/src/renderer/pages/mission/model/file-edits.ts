import { create } from "zustand";

export type FileTarget = { missionId: string; repositoryId: string; path: string };

export type FileEdit = {
  saving: boolean;
  conflict: "changed" | "deleted" | null;
  error: string | undefined;
};

export const fileKey = ({ missionId, repositoryId, path }: FileTarget): string =>
  `${missionId}:${repositoryId}:${path}`;

type FileEditsState = {
  edits: Readonly<Partial<Record<string, FileEdit>>>;
  editing(key: string, edit: FileEdit): void;
  settled(key: string): void;
};

export const useFileEdits = create<FileEditsState>()((set) => ({
  edits: {},
  editing: (key, edit) => set((state) => ({ edits: { ...state.edits, [key]: edit } })),
  settled: (key) =>
    set((state) => {
      if (!state.edits[key]) return state;
      const { [key]: _settled, ...edits } = state.edits;

      return { edits };
    }),
}));

window.addEventListener("beforeunload", (event) => {
  if (Object.keys(useFileEdits.getState().edits).length > 0) event.preventDefault();
});
