// Invitation secrets stay in the URL fragment and component memory, never query strings.
export function invitationToken(value: string): string {
  const token = value.trim();
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("This invitation link is incomplete or invalid. Ask your company administrator for a new link.");
  return token;
}

export function invitationLink(origin: string, token: string): string {
  const url = new URL("/business/invitation", origin);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("Invitation links require a secure website.");
  }
  url.hash = new URLSearchParams({token: invitationToken(token)}).toString();
  return url.toString();
}

export function tokenFromFragment(fragment: string): string {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  if (params.getAll("token").length !== 1) throw new Error("Open the complete invitation link supplied by your company administrator.");
  return invitationToken(params.get("token") || "");
}

import { classifyBusinessLogin, businessMfaProof, type BusinessLoginResponse, type BusinessLoginStep } from "./login-security";
import { resolveBusinessApiOrigin } from "./origin";

type Envelope = BusinessLoginResponse & { error?: {message?: string}; secret?: string; recoveryCodes?: string[]; data?: {membership?: {id?: string; status?: string}} };
type Challenge = Extract<BusinessLoginStep,{kind:"challenge"}>;
export type InvitationCredential = {kind:"password";email:string;password:string} | {kind:"challenge";challenge:Challenge;code:string;recovery:boolean};
export type InvitationStep = Challenge | Extract<BusinessLoginStep,{kind:"enrollment"}> | {kind:"accepted";accessToken:string};

function secureOrigin(apiUrl:string) {
  const base=resolveBusinessApiOrigin(apiUrl,undefined,process.env.NODE_ENV==="development");
  if(!base) throw new Error("CRUUZ Business authentication is not configured for a secure API.");
  return base;
}
async function responseBody(response: Response): Promise<Envelope> {
  try { return await response.json() as Envelope; }
  catch { throw new Error("The server returned an unreadable response. Check your membership before trying again."); }
}
async function post(base:string,path:string,body:unknown,request:typeof fetch,accessToken?:string) {
  const response=await request(base+path,{method:"POST",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",...(accessToken?{Authorization:"Bearer "+accessToken}:{})},body:JSON.stringify(body)});
  return {response,data:await responseBody(response)};
}

export async function advanceInvitation(input:{apiUrl:string;token:string;credential:InvitationCredential},request:typeof fetch=fetch,now:()=>number=Date.now):Promise<InvitationStep> {
  const token=invitationToken(input.token),base=secureOrigin(input.apiUrl),credential=input.credential;
  let body:unknown;
  if(credential.kind==="challenge"){
    if(now()>=credential.challenge.expiresAt)throw new Error("Authenticator challenge expired. Sign in again.");
    body=businessMfaProof(credential.challenge.challengeToken,credential.code,credential.recovery);
  }else{
    const email=credential.email.trim().toLowerCase();
    if(!email||!credential.password)throw new Error("Enter the invited email and your existing CRUUZ password.");
    body={identifier:email,password:credential.password};
  }
  const afterMfa=credential.kind==="challenge";
  const {response,data}=await post(base,afterMfa?"/auth/mfa/verify-login":"/auth/login",body,request);
  if(!response.ok)throw new Error(data.message||"Sign-in was not confirmed.");
  const step=classifyBusinessLogin(data,now(),afterMfa);
  if(step.kind==="blocked")throw new Error(step.message);
  if(step.kind!=="ready")return step;
  let acceptance;
  try { acceptance=await post(base,"/business-accounts/member-invitations/accept",{token},request,step.accessToken); }
  catch { throw new Error("The acceptance result could not be confirmed. Try signing in to the Business dashboard to check your membership before retrying."); }
  const result=acceptance.data;
  if(!acceptance.response.ok||result.success!==true)throw new Error(result.error?.message||result.message||"The invitation could not be accepted.");
  if(!result.data?.membership?.id||result.data.membership.status!=="ACTIVE")throw new Error("The server did not confirm an active membership. Check your Business dashboard before retrying.");
  return {kind:"accepted",accessToken:step.accessToken};
}

export async function enrollInvitationAuthenticator(apiUrl:string,accessToken:string,request:typeof fetch=fetch) {
  const {response,data}=await post(secureOrigin(apiUrl),"/auth/mfa/totp/enroll",{},request,accessToken);
  if(!response.ok||data.success!==true||!data.secret)throw new Error(data.message||"Authenticator setup could not be started.");
  return data.secret;
}
export async function confirmInvitationAuthenticator(apiUrl:string,accessToken:string,code:string,request:typeof fetch=fetch) {
  if(!/^\d{6}$/.test(code.trim()))throw new Error("Enter the six-digit authenticator code.");
  const {response,data}=await post(secureOrigin(apiUrl),"/auth/mfa/totp/confirm",{token:code.trim()},request,accessToken);
  if(!response.ok||data.success!==true)throw new Error(data.message||"Authenticator setup was not confirmed.");
  // Enrollment is not an authenticated acceptance. Sign in again with MFA.
  return Array.isArray(data.recoveryCodes)?data.recoveryCodes.filter(code=>typeof code==="string"&&code.length>0):[];
}

// Retained for callers that only support password-only authentication.
export async function acceptInvitationWithPassword(input:{apiUrl:string;token:string;email:string;password:string},request:typeof fetch=fetch):Promise<string> {
  const result=await advanceInvitation({apiUrl:input.apiUrl,token:input.token,credential:{kind:"password",email:input.email,password:input.password}},request);
  if(result.kind!=="accepted")throw new Error("Continue the authenticator verification before accepting the invitation.");
  return result.accessToken;
}

