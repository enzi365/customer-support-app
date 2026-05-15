export const REFUSAL_PREFIX = "I don't have a confident answer";

export function isRefusal(answer: string): boolean {
  return answer.trim().startsWith(REFUSAL_PREFIX);
}
