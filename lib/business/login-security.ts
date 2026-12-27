export type BusinessLoginResponse = {
  success?: boolean;
  message?: string;
  accessToken?: string;
  mfaRequired?: boolean;
  mfaEnrollmentRequired?: boolean;
  mustChangePassword?: boolean;
  challengeToken?: string;
  challengeExpiresInSeconds?: number;
  session?: { mfaVerified?: boolean };
};

export type BusinessLoginStep =
  | { kind: "blocked"; message: string }
  | { kind: "challenge"; challengeToken: string; expiresAt: number }
  | { kind: "enrollment"; accessToken: string }
  | { kind: "ready"; accessToken: string };

export function classifyBusinessLogin(data: BusinessLoginResponse | null, now: number, afterMfa = false): BusinessLoginStep {
  if (data?.success !== true) return { kind: "blocked", message: data?.message || "Sign-in was not confirmed." };
  if (data.mustChangePassword) return { kind: "blocked", message: "Change your password using the password recovery link before signing in." };
  if (afterMfa && (data.mfaRequired || data.mfaEnrollmentRequired || data.session?.mfaVerified !== true)) {
    return { kind: "blocked", message: "Authenticator verification was not confirmed. Sign in again." };
  }
  if (data.mfaRequired) {
    if (typeof data.challengeToken !== "string" || data.challengeToken.length < 20 ||
        typeof data.challengeExpiresInSeconds !== "number" || !Number.isFinite(data.challengeExpiresInSeconds) ||
        data.challengeExpiresInSeconds <= 0) return { kind: "blocked", message: "Authenticator challenge is unavailable. Sign in again." };
    return { kind: "challenge", challengeToken: data.challengeToken, expiresAt: now + data.challengeExpiresInSeconds * 1000 };
  }
  if (typeof data.accessToken !== "string" || !data.accessToken.trim()) return { kind: "blocked", message: "No access credential was returned." };
  if (data.mfaEnrollmentRequired) return { kind: "enrollment", accessToken: data.accessToken };
  return { kind: "ready", accessToken: data.accessToken };
}

export function businessMfaProof(challengeToken: string, code: string, recovery: boolean) {
  const value = code.trim();
  if (recovery ? !/^[a-fA-F0-9]{5}-?[a-fA-F0-9]{5}$/.test(value) : !/^\d{6}$/.test(value)) {
    throw new Error(recovery ? "Enter a valid recovery code." : "Enter the six-digit authenticator code.");
  }
  return recovery ? { challengeToken, recoveryCode: value } : { challengeToken, token: value };
}
