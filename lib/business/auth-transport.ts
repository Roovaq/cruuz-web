import { BUSINESS_API_ORIGIN } from "./origin";
export type BusinessAuthPath="/auth/login"|"/auth/mfa/verify-login"|"/auth/mfa/totp/enroll"|"/auth/mfa/totp/confirm"|"/business-accounts/me";
const paths=new Set<BusinessAuthPath>(["/auth/login","/auth/mfa/verify-login","/auth/mfa/totp/enroll","/auth/mfa/totp/confirm","/business-accounts/me"]);
export async function businessAuthRequest<T>(path:BusinessAuthPath,options:RequestInit={},callerSignal?:AbortSignal,timeoutMs=20000):Promise<{ok:boolean;status:number;data:T|null}>{
 if(!BUSINESS_API_ORIGIN||!paths.has(path))throw new Error("Business authentication is not configured.");
 const method=path==="/business-accounts/me"?"GET":"POST";
 if((options.method||"GET").toUpperCase()!==method)throw new Error("Invalid sign-in request method.");
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 if(callerSignal?.aborted)cancel();else callerSignal?.addEventListener("abort",cancel,{once:true});
 let stop:()=>void=()=>{};
 const timer=setTimeout(cancel,timeoutMs);
 try{
  controller.signal.throwIfAborted();
  const stopped=new Promise<never>((_,reject)=>{stop=()=>reject(new Error("Sign-in request ended. Sign in again."));controller.signal.addEventListener("abort",stop,{once:true});});
  const operation=(async()=>{
   const response=await fetch(BUSINESS_API_ORIGIN+path,{...options,cache:"no-store",redirect:"error",credentials:"omit",signal:controller.signal});
   const raw=await response.text();
   controller.signal.throwIfAborted();
   let data:T|null=null;try{data=raw?JSON.parse(raw) as T:null;}catch{/* Invalid response cannot authorize sign-in. */}
   return {ok:response.ok,status:response.status,data};
  })();
  return await Promise.race([operation,stopped]);
 }finally{clearTimeout(timer);controller.signal.removeEventListener("abort",stop);callerSignal?.removeEventListener("abort",cancel);}
}
