import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import {
  type MarketplaceAgent,
  MarketplaceManifest,
  type MarketplacePack,
  type MarketplaceSkill,
  type Skill,
} from "@chef/domain";
import { Schema } from "effect";

import { locateSkillsIn } from "../skills/locate";
import { filesIn } from "./folders";

const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(MarketplaceManifest));

export type SourceAgent = MarketplaceManifest["agents"][number] & {
  readonly instructions: MarketplaceAgent["instructions"];
};

export type SourceSkill = Skill & { readonly directory: string };

export interface MarketplaceSource {
  readonly manifest: MarketplaceManifest;
  readonly agents: ReadonlyArray<SourceAgent>;
  readonly skills: ReadonlyArray<MarketplaceSkill>;
  readonly packs: ReadonlyArray<MarketplacePack>;
  readonly bundles: ReadonlyMap<string, ReadonlyArray<SourceSkill>>;
  readonly directory: string;
}

export function marketplaceDirectory(from: string): string | undefined {
  for (let directory = from; ; directory = dirname(directory)) {
    const candidate = join(directory, "marketplace");

    if (existsSync(join(candidate, "catalog.json"))) return candidate;

    if (dirname(directory) === directory) return undefined;
  }
}

async function skillBundle(directory: string, slug: string): Promise<ReadonlyArray<SourceSkill>> {
  const [skill] = (await locateSkillsIn(directory)).filter((item) => item.name === slug);

  if (!skill || basename(skill.directory) !== slug)
    throw new Error(`The Marketplace skill ${slug} has no SKILL.md with that name.`);

  return [skill];
}

async function packBundle(directory: string, slug: string): Promise<ReadonlyArray<SourceSkill>> {
  const root = join(directory, "packs", slug, "skills");
  const skills = await locateSkillsIn(root);

  if (skills.length === 0 || skills.length !== (await readdir(root)).length)
    throw new Error(`The Marketplace pack ${slug} has a folder without a valid SKILL.md.`);

  return skills.toSorted((left, right) => left.name.localeCompare(right.name));
}

export async function readMarketplace(directory: string): Promise<MarketplaceSource> {
  const manifest = decodeManifest(await readFile(join(directory, "catalog.json"), "utf8"));
  const bundles = new Map<string, ReadonlyArray<SourceSkill>>();

  for (const { slug } of manifest.skills)
    bundles.set(slug, await skillBundle(join(directory, "skills"), slug));

  for (const { slug } of manifest.packs) bundles.set(slug, await packBundle(directory, slug));

  for (const { slug, requires } of manifest.agents)
    for (const required of requires)
      if (!bundles.has(required))
        throw new Error(`The Marketplace agent ${slug} requires ${required}, which isn't listed.`);

  return {
    manifest,
    directory,
    bundles,
    agents: await Promise.all(
      manifest.agents.map(async (agent) => ({
        ...agent,
        instructions: (
          await readFile(join(directory, "agents", `${agent.slug}.md`), "utf8")
        ).trim(),
      })),
    ),
    skills: await Promise.all(
      manifest.skills.map(async (skill) => ({
        ...skill,
        files: await filesIn(join(directory, "skills", skill.slug)),
      })),
    ),
    packs: manifest.packs.map((pack) => ({
      ...pack,
      skills: (bundles.get(pack.slug) ?? []).map(({ name, description }) => ({
        name,
        description,
      })),
    })),
  };
}
