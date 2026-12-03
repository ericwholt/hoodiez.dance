// The whole site: static files from ./public plus the /api routes.
//
// Construction phase (the outer generator) runs at deploy time and on cold
// start: it reads config and declares Stripe bindings. Alchemy turns those into
// Worker secrets, a restricted Stripe key and the Stripe webhook endpoint.
// The returned `fetch` runs once per request.
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Stripe from "@alchemy.run/stripe";
import * as Config from "effect/Config";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { WorkerEnvironment } from "alchemy/Workers/WorkerEnvironment";
import {
  type ClassInfo,
  type PastClass,
  CLASS_KEY,
  DEFAULT_CLASS,
  DEFAULT_PAST,
  PAST_KEY,
  className,
  paymentDescription,
} from "./class-info.ts";
import { Content } from "./content.ts";
import { GetCheckoutSession, GetCheckoutSessionHttp } from "./get-checkout-session.ts";
import { addToNotifyList, appendRegistration, markPaid, type Registration } from "./registrations.ts";
import { serveMedia } from "./media.ts";
import { renderPage } from "./render.ts";
import type { SheetsCredentials } from "./sheets.ts";

const REQUIRED_FIELDS = [
  "dancerFirstName", "dancerLastName",
  "signerRole", "signerFirstName", "signerLastName", "signerRelationship",
  "emergencyFirstName", "emergencyLastName", "emergencyRelationship", "emergencyPhone",
  "email", "phone",
  "liabilityAgreed", "medicalAgreed", "photoAgreed", "agreedAt",
  "signature",
] as const;

const MAX_EMAIL_LENGTH = 254; // RFC 5321
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (body: unknown, status = 200) => HttpServerResponse.jsonUnsafe(body, { status });

// The request as a URL. Falls back to the site root if it can't be parsed.
const requestUrl = Effect.map(HttpServerRequest.HttpServerRequest, (request) =>
  Option.getOrElse(HttpServerRequest.toURL(request), () => new URL("https://hoodiez.dance/")),
);

/** The request body was not a JSON object. Handlers answer 400. */
class BadBody extends Data.TaggedError("BadBody")<{}> {}

const jsonBody = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap((request) => request.json),
  Effect.mapError(() => new BadBody()),
  Effect.flatMap((body) =>
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Effect.succeed(body as Record<string, unknown>)
      : Effect.fail(new BadBody()),
  ),
);
const badBody = () => Effect.succeed(json({ error: "Invalid request body." }, 400));

