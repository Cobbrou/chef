import { IconBubbleQuestion } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconBubbleQuestion";
import { IconChart3 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChart3";
import { IconCircleBanSign } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleBanSign";
import { IconEyeSparkle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconEyeSparkle";
import { IconHand5Finger } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconHand5Finger";
import { IconPullRequest } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequest";
import { IconShield } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconShield";
import { IconShieldCheck } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconShieldCheck";
import { IconZap } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconZap";
import {
  threadApprovalMode,
  threadGenerativeUi,
  threadWatchPullRequests,
  type ApprovalMode,
  type GenerativeUiMode,
  type ThreadSettings as Settings,
} from "@chef/domain";
import { Switch } from "@chef/ui/components/switch";
import { Toggle } from "@chef/ui/components/toggle";
import { type ComponentType, useRef, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";
import { SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

const approvals = [
  {
    value: "ask",
    label: "Ask",
    icon: IconHand5Finger,
    description: "Agents wait for your approval before running commands or editing files.",
    announcement: "Agents now ask before acting.",
  },
  {
    value: "auto",
    label: "Auto",
    icon: IconShieldCheck,
    description: "Agents run commands and edit files without asking, except for risky actions.",
    announcement: "Agents now act without asking for approval.",
  },
  {
    value: "yolo",
    label: "YOLO",
    icon: IconZap,
    description: "Agents never ask for permission, even for dangerous commands. Use with care.",
    announcement: "Agents now act without ever asking for permission.",
  },
] as const;

const interfaces = [
  {
    value: "off",
    label: "Off",
    icon: IconCircleBanSign,
    description: "Agents reply in text only and can't show interfaces.",
    announcement: "Agents no longer show interfaces.",
  },
  {
    value: "when-asked",
    label: "When asked",
    icon: IconBubbleQuestion,
    description:
      "Agents show charts, forms and other interfaces only when you ask to see something.",
    announcement: "Agents now show interfaces only when you ask.",
  },
  {
    value: "auto",
    label: "Auto",
    icon: IconEyeSparkle,
    description:
      "Agents also show an interface on their own when it says more than text, such as a trend in data or a choice to make.",
    announcement: "Agents now show interfaces when they help.",
  },
] as const;

function ToggleGroup<Value extends string>({
  label,
  value,
  options,
  onChoose,
}: {
  label: string;
  value: Value;
  options: ReadonlyArray<{
    value: Value;
    label: string;
    icon: ComponentType<{ "aria-hidden"?: boolean | "true" }>;
  }>;
  onChoose(next: Value): void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex shrink-0 gap-0.5 rounded-lg border bg-background p-0.5"
    >
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <Toggle
          key={option}
          size="sm"
          pressed={value === option}
          onPressedChange={() => onChoose(option)}
        >
          <Icon aria-hidden="true" />
          {text}
        </Toggle>
      ))}
    </div>
  );
}

export function ThreadSettings({ settings }: { settings: Settings }) {
  const [error, setError] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const saving = useRef(false);
  const approvalMode = threadApprovalMode(settings);
  const approval = approvals.find((item) => item.value === approvalMode)!;
  const interfaceMode = threadGenerativeUi(settings);
  const generativeUi = interfaces.find((item) => item.value === interfaceMode)!;
  const watchPullRequests = threadWatchPullRequests(settings);

  async function save(next: Settings, message: string) {
    if (saving.current) return;
    saving.current = true;
    setError(undefined);

    try {
      await desktop.request({ type: "set-thread-settings", settings: next });
      setAnnouncement(message);
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      saving.current = false;
    }
  }

  function chooseApproval(next: ApprovalMode) {
    if (next === approvalMode) return;

    void save(
      { ...settings, approvalMode: next },
      approvals.find((item) => item.value === next)!.announcement,
    );
  }

  function chooseInterfaces(next: GenerativeUiMode) {
    if (next === interfaceMode) return;

    void save(
      { ...settings, generativeUi: next },
      interfaces.find((item) => item.value === next)!.announcement,
    );
  }

  return (
    <>
      <SettingsSection
        title="Permissions"
        description="How much agents can do without asking you first."
      >
        <div className={settingsCard}>
          <SettingsRow
            icon={<IconShield />}
            title="Approve agent actions"
            description={approval.description}
          >
            <ToggleGroup
              label="Approve agent actions"
              value={approvalMode}
              options={approvals}
              onChoose={chooseApproval}
            />
          </SettingsRow>
        </div>
      </SettingsSection>
      <SettingsSection
        title="Interfaces"
        description="Whether agents can answer with charts, tables, forms and other interactive interfaces."
      >
        <div className={settingsCard}>
          <SettingsRow
            icon={<IconChart3 />}
            title="Show interfaces"
            description={generativeUi.description}
          >
            <ToggleGroup
              label="Show interfaces"
              value={interfaceMode}
              options={interfaces}
              onChoose={chooseInterfaces}
            />
          </SettingsRow>
        </div>
      </SettingsSection>
      <SettingsSection
        title="Pull requests"
        description="Whether Chef keeps an eye on the GitHub pull requests of your missions."
      >
        <div className={settingsCard}>
          <SettingsRow
            icon={<IconPullRequest />}
            title="Watch pull requests"
            description="Every 2 minutes, Chef checks each mission's open pull request and wakes its agent when a check fails, a reviewer leaves comments or the branch conflicts. Each mission can override this."
          >
            <Switch
              aria-label="Watch pull requests"
              checked={watchPullRequests}
              onCheckedChange={(watch) =>
                void save(
                  { ...settings, watchPullRequests: watch },
                  watch
                    ? "Chef now watches the pull requests of your missions."
                    : "Chef no longer watches pull requests, except in missions that override it.",
                )
              }
            />
          </SettingsRow>
        </div>
      </SettingsSection>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
