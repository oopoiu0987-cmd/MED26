export interface ExamOptions {
  count: number;
  seconds: number;
  random: boolean;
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
