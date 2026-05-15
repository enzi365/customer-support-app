const SEPARATORS = ["\n\n", "\n", ". ", " "] as const;

export function chunk(text: string, size = 400, overlap = 50, fromIndex = 0): string[] {
  if (text.length <= size) return [text];

  for (let i = fromIndex; i < SEPARATORS.length; i++) {
    const sep = SEPARATORS[i];
    if (text.includes(sep)) {
      return mergeWithOverlap(text.split(sep), sep, size, overlap, i);
    }
  }

  // No separator worked; hard-split by character count as a last resort
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size - overlap) {
    out.push(text.slice(i, i + size));
  }
  return out;
}

function mergeWithOverlap(
  parts: string[],
  sep: string,
  size: number,
  overlap: number,
  sepIndex: number
): string[] {
  const chunks: string[] = [];
  let current = "";

  for (const part of parts) {
    const candidate = current ? current + sep + part : part;
    if (candidate.length > size && current) {
      chunks.push(current);
      const tail = current.slice(-overlap);
      current = tail ? tail + sep + part : part;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  // Any chunk still too big gets split with the next separator down
  return chunks.flatMap((c) => (c.length > size ? chunk(c, size, overlap, sepIndex + 1) : [c]));
}
