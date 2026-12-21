/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";

import { modelsWithAssumedWindow } from "../src/engines/pi/context-windows";

describe("context windows Pi assumes", () => {
  test("names only the models.json models that declare no window, through comments and trailing commas", () => {
    const assumed = modelsWithAssumedWindow(`{
      // a local server
      "providers": {
        "local": {
          "baseUrl": "http://127.0.0.1:1234/v1", // not a comment inside the string
          "models": [
            { "id": "declared", "contextWindow": 128000 },
            { "id": "silent" },
            { "id": "overridden" },
          ],
          "modelOverrides": { "overridden": { "contextWindow": 32000 } },
        },
        "openai": { "baseUrl": "https://proxy.example" },
      },
    }`);

    expect([...assumed]).toEqual(["local/silent"]);
  });

  test("names none without a readable models.json", () => {
    expect(modelsWithAssumedWindow("{}").size).toBe(0);
    expect(modelsWithAssumedWindow("not json").size).toBe(0);
  });
});
