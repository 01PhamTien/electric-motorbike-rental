import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { SectionHeading } from '../../components/Brand';
import { api } from '../../services/api';
import { ModelPhoto } from '../../components/ModelPhoto';
import { AppIcon } from '../../components/AppIcon';

type Model = { id: number; brand: string; name: string; specifications: string | null; imageUrl: string | null };
const empty = { brand: '', name: '', specifications: '', imageUrl: '' };
function errorMessage(error: unknown): string {
  const m=(error as {response?:{data?:{message?:string|string[]}}})?.response?.data?.message;
  return Array.isArray(m)?m.join(', '):m||'Không thể lưu dòng xe.';
}
export function AdminModelsPage(){
  const navigate=useNavigate();
  const {modelFormId}=useParams();
  const modelNew=useLocation().pathname.endsWith('/new')?'new':undefined;
  const [items,setItems]=useState<Model[]>([]);
  const [form,setForm]=useState(empty);
  const [editing,setEditing]=useState<number|null>(null);
  const open=modelNew==='new'||Boolean(modelFormId);
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [saving,setSaving]=useState(false);
  const [imageFile,setImageFile]=useState<File|null>(null);
  const [imagePreview,setImagePreview]=useState('');
  const previewRef=useRef('');
  useEffect(()=>()=>{if(previewRef.current)URL.revokeObjectURL(previewRef.current);},[]);
  function clearPicked(){if(previewRef.current)URL.revokeObjectURL(previewRef.current);previewRef.current='';setImageFile(null);setImagePreview('');}
  function chooseImage(file?:File){
    clearPicked(); if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024||file.size===0){setError('Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP dưới 5 MB.');return;}
    const preview=URL.createObjectURL(file);previewRef.current=preview;setImagePreview(preview);setImageFile(file);setError('');
  }
  const [loading,setLoading]=useState(true);
  async function load(){
    setLoading(true);
    try {const {data}=await api.get<Model[]>('/vehicle-models');setItems(data);setError('');}
    catch(e){setError(errorMessage(e));}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{
    if(modelNew==='new'){clearPicked();setEditing(null);setForm(empty);setError('');return;}
    if(modelFormId&&items.length){const item=items.find(x=>x.id===Number(modelFormId));if(item){clearPicked();setEditing(item.id);setForm({brand:item.brand,name:item.name,specifications:item.specifications||'',imageUrl:item.imageUrl||''});setError('');}else setError('Không tìm thấy dòng xe cần chỉnh sửa.');}
  },[modelNew,modelFormId,items]);
  function edit(m?:Model){setError('');setNotice('');navigate(m?'/admin/models/'+m.id+'/edit':'/admin/models/new');}
  async function submit(e:FormEvent){
    e.preventDefault();setSaving(true);setError('');
    try{
      const isNew = editing === null;
      const payload={brand:form.brand.trim(),name:form.name.trim(),specifications:form.specifications.trim(),imageUrl:form.imageUrl.trim()||null};
      const result=editing===null?await api.post<{id:number}>('/vehicle-models',payload):await api.patch<{id:number}>('/vehicle-models/'+editing,payload);
      const id=editing??result.data.id;
      if(editing===null)setEditing(id);
      if(imageFile){const data=new FormData();data.append('image',imageFile);await api.post('/vehicle-models/'+id+'/image',data);}
      clearPicked();navigate('/admin/models');setNotice(isNew?'Đã thêm dòng xe.':'Đã cập nhật dòng xe.');await load();
    }catch(e){setError(errorMessage(e));}finally{setSaving(false);}
  }
  return <section className="container-page space-y-7 py-8 sm:py-12">
    {!open && <>
    <div className="flex flex-wrap items-end justify-between gap-4"><SectionHeading eyebrow="DANH MỤC ĐỘI XE" title="Quản lý dòng xe" description="Tổ chức danh mục hãng, mẫu xe điện và mô tả kỹ thuật dùng cho đội xe VoltGo."/><button onClick={()=>edit()} className="btn-primary">+ Thêm dòng xe</button></div>
    <div className="flex flex-wrap gap-4 text-sm font-bold text-emerald-700"><Link to="/admin"><AppIcon name="arrow-left" size={15}/> Trung tâm quản trị</Link><Link to="/admin/vehicles">Đến quản lý xe ↗</Link></div>
    {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">{notice}</p>}
    {error&&<p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">{error}</p>}
    <div className="panel p-5"><label><span className="field-label">Tìm dòng xe</span><input className="field" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Hãng, tên mẫu xe..."/></label></div>
    <div className="panel overflow-hidden"><div className="border-b p-5 font-bold">{items.filter(m=>(m.brand+' '+m.name).toLowerCase().includes(query.toLowerCase())).length} dòng xe</div>{loading?<p className="p-5">Đang tải...</p>:<div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#f8faf8] text-slate-500"><tr><th className="p-4">Ảnh</th><th className="p-4">Hãng</th><th className="p-4">Tên mẫu xe</th><th className="p-4">Thông số / mô tả</th><th className="p-4">Thao tác</th></tr></thead><tbody className="divide-y">{items.filter(m=>(m.brand+' '+m.name).toLowerCase().includes(query.toLowerCase())).map(m=><tr key={m.id}><td className="p-3"><div className="relative flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#e8eee9] bg-[#fafcfa]"><ModelPhoto url={m.imageUrl} alt={m.brand+" "+m.name}/></div></td><td className="p-4 font-bold">{m.brand}</td><td className="p-4">{m.name}</td><td className="p-4 max-w-md text-slate-600">{m.specifications||'—'}</td><td className="p-4"><button className="font-bold text-emerald-700" onClick={()=>edit(m)}>Chỉnh sửa</button></td></tr>)}</tbody></table></div>}</div>
    </>}
    {open&&<form onSubmit={submit} aria-labelledby="model-form-title" className="mx-auto w-full max-w-3xl panel p-5 sm:p-7">
      <div className="flex items-center justify-between"><h2 id="model-form-title" className="text-xl font-extrabold">{editing===null?'Thêm mẫu xe':'Cập nhật mẫu xe'}</h2><button type="button" onClick={()=>navigate('/admin/models')} aria-label="Quay lại danh sách">✕</button></div>
      <div className="mt-6 space-y-4"><label className="block"><span className="field-label">Hãng</span><input required maxLength={100} className="field" value={form.brand} onChange={e=>setForm({...form,brand:e.target.value})}/></label><label className="block"><span className="field-label">Tên dòng xe</span><input required maxLength={120} className="field" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label className="block"><span className="field-label">Tải ảnh từ máy (JPG, PNG, WEBP · tối đa 5 MB)</span><input type="file" accept="image/jpeg,image/png,image/webp" className="field" onChange={e=>chooseImage(e.target.files?.[0])}/><span className="mt-2 block text-xs text-slate-500">Chọn ảnh và nhấn Lưu dòng xe; Admin có thể thay ảnh bao nhiêu lần tùy cần.</span></label><label className="block"><span className="field-label">Hoặc nhập đường dẫn ảnh (tùy chọn)</span><input className="field" maxLength={500} placeholder="/images/vehicle-models/feliz-s.webp" value={form.imageUrl} onChange={e=>setForm({...form,imageUrl:e.target.value})}/><span className="mt-2 block text-xs text-slate-500">Dùng đường dẫn ảnh trong frontend/public/images/vehicle-models/ hoặc URL HTTPS. Chưa có ảnh sẽ hiển thị minh họa mặc định.</span></label><div className="relative mx-auto h-36 w-full max-w-xs overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">{imagePreview?<img className="h-full w-full object-contain p-3" src={imagePreview} alt="Xem trước ảnh vừa chọn"/>:<ModelPhoto url={form.imageUrl} alt={[form.brand,form.name].join(" ")}/>}</div><label className="block"><span className="field-label">Thông số / mô tả</span><textarea rows={4} className="field" value={form.specifications} onChange={e=>setForm({...form,specifications:e.target.value})}/></label></div>
      {error&&<p role="alert" className="mt-4 text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-3"><button type="button" className="btn-outline" onClick={()=>navigate('/admin/models')}>Quay lại danh sách</button><button className="btn-primary" disabled={saving}>{saving?'Đang lưu...':'Lưu dòng xe'}</button></div>
    </form>}
  </section>;
}
