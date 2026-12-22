const easeOut = "cubic-bezier(0.23, 1, 0.32, 1)";

export function enter(element: HTMLElement, delay: number) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  element.animate(
    reduced
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: "translateY(4px)" },
          { opacity: 1, transform: "none" },
        ],
    {
      duration: reduced ? 150 : 280,
      delay: reduced ? 0 : delay,
      easing: easeOut,
      fill: "backwards",
    },
  );
}
