import { IconChevronRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronRight";
import { ToggleGroup, ToggleGroupItem } from "@chef/ui/components/toggle-group";
import { Elevated } from "@chef/ui/fluid/elevated";
import { useId, type ComponentProps, type ComponentType, type ReactNode } from "react";

export function SettingsPage({
  eyebrow,
  title,
  description,
  icon,
  actions,
  back,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      {back && <div className="px-4 pt-3">{back}</div>}
      <section className="mx-auto w-full max-w-3xl px-6 pt-10 pb-16 sm:pt-14">
        <header className="flex flex-wrap items-start gap-3">
          {icon}
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="mb-1 text-xs font-medium text-muted-foreground">{eyebrow}</p>}
            <h1 className="text-xl font-semibold tracking-tight break-words">{title}</h1>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
        <div className="mt-8 space-y-10">{children}</div>
      </section>
    </div>
  );
}

export function SettingsSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-sm font-medium">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SettingsCard({
  className = "",
  ...props
}: Omit<ComponentProps<typeof Elevated>, "offset" | "className"> & { className?: string }) {
  return (
    <Elevated
      offset={2}
      shadowLevel={2}
      className={`divide-y overflow-hidden rounded-lg ${className}`}
      {...props}
    />
  );
}

export function SettingsChoice<Value extends string>({
  label,
  value,
  options,
  onChoose,
}: {
  label: string;
  value: Value | undefined;
  options: ReadonlyArray<{
    value: Value;
    label: string;
    icon?: ComponentType<{ "aria-hidden"?: boolean | "true" }>;
  }>;
  onChoose(next: Value): void;
}) {
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      aria-label={label}
      className="shrink-0"
      value={value === undefined ? [] : [value]}
      onValueChange={([chosen]) => {
        const next = options.find((option) => option.value === chosen);

        if (next) onChoose(next.value);
      }}
    >
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <ToggleGroupItem key={option} value={option}>
          {Icon && <Icon aria-hidden="true" />}
          {text}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function SettingsRow({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 px-4 py-3">
      {icon && (
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-md border bg-muted/40 text-muted-foreground [&_svg]:size-4"
        >
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium break-words">{title}</div>
        {description && <div className="mt-0.5 text-xs text-muted-foreground">{description}</div>}
      </div>
      {children}
    </div>
  );
}

export const settingsLinkRow =
  "block transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

export function SettingsRowChevron() {
  return <IconChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
}
