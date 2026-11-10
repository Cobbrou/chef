/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";

import { withoutAppImage } from "../src/main/appimage";

describe("withoutAppImage", () => {
  test("gives the daemon the environment Chef was started from", () => {
    expect(
      withoutAppImage({
        APPIMAGE: "/home/me/Chef.AppImage",
        APPDIR: "/tmp/.mount_ChefNew",
        ARGV0: "Chef.AppImage",
        OWD: "/home/me",
        PATH: "/tmp/.mount_ChefNew:/tmp/.mount_ChefNew/usr/sbin:/tmp/.mount_ChefOld:/usr/bin",
        LD_LIBRARY_PATH: "/tmp/.mount_ChefNew/usr/lib:/tmp/.mount_ChefOld/usr/lib",
        XDG_DATA_DIRS: "/tmp/.mount_ChefNew/usr/share/:/usr/share",
        HOME: "/home/me",
      }),
    ).toEqual({ PATH: "/usr/bin", XDG_DATA_DIRS: "/usr/share", HOME: "/home/me" });
  });

  test("leaves the environment alone outside an AppImage", () => {
    const env = { PATH: "/tmp/.mount_other/bin:/usr/bin", LD_LIBRARY_PATH: "/opt/lib" };

    expect(withoutAppImage(env)).toEqual(env);
  });
});
