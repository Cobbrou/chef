import type { ComponentType } from "react"

import type { DotMatrixCommonProps } from "./dotmatrix-core"
import { Dotm3x3_1 } from "./dotm-3x3-1"
import { Dotm3x3_2 } from "./dotm-3x3-2"
import { Dotm3x3_3 } from "./dotm-3x3-3"
import { Dotm3x3_4 } from "./dotm-3x3-4"
import { Dotm3x3_5 } from "./dotm-3x3-5"
import { Dotm3x3_6 } from "./dotm-3x3-6"
import { Dotm3x3_7 } from "./dotm-3x3-7"
import { Dotm3x3_8 } from "./dotm-3x3-8"
import { Dotm3x3_9 } from "./dotm-3x3-9"
import { Dotm3x3_10 } from "./dotm-3x3-10"
import { Dotm3x3_11 } from "./dotm-3x3-11"
import { Dotm3x3_12 } from "./dotm-3x3-12"
import { Dotm3x3_13 } from "./dotm-3x3-13"
import { Dotm3x3_14 } from "./dotm-3x3-14"
import { Dotm3x3_15 } from "./dotm-3x3-15"
import { Dotm3x3_16 } from "./dotm-3x3-16"
import { Dotm3x3_18 } from "./dotm-3x3-18"
import { Dotm3x3_19 } from "./dotm-3x3-19"
import { Dotm3x3_20 } from "./dotm-3x3-20"
import { Dotm3x3_21 } from "./dotm-3x3-21"

export type { DotMatrixCommonProps, DotMatrixRootProps } from "./dotmatrix-core"
export {
  Dotm3x3_1,
  Dotm3x3_2,
  Dotm3x3_3,
  Dotm3x3_4,
  Dotm3x3_5,
  Dotm3x3_6,
  Dotm3x3_7,
  Dotm3x3_8,
  Dotm3x3_9,
  Dotm3x3_10,
  Dotm3x3_11,
  Dotm3x3_12,
  Dotm3x3_13,
  Dotm3x3_14,
  Dotm3x3_15,
  Dotm3x3_16,
  Dotm3x3_18,
  Dotm3x3_19,
  Dotm3x3_20,
  Dotm3x3_21,
}

interface DotMatrixLoader {
  /** Registry item name, e.g. `dotm-3x3-1`. */
  name: string
  title: string
  Component: ComponentType<DotMatrixCommonProps>
}

/** Every 3×3 Dot Matrix loader, in registry order. */
const loaders: readonly DotMatrixLoader[] = [
  { name: "dotm-3x3-1", title: "Square Spiral", Component: Dotm3x3_1 },
  { name: "dotm-3x3-2", title: "Drift TR", Component: Dotm3x3_2 },
  { name: "dotm-3x3-3", title: "Drift TL", Component: Dotm3x3_3 },
  { name: "dotm-3x3-4", title: "Drift BR", Component: Dotm3x3_4 },
  { name: "dotm-3x3-5", title: "Drift BL", Component: Dotm3x3_5 },
  { name: "dotm-3x3-6", title: "Core Echo", Component: Dotm3x3_6 },
  { name: "dotm-3x3-7", title: "Column Flux", Component: Dotm3x3_7 },
  { name: "dotm-3x3-8", title: "Row Sweep", Component: Dotm3x3_8 },
  { name: "dotm-3x3-9", title: "Serpent", Component: Dotm3x3_9 },
  { name: "dotm-3x3-10", title: "Frame Chase", Component: Dotm3x3_10 },
  { name: "dotm-3x3-11", title: "Glyph Pulse", Component: Dotm3x3_11 },
  { name: "dotm-3x3-12", title: "Drop Ripple", Component: Dotm3x3_12 },
  { name: "dotm-3x3-13", title: "Right Surge", Component: Dotm3x3_13 },
  { name: "dotm-3x3-14", title: "Comet Trail", Component: Dotm3x3_14 },
  { name: "dotm-3x3-15", title: "Echo Rings", Component: Dotm3x3_15 },
  { name: "dotm-3x3-16", title: "Smiley Spin", Component: Dotm3x3_16 },
  { name: "dotm-3x3-18", title: "Check Spin", Component: Dotm3x3_18 },
  { name: "dotm-3x3-19", title: "Arrow Spin", Component: Dotm3x3_19 },
  { name: "dotm-3x3-20", title: "Corner Spin", Component: Dotm3x3_20 },
  { name: "dotm-3x3-21", title: "Play Spin", Component: Dotm3x3_21 },
]

export { loaders, type DotMatrixLoader }
