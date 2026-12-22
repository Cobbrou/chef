"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { surfaceClasses } from "./surface-classes";
import { useSurface, SurfaceProvider } from "./surface-context";
import { cn } from "./utils";

type ElevatedProps = useRender.ComponentProps<"div"> & {
  offset: number;
  shadowLevel?: number;
};

function Elevated({ offset, shadowLevel, className, render, ...props }: ElevatedProps) {
  const level = Math.min(useSurface() + offset, 8);
  const element = useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      { className: cn(surfaceClasses(level, shadowLevel ?? level), className) },
      props,
    ),
  });

  return <SurfaceProvider value={level}>{element}</SurfaceProvider>;
}

export { Elevated };
export type { ElevatedProps };
