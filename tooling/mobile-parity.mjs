import { execFileSync } from "node:child_process";

const isFeature = (title) => /^feat(?:\([^)]*\))?!?:/i.test(title);

const touches = (files, folder) => files.some((file) => file.startsWith(folder));

const isPlaceholder = (reason) => /^<.*>$/.test(reason);

export function desktopOnlyReason(body) {
  const written = body
    .replaceAll(/<!--[\s\S]*?-->/g, "")
    .replaceAll(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "");

  const reason = /^[ \t]*(?:[-*+][ \t]+)?\**Desktop only:\**[ \t]*(.*)$/im.exec(written)?.[1];
  const words = reason?.replaceAll("`", "").trim() ?? "";

  return words === "" || isPlaceholder(words) ? null : words;
}

export function mobileParity({ title, body, files }) {
  if (!isFeature(title) || !touches(files, "apps/desktop/src/")) return { status: "not-concerned" };
  if (touches(files, "apps/mobile/src/")) return { status: "both" };

  const reason = desktopOnlyReason(body);

  return reason ? { status: "exception", reason } : { status: "missing" };
}

const messages = {
  "not-concerned": () => "No desktop feature in this pull request.",
  both: () => "This feature changes the desktop and mobile apps.",
  exception: ({ reason }) => `Desktop only, as the description states: ${reason}`,
  missing: () =>
    "::error title=Mobile version missing::This feature changes apps/desktop and not apps/mobile. Build its mobile version in this pull request, or add a line to the description's Notes: Desktop only: <why phones don't get it>.",
};

function readPullRequest() {
  const { GITHUB_REPOSITORY: repository, PULL_REQUEST: number } = process.env;

  if (!repository || !number) throw new Error("Set GITHUB_REPOSITORY and PULL_REQUEST.");

  const path = `repos/${repository}/pulls/${number}`;
  const gh = (...args) =>
    execFileSync("gh", ["api", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

  const { title, body } = JSON.parse(gh(path));
  const files = gh(
    "--paginate",
    `${path}/files?per_page=100`,
    "--jq",
    '.[] | select(.status != "removed") | .filename',
  );

  return { title, body: body ?? "", files: files.split("\n").filter(Boolean) };
}

if (import.meta.main) {
  const result = mobileParity(readPullRequest());

  console.log(messages[result.status](result));

  if (result.status === "missing") process.exitCode = 1;
}
