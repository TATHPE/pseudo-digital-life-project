import { closeSync, openSync, statSync, unlinkSync, writeFileSync } from "node:fs";

/** 跨进程原子认领；过期锁允许恢复，释放只删锁文件本身。 */
export function claimLock(path: string, now = new Date(), staleMs = 10 * 60_000): boolean {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(path, "wx");
      try { writeFileSync(fd, now.toISOString()); } finally { closeSync(fd); }
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        if (Date.now() - statSync(path).mtimeMs < staleMs) return false;
        unlinkSync(path);
      } catch { return false; }
    }
  }
  return false;
}

export function releaseLock(path: string): void {
  try { unlinkSync(path); } catch { /* 已释放 */ }
}
