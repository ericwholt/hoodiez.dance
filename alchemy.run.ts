import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Stripe from "@alchemy.run/stripe";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import Admin from "./src/admin/worker.ts";
import Site from "./src/worker.ts";

export default Alchemy.Stack(
  "Hoodiez",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Stripe.providers()),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const site = yield* Site;
    const admin = yield* Admin;
    return { url: site.url, admin: admin.url };
  }),
);
