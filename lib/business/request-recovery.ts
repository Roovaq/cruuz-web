type StorageAccess = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export type PendingRequest<T> = {requestId:string; body:T};
export function recoveryKey(company:string,user:string,kind:'booking'|'repay') {
  return 'cruuz_business_pending_v1:'+JSON.stringify([company,user,kind]);
}
export function readPending<T>(storage:StorageAccess,key:string):PendingRequest<T>[] {
  const raw=storage.getItem(key);
  if(raw===null)return [];
  const parsed:unknown=JSON.parse(raw);
  if(!Array.isArray(parsed)||parsed.some(row=>!row||typeof row!=='object'||typeof row.requestId!=='string'||!('body' in row)))throw new Error('Pending request recovery is unavailable. Review existing company records before retrying.');
  return parsed as PendingRequest<T>[];
}
export function rememberPending<T>(storage:StorageAccess,key:string,body:T,uuid:()=>string):PendingRequest<T> {
  const requests=readPending<T>(storage,key);
  const previous=requests.find(row=>JSON.stringify(row.body)===JSON.stringify(body));
  if(previous)return previous;
  if(requests.length>=20)throw new Error('Review pending requests before starting another.');
  const next={requestId:uuid(),body};
  storage.setItem(key,JSON.stringify([...requests,next]));
  return next;
}
export function confirmPending(storage:StorageAccess,key:string,id:string) {
  const next=readPending<unknown>(storage,key).filter(row=>row.requestId!==id);
  if(next.length)storage.setItem(key,JSON.stringify(next));else storage.removeItem(key);
}
