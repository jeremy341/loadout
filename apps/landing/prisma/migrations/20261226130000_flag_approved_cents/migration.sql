-- The most an owner or fulfilment lead approved spending, in US cents, on a "flag_cleared" event. Null on every other event, and on
-- approvals made before the amount was recorded: those approve nothing over the budget, so the order is flagged again if needed.
ALTER TABLE "OrderStatusEvent" ADD COLUMN "approvedCents" INTEGER;
