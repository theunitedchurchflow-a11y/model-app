import type { Actor } from "../../../shared/http/request";
import type { AiFeature } from "./features";

export interface AiCharge {
  /** Takes what the finished request really used, never more than is left. Returns how much was taken. Never throws. */
  settle(tokens: number): Promise<number>;
}

/** Asked before a request, and settled only after it succeeds, so that a failed request costs nothing. */
export interface AiCreditCharger {
  /** Null when AI is not metered. Throws `no_credits` when the balance is empty. */
  charge(actor: Actor, feature: AiFeature): Promise<AiCharge | null>;
  statusFor(actor: Actor): Promise<{ balance: number } | null>;
}
