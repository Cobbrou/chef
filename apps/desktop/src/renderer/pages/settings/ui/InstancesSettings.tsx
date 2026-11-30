import { IconPlusMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusMedium";
import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import { Link, useNavigate } from "@tanstack/react-router";

import { InstanceMark, localInstanceId, useInstanceStore } from "../../../entities/instance";
import { useDesktopState } from "../../../shared/api";
import { SettingsPage, SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

export function InstancesSettings() {
  const { view } = useDesktopState();
  const remotes = useInstanceStore((state) => state.remotes);
  const activeId = useInstanceStore((state) => state.activeId);
  const switchTo = useInstanceStore((state) => state.switchTo);
  const leave = useInstanceStore((state) => state.leave);
  const navigate = useNavigate();

  if (view.status !== "ready") return null;

  const current = <Badge variant="secondary">Current</Badge>;

  return (
    <SettingsPage
      eyebrow="Account"
      title="Instances"
      description="The Chef daemons you use from this computer."
    >
      <SettingsSection
        title="Your instances"
        description="Switch between them from the menu at the top of the sidebar."
        action={
          <Button render={<Link to="/instances/connect" />}>
            <IconPlusMedium data-icon="inline-start" aria-hidden="true" />
            Connect to an instance
          </Button>
        }
      >
        <ul aria-label="Instances" className={settingsCard}>
          <li>
            <SettingsRow
              icon={<InstanceMark remote={false} />}
              title={view.snapshot.machine.name}
              description="This computer"
            >
              {activeId === localInstanceId ? (
                current
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => switchTo(localInstanceId)}
                >
                  Switch
                </Button>
              )}
            </SettingsRow>
          </li>
          {remotes.map((instance) => (
            <li key={instance.id}>
              <SettingsRow
                icon={<InstanceMark remote />}
                title={instance.name}
                description={
                  instance.account
                    ? `${instance.address} · Signed in as ${instance.account.email}`
                    : `${instance.address} · Signed out`
                }
              >
                <div className="flex items-center gap-2">
                  {activeId === instance.id ? (
                    current
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        switchTo(instance.id);

                        if (!instance.account)
                          void navigate({
                            to: "/instances/$instanceId/sign-in",
                            params: { instanceId: instance.id },
                          });
                      }}
                    >
                      {instance.account ? "Switch" : "Sign in"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${instance.name}`}
                    onClick={() => leave(instance.id)}
                  >
                    Remove
                  </Button>
                </div>
              </SettingsRow>
            </li>
          ))}
        </ul>
      </SettingsSection>
    </SettingsPage>
  );
}
