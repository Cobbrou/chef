import { AgentTraceTyping } from "@chef/ui/components/agent-trace";
import { expect, test } from "vitest";

import { render } from "./render";

function dotsAt(canvasElement: HTMLElement, time: number) {
  const dots = [...canvasElement.querySelectorAll<HTMLElement>("[data-dot]")];

  for (const animation of dots.flatMap((dot) => dot.getAnimations())) {
    animation.pause();
    animation.currentTime = time;
  }

  return dots.map((dot) => Number(getComputedStyle(dot).opacity));
}

test("the typing dots hop one after another, 150 ms apart", () => {
  const { canvasElement } = render(<AgentTraceTyping>Lead is working</AgentTraceTyping>);

  for (const [turn, time] of [360, 510, 660].entries()) {
    const heights = dotsAt(canvasElement, 1200 + time);

    expect(heights.indexOf(Math.max(...heights))).toBe(turn);
    expect(heights[turn]).toBeCloseTo(1);
    expect(new Set(heights).size).toBeGreaterThan(1);
  }
});

test("the dots stay still while the agent waits", () => {
  const { canvasElement } = render(<AgentTraceTyping still>Lead is waiting</AgentTraceTyping>);

  expect(canvasElement.querySelectorAll("[data-dot]")).toHaveLength(3);
  expect(canvasElement.getAnimations({ subtree: true })).toEqual([]);
});
