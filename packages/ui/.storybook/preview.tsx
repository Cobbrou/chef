import { FluidProvider } from "@chef/ui/fluid/provider";
import { withThemeByClassName } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import { configure } from "storybook/test";

import "@chef/ui/styles.css";

configure({ asyncUtilTimeout: 5000 });

const preview: Preview = {
  decorators: [
    (Story) => (
      <FluidProvider>
        <Story />
      </FluidProvider>
    ),
    withThemeByClassName({
      themes: { light: "", dark: "dark" },
      defaultTheme: "light",
    }),
  ],
  parameters: {
    layout: "centered",
    controls: { expanded: true },
    backgrounds: { disable: true },
  },
  tags: ["autodocs"],
};

export default preview;
