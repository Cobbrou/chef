import type { InstalledSkill } from "@chef/domain";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Button } from "@chef/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@chef/ui/components/dialog";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@chef/ui/components/item";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { userMessage } from "../../../shared/api";
import { type PluginIdea, pluginIdeas } from "../config/plugin-ideas";
import { ready, useMarketplaceStore } from "../model/store";

const skillName = "build-plugin";

const skillCall = `/${skillName}`;

export function CreatePluginDialog({ onClose }: { onClose(): void }) {
  const navigate = useNavigate();
  const skills = ready(useMarketplaceStore((state) => state.skills))?.skills;
  const skill = skills?.find((item) => item.name === skillName && item.source.type === "chef");
  const blocked = skills !== undefined && !skill?.enabled;

  const start = ({ request }: PluginIdea) => {
    onClose();
    void navigate({
      to: "/",
      search: { projectId: null },
      state: {
        newMissionPrompt: `${skillCall} Build a Chef plug-in that ${request}`,
        newMissionMentions: [
          { start: 0, end: skillCall.length, target: { type: "skill", name: skillName } },
        ],
      },
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" className="max-h-full overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create a plug-in</DialogTitle>
          <DialogDescription>
            An agent builds it for you. Pick an idea to start from: you can change the request
            before you send it, and only you turn the plug-in on.
          </DialogDescription>
        </DialogHeader>
        {blocked && <SkillOff skill={skill} />}
        <ItemGroup aria-label="Ideas" className="grid grid-cols-1 sm:grid-cols-2">
          {pluginIdeas.map((idea) => (
            <div key={idea.title} role="listitem" className="flex">
              <Item
                size="sm"
                render={<button type="button" disabled={blocked} onClick={() => start(idea)} />}
              >
                <ItemMedia variant="icon">
                  <idea.icon aria-hidden="true" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{idea.title}</ItemTitle>
                  <ItemDescription>{idea.summary}</ItemDescription>
                </ItemContent>
              </Item>
            </div>
          ))}
        </ItemGroup>
      </DialogContent>
    </Dialog>
  );
}

function SkillOff({ skill }: { skill: InstalledSkill | undefined }) {
  if (!skill)
    return (
      <Alert role="status">
        <AlertTitle>This version of Chef can’t build plug-ins</AlertTitle>
        <AlertDescription>It came without the plug-in tools. Reinstall Chef.</AlertDescription>
      </Alert>
    );

  const turnOn = () =>
    useMarketplaceStore
      .getState()
      .changeSkills({ type: "set-skill-enabled", directory: skill.directory, enabled: true })
      .catch((cause: unknown) => toast.error(userMessage(cause)));

  return (
    <Alert role="status">
      <AlertTitle>The {skillName} skill is off</AlertTitle>
      <AlertDescription>Agents need it to build a plug-in.</AlertDescription>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" onClick={() => void turnOn()}>
          Turn on
        </Button>
      </AlertAction>
    </Alert>
  );
}
