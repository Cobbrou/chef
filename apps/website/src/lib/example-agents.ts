import bugFixerSmall from "../assets/agents/bug-fixer-small.webp";
import bugFixer from "../assets/agents/bug-fixer.webp";
import ceoSmall from "../assets/agents/ceo-small.webp";
import ceo from "../assets/agents/ceo.webp";
import interfaceCriticSmall from "../assets/agents/interface-critic-small.webp";
import interfaceCritic from "../assets/agents/interface-critic.webp";
import productManagerSmall from "../assets/agents/product-manager-small.webp";
import productManager from "../assets/agents/product-manager.webp";
import releaseNotesSmall from "../assets/agents/release-notes-small.webp";
import releaseNotes from "../assets/agents/release-notes.webp";

export interface ExampleAgent {
  name: string;
  request: string;
  color: "violet" | "yellow" | "pink" | "green" | "orange";
  picture: string;
  thumbnail: string;
}

export const exampleAgents: readonly [ExampleAgent, ...ExampleAgent[]] = [
  {
    name: "Product Manager",
    request: "Turn my ideas into small missions, and say no to the rest.",
    color: "violet",
    picture: productManager,
    thumbnail: productManagerSmall,
  },
  {
    name: "CEO",
    request: "Ask me why we’re building this before anyone starts.",
    color: "yellow",
    picture: ceo,
    thumbnail: ceoSmall,
  },
  {
    name: "Interface Critic",
    request: "Open every screen and tell me what feels off.",
    color: "pink",
    picture: interfaceCritic,
    thumbnail: interfaceCriticSmall,
  },
  {
    name: "Release Notes",
    request: "Read what we merged and explain it to people.",
    color: "green",
    picture: releaseNotes,
    thumbnail: releaseNotesSmall,
  },
  {
    name: "Bug Fixer",
    request: "Find out why it breaks, fix it, then prove it.",
    color: "orange",
    picture: bugFixer,
    thumbnail: bugFixerSmall,
  },
];