export default Cloudflare.Worker(
  "Site",
  Effect.gen(function* () {
    // Unset: the Worker is only on its workers.dev URL (for testing before cutover).
    const domain = yield* Config.option(Config.String("SITE_DOMAIN"));
    return {
      main: import.meta.url,
      assets: {
        directory: "./public",
        notFoundHandling: "404-page" as const,
        // "/" is filled in from KV; /_pages holds the raw templates.
        runWorkerFirst: ["/api/*", "/", "/_pages/*"],
      },
      domain: Option.match(domain, {
        onNone: () => undefined,
        onSome: (name) => ({ name, redirects: [`www.${name}`] }),
      }),
    };
  }),
  Effect.gen(function* () {
    const sheets: SheetsCredentials = {
      clientEmail: yield* Config.String("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
      privateKey: yield* Config.Redacted("GOOGLE_PRIVATE_KEY"),
      sheetId: yield* Config.String("GOOGLE_SHEET_ID"),
    };

    const content = yield* Cloudflare.KV.ReadNamespace(Content);
    // KV caches reads at the edge for 60s, so edits show up within a minute.
    const currentClass = content
      .get<ClassInfo>(CLASS_KEY, { type: "json", cacheTtl: 60 })
      .pipe(Effect.map((c) => c ?? DEFAULT_CLASS));
    const pastClasses = content
      .get<PastClass[]>(PAST_KEY, { type: "json", cacheTtl: 60 })
      .pipe(Effect.map((p) => p ?? DEFAULT_PAST));

    const createCheckout = yield* Stripe.CreateCheckoutSession();
    const getCheckout = yield* GetCheckoutSession();

    // Alchemy creates the Stripe webhook endpoint for this path and binds its
    // signing secret; the signature check happens before this runs.
    yield* Stripe.consumeEvents(
      "Payments",
      { events: [Stripe.CheckoutSessionCompleted], path: "/api/webhook" },
      Effect.fn(function* (event) {
        const session = event.object;
        const registrationId = session.metadata?.registrationId;
        if (!registrationId) {
          yield* Effect.logError("Webhook: session has no registrationId metadata");
          return;
        }
        const found = yield* markPaid(sheets, {
          registrationId,
          paymentIntent: typeof session.payment_intent === "string" ? session.payment_intent : "",
          amount: ((session.amount_total ?? 0) / 100).toFixed(2),
          paidAt: new Date().toISOString(),
        });
        if (!found) yield* Effect.logError(`Webhook: registrationId not in sheet: ${registrationId}`);
        // A Sheets failure dies here, so the webhook answers 500 and Stripe retries.
      }, Effect.orDie),
    );

    const checkout = Effect.gen(function* () {
      const body = yield* jsonBody;

      // Honeypot: only bots fill this hidden field. Pretend success.
      if (body._hp) return json({ url: "/thanks.html" });

      const cls = yield* currentClass;
      if (cls.status !== "open") return json({ error: "Registration for this class has closed." }, 400);

      for (const field of REQUIRED_FIELDS) {
        if (!body[field] && body[field] !== 0) {
          return json({ error: `Missing required field: ${field}` }, 400);
        }
      }
      if (body.liabilityAgreed !== true || body.medicalAgreed !== true || body.photoAgreed !== true) {
        return json({ error: "All waivers must be agreed to" }, 400);
      }
      if (typeof body.signature !== "string" || !body.signature.startsWith("data:image/")) {
        return json({ error: "Invalid signature" }, 400);
      }
      if (body.signerRole !== "self" && body.signerRole !== "guardian") {
        return json({ error: "Invalid signer role" }, 400);
      }

      // Write the registration BEFORE creating the Stripe session, so the
      // signature (too large for Stripe metadata) and PII land in the sheet.
      // Status starts "pending"; the webhook marks it paid.
      const registrationId = crypto.randomUUID();
      // Every field was checked above.
      const registration = { ...body, registrationId } as Registration;
      yield* appendRegistration(sheets, registration);

      const { origin } = yield* requestUrl;
      const session = yield* createCheckout({
        // Card only. `allowed_payment_method_types` only filters Stripe's
        // dynamic list and still showed Klarna/bank via Link. The generated
        // request type omits `payment_method_types`, but it is sent as-is.
        ...({ payment_method_types: ["card"] } as {}),
        // Link adds its own Bank and Klarna options on top of card-only.
        wallet_options: { link: { display: "never" } },
        customer_email: registration.email,
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: { name: className(cls), description: `${className(cls)} with Hoodiez. ${cls.level}, ages ${cls.ages}.` },
              unit_amount: cls.priceCents,
            },
            quantity: 1,
          },
        ],
        payment_intent_data: { description: paymentDescription(cls) },
        mode: "payment",
        success_url: `${origin}/thanks.html?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/#register`,
        // Only the registrationId goes to Stripe; PII stays in the sheet.
        metadata: { registrationId },
      });
      return json({ url: session.url });
    }).pipe(
      Effect.catchTag("BadBody", badBody),
      Effect.catchCause((cause) =>
        Effect.as(Effect.logError("Checkout error", cause), json({ error: "Failed to create checkout session" }, 500)),
      ),
    );

    const notify = Effect.gen(function* () {
      const body = yield* jsonBody;
      if (body._hp) return json({ ok: true });

      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) {
        return json({ error: "Please enter a valid email address." }, 400);
      }
      // Duplicates still report success, so the list's membership doesn't leak.
      yield* addToNotifyList(sheets, email);
      return json({ ok: true });
    }).pipe(
      Effect.catchTag("BadBody", badBody),
      Effect.catchCause((cause) =>
        Effect.as(Effect.logError("Notify error", cause), json({ error: "Could not add you right now. Please try again." }, 500)),
      ),
    );

    const verifySession = Effect.gen(function* () {
      const sessionId = (yield* requestUrl).searchParams.get("session_id");
      if (!sessionId) return json({ verified: false }, 400);
      const session = yield* getCheckout({ session: sessionId });
      return json({ verified: session.payment_status === "paid" });
    }).pipe(Effect.catchCause(() => Effect.succeed(json({ verified: false }, 400))));

    // Static files the Worker serves itself (the templates and the 404 page).
    const asset = (path: string) =>
      Effect.gen(function* () {
        const env = yield* WorkerEnvironment;
        const { origin } = yield* requestUrl;
        return (yield* Effect.promise(() => env.ASSETS.fetch(new URL(path, origin)))) as Response;
      });

    const homePage = Effect.gen(function* () {
      const [cls, past] = yield* Effect.all([currentClass, pastClasses], { concurrency: 2 });
      const template = yield* asset(`/_pages/${cls.status}`);
      const { origin } = yield* requestUrl;
      return HttpServerResponse.fromWeb(renderPage(template, cls, past, origin));
    }).pipe(Effect.orDie); // KV unreachable: a 500 beats showing a stale class.

    const notFoundPage = Effect.gen(function* () {
      const page = yield* asset("/404");
      return HttpServerResponse.fromWeb(new Response(page.body, { status: 404, headers: page.headers }));
    });

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { pathname } = yield* requestUrl;
        if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) return yield* homePage;
        if (pathname.startsWith("/_pages/")) return yield* notFoundPage;
        if (request.method === "GET" && pathname.startsWith("/media/")) {
          const media = yield* serveMedia(content, pathname.slice("/media/".length), request.headers["range"] ?? null).pipe(
            Effect.orDie,
          );
          return HttpServerResponse.fromWeb(media);
        }
        const route = `${request.method} ${pathname}`;
        if (route === "POST /api/checkout") return yield* checkout;
        if (route === "POST /api/notify") return yield* notify;
        if (route === "GET /api/verify-session") return yield* verifySession;
        return json({ error: "Not found" }, 404);
      }),
    };
  }).pipe(
    Effect.provide([
      Stripe.CreateCheckoutSessionHttp,
      GetCheckoutSessionHttp,
      Stripe.ConsumeEventsLive,
      Cloudflare.KV.ReadNamespaceBinding,
    ]),
  ),
);
