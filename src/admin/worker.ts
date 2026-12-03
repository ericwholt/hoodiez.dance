// The admin site: post, edit and end classes. Cloudflare Access sits in front
// of this whole Worker, so only the emails in ADMIN_EMAILS can reach it.
import * as Cloudflare from "@alchemy.run/cloudflare";
import { WorkerEnvironment } from "alchemy/Workers/WorkerEnvironment";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import {
  type ClassInfo,
  type ClassStatus,
  type PastClass,
  CLASS_KEY,
  DEFAULT_CLASS,
  DEFAULT_PAST,
  PAST_KEY,
  pastCardFor,
} from "../class-info.ts";
import { Content } from "../content.ts";
import { MAX_MEDIA_BYTES, saveMedia, serveMedia } from "../media.ts";
import { renderPage } from "../render.ts";
import { classFormPage, dashboardPage } from "./pages.ts";

const STATUSES: ClassStatus[] = ["open", "wrapped", "standby"];
const PREVIEW_UPLOAD_TTL = 60 * 60; // preview uploads expire after an hour

const html = (body: string, status = 200) =>
  HttpServerResponse.fromWeb(
    new Response(body, {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    }),
  );

/** The form's text fields over `base`. Files are handled separately. */
const draftFrom = (form: FormData, base: ClassInfo): ClassInfo => {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const status = text("status") as ClassStatus;
  return {
    ...base,
    status: STATUSES.includes(status) ? status : base.status,
    song: text("song"),
    artist: text("artist"),
    date: text("date"),
    startTime: text("startTime"),
    endTime: text("endTime"),
    venue: text("venue"),
    address: text("address"),
    city: text("city"),
    ages: text("ages"),
    level: text("level"),
    priceCents: Math.round(Number(text("price")) * 100),
    description: String(form.get("description") ?? "").replace(/\r\n/g, "\n").trim(),
  };
};

/** Returns an error message, or undefined when the draft is fine. */
const problemWith = (c: ClassInfo): string | undefined => {
  const required: Array<[keyof ClassInfo, string]> = [
    ["song", "Song"], ["artist", "Artist"], ["venue", "Venue"], ["address", "Address"],
    ["city", "City"], ["ages", "Ages"], ["level", "Level"], ["description", "Description"],
  ];
  for (const [key, label] of required) {
    const value = String(c[key]);
    if (!value) return `${label} is required.`;
    if (key !== "description" && value.length > 200) return `${label} is too long.`;
  }
  if (c.description.length > 5000) return "Description is too long.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return "Enter a date.";
  if (!/^\d{2}:\d{2}$/.test(c.startTime) || !/^\d{2}:\d{2}$/.test(c.endTime)) return "Enter a start and end time.";
  if (c.endTime <= c.startTime) return "End time must be after the start time.";
  if (!(c.priceCents >= 100 && c.priceCents <= 100_000)) return "Price must be between $1 and $1,000.";
  return undefined;
};

const upload = (form: FormData, name: string) => {
  const file = form.get(name);
  return file instanceof File && file.size > 0 ? file : undefined;
};

const problemWithFile = (file: File | undefined, label: string, kinds: string[]) => {
  if (!file) return undefined;
  if (file.size > MAX_MEDIA_BYTES) return `${label} is over 25 MB.`;
  if (!kinds.some((kind) => file.type.startsWith(kind))) return `${label} must be ${kinds.join(" or ").replace(/\//g, "")}.`;
  return undefined;
};

