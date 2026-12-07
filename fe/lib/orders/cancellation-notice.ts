import type { AdminOrder } from "@/lib/api/admin-orders";

type CancellationContext = Pick<
  AdminOrder,
  "status" | "shippingFulfillmentMode" | "shipment"
>;

export type CancellationNotice =
  | { type: "REQUEST_CARRIER_CANCEL"; provider: "GHN" | "AHAMOVE" }
  | { type: "CARRIER_ALREADY_CANCELLED"; provider: "GHN" | "AHAMOVE" }
  | { type: "MANUAL_EXTERNAL" };

export function getCancellationNotice(
  order: CancellationContext,
): CancellationNotice | null {
  if (order.status !== "CONFIRMED") return null;

  const shipment = order.shipment;
  if (
    shipment?.externalId &&
    (shipment.provider === "GHN" || shipment.provider === "AHAMOVE")
  ) {
    const cancelled = ["CANCEL", "CANCELLED", "CANCELED"].includes(
      shipment.status.trim().toUpperCase(),
    );
    return cancelled
      ? { type: "CARRIER_ALREADY_CANCELLED", provider: shipment.provider }
      : { type: "REQUEST_CARRIER_CANCEL", provider: shipment.provider };
  }

  return order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
    ? { type: "MANUAL_EXTERNAL" }
    : null;
}
