import { IconBranch } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconBranch";
import { IconConsole } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconConsole";
import { IconImac } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconImac";
import { IconPhone } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPhone";
import { IconPhoneDynamicIsland } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPhoneDynamicIsland";
import { IconShield } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconShield";
import { IconTablet } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTablet";
import type { CommandScope } from "@chef/protocol";
import type { ReactNode } from "react";

import { type Device, deviceKind, isSensitive } from "../model/devices";

const sensitiveIcons: Partial<Record<CommandScope, typeof IconConsole>> = {
  git: IconBranch,
  terminal: IconConsole,
  admin: IconShield,
};

export function ScopeChips({ scopes }: { scopes: ReadonlyArray<CommandScope> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {scopes.map((scope) => {
        const Icon = sensitiveIcons[scope];

        return (
          <span
            key={scope}
            className={`inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-xs font-medium ${
              isSensitive(scope)
                ? "bg-diff-modified-foreground/10 text-diff-modified-foreground"
                : "bg-muted text-foreground"
            }`}
          >
            {Icon && <Icon aria-hidden="true" className="size-3" />}
            {scope}
          </span>
        );
      })}
    </span>
  );
}

export function StatusDot({ tone }: { tone: "online" | "offline" | "warning" }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-1.5 shrink-0 rounded-full ${
        tone === "online"
          ? "bg-diff-added-foreground"
          : tone === "warning"
            ? "bg-diff-modified-foreground"
            : "bg-muted-foreground/60"
      }`}
    />
  );
}

export function Tag({
  tone,
  icon,
  children,
}: {
  tone: "success" | "warning" | "muted";
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium [&_svg]:size-3 ${
        tone === "success"
          ? "bg-diff-added-foreground/10 text-diff-added-foreground"
          : tone === "warning"
            ? "bg-diff-modified-foreground/10 text-diff-modified-foreground"
            : "border text-muted-foreground"
      }`}
    >
      {icon}
      {children}
    </span>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-xs text-foreground">{children}</span>;
}

export function DeviceIcon({ device }: { device: Device }) {
  const kind = deviceKind(device);
  const Icon =
    kind === "tablet"
      ? IconTablet
      : kind === "phone-island"
        ? IconPhoneDynamicIsland
        : kind === "phone"
          ? IconPhone
          : IconImac;

  return <Icon />;
}
