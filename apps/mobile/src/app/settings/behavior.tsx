import {
  type ApprovalMode,
  type GenerativeUiMode,
  threadApprovalMode,
  threadGenerativeUi,
  type ThreadSettings,
  threadSuggestPrompts,
  threadWatchPullRequests,
} from "@chef/domain";
import { useState } from "react";

import { SwitchRow, useSave } from "../../settings/parts";
import { type ServerPage, ServerPageScreen } from "../../settings/server-page";
import { Group, Row, SectionHeader } from "../../ui/list";
import { PickSheet, type PickOption } from "../../ui/pick-sheet";

const approvals: ReadonlyArray<PickOption<ApprovalMode>> = [
  {
    value: "ask",
    label: "Ask",
    detail: "Agents wait for you before running commands or editing files.",
  },
  {
    value: "auto",
    label: "Auto",
    detail: "Agents run commands and edit files, except for risky actions.",
  },
  {
    value: "yolo",
    label: "YOLO",
    detail: "Agents never ask, even for dangerous commands. Use with care.",
  },
];

const interfaces: ReadonlyArray<PickOption<GenerativeUiMode>> = [
  { value: "off", label: "Off", detail: "Agents reply in text only." },
  {
    value: "when-asked",
    label: "When asked",
    detail: "Agents show charts and forms only when you ask to see something.",
  },
  {
    value: "auto",
    label: "Auto",
    detail: "Agents also show an interface when it says more than text.",
  },
];

function Behavior({ environment, snapshot, editable }: ServerPage) {
  const [open, setOpen] = useState<"approvals" | "interfaces" | null>(null);
  const { save } = useSave(environment.key);
  const settings = snapshot.threadSettings;
  const approvalMode = threadApprovalMode(settings);
  const generativeUi = threadGenerativeUi(settings);
  const change = (patch: Partial<ThreadSettings>) =>
    save({ type: "set-thread-settings", settings: { ...settings, ...patch } });

  return (
    <>
      <SectionHeader title="Permissions" />
      <Group>
        <Row
          title="Approve agent actions"
          detail={approvals.find((entry) => entry.value === approvalMode)?.detail}
          value={approvals.find((entry) => entry.value === approvalMode)?.label}
          trail={editable ? "choose" : undefined}
          onPress={editable ? () => setOpen("approvals") : undefined}
        />
      </Group>
      <SectionHeader title="Interfaces" />
      <Group>
        <Row
          title="Show interfaces"
          detail={interfaces.find((entry) => entry.value === generativeUi)?.detail}
          value={interfaces.find((entry) => entry.value === generativeUi)?.label}
          trail={editable ? "choose" : undefined}
          onPress={editable ? () => setOpen("interfaces") : undefined}
        />
      </Group>
      <SectionHeader title="Help" />
      <Group>
        <SwitchRow
          title="Watch pull requests"
          detail="Wakes a mission’s agent when a check fails, a reviewer comments or the branch conflicts."
          value={threadWatchPullRequests(settings)}
          disabled={!editable}
          onChange={(watchPullRequests) => change({ watchPullRequests })}
        />
        <SwitchRow
          title="Suggest next prompts"
          detail="After a reply, suggests your next message. Each one is a short request to your title model."
          value={threadSuggestPrompts(settings)}
          disabled={!editable}
          onChange={(suggestPrompts) => change({ suggestPrompts })}
        />
      </Group>
      <PickSheet
        open={open === "approvals"}
        title="Approve agent actions"
        value={approvalMode}
        options={approvals}
        onClose={() => setOpen(null)}
        onPick={(next) => {
          setOpen(null);
          void change({ approvalMode: next });
        }}
      />
      <PickSheet
        open={open === "interfaces"}
        title="Show interfaces"
        value={generativeUi}
        options={interfaces}
        onClose={() => setOpen(null)}
        onPick={(next) => {
          setOpen(null);
          void change({ generativeUi: next });
        }}
      />
    </>
  );
}

export default function BehaviorScreen() {
  return <ServerPageScreen title="Behavior">{(page) => <Behavior {...page} />}</ServerPageScreen>;
}
