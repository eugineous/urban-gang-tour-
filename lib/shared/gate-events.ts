// Admission and sales have different lifecycles. Pausing sales does not
// invalidate existing tickets. A postponement must stop admission.
export const tourGateStatuses:readonly string[]=['published','ongoing','sold_out','sales_paused','rescheduled'];
export const marketplaceGateStatuses:readonly string[]=['published'];
