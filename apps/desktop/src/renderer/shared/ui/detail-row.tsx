import type { ComponentType, ReactNode } from "react";

export function DetailRow({
  Icon,
  label,
  children,
}: {
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-8 min-w-0 items-center justify-between gap-4">
      <dt className="flex shrink-0 items-center gap-2 text-muted-foreground">
        <Icon aria-hidden className="size-4 shrink-0" />
        {label}
      </dt>
      <dd className="flex min-w-0 items-center justify-end gap-1.5 text-right tabular-nums">
        {children}
      </dd>
    </div>
  );
}
