import React, {useMemo,useState} from 'react';
import {ActivityIndicator,FlatList,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {colors,tones,type Tone} from './theme';

export type Notice={id:number;title:string;message:string;type:string;createdAt:string;readAt:string|null;relatedBookingId:number|null};
type Icon=React.ComponentProps<typeof Ionicons>['name'];
function category(type:string):{label:string;icon:Icon;tone:Tone}{
  const key=type.toUpperCase();
  if(/PAYMENT|DEPOSIT|REFUND|SEPAY|INVOICE/.test(key))return {label:'Thanh toán',icon:'wallet-outline',tone:'blue'};
  if(/BATTERY|SWAP/.test(key))return {label:'Đổi pin',icon:'battery-charging-outline',tone:'amber'};
  if(/ISSUE|SUPPORT|INCIDENT/.test(key))return {label:'Hỗ trợ',icon:'help-buoy-outline',tone:'red'};
  if(/BOOKING|RENT|PICKUP|RETURN|HANDOVER/.test(key))return {label:'Đơn thuê',icon:'receipt-outline',tone:'purple'};
  if(/VOUCHER|PROMO/.test(key))return {label:'Ưu đãi',icon:'gift-outline',tone:'teal'};
  return {label:'Hệ thống',icon:'notifications-outline',tone:'slate'};
}
function dayKey(date:Date){return date.toLocaleDateString('vi-VN');}
function timeLabel(value:string){
  const d=new Date(value),now=new Date();
  if(!Number.isFinite(d.getTime()))return '—';
  if(dayKey(d)===dayKey(now))return d.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
  return d.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',...(d.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})});
}
function dayLabel(value:string){
  const d=new Date(value),now=new Date(),yesterday=new Date();
  yesterday.setDate(now.getDate()-1);
  if(!Number.isFinite(d.getTime()))return 'Không rõ ngày';
  if(dayKey(d)===dayKey(now))return 'Hôm nay';
  if(dayKey(d)===dayKey(yesterday))return 'Hôm qua';
  return dayKey(d);
}
type Props={items:Notice[];unreadCount:number;busy:boolean;loaded:boolean;detail:Notice|null;onSelect:(item:Notice)=>void;onBack:()=>void;onReadAll:()=>void;onRefresh:()=>void;onBooking:(id:number)=>void};
export function NotificationCenter({items,unreadCount,busy,loaded,detail,onSelect,onBack,onReadAll,onRefresh,onBooking}:Props){
  const [filter,setFilter]=useState<'all'|'unread'>('all');
  const visible=useMemo(()=>items.filter(n=>filter==='all'||!n.readAt).slice().sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()||b.id-a.id),[items,filter]);
  if(detail){
    const current=items.find(n=>n.id===detail.id)||detail;
    const cat=category(current.type),tone=tones[cat.tone];
    return <ScrollView contentContainerStyle={s.detailBody}>
      <Pressable accessibilityRole="button" onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={18} color={colors.primary}/><Text style={s.link}>Tất cả thông báo</Text></Pressable>
      <View style={s.detailCard}><View style={[s.detailIcon,{backgroundColor:tone.bg}]}><Ionicons name={cat.icon} size={24} color={tone.fg}/></View><Text style={[s.category,{color:tone.fg}]}>{cat.label}</Text><Text style={s.detailTitle}>{current.title}</Text><Text style={s.meta}>{new Date(current.createdAt).toLocaleString('vi-VN')}</Text><View style={s.divider}/><Text style={s.message}>{current.message}</Text></View>
      {current.relatedBookingId!==null&&<Pressable accessibilityRole="button" style={s.primary} onPress={()=>onBooking(current.relatedBookingId!)}><Text style={s.primaryText}>Xem đơn thuê #{current.relatedBookingId}</Text><Ionicons name="chevron-forward" size={17} color="white"/></Pressable>}
    </ScrollView>;
  }
  return <View style={s.root}>
    <View style={s.toolbar}><View style={s.filters}>{(['all','unread'] as const).map(value=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:filter===value}} onPress={()=>setFilter(value)} style={[s.chip,filter===value&&s.chipActive]}><Text style={[s.chipText,filter===value&&s.chipTextActive]}>{value==='all'?'Tất cả':'Chưa đọc'+(unreadCount?' ('+(unreadCount>99?'99+':unreadCount)+')':'')}</Text></Pressable>)}</View><Pressable accessibilityRole="button" accessibilityLabel="Đánh dấu tất cả đã đọc" disabled={busy||!unreadCount} onPress={onReadAll} style={[s.readAll,(busy||!unreadCount)&&{opacity:.4}]}><Ionicons name="checkmark-done-outline" size={18} color={colors.primary}/><Text style={s.link}>Đọc hết</Text></Pressable></View>
    <FlatList data={visible} keyExtractor={item=>String(item.id)} refreshing={busy&&loaded} onRefresh={onRefresh} contentContainerStyle={s.list} initialNumToRender={12} keyboardShouldPersistTaps="handled" renderItem={({item,index})=>{
      const cat=category(item.type),tone=tones[cat.tone],unread=!item.readAt;
      const section=index===0||dayLabel(item.createdAt)!==dayLabel(visible[index-1].createdAt);
      return <>{section&&<Text style={s.day}>{dayLabel(item.createdAt)}</Text>}<Pressable accessibilityRole="button" accessibilityLabel={(unread?'Chưa đọc. ':'')+item.title} disabled={busy} onPress={()=>onSelect(item)} style={[s.row,unread&&s.unread]}>
        <View style={[s.icon,{backgroundColor:tone.bg}]}><Ionicons name={cat.icon} size={19} color={tone.fg}/></View>
        <View style={s.rowText}><View style={s.rowHeading}><Text numberOfLines={1} style={[s.title,unread&&s.bold]}>{item.title}</Text><Text style={s.time}>{timeLabel(item.createdAt)}</Text></View><View style={s.rowHeading}><Text numberOfLines={1} style={s.preview}>{item.message}</Text>{unread?<View style={s.dot}/>:<Ionicons name="chevron-forward" size={13} color={colors.muted}/>}</View></View>
      </Pressable></>;
    }} ListEmptyComponent={<View style={s.empty}>{busy&&!loaded?<ActivityIndicator color={colors.primary}/>:<><Ionicons name={filter==='unread'?'checkmark-done-circle-outline':'notifications-off-outline'} size={34} color={colors.muted}/><Text style={s.title}>{!loaded?'Chưa tải được thông báo':filter==='unread'?(unreadCount>0?'Không có mục chưa đọc trong 100 thông báo gần nhất':'Bạn đã đọc hết thông báo'):'Chưa có thông báo'}</Text><Text style={s.meta}>Kéo xuống để làm mới.</Text></>}</View>} ListFooterComponent={items.length>=100?<Text style={s.footer}>Hiển thị tối đa 100 thông báo gần nhất.</Text>:null}/>
  </View>;
}
const s=StyleSheet.create({
  root:{flex:1,backgroundColor:colors.background},toolbar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6,paddingHorizontal:12,paddingVertical:6,backgroundColor:colors.surface,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.border},filters:{flexDirection:'row',gap:6,flex:1,flexWrap:'wrap'},chip:{minHeight:40,paddingHorizontal:11,justifyContent:'center',borderRadius:20,backgroundColor:colors.slateSoft},chipActive:{backgroundColor:colors.primarySoft},chipText:{fontSize:12,fontWeight:'600',color:colors.muted},chipTextActive:{color:colors.primary},readAll:{flexDirection:'row',alignItems:'center',gap:4,minHeight:44},link:{fontSize:12,fontWeight:'700',color:colors.primary},
  list:{paddingBottom:16,flexGrow:1},day:{fontSize:11,fontWeight:'700',color:colors.muted,paddingHorizontal:14,paddingTop:11,paddingBottom:5},row:{flexDirection:'row',alignItems:'center',gap:9,minHeight:62,paddingHorizontal:12,paddingVertical:8,backgroundColor:colors.surface,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.border},unread:{backgroundColor:'#F1F6FF'},icon:{width:34,height:34,borderRadius:11,justifyContent:'center',alignItems:'center'},rowText:{flex:1,gap:4},rowHeading:{flexDirection:'row',alignItems:'center',gap:7},title:{fontSize:13,fontWeight:'600',color:colors.ink,flexShrink:1},bold:{fontWeight:'800'},time:{marginLeft:'auto',fontSize:10,color:colors.muted},preview:{fontSize:12,color:colors.muted,flex:1},dot:{width:7,height:7,borderRadius:4,backgroundColor:colors.red},meta:{fontSize:12,color:colors.muted,lineHeight:18},empty:{alignItems:'center',justifyContent:'center',padding:28,gap:8},footer:{padding:12,textAlign:'center',fontSize:11,color:colors.muted},
  detailBody:{padding:12,gap:12},back:{flexDirection:'row',alignItems:'center',gap:7,minHeight:44},detailCard:{backgroundColor:colors.surface,borderRadius:14,padding:16,gap:8,borderWidth:1,borderColor:colors.border},detailIcon:{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center'},category:{fontSize:12,fontWeight:'700'},detailTitle:{fontSize:18,fontWeight:'800',color:colors.ink},divider:{height:StyleSheet.hairlineWidth,backgroundColor:colors.border,marginVertical:4},message:{fontSize:14,lineHeight:22,color:colors.ink},primary:{backgroundColor:colors.primary,borderRadius:11,minHeight:44,paddingHorizontal:12,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},primaryText:{fontSize:14,fontWeight:'700',color:'white'}
});
