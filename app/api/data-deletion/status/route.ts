import { handleDeletionStatus } from "@/lib/contact/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleDeletionStatus(request, {
    siteOrigin: process.env.PRIVACY_SITE_ORIGIN?.trim(),
    intakeUrl: process.env.PRIVACY_INTAKE_URL,
    intakeSecret: process.env.PRIVACY_INTAKE_SECRET,
  });
}
