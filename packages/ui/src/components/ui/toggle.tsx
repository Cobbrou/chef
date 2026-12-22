import { ToggleCore, toggleVariants, type ToggleCoreProps } from "./toggle-core"

function Toggle(props: Omit<ToggleCoreProps, "grouped">) {
  return <ToggleCore {...props} />
}

export { Toggle, toggleVariants }
