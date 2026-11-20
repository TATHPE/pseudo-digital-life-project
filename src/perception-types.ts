/**
 * 感知层共享类型（SEAM-09）：只放 S1/S2 都要用的形状，无任何依赖。
 * 存在的理由：perception.ts ↔ perception-web.ts 曾互相 import（环被循环依赖
 * 检测抓住，2026-11-20）——类型下沉到这里，依赖单向化：
 * perception → perception-web → perception-types。
 */

/** 采集产物：一条「看到了什么」。key 当日去重，evidence 是审计证据链 */
export interface Candidate {
  source: string;    // local.system / local.file / local.schedule / web.read
  key: string;       // 去重键：outages#3 / file:xx.md / memories#12 / anniv#12 / web:hn
  summary: string;   // 一句话，给判定器看
  evidence: string;  // 证据链：来源坐标 + 时间 + 摘要（≤500 字）
}
