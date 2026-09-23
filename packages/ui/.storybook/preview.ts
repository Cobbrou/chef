import type { Preview } from "@storybook/react-vite";
import { withThemeByClassName } from "@storybook/addon-themes";
import "@chef/ui/styles.css";

const preview: Preview = {
  decorators: [
    withThemeByClassName({
      themes: { clair: "", sombre: "dark" },
      defaultTheme: "clair",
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
