import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppIcon } from '../../components/AppIcon';
import { api } from '../../services/api';
import { notifyWorkspaceUpdated, useLiveRefresh, iconTone } from '../../services/liveUpdates';
import { useAuth } from '../auth/AuthContext';

type Notice={id:number;type:string;title:string;message:string;relatedBookingId:number|null;readAt:string|null;createdAt:string};
function errorText(error:unknown){const m=(error as {response?:{data?:{message?:string|string[]}}})?.response?.data?.message;return Array.isArray(m)?m.join(', '):m||'Không thể tải thông báo.';}
function category(type:string){const t=type.toUpperCase();return /PAYMENT|DEPOSIT|REFUND|SEPAY/.test(t)?{icon:'receipt',label:'Thanh toán',tone:'bg-sky-50 text-sky-700'}:/BATTERY|SWAP/.test(t)?{icon:'battery',label:'Đổi pin',tone:iconTone('battery')}:/ISSUE|SUPPORT/.test(t)?{icon:'alert',label:'Sự cố',tone:iconTone('alert')}:/BOOKING|RENT|HANDOVER/.test(t)?{icon:'clipboard',label:'Đơn thuê',tone:iconTone('clipboard')}:/TRANSFER/.test(t)?{icon:'truck',label:'Điều chuyển',tone:iconTone('truck')}:{icon:'bell',label:'Hệ thống',tone:'bg-slate-100 text-slate-600'};}
function day(value:string){const d=new Date(value),now=new Date(),yesterday=new Date();yesterday.setDate(now.getDate()-1);return d.toDateString()===now.toDateString()?'Hôm nay':d.toDateString()===yesterday.toDateString()?'Hôm qua':d.toLocaleDateString('vi-VN');}
export function NotificationsPage(){
 const {user}=useAuth();const [items,setItems]=useState<Notice[]>([]),[count,setCount]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[filter,setFilter]=useState<'all'|'unread'>('all'),[selected,setSelected]=useState<Notice|null>(null);
 const sequence=useRef(0),locked=useRef(false);
 const load=useCallback(async(silent=false)=>{
  if(locked.current)return;
  const version=++sequence.current;if(!silent)setLoading(true);
  try{const [list,total]=await Promise.all([api.get('/notifications'),api.get('/notifications/unread-count')]);if(version===sequence.current){setItems(Array.isArray(list.data)?list.data:[]);setCount(Number(total.data||0));setError('');}}
  catch(e){if(version===sequence.current)setError(errorText(e));}
  finally{if(version===sequence.current)setLoading(false);}
 },[]);
 useEffect(()=>{void load();return()=>{sequence.current+=1;};},[load,user?.id]);
 useLiveRefresh(()=>load(true),!busy);
 async function mark(item?:Notice){
  if(locked.current||item?.readAt)return;
  locked.current=true;sequence.current+=1;setBusy(true);setError('');
  try{if(item){const {data}=await api.patch('/notifications/'+item.id+'/read');setItems(old=>old.map(n=>n.id===item.id?data:n));setSelected(old=>old?.id===item.id?data:old);}else{await api.patch('/notifications/read-all');setItems(old=>old.map(n=>({...n,readAt:n.readAt||new Date().toISOString()})));}
   notifyWorkspaceUpdated();
  }catch(e){setError(errorText(e));}
  finally{locked.current=false;setBusy(false);}
  await load(true);
 }
 const visible=items.filter(n=>filter==='all'||!n.readAt);
 const detail=selected&&(items.find(n=>n.id===selected.id)||selected);
 const role=user?.role;
 return <section className="container-page max-w-5xl space-y-4 py-5 sm:py-7">
  <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Thông báo</h1><p className="mt-1 text-sm text-slate-500">{count} chưa đọc · Tự cập nhật mỗi 15 giây</p></div><button disabled={busy||!count} onClick={()=>void mark()} className="btn-outline disabled:opacity-40">Đọc tất cả</button></header>
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {detail?<article className="panel space-y-3 p-4 sm:p-5"><button className="inline-flex items-center gap-2 text-sm font-bold text-emerald-700" onClick={()=>setSelected(null)}><AppIcon name="arrow-left" size={16}/> Tất cả thông báo</button><div className="flex items-center gap-3"><span className={'rounded-xl p-3 '+category(detail.type).tone}><AppIcon name={category(detail.type).icon} size={22}/></span><div><p className="text-xs text-slate-500">{category(detail.type).label} · {new Date(detail.createdAt).toLocaleString('vi-VN')}</p><h2 className="mt-1 font-bold text-slate-900">{detail.title}</h2></div></div><p className="whitespace-pre-wrap break-words border-t border-slate-100 pt-3 text-sm leading-6 text-slate-700">{detail.message}</p>{detail.relatedBookingId!==null&&<Link className="btn-outline" to={role==='CUSTOMER'?'/bookings/my/'+detail.relatedBookingId:'/operations/bookings/'+detail.relatedBookingId+'/payments'}>Xem đơn #{detail.relatedBookingId}{role!=='CUSTOMER'?' · thanh toán':''}</Link>}</article>:
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex gap-2 border-b border-slate-100 p-2">{(['all','unread'] as const).map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)} className={'rounded-lg px-3 py-2 text-xs font-bold '+(filter===f?'bg-emerald-100 text-emerald-800':'text-slate-600 hover:bg-slate-100')}>{f==='all'?'Tất cả':'Chưa đọc ('+count+')'}</button>)}</div>
  {loading?<p role="status" className="p-6 text-sm text-slate-500">Đang tải...</p>:!visible.length?<p className="p-6 text-sm text-slate-500">{error?'Chưa tải được dữ liệu.':filter==='unread'?'Không có thông báo chưa đọc trong danh sách.':'Chưa có thông báo.'}</p>:visible.map((n,i)=>{const cat=category(n.type);return <div key={n.id}>{(i===0||day(n.createdAt)!==day(visible[i-1].createdAt))&&<h2 className="bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-500">{day(n.createdAt)}</h2>}<button disabled={busy} onClick={()=>{setSelected(n);if(!n.readAt)void mark(n);}} className={'flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2 text-left hover:bg-slate-50 '+(!n.readAt?'bg-sky-50/60':'')}><span className={'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg '+cat.tone}><AppIcon name={cat.icon} size={18}/></span><span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className={'min-w-0 flex-1 truncate text-sm '+(!n.readAt?'font-bold text-slate-900':'font-medium text-slate-700')}>{n.title}</span><time className="shrink-0 text-[11px] text-slate-500">{new Date(n.createdAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}</time></span><span className="block truncate text-xs text-slate-500">{n.message}</span></span>{!n.readAt&&<span aria-label="Chưa đọc" className="h-2 w-2 shrink-0 rounded-full bg-rose-500"/>}</button></div>;})}
  {items.length>=100&&<p className="p-3 text-center text-xs text-slate-500">Hiển thị 100 thông báo gần nhất.</p>}</div>}
 </section>;
}
