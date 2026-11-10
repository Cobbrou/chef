import path from "node:path";

// SAFETY: an AppImage starts Chef with its own mount ahead of the system's programs, libraries and data, and an update restarts Chef from the previous mount's environment. The daemon hands its environment to the user's shells and agents, which must find the system's, so every AppImage mount is taken back out.
export function withoutAppImage(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (!env.APPIMAGE || !env.APPDIR) return env;

  const mounts = path.join(path.dirname(env.APPDIR), ".mount_");
  const { APPDIR: _mount, APPIMAGE: _file, ARGV0: _name, OWD: _directory, ...system } = env;

  for (const name of ["PATH", "LD_LIBRARY_PATH", "XDG_DATA_DIRS", "GSETTINGS_SCHEMA_DIR"]) {
    const kept = system[name]?.split(":").filter((entry) => !entry.startsWith(mounts));

    if (kept?.length) system[name] = kept.join(":");
    else delete system[name];
  }

  return system;
}
