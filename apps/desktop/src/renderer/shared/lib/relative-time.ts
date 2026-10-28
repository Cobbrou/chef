import { useSyncExternalStore } from "react";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function formatCompactRelativeTime(timestamp: string, now: number): string {
  const parsed = Date.parse(timestamp);

  if (!Number.isFinite(parsed)) return "—";

  const elapsed = now - parsed;

  if (elapsed < minute) return "now";
  if (elapsed < hour) return `${Math.floor(elapsed / minute)}m`;
  if (elapsed < day) return `${Math.floor(elapsed / hour)}h`;

  const days = Math.floor(elapsed / day);

  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;

  return `${Math.floor(days / 365)}y`;
}

export function formatFullDate(timestamp: string): string {
  const ms = Date.parse(timestamp);

  if (!Number.isFinite(ms)) return "Unknown";

  return fullDate.format(ms);
}

let now = Date.now();
let timer: number | undefined;
const listeners = new Set<() => void>();

function tick() {
  now = Date.now();

  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  if (!timer) {
    now = Date.now();
    timer = window.setInterval(tick, minute);
  }

  return () => {
    listeners.delete(listener);

    if (listeners.size > 0) return;
    window.clearInterval(timer);
    timer = undefined;
  };
}

function getNow() {
  return now;
}

export function useMinuteClock(): number {
  return useSyncExternalStore(subscribe, getNow);
}
