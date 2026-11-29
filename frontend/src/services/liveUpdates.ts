import { useEffect, useRef } from 'react';

// Visible-tab polling, with a shared event for successful writes in the same tab.
export const WORKSPACE_UPDATED='voltgo:workspace-updated';
export function notifyWorkspaceUpdated(){window.dispatchEvent(new Event(WORKSPACE_UPDATED));}
export function useLiveRefresh(refresh:()=>Promise<unknown>,enabled=true,interval=15000){
  const latest=useRef(refresh);
  latest.current=refresh;
  useEffect(()=>{
    if(!enabled)return;
    let running=false,active=true,pending=false;
    async function tick(){
      if(!active||document.hidden)return;
      if(running){pending=true;return;}
      running=true;
      try{await latest.current();}catch{/* Page owns its error state. */}
      finally{running=false;if(pending&&active){pending=false;void tick();}}
    }
    const timer=window.setInterval(()=>void tick(),interval);
    const onChange=()=>{void tick();};
    document.addEventListener('visibilitychange',onChange);
    window.addEventListener(WORKSPACE_UPDATED,onChange);
    return()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',onChange);window.removeEventListener(WORKSPACE_UPDATED,onChange);};
  },[enabled,interval]);
}
export function statusTone(status:string){
  if(['ACTIVE','COMPLETED','RESOLVED','REDEEMED'].includes(status))return 'bg-emerald-50 text-emerald-800';
  if(['PENDING','OPEN','SCHEDULED','RESERVED','MAINTENANCE','CHARGING'].includes(status))return 'bg-amber-50 text-amber-800';
  if(['CONFIRMED','RENTING','IN_PROGRESS','IN_TRANSIT'].includes(status))return 'bg-sky-50 text-sky-800';
  if(['CANCELLED','EXPIRED','INACTIVE'].includes(status))return 'bg-rose-50 text-rose-800';
  return 'bg-slate-100 text-slate-700';
}
export function iconTone(icon:string){
  if(['map','store','car','truck'].includes(icon))return 'bg-sky-50 text-sky-700';
  if(['battery','wrench','clock'].includes(icon))return 'bg-amber-50 text-amber-800';
  if(['clipboard','users','user','calendar','receipt'].includes(icon))return 'bg-violet-50 text-violet-700';
  if(icon==='alert')return 'bg-rose-50 text-rose-700';
  if(['chart','shield'].includes(icon))return 'bg-teal-50 text-teal-800';
  return 'bg-emerald-50 text-emerald-700';
}
