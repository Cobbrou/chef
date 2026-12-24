const conjunction = new Intl.ListFormat("en", { type: "conjunction" });

export const listNames = (names: ReadonlyArray<string>): string => conjunction.format(names);
