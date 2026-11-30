import { useNavigate } from "@tanstack/react-router";

import { useInstanceStore, type InstanceAccount } from "../../../entities/instance";

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+$/.test(value);

export const minimumPasswordLength = 8;

export function useEnterInstance(instanceId: string) {
  const signIn = useInstanceStore((state) => state.signIn);
  const switchTo = useInstanceStore((state) => state.switchTo);
  const navigate = useNavigate();

  return (account: InstanceAccount) => {
    signIn(instanceId, account);
    switchTo(instanceId);
    void navigate({ to: "/", replace: true });
  };
}
