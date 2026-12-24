import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const dist = path.resolve(import.meta.dirname, "../dist");
const document = path.join(dist, "index.html");
const root = '<div id="root"></div>';

const { renderPage } = await import(path.join(dist, "prerender/prerender.js"));
const html = await readFile(document, "utf8");

if (!html.includes(root)) throw new Error(`Expected ${root} in ${document}`);

await writeFile(
  document,
  html.replace(root, () => `<div id="root">${renderPage()}</div>`),
);

await rm(path.join(dist, "prerender"), { recursive: true });
