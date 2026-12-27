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
