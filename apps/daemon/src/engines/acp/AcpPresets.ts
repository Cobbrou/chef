import type { EngineKind } from "../Engine";

export type AcpPresetId = Extract<EngineKind, "omp" | "opencode-acp" | "custom-acp">;

export interface AcpPreset {
  readonly id: AcpPresetId;
  readonly displayName: string;
  readonly command: string;
  readonly args: readonly string[];
  // SAFETY: what the agent's ACP answer may depend on beyond its binary; only a digest of it keys the handshake cache.
  readonly env?: Readonly<Record<string, string>>;
  // SAFETY: a custom agent may not answer --version; its ACP handshake proves it instead.
  readonly versionProbe?: boolean;
}

type BuiltInPresetId = Exclude<AcpPresetId, "custom-acp">;

export const acpPresets: { readonly [Id in BuiltInPresetId]: AcpPreset & { readonly id: Id } } = {
  omp: { id: "omp", displayName: "OMP", command: "omp", args: ["acp"] },
  "opencode-acp": {
    id: "opencode-acp",
    displayName: "OpenCode (ACP fallback)",
    command: "opencode",
    args: ["acp"],
  },
};
