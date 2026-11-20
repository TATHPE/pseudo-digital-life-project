/** 时间轴渲染（17 §4）：**没有"会话"，只有时间；空白要可见** */
export interface Msg { ts: string; role: "user" | "agent"; text: string }
export type Block =
  | { type: "day"; label: string; gapMs?: number }
  | { type: "gap"; label: string }
  | { type: "msg"; role: "user" | "agent"; text: string; ts: string; unanswered?: boolean };

export const GAP_MS = 30 * 60 * 1000;   // 超过 30 分钟就显式标出空白

export function gapLabel(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "刚刚";
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d} 天 ${h} 小时`;
  if (h > 0) return `${h} 小时 ${mm} 分`;
  return `${mm} 分钟`;
}

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const w = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${w}`;
}

/** 时间轴的统一排序（groupTimeline 内部用的就是它）。逐条产块的配对契约：
 *  groupTimeline 按这份排序**逐条**产 msg 块 —— 第 n 个 msg 块就是排序后第 n 条消息。
 *  回填载荷（tools / trace / mode）的调用方必须走同一位次配对，**不许按 ts+role 反查**：
 *  同毫秒落库的两条消息（并发轮 / 冻结的测试时钟）会让 find 全配到第一条上，
 *  过程、档位、工具互相串轮（2026-11-19 修，见 web.test.ts「按位配对」测试）。 */
export function timelineOrder(msgs: Msg[]): Msg[] {
  // 三路比较：以前 `(a.ts < b.ts ? -1 : 1)` 对相等 ts 恒返 1，是不自洽的比较器 ——
  // 规范上结果未定义（实测 V8 没真倒过序，是实现的巧合不是承诺）。相等返 0 换来
  // 规范保证的稳定排序：同毫秒的消息按落库顺序展示（追加序 = 真实发生序）。
  return [...msgs].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
}

export function groupTimeline(msgs: Msg[], gapMs = GAP_MS): Block[] {
  const out: Block[] = [];
  let lastDay = "", lastTs = 0;
  for (const m of timelineOrder(msgs)) {
    const t = new Date(m.ts).getTime();
    const day = new Date(m.ts).toDateString();
    if (day !== lastDay) {
      // 跨天时把间隔写进日期标签（17 §4：空白必须可见），避免"换了个日期就假装没断"
      const gap = lastTs && t - lastTs >= gapMs ? t - lastTs : undefined;
      out.push(gap ? { type: "day", label: dayLabel(m.ts), gapMs: gap } : { type: "day", label: dayLabel(m.ts) });
      lastDay = day;
    } else if (lastTs && t - lastTs >= gapMs) out.push({ type: "gap", label: gapLabel(t - lastTs) });
    out.push({ type: "msg", role: m.role, text: m.text, ts: m.ts });
    lastTs = t;
  }
  // 只发出去、后面没有回答的一轮（2026-11-13：客户端中途断开/点了停止，回复不会落盘）。
  // 不标出来的话，记录本里就是「你的话后面什么都没有」，看起来像被吞了。
  for (let i = 0; i < out.length; i++) {
    const b = out[i]!;
    if (b.type !== "msg" || b.role !== "user") continue;
    let j = i + 1;
    while (j < out.length && out[j]!.type !== "msg") j++;
    if (j >= out.length || (out[j] as { role?: string }).role !== "agent") b.unanswered = true;
  }
  return out;
}
