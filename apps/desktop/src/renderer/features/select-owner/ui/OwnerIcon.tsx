import { botAvatar, type Bot } from "@chef/domain";

import { AgentAvatarBadge } from "../../../shared/ui/agent-avatar";

export function OwnerIcon({
  owner,
  className,
}: {
  owner: Pick<Bot, "id" | "avatar">;
  className: string;
}) {
  return <AgentAvatarBadge avatar={botAvatar(owner)} className={className} />;
}
