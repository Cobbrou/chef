export type ListPosition = {
  index: number;
  total: number;
  previous: string | undefined;
  next: string | undefined;
};

let openedFrom: ReadonlyArray<string> = [];

export function rememberList(itemIds: ReadonlyArray<string>): void {
  openedFrom = itemIds;
}

export function listPosition(itemId: string): ListPosition | undefined {
  const index = openedFrom.indexOf(itemId);

  if (index === -1) return undefined;

  return {
    index,
    total: openedFrom.length,
    previous: openedFrom[index - 1],
    next: openedFrom[index + 1],
  };
}
