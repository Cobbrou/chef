import { Option, Schema } from "effect";
import { useState } from "react";

const ViewedFiles = Schema.fromJsonString(
  Schema.Struct({ headCommit: Schema.String, paths: Schema.Array(Schema.String) }),
);

const storageKey = (itemId: string) => `chef.viewed-files:${itemId}`;

function readViewed(itemId: string, headCommit: string): ReadonlySet<string> {
  return Schema.decodeUnknownOption(ViewedFiles)(localStorage.getItem(storageKey(itemId))).pipe(
    Option.filter((viewed) => viewed.headCommit === headCommit),
    Option.match({
      onNone: () => new Set<string>(),
      onSome: (viewed) => new Set(viewed.paths),
    }),
  );
}

export function useViewedFiles(itemId: string, headCommit: string) {
  const [viewed, setViewed] = useState(() => ({
    headCommit,
    paths: readViewed(itemId, headCommit),
  }));

  if (viewed.headCommit !== headCommit)
    setViewed({ headCommit, paths: readViewed(itemId, headCommit) });

  function setFileViewed(path: string, seen: boolean) {
    const paths = new Set(viewed.paths);

    if (seen) paths.add(path);
    else paths.delete(path);

    localStorage.setItem(storageKey(itemId), JSON.stringify({ headCommit, paths: [...paths] }));
    setViewed({ headCommit, paths });
  }

  return { viewed: viewed.paths, setFileViewed };
}
