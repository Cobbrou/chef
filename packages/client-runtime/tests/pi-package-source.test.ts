import { expect, test } from "bun:test";

import { isPiPackageSource } from "@chef/domain";

test("only a folder's path may contain a space", () => {
  for (const source of [
    "/Users/ada/My plug-ins/board",
    "~/My plug-ins/board",
    "C:\\Users\\Ada\\My plug-ins\\board",
    "npm:chef-board@1.0.0",
    "https://example.com/chef-board.git",
  ])
    expect(isPiPackageSource(source)).toBe(true);

  for (const source of ["", "npm:chef board", "https://example.com/chef board", "my board"])
    expect(isPiPackageSource(source)).toBe(false);
});
