import { useEffect, useRef, useState, type RefObject } from "react";

export function useWide<Element extends HTMLElement>(
  minimum: number,
): [RefObject<Element | null>, boolean] {
  const element = useRef<Element>(null);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWide(entry.contentRect.width >= minimum);
    });

    observer.observe(element.current);

    return () => observer.disconnect();
  }, [minimum]);

  return [element, wide];
}
