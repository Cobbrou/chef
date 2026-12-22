import { createCn } from "cn/config";

export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "title", "subtitle", "body", "caption", "micro"] }],
    },
  },
});
