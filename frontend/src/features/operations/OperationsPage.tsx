import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState, LoadingState, money, SectionHeading, timeText } from '../../components/Brand';
import { AppIcon } from '../../components/AppIcon';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { api } from '../../services/api';
import { notifyWorkspaceUpdated, statusTone, useLiveRefresh } from '../../services/liveUpdates';
import { useAuth } from '../auth/AuthContext';

type CalendarEvent = { type:'BOOKING'|'MAINTENANCE'; id:number; vehicleId:number; vehicleCode:string; model:string; stationName:string; customerName:string; title:string; status:string; start:string; end:string|null };
function localDateInput(date:Date) { const offset=date.getTimezoneOffset(); return new Date(date.getTime()-offset*60000).toISOString().slice(0,10); }
type ShiftState = { active: boolean; latest?: { action: string; createdAt: string; details?: string | null } | null };
type Booking = {
  id: number; status: string; pickupAt: string; returnAt: string; preferredPaymentMethod?: 'CASH'|'TRANSFER'|'SEPAY';
  rentalAmount: string; depositSnapshot: string; cancellationFeeAmount?:string; cancellationType?:string|null;
  customer?: { fullName: string; email: string };
  vehicle?: { code: string; model?: { name: string; brand: string }; station?: { name: string } };
};
const statuses: Record<string,string> = { PENDING:'Chờ xác nhận', CONFIRMED:'Đã xác nhận', RENTING:'Đang thuê', COMPLETED:'Hoàn thành', CANCELLED:'Đã hủy', EXPIRED:'Hết hạn' };
const apiError = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || 'Thao tác chưa thành công. Vui lòng thử lại.';
};
export function OperationsPage({section='overview',fixedStatus}:{section?:'overview'|'shift'|'calendar'|'bookings';fixedStatus?:'PENDING'|'CONFIRMED'|'RENTING'}) {
  const { user } = useAuth();
  const navigate=useNavigate();
  const [searchParams,setSearchParams]=useSearchParams();
  const filter=fixedStatus||searchParams.get('status')||'ALL';
  const setFilter=(value:string)=>setSearchParams(value==='ALL'?{}:{status:value});
  const {handoverBookingId,handoverKind}=useParams();
  const handover=handoverBookingId&&['pickup','return'].includes(handoverKind||'')?{id:Number(handoverBookingId),kind:handoverKind as 'pickup'|'return'}:null;
  function setHandover(value:{id:number;kind:'pickup'|'return'}|null){navigate(value?'/operations/handover/'+value.id+'/'+value.kind:'/operations/bookings');}
  const [items,setItems] = useState<Booking[]>([]);
  const [shift,setShift] = useState<ShiftState>({active:false});
  const [shiftLoading,setShiftLoading] = useState(false);
  const [shiftSaving,setShiftSaving] = useState(false);
  const [shiftError,setShiftError] = useState('');
  const [shiftMessage,setShiftMessage] = useState('');
  const [shiftSummary,setShiftSummary] = useState('');
  const [shiftPending,setShiftPending] = useState('');
  const [shiftVehicles,setShiftVehicles] = useState('0');
  const [shiftBatteries,setShiftBatteries] = useState('0');
  const [shiftChecks,setShiftChecks] = useState<string[]>([]);
  const [calendar,setCalendar] = useState<CalendarEvent[]>([]);
  const [calendarFrom,setCalendarFrom] = useState(()=>localDateInput(new Date()));
  const [calendarTo,setCalendarTo] = useState(()=>localDateInput(new Date(Date.now()+6*86_400_000)));
  const [calendarLoading,setCalendarLoading] = useState(false);
  const [calendarError,setCalendarError] = useState('');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState<number | null>(null);
  const [actionDialog,setActionDialog] = useState<{type:'confirm'|'no-show';id:number}|null>(null);
  const [battery,setBattery] = useState('80');
  const [odometer,setOdometer] = useState('');
  const [condition,setCondition] = useState('Xe hoạt động bình thường');
  const [checkedItems,setCheckedItems] = useState<string[]>([]);
  const [damageNotes,setDamageNotes] = useState('');
  const [requiresMaintenance,setRequiresMaintenance] = useState(false);
  const [photoUrlsText,setPhotoUrlsText] = useState('');
  const inspectionItems = [
    ['BODY','Thân vỏ, khung và yếm xe'],['LIGHTS','Đèn trước, đèn sau và xi-nhan'],
    ['BRAKES','Phanh trước và phanh sau'],['TIRES','Lốp và vành xe'],
    ['MIRRORS','Gương và tay lái'],['HORN','Còi và công tắc'],
    ['BATTERY','Pin và cổng sạc'],['CHARGER','Bộ sạc và phụ kiện'],['KEYS','Chìa khóa / khóa xe'],
  ] as const;
  const request=useRef(0);
  const load = useCallback(async (silent = false) => {
    const version=++request.current;
    if (!silent) setLoading(true);
    try { const { data } = await api.get('/bookings/operations'); if(version===request.current){setItems(Array.isArray(data) ? data : data?.items ?? []);setError('');} }
    catch(e) { if(version===request.current)setError(apiError(e)); }
    finally { if(version===request.current)setLoading(false); }
  }, []);
  const showQueue=!handover&&(section==='overview'||section==='bookings');
  useEffect(()=>{if(showQueue)void load();return()=>{request.current+=1;};},[load,showQueue]);
  useLiveRefresh(()=>load(true),showQueue&&busy===null&&!actionDialog);
  useEffect(() => {
    if (user?.role !== 'STAFF'||section!=='shift') return;
    let mounted = true;
    setShiftLoading(true);
    api.get('/staff/shifts/me').then(({data}) => { if (mounted) setShift(data); })
      .catch(e => { if (mounted) setShiftError(apiError(e)); })
      .finally(() => { if (mounted) setShiftLoading(false); });
    return () => { mounted = false; };
  }, [user?.role,section]);
  async function submitShift(event: React.FormEvent) {
    event.preventDefault();
    const vehicleCount=Number(shiftVehicles), batteryCount=Number(shiftBatteries);
    if (!shiftSummary.trim() || shiftSummary.trim().length<3) { setShiftError('Vui lòng ghi nội dung bàn giao ít nhất 3 ký tự.'); return; }
    if (!Number.isInteger(vehicleCount)||vehicleCount<0||!Number.isInteger(batteryCount)||batteryCount<0) { setShiftError('Số lượng xe và pin phải là số nguyên không âm.'); return; }
    setShiftSaving(true); setShiftError(''); setShiftMessage('');
    try {
      const {data}=await api.post('/staff/shifts/'+(shift.active?'end':'start'), { summary:shiftSummary.trim(), pendingTasks:shiftPending.trim()||undefined, checklist:shiftChecks, vehicleCount, batteryCount });
      setShift(data); setShiftMessage(shift.active?'Đã kết thúc ca và lưu biên bản bàn giao.':'Đã bắt đầu ca làm việc.');
      setShiftSummary(''); setShiftPending(''); setShiftChecks([]); setShiftVehicles('0'); setShiftBatteries('0');
    } catch(e) { setShiftError(apiError(e)); }
    finally { setShiftSaving(false); }
  }
  async function loadCalendar() {
    if (!calendarFrom || !calendarTo || calendarTo < calendarFrom) { setCalendarError('Vui lòng chọn khoảng ngày hợp lệ.'); return; }
    const span=(new Date(calendarTo+'T00:00:00').getTime()-new Date(calendarFrom+'T00:00:00').getTime())/86_400_000;
    if (span>30) { setCalendarError('Mỗi lần chỉ xem tối đa 31 ngày.'); return; }
    setCalendarLoading(true); setCalendarError('');
    try { const {data}=await api.get('/bookings/calendar',{params:{from:calendarFrom,to:calendarTo}}); setCalendar(Array.isArray(data)?data:data?.items??[]); }
    catch(e) { setCalendarError(apiError(e)); }
    finally { setCalendarLoading(false); }
  }
  useEffect(() => { if(section==='calendar')void loadCalendar(); }, [section]);
  const [query,setQuery]=useState('');
  const visible=items.filter(item=>(filter==='ALL'||item.status===filter)&&[item.id,item.customer?.fullName,item.customer?.email,item.vehicle?.code,item.vehicle?.model?.name,item.vehicle?.model?.brand,item.vehicle?.station?.name].join(' ').toLocaleLowerCase('vi-VN').includes(query.trim().toLocaleLowerCase('vi-VN')));
  const queue = { pending: items.filter(x=>x.status==='PENDING').length, confirmed: items.filter(x=>x.status==='CONFIRMED').length, renting: items.filter(x=>x.status==='RENTING').length, attention: items.filter(x=>x.status==='PENDING'||x.status==='CONFIRMED').length };
  function beginHandover(id: number, kind: 'pickup' | 'return') {
    setBattery('80'); setOdometer(''); setCondition(kind === 'pickup' ? 'Xe hoạt động bình thường, đã kiểm tra ngoại quan và phụ kiện.' : 'Đã kiểm tra xe khi nhận trả.');
    setCheckedItems([]); setDamageNotes(''); setRequiresMaintenance(false); setPhotoUrlsText('');
    setError(''); setNotice(''); navigate('/operations/handover/'+id+'/'+kind);
  }
  function confirm(id:number){setActionDialog({type:'confirm',id});}
  function markNoShow(id:number){setActionDialog({type:'no-show',id});}
  async function executeBookingAction(){
    if(!actionDialog)return;
    const action=actionDialog;
    setBusy(action.id);setError('');setNotice('');
    try{
      if(action.type==='confirm'){
        await api.patch('/bookings/'+action.id+'/confirm');
        setNotice('Đã xác nhận đơn #'+action.id+'.');
      }else{
        const {data}=await api.patch('/bookings/'+action.id+'/no-show');
        setNotice('Đã ghi nhận No-show cho đơn #'+action.id+'. Phí hủy: '+money(data?.cancellationFeeAmount)+'.');
      }
      setActionDialog(null);notifyWorkspaceUpdated();await load();
    }catch(e){setError(apiError(e));}
    finally{setBusy(null);}
  }
  async function submitHandover(event: React.FormEvent) {
    event.preventDefault();
    if (!handover) return;
    const percent = Number(battery), km = Number(odometer);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100 || !Number.isFinite(km) || km < 0) { setError('Vui lòng nhập mức pin 0–100% và số km hợp lệ.'); return; }
    const photoUrls = photoUrlsText.split(String.fromCharCode(10)).map(url => url.trim()).filter(Boolean);
    if (photoUrls.length > 8 || photoUrls.some(url => { try { const parsed = new URL(url); return !['http:', 'https:'].includes(parsed.protocol); } catch { return true; } })) {
      setError('Tối đa 8 đường dẫn ảnh hợp lệ (http/https), mỗi đường dẫn một dòng.'); return;
    }
    if (!condition.trim()) { setError('Vui lòng ghi nhận tình trạng tổng quát của xe.'); return; }
    if (handover.kind === 'return' && requiresMaintenance && !damageNotes.trim()) { setError('Vui lòng mô tả hư hỏng hoặc vấn đề an toàn cần kiểm tra.'); return; }
    setBusy(handover.id);setError('');setNotice('');
    try {
      await api.post('/bookings/' + handover.id + '/' + handover.kind, {
        batteryPercent: percent, odometerKm: km, conditionNote: condition.trim(),
        inspectionChecklist: checkedItems, damageNotes: damageNotes.trim() || undefined,
        requiresMaintenance: handover.kind === 'return' && requiresMaintenance,
        photoUrls: photoUrls.length ? photoUrls : undefined,
      });
      setNotice(handover.kind === 'pickup' ? 'Đã bàn giao xe thành công.' : (requiresMaintenance ? 'Đã nhận trả xe và chuyển xe sang trạng thái chờ bảo dưỡng, không cho thuê lại.' : 'Đã ghi nhận nhận lại xe.'));
      notifyWorkspaceUpdated();navigate('/operations/bookings'); await load();
    } catch(e) { setError(apiError(e)); } finally { setBusy(null); }
  }
  return <div className="container-page py-5 sm:py-7">
    <ConfirmDialog open={Boolean(actionDialog)} title={actionDialog?.type==='confirm'?'Xác nhận đơn thuê':'Ghi nhận khách không đến'} description={actionDialog?.type==='confirm'?`Bạn có chắc muốn xác nhận đơn thuê #${actionDialog.id}?`:`Ghi nhận khách không đến nhận xe cho đơn #${actionDialog?.id}? Phí No-show sẽ được tính theo chính sách và cần đối soát thủ công.`} confirmLabel={actionDialog?.type==='confirm'?'Xác nhận đơn':'Ghi nhận No-show'} tone={actionDialog?.type==='no-show'?'danger':'default'} busy={busy!==null} onCancel={()=>setActionDialog(null)} onConfirm={()=>void executeBookingAction()}/>
    {!handover && <>
    <SectionHeading eyebrow="TRUNG TÂM VẬN HÀNH" title={section==='overview'?'Tổng quan vận hành':section==='shift'?'Nhận ca & bàn giao ca':section==='calendar'?'Lịch xe và bảo dưỡng':fixedStatus==='PENDING'?'Yêu cầu đặt xe mới':fixedStatus==='CONFIRMED'?'Bàn giao xe':fixedStatus==='RENTING'?'Theo dõi thuê & nhận trả xe':'Quản lý đơn thuê'} description={section==='overview'?'Theo dõi công việc cần xử lý và mở từng nghiệp vụ riêng.':section==='shift'?'Ghi nhận ca làm việc và biên bản bàn giao.':section==='calendar'?'Theo dõi lịch sử dụng xe và lịch bảo dưỡng.':'Xác nhận yêu cầu đặt xe, bàn giao, nhận trả và thanh toán theo từng đơn.'}/>
    {section==='overview'&&error&&<p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {section==='overview'&&loading&&<LoadingState label="Đang tải tổng quan..."/>}
    {section!=='overview'&&<Link to="/operations" className="mt-4 inline-flex text-sm font-semibold text-emerald-700">← Tổng quan vận hành</Link>}
    {section==='shift' && user?.role==='STAFF' && <section className="mt-7 panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">QUẢN LÝ CA LÀM VIỆC</p><h2 className="mt-2 text-xl font-bold tracking-tight">{shift.active?'Ca làm việc đang diễn ra':'Bắt đầu / bàn giao ca'}</h2><p className="mt-1 text-sm text-slate-500">Lưu dấu thời gian và biên bản bàn giao vào nhật ký hệ thống.</p></div><span className={'rounded-full px-3 py-1.5 text-xs font-bold '+(shift.active?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-600')}>{shiftLoading?'Đang tải trạng thái':shift.active?'ĐANG TRONG CA':'CHƯA VÀO CA'}</span></div>
      {shift.latest?.createdAt && <p className="mt-3 text-xs text-slate-500">Lần ghi nhận gần nhất: {timeText(shift.latest.createdAt)}</p>}
      {shiftMessage&&<p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{shiftMessage}</p>}
      {shiftError&&<p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{shiftError}</p>}
      <form onSubmit={submitShift} className="mt-5 grid gap-4">
        <label><span className="field-label">{shift.active?'Nội dung bàn giao cuối ca':'Nội dung nhận ca'}</span><textarea required minLength={3} maxLength={500} className="field min-h-20" value={shiftSummary} onChange={e=>setShiftSummary(e.target.value)} placeholder={shift.active?'Tình hình trạm, công việc đã xử lý, vấn đề cần lưu ý...':'Tình trạng trạm, nhân sự, phương tiện và công việc cần tiếp nhận...'}/></label>
        <div className="grid gap-4 sm:grid-cols-2"><label><span className="field-label">Số xe kiểm kê</span><input type="number" min="0" max="1000" step="1" className="field" value={shiftVehicles} onChange={e=>setShiftVehicles(e.target.value)}/></label><label><span className="field-label">Số pin kiểm kê</span><input type="number" min="0" max="1000" step="1" className="field" value={shiftBatteries} onChange={e=>setShiftBatteries(e.target.value)}/></label></div>
        <div><span className="field-label">Checklist bàn giao</span><div className="mt-2 grid gap-2 sm:grid-cols-2">{['Đã kiểm tra số lượng và tình trạng xe','Đã kiểm tra pin và bộ sạc','Đã rà soát đơn thuê chờ xử lý','Đã kiểm tra sự cố và lịch bảo dưỡng','Đã bàn giao chìa khóa / thiết bị','Đã kiểm tra vệ sinh và an toàn trạm'].map(label=><label key={label} className="flex items-center gap-2 rounded-lg border border-slate-100 p-3 text-sm"><input type="checkbox" checked={shiftChecks.includes(label)} onChange={e=>setShiftChecks(old=>e.target.checked?[...old,label]:old.filter(x=>x!==label))} className="h-4 w-4 accent-emerald-700"/>{label}</label>)}</div></div>
        <label><span className="field-label">Công việc tồn đọng / ghi chú</span><textarea maxLength={1000} className="field min-h-20" value={shiftPending} onChange={e=>setShiftPending(e.target.value)} placeholder="Ghi rõ việc chưa xử lý, người cần tiếp nhận hoặc thời hạn..."/></label>
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-500">Biên bản được lưu theo tài khoản nhân viên, không thể sửa/xóa sau khi gửi.</p><button disabled={shiftLoading||shiftSaving} className="btn-primary">{shiftSaving?'Đang lưu...':shift.active?'Kết thúc ca & bàn giao':'Bắt đầu ca làm việc'}</button></div>
      </form>
    </section>}
    {section==="overview"&&<section className="mt-7 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="eyebrow">CA LÀM VIỆC HÔM NAY</p><h2 className="mt-2 text-xl font-extrabold">Xin chào, {user?.fullName||'nhân viên'}!</h2><p className="mt-1 text-sm text-slate-500">{user?.stationId ? 'Dữ liệu nghiệp vụ được giới hạn theo trạm được phân công.' : user?.role==='ADMIN' ? 'Bạn đang xem phạm vi toàn hệ thống.' : 'Đang tải phạm vi công việc của bạn.'}</p></div><span className="tag">{new Date().toLocaleDateString('vi-VN',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'})}</span></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[{label:'Đơn chờ xác nhận',value:queue.pending,detail:'Cần kiểm tra yêu cầu',filter:'PENDING',tone:'text-amber-700'},{label:'Chờ bàn giao xe',value:queue.confirmed,detail:'Đơn đã xác nhận',filter:'CONFIRMED',tone:'text-sky-700'},{label:'Xe đang được thuê',value:queue.renting,detail:'Đang trong chuyến thuê',filter:'RENTING',tone:'text-emerald-700'},{label:'Việc cần chú ý',value:queue.attention,detail:'Chờ xác nhận hoặc bàn giao',filter:'ALL',tone:'text-slate-900'}].map(card=><button key={card.label} onClick={()=>navigate(card.filter==="PENDING"?"/operations/requests":card.filter==="CONFIRMED"?"/operations/pickups":card.filter==="RENTING"?"/operations/returns":"/operations/bookings")} className="panel p-3 text-left transition hover:-translate-y-0.5 hover:border-[#cbdccf] hover:shadow-sm"><p className="text-sm font-semibold text-slate-500">{card.label}</p><strong className={'mt-3 block text-3xl font-extrabold '+card.tone}>{card.value}</strong><span className="mt-1 block text-xs text-slate-400">{card.detail}</span></button>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {user?.role==="STAFF"&&<Link to="/operations/shift" className="panel p-4 text-sm font-semibold">Nhận ca & bàn giao ca ↗</Link>}
        <Link to="/operations/calendar" className="panel p-4 text-sm font-semibold">Lịch xe & bảo dưỡng ↗</Link>
        <Link to="/operations/bookings" className="panel p-4 text-sm font-semibold">Tất cả đơn thuê ↗</Link>
        <Link to="/battery-swap/requests" className="panel p-4 text-sm font-semibold">Yêu cầu đổi pin ↗</Link>
        <Link to="/issues" className="rounded-xl border border-[#f0e4e1] bg-[#fcf8f7] p-4 text-sm font-semibold text-[#87534b]">🚨 Tiếp nhận sự cố <span className="float-right">↗</span></Link>
        <Link to="/maintenance" className="rounded-xl border border-[#eee8d9] bg-[#fbfaf6] p-4 text-sm font-semibold text-[#806a3d]">🔧 Lịch bảo dưỡng <span className="float-right">↗</span></Link>
        <Link to="/batteries" className="rounded-xl border border-[#dfebe2] bg-[#f7faf7] p-4 text-sm font-semibold text-[#416c53]">🔋 Kho pin & đổi pin <span className="float-right">↗</span></Link>
        <Link to="/vehicle-transfers" className="rounded-xl border border-[#e0e9ef] bg-[#f7fafc] p-4 text-sm font-semibold text-[#496b82]">🔀 Điều chuyển xe <span className="float-right">↗</span></Link>
      </div>
    </section>}
    {section==="calendar"&&<section className="mt-7 panel p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="eyebrow">ĐIỀU PHỐI THEO THỜI GIAN</p><h2 className="mt-2 text-xl font-extrabold">Lịch xe và lịch bảo dưỡng</h2><p className="mt-1 text-sm text-slate-500">Tổng hợp các đơn đang giữ chỗ/đã xác nhận/đang thuê và lịch bảo dưỡng theo trạm được phân quyền.</p></div><div className="flex flex-wrap items-end gap-2"><label><span className="field-label">Từ ngày</span><input className="field" type="date" value={calendarFrom} onChange={e=>setCalendarFrom(e.target.value)}/></label><label><span className="field-label">Đến ngày</span><input className="field" type="date" value={calendarTo} onChange={e=>setCalendarTo(e.target.value)}/></label><button className="btn-dark" onClick={()=>void loadCalendar()} disabled={calendarLoading}>{calendarLoading?'Đang tải...':'Xem lịch'}</button></div></div>{calendarError&&<p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{calendarError}</p>}{calendarLoading?<div className="mt-5"><LoadingState label="Đang tổng hợp lịch xe..."/></div>:!calendar.length?<p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Không có đơn thuê hoặc lịch bảo dưỡng trong khoảng ngày đã chọn.</p>:<div className="mt-5 space-y-3">{calendar.map(event=><article key={event.type+'-'+event.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-100 p-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={'rounded-full px-2.5 py-1 text-[10px] font-extrabold '+(event.type==='BOOKING'?'bg-sky-50 text-sky-800':'bg-amber-50 text-amber-800')}>{event.type==='BOOKING'?'ĐƠN THUÊ':'BẢO DƯỠNG'}</span><span className="text-xs font-bold text-slate-400">#{event.id} · {event.vehicleCode}</span><span className="text-xs text-slate-500">{event.status}</span></div><h3 className="mt-2 truncate font-extrabold">{event.model||event.title}</h3><p className="mt-1 text-xs text-slate-500">{event.stationName}{event.customerName?' · '+event.customerName:''}</p></div><div className="text-right text-sm"><p className="font-bold">{timeText(event.start)}</p><p className="mt-1 text-xs text-slate-500">{event.end?'Đến '+timeText(event.end):'Lịch thực hiện'}</p></div></article>)}</div>}</section>}
    {section==="bookings"&&<><div className="mt-4 flex flex-wrap items-center gap-2"><input className="field max-w-md" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm mã đơn, tên khách, xe hoặc trạm" aria-label="Tìm đơn thuê"/><span className="text-xs text-slate-500">{visible.length} đơn · Tự cập nhật 15 giây</span></div><div className="mt-7 flex flex-wrap items-center justify-between gap-4"><div className="flex flex-wrap gap-2">{fixedStatus&&<Link to="/operations/bookings" className="btn-outline">Xem toàn bộ đơn thuê</Link>}{!fixedStatus&&<>{[{value:'ALL',label:'Tất cả'},...Object.entries(statuses).map(([value,label])=>({value,label}))].map(x => <button key={x.value} onClick={()=>setFilter(x.value)} className={'rounded-full px-4 py-2 text-xs font-extrabold '+(filter===x.value?'bg-[#10373b] text-white':'bg-white text-slate-600')}>{x.label}</button>)}</>}</div><button className="btn-outline" onClick={()=>void load()}><AppIcon name="refresh" size={15}/> Làm mới</button></div>
    {notice && <div role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
    {error && <div role="alert" className="mt-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
    {loading ? <div className="mt-6"><LoadingState label="Đang tải danh sách đơn..." /></div> : !visible.length ? <div className="mt-6"><EmptyState title="Không có đơn thuê phù hợp" description="Đơn mới sẽ xuất hiện sau khi khách gửi yêu cầu đặt xe." /></div> : <div className="mt-6 grid gap-4">{visible.map(b => <article key={b.id} className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4"><div><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-slate-500">ĐƠN #{b.id}</span><span className={"rounded-md px-2 py-1 text-[11px] font-bold "+statusTone(b.status)}>{statuses[b.status]||b.status}</span></div><h3 className="mt-1 text-base font-bold">{b.vehicle?.model?.brand} {b.vehicle?.model?.name} <span className="text-slate-400">({b.vehicle?.code})</span></h3><p className="mt-2 text-sm text-slate-600">Khách: {b.customer?.fullName || b.customer?.email || '—'}</p><p className="mt-2 text-sm text-slate-500">{timeText(b.pickupAt)} → {timeText(b.returnAt)}</p><p className="mt-2 text-sm font-bold text-emerald-700">Tiền thuê: {money(b.rentalAmount)} · Cọc: {money(b.depositSnapshot)}</p><p className="mt-1 text-xs text-slate-500">Khách chọn: {b.preferredPaymentMethod==='SEPAY'?'SePay QR':b.preferredPaymentMethod==='TRANSFER'?'Chuyển khoản':'Tiền mặt'}</p>{Number(b.cancellationFeeAmount||0)>0&&<p className="mt-1 text-sm font-bold text-rose-700">Phí hủy / No-show cần đối soát: {money(b.cancellationFeeAmount)}</p>}<p className="mt-1 text-xs text-slate-500">{b.vehicle?.station?.name}</p></div><div className="flex flex-wrap gap-2"><Link to={'/operations/bookings/' + b.id + '/payments'} className="btn-outline">Thanh toán</Link>{['PENDING','CONFIRMED'].includes(b.status) && <Link to={'/operations/bookings/'+b.id+'/schedule'} className="btn-outline">Điều chỉnh lịch</Link>}{b.status==='PENDING' && <button disabled={busy===b.id} onClick={()=>void confirm(b.id)} className="btn-primary">Xác nhận đơn</button>}{b.status==='CONFIRMED' && <button onClick={()=>beginHandover(b.id,'pickup')} className="btn-dark">Bàn giao xe →</button>}{b.status==='CONFIRMED' && Date.now() >= new Date(b.pickupAt).getTime()+30*60_000 && <button disabled={busy===b.id} onClick={()=>void markNoShow(b.id)} className="rounded-lg border border-rose-200 px-4 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-50">Ghi nhận No-show</button>}{b.status==='RENTING' && <button onClick={()=>beginHandover(b.id,'return')} className="btn-dark">Nhận trả xe →</button>}</div></article>)}</div>}
    </>}
    </>}
    {handover && <form onSubmit={submitHandover} aria-labelledby="handover-title" className="panel mx-auto w-full max-w-3xl p-5 sm:p-7"><div className="flex justify-between"><div><p className="eyebrow">BIÊN BẢN XE</p><h2 id="handover-title" className="mt-2 text-2xl font-bold tracking-tight">{handover.kind==='pickup'?'Bàn giao xe':'Nhận xe trả'} · #{handover.id}</h2></div><button type="button" onClick={()=>setHandover(null)} className="self-start rounded-lg bg-slate-100 px-3 py-2" aria-label="Quay lại"><AppIcon name="arrow-left" size={17}/></button></div><div className="mt-7 grid gap-5"><label><span className="field-label">Pin hiện tại (%)</span><input type="number" min="0" max="100" step="1" required className="field" value={battery} onChange={e=>setBattery(e.target.value)}/></label><label><span className="field-label">Số km đồng hồ</span><input type="number" min="0" step="0.1" required className="field" value={odometer} onChange={e=>setOdometer(e.target.value)}/></label><div><span className="field-label">Checklist kiểm tra xe</span><p className="mb-3 text-xs text-slate-500">Đánh dấu các hạng mục đã kiểm tra thực tế ở lần giao hoặc nhận xe này.</p><div className="grid gap-2 sm:grid-cols-2">{inspectionItems.map(([key,label])=><label key={key} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 text-sm"><input type="checkbox" checked={checkedItems.includes(key)} onChange={e=>setCheckedItems(old=>e.target.checked?[...old,key]:old.filter(x=>x!==key))} className="h-4 w-4 accent-emerald-700"/>{label}</label>)}</div></div><label><span className="field-label">Tình trạng tổng quát</span><textarea maxLength={1000} required className="field min-h-24" value={condition} onChange={e=>setCondition(e.target.value)}/></label><label><span className="field-label">Hư hỏng / trầy xước ghi nhận</span><textarea maxLength={1000} className="field min-h-20" value={damageNotes} onChange={e=>setDamageNotes(e.target.value)} placeholder="Mô tả vị trí, mức độ hư hỏng; để trống nếu không có."/></label>{handover.kind==='return' && <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm"><input type="checkbox" checked={requiresMaintenance} onChange={e=>setRequiresMaintenance(e.target.checked)} className="mt-1 h-4 w-4 accent-amber-700"/><span><strong className="block text-amber-900">Xe cần kiểm tra / bảo dưỡng trước khi cho thuê lại</strong><span className="mt-1 block text-amber-800">Khi bật, hệ thống tạo phiếu bảo dưỡng và khóa xe khỏi trạng thái sẵn sàng cho thuê. Bắt buộc mô tả vấn đề ở mục hư hỏng.</span></span></label>}<label><span className="field-label">Đường dẫn ảnh bằng chứng (tối đa 8 ảnh)</span><textarea className="field min-h-20" value={photoUrlsText} onChange={e=>setPhotoUrlsText(e.target.value)} placeholder="Mỗi dòng một URL ảnh"/><span className="mt-1 block text-xs text-slate-500">Mỗi dòng một URL ảnh http/https. Tính năng tải ảnh trực tiếp lên máy chủ chưa được cấu hình; dùng đường dẫn ảnh đã tải lên kho lưu trữ.</span></label>{error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}<button disabled={busy===handover.id} className="btn-primary w-full">{busy===handover.id?'Đang lưu...':'Lưu biên bản →'}</button></div><div className="mt-7 flex justify-end"><button type="button" className="btn-outline" onClick={()=>setHandover(null)}>Quay lại vận hành</button></div></form>}
  </div>;
}
