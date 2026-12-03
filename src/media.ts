// Uploaded flyers live in KV as "media:<id>" and are served at /media/<id>.
// Ids are never reused, so responses can be cached forever.
import * as Effect from "effect/Effect";
import type * as Cloudflare from "@alchemy.run/cloudflare";

export const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // KV's value limit

export const mediaKey = (id: string) => `media:${id}`;
export const mediaUrl = (id: string) => `/media/${id}`;

interface MediaMetadata {
  contentType: string;
}

/** Saves an upload and returns its URL. Previews pass a TTL so their uploads expire. */
export const saveMedia = (content: Cloudflare.KV.ReadWriteNamespaceClient, file: File, expirationTtl?: number) =>
  Effect.gen(function* () {
    const id = crypto.randomUUID();
    const bytes = yield* Effect.promise(() => file.arrayBuffer());
    yield* content.put(mediaKey(id), bytes, {
      metadata: { contentType: file.type || "application/octet-stream" } satisfies MediaMetadata,
      ...(expirationTtl ? { expirationTtl } : {}),
    });
    return mediaUrl(id);
  });

/**
 * The /media/<id> response. Answers Range requests, which iPhone Safari
 * needs before it plays a video.
 */
export const serveMedia = (
  content: Cloudflare.KV.ReadNamespaceClient,
  id: string,
  range: string | null,
) =>
  Effect.gen(function* () {
    const { value, metadata } = yield* content.getWithMetadata<MediaMetadata>(mediaKey(id), {
      type: "arrayBuffer",
      cacheTtl: 3600,
    });
    if (!value) return new Response("Not found", { status: 404 });
    const headers = new Headers({
      "content-type": metadata?.contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
      "accept-ranges": "bytes",
    });
    const size = value.byteLength;
    const match = range?.match(/^bytes=(\d*)-(\d*)$/);
    if (!match || (!match[1] && !match[2])) {
      headers.set("content-length", String(size));
      return new Response(value, { headers });
    }
    // "bytes=a-b", "bytes=a-" or the last n bytes, "bytes=-n".
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      headers.set("content-range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(end - start + 1));
    return new Response(value.slice(start, end + 1), { status: 206, headers });
  });
