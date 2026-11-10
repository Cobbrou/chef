// SAFETY: a release publishes one disk image per processor, named after it (`Chef-1.2.0-mac-arm64.dmg`); the feed lists them by file name, relative to its own address.
export function diskImageUrl(
  feed: string,
  files: ReadonlyArray<string>,
  arch: string,
): string | null {
  const image = files.find((file) => file.endsWith(".dmg") && file.includes(`-${arch}.`));

  return image ? new URL(image, feed.endsWith("/") ? feed : `${feed}/`).href : null;
}
