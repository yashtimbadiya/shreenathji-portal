import type { JobWork, JobWorkItem } from '../types';

/** Round money at the smallest currency unit so totals do not drift from
 * JavaScript floating-point multiplication (for example 0.1 × 3). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Quantity fully accounted for after a job-work item returns from a vendor. */
export function getItemAccountedQuantity(item: Pick<JobWorkItem, 'receivedQuantity' | 'rejectedQuantity' | 'lossQuantity'>): number {
  return item.receivedQuantity + item.rejectedQuantity + item.lossQuantity;
}

/** Quantity that remains physically with the vendor and can still be received. */
export function getItemPendingQuantity(item: Pick<JobWorkItem, 'sentQuantity' | 'receivedQuantity' | 'rejectedQuantity' | 'lossQuantity'>): number {
  return Math.max(0, item.sentQuantity - getItemAccountedQuantity(item));
}

export function getJobSentQuantity(job: Pick<JobWork, 'items'>): number {
  return job.items.reduce((sum, item) => sum + item.sentQuantity, 0);
}

/** Good material returned to stock; rejected/lost quantities are intentionally excluded. */
export function getJobGoodReceivedQuantity(job: Pick<JobWork, 'items'>): number {
  return job.items.reduce((sum, item) => sum + item.receivedQuantity, 0);
}

export function getJobRejectedOrLostQuantity(job: Pick<JobWork, 'items'>): number {
  return job.items.reduce((sum, item) => sum + item.rejectedQuantity + item.lossQuantity, 0);
}

export function getJobPendingQuantity(job: Pick<JobWork, 'items'>): number {
  return job.items.reduce((sum, item) => sum + getItemPendingQuantity(item), 0);
}

/** Vendor work value: only accepted received quantity is payable. */
export function getJobReceivedValue(job: Pick<JobWork, 'items'>): number {
  return roundMoney(job.items.reduce(
    (sum, item) => sum + roundMoney(item.receivedQuantity * (item.rate ?? 0)),
    0,
  ));
}
