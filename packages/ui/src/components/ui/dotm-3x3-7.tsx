import type { CSSProperties } from "react";

import { colWave3NormFromCol, createDotm3x3Component, wave3PathOpacityFromNorm } from "./dotmatrix-core";
import type { DotAnimationResolver, DotMatrixCommonProps } from "./dotmatrix-core";

export type Dotm3x3_7Props = DotMatrixCommonProps;

const animationResolver: DotAnimationResolver = ({ isActive, col, reducedMotion, phase }) => {
  if (!isActive) {
    return { className: "dmx-inactive" };
  }

  const path = colWave3NormFromCol(col);
  const style = { "--dmx-path": path } as CSSProperties;

  if (reducedMotion || phase === "idle") {
    return {
      style: {
        ...style,
        opacity: wave3PathOpacityFromNorm(path)
      }
    };
  }

  return { className: "dmx-path-3", style };
};

export const Dotm3x3_7 = createDotm3x3Component("Dotm3x3_7", animationResolver, 1.75);
