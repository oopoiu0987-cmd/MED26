export interface ExamOptions {
  count: number;
  seconds: number;
  random: boolean;
}
/** Consuming ?restart must not change the exam configuration or reload it. */
export function examConfiguration(query: string): string {
  const source = new URLSearchParams(query);
  const config = new URLSearchParams();
  for (const key of ["banks", "count", "seconds", "random"]) {
    const value = source.get(key);
    if (value !== null) config.set(key, value);
  }
  return config.toString();
}

export function examBankIds(query: string, fallback: string): string[] {
  const raw = new URLSearchParams(query).get("banks");
  return [...new Set((raw ?? fallback).split(",").map((id) => id.trim()).filter(Boolean))].slice(0, 100);
}

/** URL parameters are untrusted. Server validation remains authoritative. */
export function examOptions(query: string): ExamOptions {
  const params = new URLSearchParams(query);
  const bounded = (key: string, fallback: number, min: number, max: number) => {
    const raw = params.get(key);
    const n = raw === null ? fallback : Number(raw);
    return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    count: bounded("count", 50, 1, 200),
    seconds: bounded("seconds", 0, 0, 14400),
    random: params.get("random") !== "false",
  };
}

/** All writes, including retries, share one barrier before submission. */
export class ExamSaveQueue {
  private tail: Promise<void> = Promise.resolve();
  private failed = new Set<string>();
  pending = 0;

  get hasFailures(): boolean { return this.failed.size > 0; }

  enqueue(questionId: string, save: () => Promise<void>): Promise<void> {
    this.pending += 1;
    const task = this.tail.then(async () => {
      try {
        await save();
        this.failed.delete(questionId);
      } catch (error) {
        this.failed.add(questionId);
        throw error;
      } finally {
        this.pending -= 1;
      }
    });
    this.tail = task.catch(() => undefined);
    return task;
  }

  flush(): Promise<void> { return this.tail; }
}
