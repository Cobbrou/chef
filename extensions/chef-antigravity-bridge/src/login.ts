import type { ProviderConfig } from "@earendil-works/pi-coding-agent";

import { AntigravityError, lastLines, runAgy } from "./agy";
import { listModels } from "./models";

const signedIn = {
  access: "antigravity",
  refresh: "antigravity",
  expires: Number.MAX_SAFE_INTEGER,
};

export const antigravityLogin: NonNullable<ProviderConfig["oauth"]> = {
  name: "Google account (Antigravity CLI)",
  isSubscription: true,
  login: async (callbacks) => {
    const signal = callbacks.signal ?? new AbortController().signal;
    const status = await runAgy(["login", "--status"], signal);

    if (status.code !== 0) {
      let asked = false;
      const result = await runAgy(["login", "--no-browser"], signal, (output, answer) => {
        const url = /https:\/\/accounts\.google\.com\/\S+(?=\s)/.exec(output)?.[0];

        if (asked || url === undefined) return;

        asked = true;
        callbacks.onAuth({
          url,
          instructions: "Sign in with the Google account that has your plan, then copy the code.",
        });

        void callbacks
          .onPrompt({ message: "Paste the authorization code Google shows" })
          .then(answer, () => answer(""));
      });

      if (result.code !== 0)
        throw new AntigravityError(
          lastLines(result.stderr, 1).replace(/^Error: /i, "") ||
            "The Antigravity CLI didn't sign in.",
        );
    }

    callbacks.onProgress?.("Reading the models your account can use…");
    await listModels(signal);

    return signedIn;
  },
  refreshToken: async (credentials) => credentials,
  getApiKey: () => signedIn.access,
};
