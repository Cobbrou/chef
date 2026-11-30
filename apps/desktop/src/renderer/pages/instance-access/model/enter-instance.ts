import { useNavigate } from "@tanstack/react-router";

import { useInstanceStore } from "../../../entities/instance";

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+$/.test(value);

export const minimumPasswordLength = 8;

export function useEnterInstance(instanceId: string) {
  const switchTo = useInstanceStore((state) => state.switchTo);
  const navigate = useNavigate();

  return () => {
    switchTo(instanceId);
    void navigate({ to: "/", replace: true });
  };
}
