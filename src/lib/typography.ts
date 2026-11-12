/** Match the first strong letter, as dir="auto" does; ignore numeric question prefixes. */
export function answerLetter(body: string, index: number): string {
  const firstLetter = body.match(/\p{Letter}/u)?.[0] ?? '';
  const arabic = /\p{Script=Arabic}/u.test(firstLetter);
  return (arabic ? ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'] : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''))[index] ?? String(index + 1);
}
