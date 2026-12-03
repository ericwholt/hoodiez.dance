// Alchemy's Stripe package ships CreateCheckoutSession but no read binding, so
// this adds one the same way theirs is built. It adds `checkout_sessions_read`
// to the Worker's restricted Stripe key.
import {
  GetCheckoutSession as getCheckoutSessionOp,
  type CheckoutSession,
  type GetCheckoutSessionError,
  type GetCheckoutSessionRequest,
} from "@distilled.cloud/stripe/stripe";
import { makeHttpStripeAccountBinding } from "@alchemy.run/stripe/StripeHttp";
import * as Binding from "alchemy/Binding";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import type * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export interface GetCheckoutSession extends Binding.Service<
  GetCheckoutSession,
  "Hoodiez.GetCheckoutSession",
  () => Effect.Effect<
    (
      request: GetCheckoutSessionRequest,
    ) => Effect.Effect<CheckoutSession, GetCheckoutSessionError, RuntimeContext>
  >
> {}

export const GetCheckoutSession = Binding.Service<GetCheckoutSession>(
  "Hoodiez.GetCheckoutSession",
);

export const GetCheckoutSessionHttp = Layer.effect(
  GetCheckoutSession,
  makeHttpStripeAccountBinding({
    tag: "Hoodiez.GetCheckoutSession",
    operation: getCheckoutSessionOp,
    permissions: ["checkout_sessions_read"],
  }),
);
