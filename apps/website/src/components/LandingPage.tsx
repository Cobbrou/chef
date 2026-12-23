import { Facts } from "./Facts";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { Roles } from "./Roles";

const fromIdeaToPullRequest = [
  {
    name: "Start a mission",
    detail:
      "Describe a feature. Each mission gets its own copy of your code, so several can cook at once.",
  },
  {
    name: "Follow the work",
    detail: "See what the agent reads, runs and changes. Send a message to steer it.",
  },
  {
    name: "Taste it first",
    detail:
      "Terminals and diffs sit next to the conversation, so you can check before anything ships.",
  },
  {
    name: "Serve it",
    detail: "Commit, push and open the pull request without leaving Chef.",
  },
];

const onYourMachine = [
  {
    name: "Your data stays put",
    detail: "Projects, missions and credentials are stored on your computer, in a local database.",
  },
  {
    name: "Close the window",
    detail: "Agents and terminals keep running in the background.",
  },
  {
    name: "Bring your tools",
    detail: "Connect Linear, Notion, Figma, Sentry and others from the Marketplace.",
  },
];

export function LandingPage() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Facts title="From idea to pull request" facts={fromIdeaToPullRequest} />
        <Roles />
        <Facts title="It runs on your machine" facts={onYourMachine} />
      </main>
      <Footer />
    </>
  );
}