export default Cloudflare.Worker(
  "Admin",
  Effect.gen(function* () {
    const emails = (yield* Config.String("ADMIN_EMAILS"))
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    if (emails.length === 0) return yield* Effect.die(new Error("ADMIN_EMAILS has no addresses"));
    const domain = yield* Config.option(Config.String("SITE_DOMAIN"));
    return {
      main: import.meta.url,
      // This setup also runs when the Worker starts, so it needs the list too.
      env: { ADMIN_EMAILS: emails.join(",") },
      // The admin serves the same files as the site, for previews and thumbnails.
      assets: { directory: "./public", runWorkerFirst: true },
      access: {
        name: "Hoodiez admin",
        sessionDuration: "720h",
        policies: [{ decision: "allow" as const, include: emails.map((email) => ({ email })) }],
      },
      domain: Option.match(domain, { onNone: () => undefined, onSome: (name) => `admin.${name}` }),
    };
  }),
  Effect.gen(function* () {
    const content = yield* Cloudflare.KV.ReadWriteNamespace(Content);
    const currentClass = content.get<ClassInfo>(CLASS_KEY, "json").pipe(Effect.map((c) => c ?? DEFAULT_CLASS));
    const pastClasses = content.get<PastClass[]>(PAST_KEY, "json").pipe(Effect.map((p) => p ?? DEFAULT_PAST));

    const context = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const url = Option.getOrElse(HttpServerRequest.toURL(request), () => new URL("https://admin.invalid/"));
      const who = request.headers["cf-access-authenticated-user-email"] ?? "";
      return { request, url, who };
    });

    const redirectHome = Effect.map(context, ({ url }) =>
      HttpServerResponse.fromWeb(Response.redirect(new URL("/", url.origin).href, 303)),
    );

    const formData = Effect.gen(function* () {
      const { request } = yield* context;
      const web = yield* HttpServerRequest.toWeb(request);
      return yield* Effect.promise(() => web.formData());
    });

    const asset = (path: string) =>
      Effect.gen(function* () {
        const env = yield* WorkerEnvironment;
        const { url } = yield* context;
        return (yield* Effect.promise(() => env.ASSETS.fetch(new URL(path, url.origin)))) as Response;
      });

    const dashboard = Effect.gen(function* () {
      const { who } = yield* context;
      const [cls, past] = yield* Effect.all([currentClass, pastClasses], { concurrency: 2 });
      return html(dashboardPage(who, cls, past));
    });

    const editForm = Effect.gen(function* () {
      const { who, url } = yield* context;
      const cls = yield* currentClass;
      const isNew = url.searchParams.has("new");
      // A new class keeps the venue details and clears the rest.
      const start: ClassInfo = isNew
        ? { ...cls, status: "open", song: "", artist: "", date: "", description: "", flyer: "", poster: "", flyerType: "image", archived: false }
        : cls;
      return html(classFormPage(who, start, { isNew }));
    });

    /**
     * Reads the posted form into a class. Uploads are saved; `previewTtl`
     * makes them expire. Returns the class, or the form again with an error.
     */
    const submitted = (previewTtl?: number) =>
      Effect.gen(function* () {
        const { who } = yield* context;
        const form = yield* formData;
        const isNew = form.get("isNew") === "1";
        const previous = yield* currentClass;
        const base: ClassInfo = isNew
          ? { ...previous, flyer: "", poster: "", flyerType: "image", archived: false }
          : previous;
        const draft = draftFrom(form, base);
        const flyer = upload(form, "flyer");
        const poster = upload(form, "poster");
        const problem =
          problemWith(draft) ??
          problemWithFile(flyer, "The flyer", ["image/", "video/"]) ??
          problemWithFile(poster, "The preview image", ["image/"]) ??
          (!draft.flyer && !flyer ? "Add a flyer image or video." : undefined) ??
          (flyer?.type.startsWith("video/") && !poster && !draft.poster ? "Add a preview image for the video flyer." : undefined);
        if (problem) return { ok: false as const, response: html(classFormPage(who, draft, { isNew, error: problem }), 400) };

        if (flyer) {
          draft.flyer = yield* saveMedia(content, flyer, previewTtl);
          draft.flyerType = flyer.type.startsWith("video/") ? "video" : "image";
          if (draft.flyerType === "image") draft.poster = draft.flyer;
        }
        if (poster) draft.poster = yield* saveMedia(content, poster, previewTtl);
        return { ok: true as const, draft, isNew, previous };
      });

    const save = Effect.gen(function* () {
      const result = yield* submitted();
      if (!result.ok) return result.response;
      const { draft, isNew, previous } = result;
      // Posting a new class files the old one in the gallery, unless "End class" already did.
      if (isNew && !previous.archived) {
        const past = yield* pastClasses;
        yield* content.put(PAST_KEY, JSON.stringify([pastCardFor(previous), ...past]));
      }
      yield* content.put(CLASS_KEY, JSON.stringify(draft));
      return yield* redirectHome;
    });

    const preview = Effect.gen(function* () {
      const result = yield* submitted(PREVIEW_UPLOAD_TTL);
      if (!result.ok) return result.response;
      const { url } = yield* context;
      const past = yield* pastClasses;
      const template = yield* asset(`/_pages/${result.draft.status}`);
      return HttpServerResponse.fromWeb(renderPage(template, result.draft, past, url.origin));
    });

    const endClass = Effect.gen(function* () {
      const cls = yield* currentClass;
      if (!cls.archived) {
        const past = yield* pastClasses;
        yield* content.put(PAST_KEY, JSON.stringify([pastCardFor(cls), ...past]));
      }
      yield* content.put(CLASS_KEY, JSON.stringify({ ...cls, status: "standby", archived: true } satisfies ClassInfo));
      return yield* redirectHome;
    });

    const removePast = Effect.gen(function* () {
      const form = yield* formData;
      const index = Number(form.get("index"));
      const past = yield* pastClasses;
      if (Number.isInteger(index) && index >= 0 && index < past.length) {
        yield* content.put(PAST_KEY, JSON.stringify(past.filter((_, i) => i !== index)));
      }
      return yield* redirectHome;
    });

    return {
      fetch: Effect.gen(function* () {
        const { request, url } = yield* context;
        const { pathname } = url;

        if (request.method === "POST") {
          // Forms must come from this site.
          const origin = request.headers["origin"];
          if (origin && origin !== url.origin) return html("Forbidden", 403);
          if (pathname === "/save") return yield* save;
          if (pathname === "/preview") return yield* preview;
          if (pathname === "/end") return yield* endClass;
          if (pathname === "/past/remove") return yield* removePast;
          return html("Not found", 404);
        }
        if (pathname === "/") return yield* dashboard;
        if (pathname === "/edit") return yield* editForm;
        if (pathname.startsWith("/media/")) {
          return HttpServerResponse.fromWeb(
            yield* serveMedia(content, pathname.slice("/media/".length), request.headers["range"] ?? null),
          );
        }
        // Everything else (flyers, past-class media) is a static file.
        return HttpServerResponse.fromWeb(yield* asset(pathname + url.search));
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.as(Effect.logError("Admin error", cause), html("Something went wrong. Try again.", 500)),
        ),
      ),
    };
  }).pipe(Effect.provide([Cloudflare.KV.ReadWriteNamespaceBinding])),
);
