import { IconImac } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconImac";
import { IconServer1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconServer1";

export function InstanceMark({ remote }: { remote: boolean }) {
  const Icon = remote ? IconServer1 : IconImac;

  return <Icon aria-hidden="true" />;
}
