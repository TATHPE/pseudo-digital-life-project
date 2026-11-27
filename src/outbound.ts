/** 出网载荷的唯一隐私仲裁点：local 全收，cloud 只收 shareable。 */
export type OutboundMode = "local" | "cloud";

export interface OutboundItem {
  text: string;
  sensitivity?: "local_only" | "shareable";
  taint?: "trusted" | "external";
}

export function filterOutbound<T extends OutboundItem>(
  items: readonly T[],
  mode: OutboundMode,
  opts: { allowExternal?: boolean } = {},
): T[] {
  if (mode === "local") return [...items];
  return items.filter((x) =>
    x.sensitivity === "shareable" &&
    (opts.allowExternal === true || (x.taint ?? "trusted") === "trusted"),
  );
}
