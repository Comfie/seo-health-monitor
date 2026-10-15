import { betaJson } from "@/lib/saas/server";

/** Limit the stream itself, including chunked requests without Content-Length. */
export async function readGeoBody(request: Request): Promise<{ value: unknown } | { response: Response }> {
  const max = 16_000;
  if (Number(request.headers.get("content-length")) > max) return { response: betaJson(413, { error: "Request too large." }) };
  const reader = request.body?.getReader(); if (!reader) return { response: betaJson(400, { error: "Invalid JSON." }) };
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); return { response: betaJson(413, { error: "Request too large." }) }; }
      chunks.push(value);
    }
    return { value: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch { return { response: betaJson(400, { error: "Invalid JSON." }) }; }
  finally { reader.releaseLock(); }
}
