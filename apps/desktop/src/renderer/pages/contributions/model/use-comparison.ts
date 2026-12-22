import type { ForgeComparison, ForgeRepositoryTarget } from "@chef/domain";
import { useCallback, useEffect, useRef, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

export type ComparisonLoad =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; comparison: ForgeComparison }
  | { status: "error"; message: string };

const idle: ComparisonLoad = { status: "idle" };

export function useComparison(
  repository: ForgeRepositoryTarget | undefined,
  base: string | null,
  head: string | null,
) {
  const [load, setLoad] = useState<ComparisonLoad>(idle);
  const latest = useRef(0);
  const { provider, hostname, repository: path } = repository ?? {};

  const compare = useCallback(() => {
    const request = ++latest.current;

    if (!provider || !hostname || !path || !base || !head || base === head) return setLoad(idle);
    setLoad({ status: "loading" });
    desktop.compareForgeBranches({ provider, hostname, repository: path }, base, head).then(
      (comparison) => {
        if (request === latest.current) setLoad({ status: "ready", comparison });
      },
      (failure) => {
        if (request === latest.current) setLoad({ status: "error", message: userMessage(failure) });
      },
    );
  }, [provider, hostname, path, base, head]);

  useEffect(() => compare(), [compare]);

  return { load, compare };
}
