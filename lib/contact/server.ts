type ContactConfig = { key?: string; from?: string; to?: string; deletionOnly?: boolean; syntheticOnly?: boolean; siteOrigin?: string; intakeUrl?: string; intakeSecret?: string };
const subjects = new Set([
  "General Enquiry", "Join CRUUZ Launch List", "Customer Support",
  "Business Enquiry", "Driver Enquiry", "Safety Concern",
]);
const attempts = new Map<string, { count: number; until: number }>();

function reply(status: number, message: string, ok = false) {
  return Response.json({ ok, message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function readBody(request: Request) {
  if (!request.body) throw new Error("Invalid body");
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16384) { await reader.cancel(); throw new Error("Body too large"); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

/** Provider acceptance only. Does not assert delivery to the CRUUZ mailbox. */
export async function handleContact(request: Request, config: ContactConfig, send: typeof fetch = fetch) {
  if (request.method !== "POST") return reply(405, "Use the contact form to submit a message.");
  const origin = request.headers.get("origin");
  if (!origin || origin !== (config.siteOrigin || new URL(request.url).origin)) return reply(403, "Please submit from the CRUUZ website.");
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return reply(415, "Invalid message format.");
  }
  const id = request.headers.get("idempotency-key") || "";
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)) {
    return reply(400, "Reload the contact form and try again.");
  }
  // Best-effort per-instance throttling. The deployment firewall must also limit
  // this public endpoint: instances do not share this map.
  const now = Date.now();
  for (const [ip, state] of attempts) if (state.until <= now) attempts.delete(ip);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const state = attempts.get(ip) || { count: 0, until: now + 10 * 60_000 };
  if (state.count >= 5 || (!attempts.has(ip) && attempts.size >= 5000)) return reply(429, "Please wait before sending another message.");
  state.count++; attempts.set(ip, state);

  let body;
  try { body = await readBody(request); } catch { return reply(400, "Check the form and shorten your message if necessary."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, "Invalid message.");
  const limits: Record<string, number> = { name: 120, email: 254, phone: 40, subject: 60, message: 5000, website: 200 };
  for (const [field, limit] of Object.entries(limits)) {
    if (typeof body[field] !== "string" || body[field].length > limit) return reply(400, "Check the form fields and message length.");
  }
  if (body.website.trim()) return reply(400, "The message could not be submitted.");
  const name = body.name.trim(), email = body.email.trim(), phone = body.phone.trim();
  const subject = body.subject.trim(), message = body.message.trim();
  if (!name || !message || !(config.deletionOnly ? subject === "Account and Data Deletion" : subjects.has(subject)) || /[\r\n\x00]/.test(name + email + phone) ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return reply(400, "Enter a valid name, email, subject and message.");

  if (config.deletionOnly && !/^Permanent account and associated data deletion requested\. Account type: (Rider|Driver|Both)$/.test(message)) return reply(400, "Invalid deletion request.");

  if (config.deletionOnly) {
    // This guard is enabled only on the dedicated hosted acceptance branch.
    if (config.syntheticOnly && (!["Synthetic Gateway Acceptance", "Different Synthetic Claim"].includes(name) ||
        email !== "privacy-smoke@example.invalid" || phone !== "")) {
      return reply(403, "Staging only. Use the specified synthetic test details.");
    }
    try {
      const url = new URL(config.intakeUrl || "");
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/internal/privacy-intake" || !config.intakeSecret || config.intakeSecret.length < 32) return reply(503, "Online intake is unavailable. Contact support@cruuz.org.");
      const role = message.split("Account type: ")[1];
      const result = await send(url, {
        method: "POST", redirect: "error",
        headers: { "Authorization": "Bearer " + config.intakeSecret, "Content-Type": "application/json" },
        body: JSON.stringify({id, role, name, email, phone}),
        signal: AbortSignal.timeout(10000),
      });
      const confirmation = await result.json();
      if (!result.ok || confirmation?.ok !== true || confirmation.reference !== id) return reply(502, "Request storage could not be confirmed. Retry or contact support.");
      return reply(200, "Your unverified request has been recorded.", true);
    } catch { return reply(503, "Request storage could not be confirmed. Retry or contact support."); }
  }

  const key = config.key?.trim(), from = config.from?.trim(), to = config.to?.trim();
  if (!key || !from || !to || /[\r\n]/.test(from + to) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)) {
    return reply(503, "The contact form is temporarily unavailable. Please use the email or phone contacts shown on this page.");
  }
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `cruuz-web-contact/${id}` },
      body: JSON.stringify({ from, to: [to], reply_to: email, subject: `CRUUZ website: ${subject}`,
        text: `Reference: ${id}\nName: ${name}\nEmail: ${email}\nPhone: ${phone || "Not provided"}\nSubject: ${subject}\n\n${message}` }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return reply(502, "Your message was not confirmed. Please contact CRUUZ by email or phone before trying again.");
    const result = await response.json();
    if (typeof result?.id !== "string" || !result.id.trim()) return reply(502, "We could not confirm your submission. Please contact CRUUZ by email or phone before trying again.");
    return reply(200, "Your message has been submitted to CRUUZ.", true);
  } catch {
    // No blind retry: a timeout can occur after the provider accepts the email.
    return reply(502, "We could not confirm your submission. Please contact CRUUZ by email or phone before trying again.");
  }
}

const deletionStatuses = new Set(["REQUESTED","UNDER_REVIEW","WAITING_FOR_CUSTOMER","ON_HOLD","PROCESSING"]);

export async function handleDeletionStatus(request: Request, config: ContactConfig, send: typeof fetch = fetch) {
  const origin = request.headers.get("origin");
  if (request.method !== "POST" || !origin || origin !== (config.siteOrigin || new URL(request.url).origin))
    return reply(403, "Use the CRUUZ website to check your status.");
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return reply(415, "Invalid request format.");
  let code: unknown;
  try { code = (await readBody(request))?.code; }
  catch { return reply(400, "Enter your private status code."); }
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(code))
    return reply(400, "Enter your private status code.");

  try {
    const url = new URL(config.intakeUrl || "");
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
        || url.pathname !== "/internal/privacy-intake" || !config.intakeSecret || config.intakeSecret.length < 32)
      return reply(503, "Online status is unavailable. Contact support@cruuz.org.");
    url.pathname += "/status";
    const result = await send(url, {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Authorization": "Bearer " + config.intakeSecret, "Content-Type": "application/json" },
      body: JSON.stringify({code}), signal: AbortSignal.timeout(10000),
    });
    if (result.status === 404) return reply(404, "Status code not found. Check the code or contact support@cruuz.org.");
    if (!result.ok) return reply(503, "Could not check status. Try again or contact support@cruuz.org.");
    const confirmation = await result.json();
    if (confirmation?.ok !== true || !deletionStatuses.has(confirmation.status)
        || typeof confirmation.updatedAt !== "string" || !Number.isFinite(Date.parse(confirmation.updatedAt)))
      return reply(502, "Could not confirm the request status.");
    return Response.json({ok:true,status:confirmation.status,updatedAt:confirmation.updatedAt},
      {headers:{"Cache-Control":"no-store"}});
  } catch {
    return reply(503, "Could not check status. Try again or contact support@cruuz.org.");
  }
}
