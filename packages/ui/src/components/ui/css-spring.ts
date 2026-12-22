import type { CSSProperties } from "react"
import { spring as springGenerator } from "motion/react"

import { spring } from "../fluid/lib/springs"

type SpringTier = (typeof spring)[keyof typeof spring]

function cssSpring(tier: SpringTier) {
  const generator = springGenerator({
    keyframes: [0, 1],
    duration: tier.duration * 1000,
    bounce: tier.bounce,
  })
  const [duration = `${tier.duration * 1000}ms`, ...easing] = String(generator).split(" ")
  return { duration, easing: easing.join(" ") || "ease-out" }
}

function springTimingVars(tier: SpringTier): CSSProperties & Record<`--${string}`, string> {
  const enter = cssSpring(tier)
  return {
    "--fluid-enter-duration": enter.duration,
    "--fluid-enter-ease": enter.easing,
    "--fluid-exit-duration": `${tier.exit.duration * 1000}ms`,
  }
}

export { cssSpring, springTimingVars }
