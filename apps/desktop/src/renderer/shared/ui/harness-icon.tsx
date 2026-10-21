import { IconClaudeai } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconClaudeai";
import { IconConsole } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconConsole";
import { IconOpenaiCodex } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconOpenaiCodex";
import type { AgentHarnessId } from "@chef/domain";
import type { SVGProps } from "react";

type IconProps = Pick<SVGProps<SVGSVGElement>, "className" | "aria-hidden">;

// SAFETY: brand mark, OpenCode's own from anomalyco/opencode packages/app/public/favicon-v3.svg (MIT), redrawn on a 24px grid.
function IconOpenCode(props: IconProps) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M20 22H4V2h16v20ZM16 6H8v12h8V6Z" />
      <path d="M16 10v8H8v-8h8Z" opacity={0.4} />
    </svg>
  );
}

// SAFETY: brand mark, Pi's own from pi.dev/favicon.svg, the pixel logo of earendil-works/pi-mono (MIT), scaled to a 24px grid.
function IconPi(props: IconProps) {
  return (
    <svg width="24" height="24" viewBox="-3 -3 30 30" fill="currentColor" {...props}>
      <path d="M18 12h-6V6H0V0h18v12Z" />
      <path d="M24 24h-6V12h6v12Z" />
      <path d="M6 24H0V6h6v6h6v6H6v6Z" />
    </svg>
  );
}

// SAFETY: brand mark, OMP's own from can1357/oh-my-pi assets/icon.svg (MIT): the pi symbol with its plugin connector, in one color.
function IconOmp(props: IconProps) {
  return (
    <svg width="24" height="24" viewBox="6 -9 108 108" fill="currentColor" {...props}>
      <rect x="10" y="8" width="100" height="12" rx="2" />
      <rect x="25" y="20" width="12" height="62" rx="2" />
      <rect x="75" y="20" width="12" height="35" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M74 55h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H74a3 3 0 0 1-3-3V58a3 3 0 0 1 3-3Zm2 4h3v8h-3v-8Zm6 0h3v8h-3v-8Z"
      />
    </svg>
  );
}

export function HarnessIcon({ harnessId, ...props }: IconProps & { harnessId: AgentHarnessId }) {
  switch (harnessId) {
    case "claude":
      return <IconClaudeai {...props} />;
    case "codex":
      return <IconOpenaiCodex {...props} />;
    case "opencode":
    case "opencode-acp":
      return <IconOpenCode {...props} />;
    case "pi":
      return <IconPi {...props} />;
    case "omp":
      return <IconOmp {...props} />;
    case "custom-acp":
      return <IconConsole {...props} />;
  }
}
