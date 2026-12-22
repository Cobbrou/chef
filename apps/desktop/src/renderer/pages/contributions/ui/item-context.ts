import type { ForgeItemDetail } from "@chef/domain";
import { createContext, useContext } from "react";

import type { ItemAct } from "../model/use-forge-item";

export type ItemTab = "conversation" | "commits" | "checks" | "files";

export type ItemContextValue = {
  itemId: string;
  detail: ForgeItemDetail;
  now: number;
  tab: ItemTab;
  act: ItemAct;
  announce(message: string): void;
  openTab(tab: ItemTab): void;
};

export type PullRequestDetail = NonNullable<ForgeItemDetail["pullRequest"]>;

export const ItemContext = createContext<ItemContextValue | null>(null);

export function useItem(): ItemContextValue {
  const item = useContext(ItemContext);

  if (!item) throw new Error("The item is unavailable outside its page");

  return item;
}
