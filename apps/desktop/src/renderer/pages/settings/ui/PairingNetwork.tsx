import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chef/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@chef/ui/components/radio-group";
import { Spinner } from "@chef/ui/components/spinner";
import { useId, useState } from "react";

import { CommandError } from "../../../shared/ui/command-error";
import type { RemoteAccessAdapter } from "../api/remote-access";
import { networkOptions, type RemoteListener } from "../model/devices";
import { useListener } from "../model/use-listener";

export function PairingNetwork({
  title,
  listener,
  here,
  adapter,
  applyListener,
  onReady,
}: {
  title: string;
  listener: RemoteListener;
  here: string;
  adapter: RemoteAccessAdapter;
  applyListener(listener: RemoteListener): void;
  onReady(listener: RemoteListener): void;
}) {
  const id = useId();
  const [portShown, setPortShown] = useState(false);
  const controls = useListener({
    listener,
    here,
    adapter,
    applyListener: (next) => {
      applyListener(next);

      if (next.state === "listening") onReady(next);
    },
  });

  const { choice, problem, pending } = controls;
  const portVisible = portShown || problem?.field === "port";

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();

        if (choice.option === "loopback" && controls.publicUrl.trim() === "") {
          controls.requirePublicUrl();

          return;
        }

        if (problem?.field === "port") setPortShown(true);
        void controls.enable();
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          First, choose how devices reach {here}. You only do this once.
        </DialogDescription>
      </DialogHeader>
      <RadioGroup
        aria-label={`How devices reach ${here}`}
        value={choice.option}
        disabled={pending}
        onValueChange={(value) => {
          const option = networkOptions(listener, here).find((entry) => entry.key === value);

          if (option?.selectable) controls.choose(option.key);
        }}
      >
        {networkOptions(listener, here).map((option) => (
          <label
            key={option.key}
            htmlFor={`${id}-${option.key}`}
            className={`flex items-start gap-3 rounded-lg border px-3 py-3 ${
              option.selectable ? "cursor-pointer" : "text-muted-foreground"
            } ${choice.option === option.key ? "border-foreground/40 bg-muted/40" : ""}`}
          >
            <RadioGroupItem
              id={`${id}-${option.key}`}
              value={option.key}
              className="mt-0.5"
              disabled={!option.selectable}
              aria-describedby={`${id}-${option.key}-help`}
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {option.label}
                {option.badge && (
                  <Badge variant={option.badge === "Detected" ? "secondary" : "outline"} size="sm">
                    {option.badge}
                  </Badge>
                )}
              </span>
              <span
                id={`${id}-${option.key}-help`}
                className="mt-0.5 block text-sm text-muted-foreground"
              >
                {option.description}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {choice.option === "loopback" && (
        <Field data-invalid={problem?.field === "publicUrl" ? true : undefined}>
          <FieldLabel htmlFor={`${id}-url`}>Https address</FieldLabel>
          <Input
            id={`${id}-url`}
            autoComplete="off"
            spellCheck={false}
            placeholder="https://studio.tail1234.ts.net"
            aria-invalid={problem?.field === "publicUrl"}
            value={controls.publicUrl}
            disabled={pending}
            onChange={(event) => controls.setPublicUrl(event.target.value)}
          />
          {problem?.field === "publicUrl" ? (
            <FieldError>{problem.message}</FieldError>
          ) : (
            <FieldDescription>
              The address other devices open. It must forward to 127.0.0.1:{controls.portText}.
            </FieldDescription>
          )}
        </Field>
      )}
      {portVisible && (
        <Field data-invalid={problem?.field === "port" ? true : undefined}>
          <FieldLabel htmlFor={`${id}-port`}>Port</FieldLabel>
          <Input
            id={`${id}-port`}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={problem?.field === "port"}
            value={controls.portText}
            disabled={pending}
            onChange={(event) => controls.setPortText(event.target.value)}
          />
          {problem?.field === "port" && <FieldError>{problem.message}</FieldError>}
        </Field>
      )}
      {problem?.field === "listener" && <CommandError message={problem.message} />}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" aria-hidden />}
          Turn on and continue
        </Button>
      </DialogFooter>
    </form>
  );
}
