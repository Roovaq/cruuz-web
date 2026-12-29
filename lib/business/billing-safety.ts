export function validCompanyAmount(value: string): number | null {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 && amount <= 1000000 ? amount : null;
}

export function companyCheckoutUrl(value: unknown): string {
  if (typeof value !== "string") throw new Error("Checkout was not confirmed.");
  const url = new URL(value);
  if (url.origin !== "https://checkout.paystack.com" || url.username || url.password ||
      url.pathname === "/" || url.hash) throw new Error("Invalid Paystack checkout URL.");
  return url.href;
}

export function companyFundingStatus(payload: unknown, reference: string): "SUCCESS" | "PENDING" | "FAILED" {
  if (!payload || typeof payload !== "object") throw new Error("Payment verification was not confirmed.");
  const data = payload as {success?:boolean;transaction?: {reference?:unknown;purpose?:unknown;provider?:unknown;currency?:unknown;status?:unknown}};
  const tx = data.transaction;
  if (data.success !== true || !tx || tx.reference !== reference || tx.purpose !== "BUSINESS_TOPUP" ||
      tx.provider !== "PAYSTACK" || tx.currency !== "GHS" ||
      (tx.status !== "SUCCESS" && tx.status !== "PENDING" && tx.status !== "FAILED")) {
    throw new Error("This reference is not a confirmed company funding transaction.");
  }
  return tx.status;
}

export function companyStatementCell(value: unknown): string {
  let text=String(value??"");
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}

/** A browser-local recovery record, not a financial ledger or a credential. */

export type PendingRepayment = { amount: number; requestId: string };
type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function repaymentStorageKey(origin: string, companyId: string, memberId: string): string {
  if (!origin || !companyId || !memberId) throw new Error('Company repayment scope is unavailable.');
  return 'cruuz_company_repayment_v1:' + JSON.stringify([origin, companyId, memberId]);
}

export function readPendingRepayment(storage: StoragePort, key: string): PendingRepayment | null {
  const raw = storage.getItem(key);
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw);
    if (typeof data.amount === 'number' && validCompanyAmount(String(data.amount)) === data.amount &&
      typeof data.requestId === 'string' && uuid.test(data.requestId)) {
      return { amount: data.amount, requestId: data.requestId.toLowerCase() };
    }
  } catch { /* Do not discard an unreadable payment record. */ }
  throw new Error('An existing repayment recovery record cannot be read. Contact CRUUZ Finance before retrying.');
}

/** Never queue a second payment click behind a different tab's active operation. */
export async function withRepaymentLock<T>(locks: Pick<LockManager, 'request'>, key: string, work: () => Promise<T>): Promise<T> {
  return locks.request(key, {ifAvailable:true}, async lock => {
    if (!lock) throw new Error('Another tab is processing a company payment. Refresh the ledger before retrying.');
    return work();
  });
}

/** Caller holds the origin-scoped Web Lock. Persist before sending any request. */
export function prepareRepayment(storage: StoragePort, key: string, amount: number,
  expectedRequestId: string | null, createId: () => string): PendingRepayment {
  if (validCompanyAmount(String(amount)) !== amount) throw new Error('Invalid repayment amount.');
  const current = readPendingRepayment(storage, key);
  if (current) {
    if (current.requestId !== expectedRequestId || current.amount !== amount) {
      throw new Error('An existing repayment must be reconciled first. Refresh the billing view.');
    }
    return current;
  }
  if (expectedRequestId) throw new Error('The previous repayment state has changed. Refresh the ledger before making another payment.');
  const requestId = createId().toLowerCase();
  if (!uuid.test(requestId)) throw new Error('A secure repayment request ID could not be created.');
  const next = { amount, requestId };
  storage.setItem(key, JSON.stringify(next));
  const persisted = readPendingRepayment(storage, key);
  if (persisted?.requestId !== requestId || persisted.amount !== amount) {
    throw new Error('Repayment recovery could not be saved. No repayment was sent.');
  }
  return next;
}

/** Match the exact server-generated ledger reference, not just HTTP success. */
export async function confirmedRepayment(payload: unknown, companyId: string, pending: PendingRepayment): Promise<void> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([companyId, pending.requestId.toLowerCase()])));
  const reference = 'invoice_payment_v1_' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const row = payload as {id?: unknown;business_account_id?: unknown;kind?: unknown;amount?: unknown;reference?:unknown} | null;
  const amount = typeof row?.amount === 'number' || typeof row?.amount === 'string' ? validCompanyAmount(String(row.amount)) : null;
  if (typeof row?.id !== 'string' || !row.id || row.business_account_id !== companyId || row.kind !== 'INVOICE_PAYMENT' ||
    amount !== pending.amount || row.reference !== reference) {
    throw new Error('Repayment has not been reconciled with the company ledger. Retry the stored request only.');
  }
}

export function clearConfirmedRepayment(storage: StoragePort, key: string, pending: PendingRepayment): void {
  const current = readPendingRepayment(storage, key);
  if (current?.requestId !== pending.requestId || current.amount !== pending.amount) {
    throw new Error('Repayment recovery state changed. Refresh the ledger.');
  }
  storage.removeItem(key);
  if (readPendingRepayment(storage, key) !== null) throw new Error('Repayment recovery could not be cleared. Retry the same request only.');
}
