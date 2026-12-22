import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../marketplace/", import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(root, "catalog.json"), "utf8"));
const only = new Set(process.argv.slice(2));
const wanted = ({ slug, upstream }) => upstream && (only.size === 0 || only.has(slug));

const checkout = (directory, { repository, commit, path: folder }) => {
  const git = (...args) => execFileSync("git", args, { cwd: directory, stdio: "ignore" });

  git("init");
  git("remote", "add", "origin", repository);
  git("sparse-checkout", "set", folder);
  git("fetch", "--depth", "1", "--filter=blob:none", "origin", commit);
  git("checkout", "FETCH_HEAD");

  return path.join(directory, folder);
};

const withCheckout = (upstream, use) => {
  const directory = mkdtempSync(path.join(tmpdir(), "chef-marketplace-"));

  try {
    use(checkout(directory, upstream));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

const renameSkill = (file, name) => {
  const text = readFileSync(file, "utf8");
  const [frontmatter] = /^---\n[\s\S]*?\n---\n/.exec(text) ?? [""];

  if (!/^name:/m.test(frontmatter)) throw new Error(`${file} has no name.`);

  const named = frontmatter.replace(/^name:.*$/m, `name: ${name}`);

  const onRequest = /^disable-model-invocation:/m.test(named)
    ? named
    : named.replace(/\n---\n$/, "\ndisable-model-invocation: true\n---\n");

  writeFileSync(file, onRequest + text.slice(frontmatter.length));
};

const sourceUrl = ({ repository, commit, path: folder }) =>
  `${repository}/tree/${commit}/${folder}`;

for (const { slug, upstream } of manifest.skills.filter(wanted))
  withCheckout(upstream, (source) => {
    const target = path.join(root, "skills", slug);

    if (!existsSync(path.join(source, "LICENSE.txt"))) throw new Error(`${slug} has no license.`);

    rmSync(target, { recursive: true, force: true });
    cpSync(source, target, { recursive: true });
    writeFileSync(path.join(target, "NOTICE.md"), `Copied unchanged from ${sourceUrl(upstream)}\n`);
    console.log(`Vendored ${slug}.`);
  });

for (const { slug, version, author, upstream, exclude = [] } of manifest.packs.filter(wanted))
  withCheckout(upstream, (source) => {
    const target = path.join(root, "packs", slug);
    const skills = path.join(target, "skills");

    rmSync(target, { recursive: true, force: true });
    mkdirSync(target, { recursive: true });
    cpSync(path.join(source, "LICENSE"), path.join(target, "LICENSE"));
    cpSync(path.join(source, "skills"), skills, {
      recursive: true,
      filter: (file) => !exclude.includes(path.relative(source, file)),
    });

    for (const name of readdirSync(skills))
      renameSkill(path.join(skills, name, "SKILL.md"), `${slug}-${name}`);

    writeFileSync(
      path.join(target, "NOTICE.md"),
      [
        `# ${slug} ${version}`,
        "",
        `By ${author}. See LICENSE.`,
        "",
        `Copied from ${sourceUrl(upstream)}`,
        "",
        `Changes made by Chef: each skill is named \`${slug}-<name>\`, and loads only when it is called by name.`,
        ...exclude.map((file) => `\`${file}\` is left out.`),
        "",
      ].join("\n"),
    );

    console.log(`Vendored ${slug}.`);
  });
