import type { ApprovalMode, EffortLevel } from "@chef/domain";
import { Data } from "effect";

import type { EngineDriver } from "./Engine";

export type EngineOption =
  | "effort"
  | "fastMode"
  | "planMode"
  | "approvalMode"
  | "model"
  | "structuredOutput";

export class EngineOptionUnsupported extends Data.TaggedError("EngineOptionUnsupported")<{
  readonly option: EngineOption;
  readonly message: string;
}> {}

export interface RequestedEngineOptions {
  readonly effort: EffortLevel | null;
  readonly fastMode: boolean;
  readonly planMode: boolean;
  readonly approvalMode: ApprovalMode;
}

export function effectiveApprovalMode(
  driver: Pick<EngineDriver, "capabilities">,
  requested: ApprovalMode | undefined,
): ApprovalMode {
  return requested ?? (driver.capabilities.approvals.enforcement === "none" ? "auto" : "ask");
}

export function unsupportedEngineOption(
  driver: Pick<EngineDriver, "displayName" | "capabilities">,
  options: RequestedEngineOptions,
): EngineOptionUnsupported | null {
  const { approvals, options: supported } = driver.capabilities;
  const unsupported = (option: EngineOption, message: string) =>
    new EngineOptionUnsupported({ option, message: `${driver.displayName} ${message}` });

  if (options.effort !== null && !supported.effort)
    return unsupported("effort", "doesn't support effort levels. Use the default effort.");

  if (options.fastMode && !supported.fastMode)
    return unsupported("fastMode", "doesn't support fast mode. Turn it off and try again.");

  if (options.planMode && !approvals.planMode)
    return unsupported("planMode", "doesn't support plan mode. Turn it off and try again.");

  if (options.approvalMode === "ask" && approvals.enforcement === "none")
    return unsupported(
      "approvalMode",
      "can't ask before running tools. Switch approvals to auto and try again.",
    );

  return null;
}
