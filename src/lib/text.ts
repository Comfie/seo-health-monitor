/** Keeps the UTF-16 length limit without cutting a Unicode character in half. */
export function sliceText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const lastCodePoint = text.codePointAt(limit - 1) ?? 0;
  return text.slice(0, lastCodePoint > 0xffff ? limit - 1 : limit);
}
