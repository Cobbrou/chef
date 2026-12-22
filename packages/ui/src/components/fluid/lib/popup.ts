import {
  createElement,
  useEffect,
  useLayoutEffect,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

export const popupMotionClass =
  "origin-top [--popup-enter-y:-4px] " +
  "data-[side=top]:origin-bottom data-[side=top]:[--popup-enter-y:4px] " +
  "[[data-side=top]_&]:origin-bottom [[data-side=top]_&]:[--popup-enter-y:4px] " +
  "data-[side=left]:origin-right data-[side=left]:[--popup-enter-y:0px] " +
  "[[data-side=left]_&]:origin-right [[data-side=left]_&]:[--popup-enter-y:0px] " +
  "data-[side=right]:origin-left data-[side=right]:[--popup-enter-y:0px] " +
  "[[data-side=right]_&]:origin-left [[data-side=right]_&]:[--popup-enter-y:0px]";

export const popupScrollAreaClass = "min-h-0 flex-1 [max-height:inherit]";
export const popupViewportClass =
  "!h-auto [max-height:inherit] [&>div[style]]:!block [&>div[style]]:!min-w-0 [--scroll-fade-size:32px]";

export const POPUP_NAV_KEYS = [
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Tab",
];

export function isDisabledRow(el: HTMLElement): boolean {
  return el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled");
}

function canScroll(overflow: string, delta: number, at: number, size: number, view: number) {
  if (!delta || (overflow !== "auto" && overflow !== "scroll")) return false;
  return delta < 0 ? at > 0 : Math.ceil(at + view) < size;
}

function scrollerFor(el: Element, dx: number, dy: number): Element | null {
  const root = document.scrollingElement;
  for (
    let node: Element | null = el;
    node && node !== root && node !== document.body;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    if (
      canScroll(style.overflowY, dy, node.scrollTop, node.scrollHeight, node.clientHeight) ||
      canScroll(style.overflowX, dx, node.scrollLeft, node.scrollWidth, node.clientWidth)
    )
      return node;
  }
  return null;
}

export function PopupShield({
  open,
  anchor,
}: {
  open: boolean;
  anchor?: RefObject<Element | null>;
}) {
  const [shield, setShield] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = anchor?.current;
    if (!shield || !el) return;
    const cut = () => {
      const r = el.getBoundingClientRect();
      shield.style.setProperty(
        "clip-path",
        "polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, " +
          `${r.left}px ${r.top}px, ${r.left}px ${r.bottom}px, ${r.right}px ${r.bottom}px, ` +
          `${r.right}px ${r.top}px, ${r.left}px ${r.top}px)`,
      );
    };
    cut();
    const observer = new ResizeObserver(cut);
    observer.observe(el);
    observer.observe(document.body);
    window.addEventListener("scroll", cut, true);
    window.addEventListener("resize", cut);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", cut, true);
      window.removeEventListener("resize", cut);
    };
  }, [shield, anchor]);

  useEffect(() => {
    if (!shield) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const under = document
        .elementsFromPoint(e.clientX, e.clientY)
        .find((el) => el.getAttribute("data-slot") !== "popup-shield");
      const scroller = under && scrollerFor(under, e.deltaX, e.deltaY);
      if (!scroller) return;
      e.preventDefault();
      const unit =
        e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? scroller.clientHeight
            : 1;
      scroller.scrollBy(e.deltaX * unit, e.deltaY * unit);
    };
    shield.addEventListener("wheel", onWheel, { passive: false });
    return () => shield.removeEventListener("wheel", onWheel);
  }, [shield]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    createElement("div", {
      ref: setShield,
      "aria-hidden": true,
      "data-slot": "popup-shield",
      className: "pointer-events-auto fixed inset-0 z-[calc(var(--z-popover,60)-1)]",
      onContextMenu: (e: MouseEvent) => e.preventDefault(),
    }),
    document.body,
  );
}
