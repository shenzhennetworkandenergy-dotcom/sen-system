"use server";

import { redirect } from "next/navigation";
import { runProductCheckout, type EpsProductCheckoutState } from "@/lib/orders/run-product-checkout";
export type { EpsProductCheckoutState };

export async function checkoutProductWithEps(
  product: { id: string; slug: string },
  _previous: EpsProductCheckoutState,
  form: FormData,
): Promise<EpsProductCheckoutState> {
  const result = await runProductCheckout(product, form);
  if (result.redirectTo) redirect(result.redirectTo);
  return result;
}
