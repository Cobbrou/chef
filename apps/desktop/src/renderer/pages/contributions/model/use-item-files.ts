import type { ForgeItemFile, ForgeItemTarget } from "@chef/domain";
import { useEffect, useRef, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

export type ItemFilesLoad = {
  loading: boolean;
  files?: ReadonlyArray<ForgeItemFile>;
  truncated: boolean;
  error?: string;
};

export function useItemFiles(target: ForgeItemTarget, headCommit: string) {
  const [load, setLoad] = useState<ItemFilesLoad>({ loading: true, truncated: false });
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef<string>(undefined);
  const latest = useRef(0);

  useEffect(() => {
    if (loaded.current === headCommit) return;
    const request = ++latest.current;

    setLoad((current) => ({ ...current, loading: true, error: undefined }));
    desktop.forgeItemFiles(target).then(
      ({ files, truncated }) => {
        if (request !== latest.current) return;
        loaded.current = headCommit;
        setLoad({ loading: false, files, truncated });
      },
      (failure) => {
        if (request === latest.current)
          setLoad((current) => ({ ...current, loading: false, error: userMessage(failure) }));
      },
    );
  }, [target, headCommit, attempt]);

  return { load, retry: () => setAttempt((value) => value + 1) };
}
