import { describe, expect, it } from "bun:test";

import { blindSamples, measureAgreement, renderTable, samplesFor } from "./calibration";

describe("samplesFor", () => {
  it("compares each answer with the fields and labels a maintainer kept, naming a legacy noul apart", () => {
    const samples = samplesFor(
      {
        good_first_issue: { noul: 0.1, type: "noul" },
        impact: { confidence: 0.7, score: 0.2, type: "score" },
        type: { choice: "feature", confidence: 0.6, type: "choice" },
      },
      {
        fields: { impact: "Low" },
        issueType: "Task",
        labels: [],
      },
    );

    expect(samples).toEqual([
      { confidence: 0.6, kind: "label", matches: false, question: "type" },
      { confidence: 0.7, kind: "label", matches: true, question: "impact" },
      {
        kind: "signal",
        present: false,
        probability: 0.1,
        question: "good_first_issue (noul)",
      },
    ]);
  });

  it("measures the option the plan applies", () => {
    const samples = samplesFor(
      {
        good_first_issue: {
          choice: "none",
          confidence: 0.4,
          probabilities: { good_first_issue: 0.6, none: 0.4 },
          type: "choice",
        },
        impact: {
          confidence: 0.3,
          probabilities: { "0": 0.1, "1": 0.2, "2": 0.7 },
          score: 0.4,
          type: "score",
        },
        type: {
          choice: "feature",
          confidence: 0.4,
          probabilities: { bug: 0.6, feature: 0.4 },
          type: "choice",
        },
      },
      { fields: { impact: "High" }, issueType: "Bug", labels: [] },
    );

    expect(samples).toEqual([
      { confidence: 0.6, kind: "label", matches: true, question: "type" },
      { confidence: 0.7, kind: "label", matches: true, question: "impact" },
      {
        confidence: 0.6,
        kind: "label",
        matches: false,
        question: "good_first_issue",
      },
    ]);
  });

  it("counts a good first issue answer of none as agreeing with no label", () => {
    expect(
      samplesFor(
        {
          good_first_issue: {
            choice: "none",
            confidence: 0.55,
            type: "choice",
          },
        },
        { labels: [] },
      ),
    ).toEqual([
      {
        confidence: 0.55,
        kind: "label",
        matches: true,
        question: "good_first_issue",
      },
    ]);
  });

  it("measures the option the plan applies", () => {
    const samples = samplesFor(
      {
        good_first_issue: {
          choice: "none",
          confidence: 0.4,
          probabilities: { good_first_issue: 0.6, none: 0.4 },
          type: "choice",
        },
        impact: {
          confidence: 0.3,
          probabilities: { "0": 0.1, "1": 0.2, "2": 0.7 },
          score: 0.4,
          type: "score",
        },
        type: {
          choice: "feature",
          confidence: 0.4,
          probabilities: { bug: 0.6, feature: 0.4 },
          type: "choice",
        },
      },
      { fields: { impact: "High" }, issueType: "Bug", labels: [] },
    );

    expect(samples).toEqual([
      { confidence: 0.6, kind: "label", matches: true, question: "type" },
      { confidence: 0.7, kind: "label", matches: true, question: "impact" },
      {
        confidence: 0.6,
        kind: "label",
        matches: false,
        question: "good_first_issue",
      },
    ]);
  });

  it("counts a good first issue answer of none as agreeing with no label", () => {
    expect(
      samplesFor(
        {
          good_first_issue: {
            choice: "none",
            confidence: 0.55,
            type: "choice",
          },
        },
        { labels: [] },
      ),
    ).toEqual([
      {
        confidence: 0.55,
        kind: "label",
        matches: true,
        question: "good_first_issue",
      },
    ]);
  });

  it("skips a group the maintainer left empty", () => {
    expect(
      samplesFor({ type: { choice: "bug", confidence: 0.9, type: "choice" } }, { labels: [] }),
    ).toEqual([]);
  });
});

describe("measureAgreement", () => {
  it("counts only confident label answers and every signal answer", () => {
    const rows = measureAgreement([
      { confidence: 0.55, kind: "label", matches: false, question: "type" },
      { confidence: 0.9, kind: "label", matches: true, question: "type" },
      {
        kind: "signal",
        present: true,
        probability: 0.85,
        question: "good_first_issue",
      },
      {
        kind: "signal",
        present: false,
        probability: 0.75,
        question: "good_first_issue",
      },
    ]);

    const at = (question: string, threshold: number) =>
      rows.find((row) => row.question === question && row.threshold === threshold);

    expect(at("type", 0.5)).toMatchObject({ agreement: 0.5, covered: 2 });
    expect(at("type", 0.6)).toMatchObject({ agreement: 1, covered: 1 });
    expect(at("good_first_issue", 0.7)).toMatchObject({
      agreement: 0.5,
      covered: 2,
    });

    expect(at("good_first_issue", 0.8)).toMatchObject({
      agreement: 1,
      covered: 2,
    });

    expect(renderTable(rows)).toContain("| good_first_issue | 0.80 | 2 | 1.00 |");
  });
});

describe("blindSamples", () => {
  it("skips a run whose input already carried the answer", () => {
    const item = {
      fields: { impact: "Low" },
      issueType: "Bug",
      labels: [],
    } as const;

    const samples = blindSamples(
      [
        {
          answers: {
            impact: { confidence: 0.7, score: 2, type: "score" },
            type: { choice: "feature", confidence: 0.7, type: "choice" },
          },
          existingLabels: [],
          recordedAt: "2026-10-01T00:00:00Z",
        },
        {
          answers: {
            impact: { confidence: 0.9, score: 0, type: "score" },
            type: { choice: "bug", confidence: 0.9, type: "choice" },
          },
          existingFields: { impact: "Low", priority: "Low" },
          existingLabels: [],
          existingType: "bug",
          recordedAt: "2026-10-02T00:00:00Z",
        },
      ],
      item,
    );

    expect(samples).toEqual([
      { confidence: 0.7, kind: "label", matches: false, question: "type" },
      { confidence: 0.7, kind: "label", matches: false, question: "impact" },
    ]);
  });

  it("reads an impact carried as a label in a record from before the fields", () => {
    const samples = blindSamples(
      [
        {
          answers: { impact: { confidence: 0.9, score: 0, type: "score" } },
          existingLabels: ["impact: low"],
          recordedAt: "2026-10-02T00:00:00Z",
        },
      ],
      { fields: { impact: "Low" }, labels: [] },
    );

    expect(samples).toEqual([]);
  });
});

describe("issue types in calibration", () => {
  const answers = {
    type: { choice: "documentation", confidence: 0.8, type: "choice" },
  } as const;

  it("compares the type with the issue type and the documentation label", () => {
    expect(samplesFor(answers, { issueType: "Task", labels: ["documentation"] })).toEqual([
      { confidence: 0.8, kind: "label", matches: true, question: "type" },
    ]);

    expect(samplesFor(answers, { issueType: "Task", labels: [] })).toEqual([
      { confidence: 0.8, kind: "label", matches: false, question: "type" },
    ]);
  });

  it("skips a run whose input already carried an issue type", () => {
    expect(
      blindSamples(
        [
          {
            answers,
            existingLabels: [],
            existingType: "maintenance",
            recordedAt: "2026-10-01T00:00:00Z",
          },
        ],
        { issueType: "Task", labels: ["documentation"] },
      ),
    ).toEqual([]);
  });
});
