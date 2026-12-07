-- GHN API/webhook status codes are lowercase snake_case. Normalize statuses
-- already received in uppercase while preserving internal shipment states.
UPDATE "order_shipments"
SET "status" = LOWER("status")
WHERE "provider" = 'GHN'
  AND LOWER("status") IN (
    'ready_to_pick', 'picking', 'money_collect_picking', 'picked', 'storing',
    'sorting', 'transporting', 'delivering', 'money_collect_delivering',
    'delivered', 'delivery_fail', 'waiting_to_return', 'return',
    'return_transporting', 'return_sorting', 'returning', 'return_fail',
    'returned', 'cancel', 'exception', 'lost', 'damage', 'scrap'
  )
  AND "status" <> LOWER("status");
