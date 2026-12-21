"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

import { IconProvider, type IconComponent, type IconName } from "./icon-context";
import { ShapeProvider, type ShapeVariant } from "./shape-context";
import { SizeProvider, type SizeVariant } from "./size-context";

export interface FluidProviderProps {
  children: ReactNode;
  shape?: ShapeVariant;
  size?: SizeVariant;
  icons?: Partial<Record<IconName, IconComponent>>;
}

export function FluidProvider({
  children,
  shape = "rounded",
  size = "default",
  icons,
}: FluidProviderProps) {
  return (
    <MotionConfig reducedMotion="user">
      <ShapeProvider defaultShape={shape}>
        <SizeProvider defaultSize={size}>
          <IconProvider icons={icons}>{children}</IconProvider>
        </SizeProvider>
      </ShapeProvider>
    </MotionConfig>
  );
}
