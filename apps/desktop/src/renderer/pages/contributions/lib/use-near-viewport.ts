import { useEffect, useRef, useState, type RefObject } from "react";

const margin = "800px 0px";

export function useNearViewport<Element extends HTMLElement>(): [
  RefObject<Element | null>,
  boolean,
] {
  const element = useRef<Element>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (near || !element.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      {
        root: element.current.closest("[data-slot=scroll-area-viewport]"),
        rootMargin: margin,
      },
    );

    observer.observe(element.current);

    return () => observer.disconnect();
  }, [near]);

  return [element, near];
}
