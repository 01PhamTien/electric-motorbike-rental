import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, AppState, FlatList, Image, Modal, Platform, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { StationMapScreen } from './src/StationMapScreen';
import { NotificationCenter, type Notice } from './src/NotificationCenter';
import { colors, tones, statusTone, type Tone } from './src/theme';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { WebView } from 'react-native-webview';
import { api, ApiError, list, session } from './src/api';

// Expo Go on Android does not include remote notifications; load the native module only in a standalone/dev build.
const isExpoGo=Constants.executionEnvironment==='storeClient';

type User = { id:number; email:string; role:string; fullName:string; phone?:string|null; avatarUrl?:string|null };
type Station = { id:number; name:string; address:string; latitude:string; longitude:string; phone?:string|null; isActive:boolean };
type Vehicle = {
  id:number; code:string; licensePlate:string; status:string; dailyRate:string; depositAmount:string;
  model?:{brand:string;name:string;specifications?:string|null;imageUrl?:string|null};
  station?:Station; images?:Array<{id:number;imageUrl:string}>;
};
type Booking = {
  id:number; status:string; pickupAt:string; returnAt:string; rentalAmount:string; depositSnapshot:string;
  preferredPaymentMethod?:string; holdExpiresAt?:string|null; vehicle?:Vehicle;
};
type PaymentSummary = {
  rental:{amountDue:number;collected:number;outstanding:number};
  deposit:{amountExpected:number;collected:number;deductions:number;cancellationFee:number;refunded:number;refundable:number};
  extras:{separatelyBillable:number;collected:number;outstanding:number};
  canRefundDeposit:boolean;
};
type Payment = {id:number;purpose:string;method:string;amount:string;note?:string|null;createdAt:string};
type StatusHistory = {id:number;fromStatus:string;toStatus:string;reason?:string|null;createdAt:string};
type Reservation = {id:number;status:string;expiresAt:string;station?:Station;vehicle?:Vehicle;bookingId:number};
type BookingIssue = {id:number;issueType:string;severity:string;status:string;description:string;resolutionNote?:string|null;createdAt:string};
type VehicleReview = {id:number;rating:number;comment:string|null;createdAt:string};
type Checkout = {action:string;method:string;fields:Record<string,string>};
type Tab = 'home'|'map'|'vehicles'|'bookings'|'profile';
type ModalName = 'vehicle'|'booking'|'booking-detail'|'checkout'|'swap'|'notifications'|'issue'|'review'|'profile-edit'|'password'|'server'|null;

const statusLabel:Record<string,string> = {
  ACTIVE:'Sẵn sàng',RENTING:'Đang thuê',PENDING:'Chờ xác nhận',CONFIRMED:'Đã xác nhận',
  COMPLETED:'Hoàn thành',CANCELLED:'Đã hủy',EXPIRED:'Hết hạn',MAINTENANCE:'Bảo dưỡng',
  CHARGING:'Đang sạc',RESERVED:'Đã đặt',RENTED:'Đang được thuê',REDEEMED:'Đã đổi pin',
  OPEN:'Mới tiếp nhận',IN_PROGRESS:'Đang xử lý',RESOLVED:'Đã xử lý',
};
const money = (value:number|string|undefined) => (Number(value||0)).toLocaleString('vi-VN')+' ₫';
const dateText = (value?:string) => value ? new Date(value).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'}) : '—';
const errorText = (error:unknown) => error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.';
const escapeHtml = (value:string) => value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function ActionButton({title,onPress,disabled=false,secondary=false}:{title:string;onPress:()=>void;disabled?:boolean;secondary?:boolean}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,secondary&&styles.buttonSecondary,disabled&&styles.disabled]}>
    <Text style={[styles.buttonText,secondary&&styles.buttonSecondaryText]}>{title}</Text>
  </Pressable>;
}
function Field({label,value,onChangeText,placeholder,secureTextEntry=false,multiline=false,keyboardType='default',autoCapitalize,autoCorrect}:{
  label:string;value:string;onChangeText:(value:string)=>void;placeholder?:string;secureTextEntry?:boolean;multiline?:boolean;keyboardType?:'default'|'email-address'|'phone-pad'|'numeric';autoCapitalize?:'none'|'sentences'|'words'|'characters';autoCorrect?:boolean;
}) {
  return <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>{label}</Text><TextInput style={[styles.input,multiline&&styles.multiline]} value={value} onChangeText={onChangeText} placeholder={placeholder||label} secureTextEntry={secureTextEntry} multiline={multiline} keyboardType={keyboardType} autoCapitalize={autoCapitalize||(keyboardType==='email-address'||secureTextEntry?'none':'sentences')} autoCorrect={autoCorrect??(!secureTextEntry&&keyboardType!=='email-address'&&autoCapitalize!=='none')} /></View>;
}
function Panel({children}:{children:React.ReactNode}) { return <View style={styles.panel}>{children}</View>; }
function StatusPill({status}:{status:string}) {
  const tone=tones[statusTone(status)];
  return <Text style={[styles.status,{backgroundColor:tone.bg,color:tone.fg}]}>{statusLabel[status]||status}</Text>;
}
function VehiclePhoto({vehicle,base,large=false}:{vehicle:Vehicle;base:string;large?:boolean}){
  const urls=useMemo(()=>Array.from(new Set([...(vehicle.images||[]).map(x=>x.imageUrl),vehicle.model?.imageUrl].filter((v):v is string=>Boolean(v)).map(v=>{
    const value=v.trim();
    const origin=base.trim().replace(/\/api\/?$/,'');
    if(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(?::\d+)?\/(api\/vehicle-models\/images\/|images\/vehicle-models\/)/i.test(value))return value.replace(/^https?:\/\/[^/]+/i,origin);
    if(/^\/(api\/vehicle-models\/images\/|images\/vehicle-models\/)/i.test(value))return origin+value;
    return /^https?:\/\/[^\s]+$/i.test(value)?value:'';
  }).filter(Boolean))),[vehicle,base]);
  const key=urls.join('|');
  const [failure,setFailure]=useState({key:'',index:0});
  const index=failure.key===key?failure.index:0;
  return urls[index]?<Image key={urls[index]} accessibilityLabel={'Ảnh '+(vehicle.model?.name||vehicle.code)} source={{uri:urls[index]}} resizeMode="contain" style={large?styles.detailImage:styles.vehicleImage} onError={()=>setFailure({key,index:index+1})}/>:<View style={large?styles.detailImagePlaceholder:styles.imagePlaceholder}><Text style={{fontSize:large?54:30}}>🛵</Text><Text style={styles.muted}>Chưa có ảnh</Text></View>;
}
function VehicleTile({vehicle,base,onPress,compact=false}:{vehicle:Vehicle;base:string;onPress:()=>void;compact?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={'Xem chi tiết '+(vehicle.model?.name||vehicle.code)} onPress={onPress} style={[styles.tile,compact&&styles.tileCompact]}>
    <VehiclePhoto vehicle={vehicle} base={base}/>
    <View style={styles.tileBody}>
      <View style={styles.rowBetween}><Text style={[styles.cardTitle,{flex:1}]} numberOfLines={2}>{vehicle.model?.brand} {vehicle.model?.name}</Text><StatusPill status={vehicle.status}/></View>
      <Text style={styles.muted} numberOfLines={1}> {vehicle.station?.name||'Chưa có trạm'} · {vehicle.code}</Text>
      <View style={styles.rowBetween}><Text style={styles.price}>{money(vehicle.dailyRate)} <Text style={styles.muted}>/ ngày</Text></Text><Text style={styles.link}>Chi tiết →</Text></View>
    </View>
  </Pressable>;
}
function MenuRow({icon,label,detail,onPress,danger=false,disabled=false,count=0,tone='green'}:{icon:React.ComponentProps<typeof Ionicons>['name'];label:string;detail?:string;onPress:()=>void;danger?:boolean;disabled?:boolean;count?:number;tone?:Tone}){
  const accent=tones[danger?'red':tone];
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.menuRow,disabled&&styles.disabled]}>
    <View style={[styles.menuIcon,{backgroundColor:accent.bg}]}><Ionicons name={icon} size={19} color={accent.fg}/></View><View style={{flex:1,gap:2}}><Text style={[styles.cardTitle,danger&&{color:'#b53643'}]}>{label}</Text>{!!detail&&<Text style={styles.muted}>{detail}</Text>}</View>{count>0&&<View style={styles.inlineBadge}><Text style={styles.inlineBadgeText}>{count>99?'99+':count}</Text></View>}<Ionicons name="chevron-forward" size={16} color="#85958c"/>
  </Pressable>;
}
function ScreenTitle({title,subtitle}:{title:string;subtitle?:string}) { return <View style={styles.titleWrap}><Text style={styles.screenTitle}>{title}</Text>{!!subtitle&&<Text style={styles.muted}>{subtitle}</Text>}</View>; }

function Screen() {
  const [ready,setReady]=useState(false),[token,setToken]=useState(''),[user,setUser]=useState<User|null>(null);
  const [showServer,setShowServer]=useState(false);
  const [isRegister,setIsRegister]=useState(false),[authName,setAuthName]=useState(''),[authPhone,setAuthPhone]=useState('');
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [apiBaseUrl,setApiBaseUrl]=useState(process.env.EXPO_PUBLIC_API_URL||'https://recant-factsheet-fragility.ngrok-free.dev/api'),[apiConfigBusy,setApiConfigBusy]=useState(false);
  const [tab,setTab]=useState<Tab>('home'),[modal,setModal]=useState<ModalName>(null),[refreshKey,setRefreshKey]=useState(0);
  const [vehiclesLoaded,setVehiclesLoaded]=useState(false);
  const [stations,setStations]=useState<Station[]>([]),[vehicles,setVehicles]=useState<Vehicle[]>([]),[bookings,setBookings]=useState<Booking[]>([]);
  const [search,setSearch]=useState(''),[onlyAvailable,setOnlyAvailable]=useState(true),[bookingFilter,setBookingFilter]=useState<'all'|'active'|'past'>('all');
  const [selectedVehicle,setSelectedVehicle]=useState<Vehicle|null>(null),[selectedBooking,setSelectedBooking]=useState<Booking|null>(null);
  const [selectedStationId,setSelectedStationId]=useState<number|null>(null),[acceptedBookingTerms,setAcceptedBookingTerms]=useState(false);
  const [vehicleReviews,setVehicleReviews]=useState<VehicleReview[]>([]),[vehicleReviewSummary,setVehicleReviewSummary]=useState<{total:number;averageRating:number|null}>({total:0,averageRating:null});
  const [bookingDetail,setBookingDetail]=useState<Booking|null>(null),[paymentSummary,setPaymentSummary]=useState<PaymentSummary|null>(null);
  const [payments,setPayments]=useState<Payment[]>([]),[history,setHistory]=useState<StatusHistory[]>([]),[issues,setIssues]=useState<BookingIssue[]>([]),[existingReview,setExistingReview]=useState<{rating:number;comment:string|null}|null>(null);
  const [pickupAt,setPickupAt]=useState(new Date(Date.now()+24*60*60*1000)),[returnAt,setReturnAt]=useState(new Date(Date.now()+48*60*60*1000));
  const [datePicker,setDatePicker]=useState<'pickup'|'return'|null>(null),[datePickerStage,setDatePickerStage]=useState<'date'|'time'>('date'),[dateDraft,setDateDraft]=useState(new Date()),[paymentMethod,setPaymentMethod]=useState<'CASH'|'TRANSFER'|'SEPAY'>('CASH');
  const [voucherCode,setVoucherCode]=useState(''),[voucherPreview,setVoucherPreview]=useState<{finalRentalAmount:string;discountAmount:string}|null>(null);
  const [checkout,setCheckout]=useState<Checkout|null>(null);
  const [lastSync,setLastSync]=useState<number|null>(null),[syncProblem,setSyncProblem]=useState(false);
  const [location,setLocation]=useState<Location.LocationObjectCoords|null>(null);
  const [mapStationId,setMapStationId]=useState<number|null>(null),[vehicleStationId,setVehicleStationId]=useState<number|null>(null);
  const [reservations,setReservations]=useState<Reservation[]>([]),[batteryAvailability,setBatteryAvailability]=useState<Record<number,number>>({});
  const [notifications,setNotifications]=useState<Notice[]>([]),[unreadCount,setUnreadCount]=useState(0);
  const [noticeDetail,setNoticeDetail]=useState<Notice|null>(null),[noticesLoaded,setNoticesLoaded]=useState(false),[noticeBusy,setNoticeBusy]=useState(false);
  const noticeRequest=useRef(0),noticeMutation=useRef(false),noticeReload=useRef(false);
  const [issueType,setIssueType]=useState<'BREAKDOWN'|'LOW_BATTERY'|'ACCIDENT'|'OTHER'>('LOW_BATTERY');
  const [issueSeverity,setIssueSeverity]=useState<'LOW'|'MEDIUM'|'HIGH'|'CRITICAL'>('MEDIUM');
  const [issueDescription,setIssueDescription]=useState('');
  const [reviewRating,setReviewRating]=useState(5),[reviewComment,setReviewComment]=useState('');
  const [profileName,setProfileName]=useState(''),[profilePhone,setProfilePhone]=useState('');
  const [currentPassword,setCurrentPassword]=useState(''),[newPassword,setNewPassword]=useState('');
  const [pushEnabled,setPushEnabled]=useState(false),[pushToken,setPushToken]=useState('');

  const refresh = useCallback(()=>setRefreshKey(value=>value+1),[]);
  const detailSequence=useRef(0);
  const loadBookingDetail = useCallback(async (id:number,silent=false,isCurrent:()=>boolean=()=>true) => {
    if (!token) return;
    const request=++detailSequence.current;
    if(!silent){setBusy(true);setError('');}
    const results=await Promise.allSettled([
      api<Booking>('/bookings/'+id,token),
      api<PaymentSummary>('/bookings/'+id+'/payments/summary',token),
      api<Payment[]>('/bookings/'+id+'/payments',token),
      api<StatusHistory[]>('/bookings/'+id+'/history',token),
      api<{rating:number;comment:string|null}|null>('/bookings/'+id+'/review',token),
      api<BookingIssue[]>('/bookings/'+id+'/issues',token),
    ]);
    if(request!==detailSequence.current||!isCurrent())return;
    if(results[0].status==='fulfilled'){setBookingDetail(results[0].value);setSelectedBooking(results[0].value);}
    else if(!silent)setError(errorText(results[0].reason));
    if(results[1].status==='fulfilled')setPaymentSummary(results[1].value);
    if(results[2].status==='fulfilled')setPayments(list(results[2].value));
    if(results[3].status==='fulfilled')setHistory(list(results[3].value));
    if(results[4].status==='fulfilled')setExistingReview(results[4].value);
    if(results[5].status==='fulfilled')setIssues(list(results[5].value));
    if(!silent)setBusy(false);
  },[token]);

  useEffect(()=>{
    let active=true;
    void(async()=>{
      try{
        const configuredBase=await session.getApiBaseUrl();
        if(active)setApiBaseUrl(configuredBase);
        const saved=await session.get();
        const savedPush=await session.getPushToken();
        if(saved){
          const current=await api<User>('/users/me',saved);
          if(current.role==='CUSTOMER'&&active){
            setToken(saved);setUser(current);setProfileName(current.fullName||'');setProfilePhone(current.phone||'');
            setPushToken(savedPush||'');setPushEnabled(false);
            if(savedPush)void api('/notifications/devices/register',saved,{expoPushToken:savedPush,deviceName:Device.modelName||'Android'})
              .then(()=>{if(active)setPushEnabled(true);})
              .catch(()=>{if(active)setPushEnabled(false);});
          }else await session.clear();
        }
      }catch(e){await session.clear();if(active&&e instanceof ApiError&&e.status!==401)setError(errorText(e));}
      finally{if(active)setReady(true);}
    })();
    return()=>{active=false;};
  },[]);

  useEffect(()=>{
    if(!token)return;
    let active=true;
    void(async()=>{
      setBusy(true);setError('');
      try{
        if(tab==='home'||tab==='map'){
          const [stationData,vehicleData]=await Promise.all([
            api<Station[]|{items:Station[]}>('/stations',token),
            api<Vehicle[]|{items:Vehicle[]}>('/vehicles',token),
          ]);
          if(active){setStations(list(stationData).filter(x=>x.isActive!==false));setVehicles(list(vehicleData));setVehiclesLoaded(true);}
          if(tab==='home'){const data=await api<Booking[]|{items:Booking[]}>('/bookings/my',token);if(active)setBookings(list(data));}
        }else if(tab==='vehicles'){
          const data=await api<Vehicle[]|{items:Vehicle[]}>('/vehicles',token);if(active){setVehicles(list(data));setVehiclesLoaded(true);}
        }else if(tab==='bookings'){
          const data=await api<Booking[]|{items:Booking[]}>('/bookings/my',token);if(active)setBookings(list(data));
        }else if(tab==='profile'){
          const data=await api<User>('/users/me',token);if(active){setUser(data);setProfileName(data.fullName||'');setProfilePhone(data.phone||'');}
        }
      }catch(e){if(active){setError(errorText(e));if(e instanceof ApiError&&[401,403].includes(e.status)){await session.clear();setToken('');setUser(null);}}}
      finally{if(active)setBusy(false);}
    })();
    return()=>{active=false;};
  },[token,tab,refreshKey]);

  useEffect(()=>{
    if(!token)return;
    let active=true;
    const version=noticeRequest.current;
    if(noticeMutation.current||noticeReload.current)return;
    void api<number>('/notifications/unread-count',token).then(v=>{if(active&&!noticeMutation.current&&!noticeReload.current&&version===noticeRequest.current)setUnreadCount(Number(v||0));}).catch(()=>{});
    return()=>{active=false;};
  },[token,refreshKey]);

  // Quiet polling only while the app is foregrounded, and never interrupt a form or checkout.
  useEffect(()=>{
    if(!token||busy)return;
    let active=true,running=false;
    const tick=async()=>{
      if(!active||running||AppState.currentState!=='active')return;
      running=true;
      try{
        const noticeVersion=noticeRequest.current;
        const canSyncNotices=!noticeMutation.current&&!noticeReload.current;
        const jobs:Promise<unknown>[]=[
          api<Booking[]|{items:Booking[]}>('/bookings/my',token).then(v=>{if(active)setBookings(list(v));}),
        ];
        if(canSyncNotices)jobs.push(api<number>('/notifications/unread-count',token).then(v=>{if(active&&!noticeMutation.current&&!noticeReload.current&&noticeVersion===noticeRequest.current)setUnreadCount(Number(v||0));}));
        if(tab==='home'||tab==='map'||tab==='vehicles'||modal==='booking')jobs.push(api<Vehicle[]|{items:Vehicle[]}>('/vehicles',token).then(v=>{if(active){setVehicles(list(v));setVehiclesLoaded(true);}}));
        if(tab==='home'||tab==='map')jobs.push(api<Station[]|{items:Station[]}>('/stations',token).then(v=>{if(active)setStations(old=>{const next=list(v).filter(x=>x.isActive!==false);return JSON.stringify(old)===JSON.stringify(next)?old:next;});}));
        if(modal==='booking-detail'&&selectedBooking?.id)jobs.push(loadBookingDetail(selectedBooking.id,true,()=>active));
        if(modal==='checkout'&&selectedBooking?.id){
          const id=selectedBooking.id;
          jobs.push(api<PaymentSummary>('/bookings/'+id+'/payments/summary',token).then(summary=>{
            if(!active)return;
            setPaymentSummary(summary);
            if(summary.rental.outstanding<=0&&summary.deposit.collected>=summary.deposit.amountExpected){
              setCheckout(null);setModal('booking-detail');setNotice('Máy chủ đã xác nhận thu đủ tiền thuê và tiền cọc.');
              void loadBookingDetail(id);refresh();
            }
          }));
        }
        if(modal==='notifications'&&canSyncNotices){const version=noticeRequest.current;jobs.push(api<Notice[]>('/notifications',token).then(v=>{if(active&&version===noticeRequest.current&&!noticeMutation.current&&!noticeReload.current){setNotifications(list(v));setNoticesLoaded(true);}}));}
        if(modal==='swap'){
          jobs.push(api<Reservation[]>('/batteries/reservations/my',token).then(v=>{if(active)setReservations(list(v));}));
          jobs.push(api<Array<{stationId:number;availableBatteryCount:number}>>('/battery-swap/availability').then(v=>{if(active)setBatteryAvailability(Object.fromEntries(list(v).map(x=>[x.stationId,x.availableBatteryCount])));}));
        }
        const outcomes=await Promise.allSettled(jobs);
        if(active){const failed=outcomes.some(result=>result.status==='rejected');setSyncProblem(failed);if(!failed)setLastSync(Date.now());}
      }finally{running=false;}
    };
    const timer=setInterval(()=>void tick(),12000);
    const subscription=AppState.addEventListener('change',state=>{if(state==='active')void tick();});
    return()=>{active=false;clearInterval(timer);subscription.remove();};
  },[token,busy,tab,modal,selectedBooking?.id,loadBookingDetail,refresh]);
  useEffect(()=>{if(!token)detailSequence.current+=1;},[token]);

  useEffect(()=>{
    if(!token||tab!=='map')return;
    let active=true;
    void(async()=>{
      try{
        const permission=await Location.requestForegroundPermissionsAsync();
        if(permission.status!=='granted'){if(active)setNotice('Bạn có thể xem trạm trên bản đồ và bật vị trí để sắp xếp trạm gần nhất.');return;}
        const current=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
        if(active)setLocation(current.coords);
      }catch{if(active)setNotice('Không lấy được vị trí hiện tại. Bạn vẫn có thể xem danh sách trạm.');}
    })();
    return()=>{active=false;};
  },[token,tab]);

  useEffect(()=>{
    if(!token||isExpoGo)return;
    let active=true;
    let cleanup=()=>{};
    void import('expo-notifications').then(Notifications=>{
      if(!active)return;
      Notifications.setNotificationHandler({
        handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false}),
      });
      const received=Notifications.addNotificationReceivedListener(()=>refresh());
      const response=Notifications.addNotificationResponseReceivedListener(event=>{
        const bookingId=Number(event.notification.request.content.data?.bookingId);
        if(bookingId>0){setBookingDetail(null);setPaymentSummary(null);setPayments([]);setHistory([]);setIssues([]);setExistingReview(null);setSelectedBooking({id:bookingId} as Booking);setModal('booking-detail');void loadBookingDetail(bookingId);}
        else {setNoticeDetail(null);setModal('notifications');}
      });
      cleanup=()=>{received.remove();response.remove();};
    }).catch(()=>{});
    return()=>{active=false;cleanup();};
  },[token,refresh,loadBookingDetail]);

  const filteredVehicles=useMemo(()=>vehicles.filter(v=>{
    const text=[v.model?.brand,v.model?.name,v.code,v.licensePlate,v.station?.name].join(' ').toLowerCase();
    return text.includes(search.trim().toLowerCase())&&(!onlyAvailable||v.status==='ACTIVE')&&(!vehicleStationId||v.station?.id===vehicleStationId);
  }),[vehicles,search,onlyAvailable,vehicleStationId]);
  const availableBookingStations=useMemo(()=>{
    const byStation=new Map<number,{id:number;name:string;count:number}>();
    vehicles.forEach(vehicle=>{
      const station=vehicle.station;
      if(vehicle.status!=='ACTIVE'||!station||station.isActive===false)return;
      const current=byStation.get(station.id);
      if(current)current.count+=1;
      else byStation.set(station.id,{id:station.id,name:station.name,count:1});
    });
    return Array.from(byStation.values()).sort((a,b)=>a.name.localeCompare(b.name));
  },[vehicles]);
  const availableBookingVehicles=useMemo(()=>vehicles.filter(vehicle=>
    vehicle.status==='ACTIVE'&&vehicle.station?.isActive!==false&&vehicle.station?.id===selectedStationId
  ),[vehicles,selectedStationId]);
  const rentalEstimate=useMemo(()=>{
    const days=Math.max(0,Math.ceil((returnAt.getTime()-pickupAt.getTime())/86400000));
    return days*Number(selectedVehicle?.dailyRate||0);
  },[pickupAt,returnAt,selectedVehicle]);
  const validBookingPeriod=pickupAt.getTime()>Date.now()&&returnAt.getTime()>pickupAt.getTime();
  const discountedRentalEstimate=voucherPreview?Number(voucherPreview.finalRentalAmount):rentalEstimate;

  async function persistApiBaseUrl():Promise<string|null>{
    setApiConfigBusy(true);
    try{
      const normalized=await session.saveApiBaseUrl(apiBaseUrl);
      setApiBaseUrl(normalized);
      return normalized;
    }catch(e){setError(errorText(e));return null;}
    finally{setApiConfigBusy(false);}
  }

  async function saveApiConfiguration(){
    if(token){setError('Hãy đăng xuất trước khi đổi máy chủ để bảo vệ phiên đăng nhập.');return;}
    const saved=await persistApiBaseUrl();
    if(saved){setModal(null);setNotice('Đã lưu địa chỉ máy chủ API. Nếu vừa đổi backend, hãy đăng nhập lại.');}
  }

  async function authenticate(){
    setError('');setNotice('');
    if(!email.trim()||password.length<6||(isRegister&&!authName.trim())){setError('Vui lòng nhập đủ thông tin. Mật khẩu tối thiểu 6 ký tự.');return;}
    setBusy(true);
    try{
      const configured=await persistApiBaseUrl();
      if(!configured)return;
      const result=await api<{accessToken:string}>('/auth/'+(isRegister?'register':'login'),undefined,{
        email:email.trim(),password,...(isRegister?{fullName:authName.trim(),phone:authPhone.trim()||undefined}:{}),
      });
      const current=await api<User>('/users/me',result.accessToken);
      if(current.role!=='CUSTOMER')throw new Error('Ứng dụng dành cho khách hàng. Admin và Staff tiếp tục sử dụng website VoltGo.');
      await session.save(result.accessToken);setToken(result.accessToken);setUser(current);
      const savedPush=await session.getPushToken();
      if(savedPush){
        setPushToken(savedPush);
        try{await api('/notifications/devices/register',result.accessToken,{expoPushToken:savedPush,deviceName:Device.modelName||'Android'});setPushEnabled(true);}
        catch{setPushEnabled(false);}
      }else{setPushToken('');setPushEnabled(false);}
      setProfileName(current.fullName||'');setProfilePhone(current.phone||'');setPassword('');
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }

  async function logout(){
    const registeredPush=pushToken||await session.getPushToken();
    let pushUnregistered=!registeredPush;
    if(token&&registeredPush){try{await api('/notifications/devices/unregister',token,{expoPushToken:registeredPush});pushUnregistered=true;}catch{pushUnregistered=false;}}
    detailSequence.current+=1;setBookingDetail(null);setSelectedBooking(null);setPaymentSummary(null);setPayments([]);setHistory([]);setIssues([]);setExistingReview(null);setReservations([]);setSelectedVehicle(null);setCheckout(null);setTab('home');
    await session.clear();if(pushUnregistered)await session.clearPushToken();setToken('');setUser(null);setPushToken(pushUnregistered?'':registeredPush||'');setPushEnabled(!pushUnregistered&&Boolean(registeredPush));setBookings([]);setVehicles([]);setVehiclesLoaded(false);setStations([]);noticeRequest.current+=1;noticeMutation.current=false;noticeReload.current=false;setNotifications([]);setNoticeDetail(null);setNoticesLoaded(false);setNoticeBusy(false);setUnreadCount(0);setLastSync(null);setSyncProblem(false);setLocation(null);setMapStationId(null);setVehicleStationId(null);setModal(null);setNotice('');
  }

  async function openVehicle(vehicle:Vehicle){setSelectedVehicle(vehicle);setModal('vehicle');setVehicleReviews([]);setVehicleReviewSummary({total:0,averageRating:null});try{const result=await api<{items:VehicleReview[];total:number;averageRating:number|null}>('/vehicles/'+vehicle.id+'/reviews');setVehicleReviews(list(result.items));setVehicleReviewSummary({total:result.total,averageRating:result.averageRating});}catch{}}
  function startBooking(vehicle:Vehicle){
    setSelectedVehicle(vehicle);setSelectedStationId(vehicle.station?.id??null);setAcceptedBookingTerms(false);
    setPickupAt(new Date(Date.now()+24*60*60*1000));setReturnAt(new Date(Date.now()+48*60*60*1000));
    setPaymentMethod('CASH');setVoucherCode('');setVoucherPreview(null);setModal('booking');
  }
  async function previewVoucher(){
    if(!voucherCode.trim()||!selectedVehicle){setError('Nhập mã ưu đãi trước.');return;}
    if(!validBookingPeriod){setError('Hãy chọn thời gian nhận trong tương lai và thời gian trả sau thời gian nhận.');return;}
    setBusy(true);setError('');setVoucherPreview(null);
    try{
      const data=await api<{finalRentalAmount:string;discountAmount:string}>('/vouchers/preview',token,{code:voucherCode.trim(),rentalAmount:rentalEstimate});
      setVoucherPreview(data);setAcceptedBookingTerms(false);setNotice('Mã ưu đãi hợp lệ.');
    }catch(e){setVoucherPreview(null);setError(errorText(e));}
    finally{setBusy(false);}
  }

  async function createBooking(){
    if(!selectedVehicle)return;
    if(!validBookingPeriod){setError('Thời gian nhận và trả xe không hợp lệ.');return;}
    if(!selectedStationId||selectedVehicle.station?.id!==selectedStationId||!availableBookingVehicles.some(vehicle=>vehicle.id===selectedVehicle.id)){
      setError('Vui lòng chọn trạm đang có xe sẵn sàng và chọn xe tại trạm đó.');return;
    }
    if(voucherCode.trim()&&!voucherPreview){setError('Voucher chưa được kiểm tra cho mức tiền thuê hiện tại. Vui lòng áp dụng lại hoặc xóa mã.');return;}
    if(!acceptedBookingTerms){setError('Vui lòng xác nhận đã kiểm tra xe, trạm nhận, thời gian và chi phí dự kiến.');return;}
    setBusy(true);setError('');
    try{
      const created=await api<Booking>('/bookings',token,{
        vehicleId:selectedVehicle.id,pickupAt:pickupAt.toISOString(),returnAt:returnAt.toISOString(),
        preferredPaymentMethod:paymentMethod,...(voucherPreview?{voucherCode:voucherCode.trim()}:{}),
      });
      setModal('booking-detail');setSelectedBooking(created);setBookingDetail(created);setPaymentSummary(null);setPayments([]);setHistory([]);setIssues([]);setExistingReview(null);
      refresh();
      await loadBookingDetail(created.id);
      if(paymentMethod==='SEPAY')await startCheckout(created.id);
      else setNotice(paymentMethod==='CASH'?'Đã tạo đơn. Bạn thanh toán tại trạm theo hướng dẫn của nhân viên.':'Đã tạo đơn. Nhân viên sẽ xác nhận khoản chuyển khoản khi đối soát.');
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }

  async function startCheckout(bookingId:number){
    setBusy(true);setError('');
    try{
      const result=await api<Checkout>('/payments/sepay/bookings/'+bookingId+'/checkout',token,{purpose:'BOOKING'});
      setCheckout(result);setModal('checkout');
    }catch(e){setError(errorText(e));setNotice('Đơn thuê đã được tạo. Bạn có thể thử thanh toán lại trong chi tiết đơn khi cấu hình SePay sẵn sàng.');}
    finally{setBusy(false);}
  }
  const checkoutHtml=useMemo(()=>{
    if(!checkout)return '';
    const fields=Object.entries(checkout.fields).map(([key,value])=>'<input type="hidden" name="'+escapeHtml(key)+'" value="'+escapeHtml(String(value))+'"/>').join('');
    return '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><p>Đang chuyển tới cổng thanh toán SePay...</p><form id="checkout" method="'+escapeHtml(checkout.method||'POST')+'" action="'+escapeHtml(checkout.action)+'">'+fields+'</form><script>document.getElementById("checkout").submit();</script></body></html>';
  },[checkout]);

  async function openBooking(item:Booking){
    setSelectedBooking(item);setBookingDetail(item);setPaymentSummary(null);setPayments([]);setHistory([]);setIssues([]);setExistingReview(null);
    setModal('booking-detail');await loadBookingDetail(item.id);
  }
  async function cancelBooking(){
    if(!selectedBooking)return;
    setBusy(true);setError('');
    try{await api('/bookings/'+selectedBooking.id+'/cancel',token,{reason:'Khách hàng yêu cầu hủy đơn'},'PATCH');setNotice('Đã gửi yêu cầu hủy đơn.');await loadBookingDetail(selectedBooking.id);refresh();}
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  }

  async function openSwap(){
    setModal('swap');setBusy(true);setError('');
    try{
      const [mine,availability,myBookings]=await Promise.all([
        api<Reservation[]>('/batteries/reservations/my',token),
        api<Array<{stationId:number;availableBatteryCount:number}>>('/battery-swap/availability'),
        api<Booking[]>('/bookings/my',token),
      ]);
      setReservations(list(mine));setBookings(list(myBookings));setBatteryAvailability(Object.fromEntries(list(availability).map(x=>[x.stationId,x.availableBatteryCount])));
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  async function reserveBattery(booking:Booking){
    const stationId=booking.vehicle?.station?.id;
    if(!stationId){setError('Chưa xác định được trạm hiện tại của xe trong đơn. Vui lòng liên hệ nhân viên.');return;}
    setBusy(true);setError('');
    try{
      await api('/batteries/reservations',token,{stationId,bookingId:booking.id});
      const mine=await api<Reservation[]>('/batteries/reservations/my',token);setReservations(list(mine));
      setNotice('Đã giữ lượt đổi pin. Vui lòng đến đúng trạm trong thời hạn hiển thị.');
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  async function cancelReservation(id:number){
    setBusy(true);setError('');
    try{await api('/batteries/reservations/'+id+'/cancel',token,undefined,'PATCH');setReservations(old=>old.map(x=>x.id===id?{...x,status:'CANCELLED'}:x));}
    catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }

  async function reloadNotifications(){
    if(!token||noticeMutation.current||noticeReload.current)return;
    const version=++noticeRequest.current;noticeReload.current=true;setNoticeBusy(true);setError('');
    try{
      const [items,count]=await Promise.all([api<Notice[]>('/notifications',token),api<number>('/notifications/unread-count',token)]);
      if(version===noticeRequest.current){setNotifications(list(items));setUnreadCount(Number(count||0));setNoticesLoaded(true);}
    }catch(e){if(version===noticeRequest.current)setError(errorText(e));}
    finally{if(version===noticeRequest.current){noticeReload.current=false;setNoticeBusy(false);}}
  }
  async function openNotifications(){
    setNoticeDetail(null);setModal('notifications');await reloadNotifications();
  }
  async function markNotificationRead(item:Notice){
    if(item.readAt||noticeMutation.current||noticeReload.current)return;
    const version=++noticeRequest.current;noticeMutation.current=true;setNoticeBusy(true);
    try{
      const updated=await api<Notice>('/notifications/'+item.id+'/read',token,undefined,'PATCH');
      if(version!==noticeRequest.current)return;
      setNotifications(old=>old.map(x=>x.id===item.id?updated:x));
      const count=await api<number>('/notifications/unread-count',token);
      if(version===noticeRequest.current)setUnreadCount(Number(count||0));
    }catch(e){if(version===noticeRequest.current)setError(errorText(e));}
    finally{if(version===noticeRequest.current){noticeMutation.current=false;setNoticeBusy(false);}}
  }
  async function markAllNotificationsRead(){
    if(noticeMutation.current||noticeReload.current)return;
    const version=++noticeRequest.current;noticeMutation.current=true;setNoticeBusy(true);setError('');
    try{
      await api('/notifications/read-all',token,undefined,'PATCH');
      if(version!==noticeRequest.current)return;
      const [items,count]=await Promise.all([api<Notice[]>('/notifications',token),api<number>('/notifications/unread-count',token)]);
      if(version===noticeRequest.current){setNotifications(list(items));setUnreadCount(Number(count||0));setNoticesLoaded(true);}
    }catch(e){if(version===noticeRequest.current)setError(errorText(e));}
    finally{if(version===noticeRequest.current){noticeMutation.current=false;setNoticeBusy(false);}}
  }

  async function submitIssue(){
    if(!selectedBooking||issueDescription.trim().length<10){setError('Mô tả sự cố cần ít nhất 10 ký tự.');return;}
    setBusy(true);setError('');
    try{
      let coords:Location.LocationObjectCoords|null=null;
      try{const permission=await Location.requestForegroundPermissionsAsync();if(permission.status==='granted')coords=(await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced})).coords;}catch{}
      await api('/bookings/'+selectedBooking.id+'/issues',token,{
        issueType,severity:issueSeverity,description:issueDescription.trim(),
        ...(coords?{latitude:coords.latitude,longitude:coords.longitude}:{}),
      });
      setModal('booking-detail');setIssueDescription('');setNotice('Đã gửi báo cáo sự cố cho nhân viên.');await loadBookingDetail(selectedBooking.id);
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  async function submitReview(){
    if(!selectedBooking)return;
    setBusy(true);setError('');
    try{
      await api('/bookings/'+selectedBooking.id+'/review',token,{rating:reviewRating,comment:reviewComment.trim()||undefined});
      setModal('booking-detail');setNotice('Cảm ơn bạn đã đánh giá chuyến đi.');setReviewComment('');await loadBookingDetail(selectedBooking.id);
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }

  async function saveProfile(){
    setBusy(true);setError('');
    try{const updated=await api<User>('/users/me',token,{fullName:profileName.trim(),phone:profilePhone.trim()||null},'PATCH');setUser(updated);setModal(null);setNotice('Đã cập nhật hồ sơ.');}
    catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  async function changePassword(){
    if(!currentPassword||newPassword.length<8||newPassword.length>72){setError('Mật khẩu mới cần từ 8 đến 72 ký tự và phải nhập mật khẩu hiện tại.');return;}
    setBusy(true);setError('');
    try{await api('/users/me/password',token,{currentPassword,newPassword},'PATCH');setCurrentPassword('');setNewPassword('');setModal(null);setNotice('Đã đổi mật khẩu.');}
    catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  async function enablePush(){
    setBusy(true);setError('');
    try{
      if(isExpoGo)throw new Error('Expo Go không hỗ trợ thông báo đẩy. Thông báo trong ứng dụng vẫn tự cập nhật.');
      if(!Device.isDevice)throw new Error('Thông báo đẩy cần chạy trên điện thoại Android thật.');
      const Notifications=await import('expo-notifications');
      if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('voltgo-updates',{name:'VoltGo',importance:Notifications.AndroidImportance.DEFAULT});
      const permission=await Notifications.getPermissionsAsync();
      const final=permission.status==='granted'?permission:await Notifications.requestPermissionsAsync();
      if(final.status!=='granted')throw new Error('Bạn chưa cấp quyền thông báo cho VoltGo.');
      const projectId=Constants.expoConfig?.extra?.eas?.projectId||Constants.easConfig?.projectId;
      if(!projectId)throw new Error('Cần cấu hình EAS projectId trước khi đăng ký thông báo đẩy. Xem mobile/README.md.');
      const push=await Notifications.getExpoPushTokenAsync({projectId});
      await api('/notifications/devices/register',token,{expoPushToken:push.data,deviceName:Device.modelName||'Android'});
      await session.savePushToken(push.data);setPushToken(push.data);setPushEnabled(true);setNotice('Đã bật thông báo đẩy cho VoltGo.');
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }

  function closeModal(){
    if(modal==='notifications'&&noticeDetail){setNoticeDetail(null);setError('');return;}
    if(modal==='checkout'){
      setCheckout(null);setModal('booking-detail');if(selectedBooking?.id)void loadBookingDetail(selectedBooking.id);refresh();return;
    }
    if(!busy)detailSequence.current+=1;
    setModal(null);setCheckout(null);setError('');
  }

  function openDirections(station:Station){setMapStationId(station.id);setModal(null);setTab('map');}
  function browseVehicles(station?:Station){setSearch('');setVehicleStationId(station?.id??null);setOnlyAvailable(true);setTab('vehicles');}
  const availableCounts=useMemo(()=>vehicles.reduce<Record<number,number>>((counts,v)=>{if(v.status==='ACTIVE'&&v.station)counts[v.station.id]=(counts[v.station.id]||0)+1;return counts;},{}),[vehicles]);
  if(!ready)return <SafeAreaView style={styles.center}><ActivityIndicator size="large" color="#087d58"/></SafeAreaView>;
  if(!user)return <SafeAreaView style={styles.root}><ScrollView contentContainerStyle={styles.auth} keyboardShouldPersistTaps="handled">
    <Text style={styles.brand}>VoltGo <Text style={styles.bolt}>⚡</Text></Text>
    <Text style={styles.authTitle}>{isRegister?'Tạo tài khoản':'Chào mừng trở lại'}</Text>
    <Text style={styles.muted}>Di chuyển xanh, khám phá tự do.</Text>
    <Pressable onPress={()=>setShowServer(v=>!v)}><Text style={styles.link}>{showServer?"Ẩn cấu hình máy chủ":"Cấu hình máy chủ  ⚙"}</Text></Pressable>
    {showServer&&<><Field label="Địa chỉ máy chủ API" value={apiBaseUrl} onChangeText={setApiBaseUrl} placeholder="https://ten-mien-cua-ban/api" autoCapitalize="none"/>
    <ActionButton title={apiConfigBusy?'Đang lưu...':'Lưu địa chỉ máy chủ'} secondary onPress={()=>void saveApiConfiguration()} disabled={apiConfigBusy}/>
    <Text style={styles.smallCenter}>Mặc định dùng API HTTPS VoltGo. Có thể đổi sang máy chủ LAN hoặc máy ảo Android khi phát triển.</Text></>}
    {isRegister&&<Field label="Họ và tên" value={authName} onChangeText={setAuthName} placeholder="Nguyễn Văn A"/>}
    <Field label="Email" value={email} onChangeText={setEmail} placeholder="ban@example.com" keyboardType="email-address"/>
    {isRegister&&<Field label="Số điện thoại" value={authPhone} onChangeText={setAuthPhone} placeholder="09..." keyboardType="phone-pad"/>}
    <Field label="Mật khẩu" value={password} onChangeText={setPassword} secureTextEntry placeholder="Tối thiểu 6 ký tự"/>
    {!!notice&&<Text style={styles.successText}>{notice}</Text>}
    {!!error&&<Text style={styles.error}>{error}</Text>}
    <ActionButton title={busy?'Đang xử lý...':isRegister?'Đăng ký tài khoản':'Đăng nhập'} onPress={()=>void authenticate()} disabled={busy}/>
    <Pressable onPress={()=>{setIsRegister(!isRegister);setError('');}}><Text style={styles.link}>{isRegister?'Đã có tài khoản? Đăng nhập':'Chưa có tài khoản? Đăng ký ngay'}</Text></Pressable>
    <Text style={styles.smallCenter}>Ứng dụng dành cho khách hàng VoltGo. Nhân viên và quản trị viên sử dụng website.</Text>
  </ScrollView></SafeAreaView>;

  const tabs:{id:Tab;label:string;icon:React.ComponentProps<typeof Ionicons>['name'];tone:Tone}[]=[
    {id:'home',tone:'green',label:'Trang chủ',icon:'home-outline'},{id:'map',tone:'blue',label:'Bản đồ',icon:'map-outline'},
    {id:'vehicles',tone:'teal',label:'Xe điện',icon:'bicycle-outline'},{id:'bookings',tone:'purple',label:'Đơn thuê',icon:'receipt-outline'},
    {id:'profile',tone:'slate',label:'Cá nhân',icon:'person-outline'},
  ];
  const currentTrip=bookings.find(b=>b.status==='RENTING')||bookings.find(b=>b.status==='CONFIRMED')||bookings.find(b=>b.status==='PENDING');
  const currentBookings=bookings.filter(b=>bookingFilter==='all'||((bookingFilter==='active')===['PENDING','CONFIRMED','RENTING'].includes(b.status)));
  return <SafeAreaView style={styles.root}>
    <View style={styles.header}><View><Text style={styles.brand}>VoltGo <Text style={styles.bolt}>⚡</Text></Text><Text style={styles.headerSub}>DI CHUYỂN XANH MỖI NGÀY</Text></View><Pressable style={styles.bell} onPress={()=>void openNotifications()}><Ionicons name="notifications-outline" size={22} color={colors.blue}/>{unreadCount>0&&<Text style={styles.badge}>{unreadCount>99?'99+':unreadCount}</Text>}</Pressable></View>
    {!!notice&&<Pressable onPress={()=>setNotice('')} style={styles.notice}><Text style={styles.noticeText}>{notice}  ×</Text></Pressable>}
    {!!error&&<Pressable onPress={()=>setError('')} style={styles.errorBanner}><Text style={styles.error}>{error}  ×</Text></Pressable>}
    {tab==='map'?<StationMapScreen stations={stations} location={location} initialStationId={mapStationId} onLocation={setLocation} onVehicles={browseVehicles} availableCounts={vehiclesLoaded?availableCounts:null}/>:<ScrollView style={styles.flex} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} tintColor="#087d58"/>}>
      {tab==='home'&&<View style={styles.gap}>
        <View style={styles.welcomeRow}><View style={{flex:1}}><Text style={styles.eyebrow}>VOLTGO · ĐÀ NẴNG</Text><Text style={styles.heroTitle}>Chào {user.fullName.split(" ").slice(-1)[0]}!</Text></View><View style={[styles.greenTag,{backgroundColor:colors.tealSoft}]}><Ionicons name="leaf-outline" size={14} color={colors.teal}/><Text style={[styles.link,{color:colors.teal}]}>Đi xanh</Text></View></View>
        <Pressable accessibilityRole="button" style={styles.homeSearch} onPress={()=>{setMapStationId(null);setTab('map');}}><Ionicons name="search-outline" size={21} color="#087d58"/><View style={{flex:1}}><Text style={styles.cardTitle}>Bạn muốn nhận xe ở đâu?</Text><Text style={styles.muted}>Tìm trạm và đường đi</Text></View><Ionicons name="chevron-forward" size={18} color="#617269"/></Pressable>
        <View style={styles.quickGrid}>
          {([{icon:'bicycle-outline',label:'Thuê xe',tone:'green',action:()=>browseVehicles()},{icon:'map-outline',label:'Trạm xe',tone:'blue',action:()=>{setMapStationId(null);setTab('map');}},{icon:'battery-charging-outline',label:'Đổi pin',tone:'amber',action:()=>void openSwap()},{icon:'receipt-outline',label:'Đơn thuê',tone:'purple',action:()=>setTab('bookings')}] as const).map(item=><Pressable key={item.label} accessibilityRole="button" style={styles.quickCard} onPress={item.action}><View style={[styles.quickIconWrap,{backgroundColor:tones[item.tone].bg}]}><Ionicons name={item.icon} size={24} color={tones[item.tone].fg}/></View><Text style={styles.quickLabel}>{item.label}</Text></Pressable>)}
        </View>
        {currentTrip&&<Pressable accessibilityRole="button" style={[styles.tripCard,{backgroundColor:tones[statusTone(currentTrip.status)].bg,borderColor:tones[statusTone(currentTrip.status)].fg+'30'}]} onPress={()=>void openBooking(currentTrip)}>
          <View style={styles.rowBetween}><Text style={styles.eyebrow}>CHUYẾN ĐI CỦA BẠN</Text><StatusPill status={currentTrip.status}/></View>
          <Text style={styles.cardTitle}>{currentTrip.vehicle?.model?.brand} {currentTrip.vehicle?.model?.name} · #{currentTrip.id}</Text>
          <Text style={styles.muted}>Nhận {dateText(currentTrip.pickupAt)} · Trả {dateText(currentTrip.returnAt)}</Text>
          <Text style={styles.link}>Theo dõi đơn thuê →</Text>
        </Pressable>}
        <View style={styles.rowBetween}><ScreenTitle title="Xe nổi bật" subtitle="Xe đang sẵn sàng cho thuê"/><Pressable onPress={()=>browseVehicles()}><Text style={styles.link}>Xem tất cả</Text></Pressable></View>
        {vehicles.filter(v=>v.status==='ACTIVE').slice(0,4).map(v=><VehicleTile key={v.id} vehicle={v} base={apiBaseUrl} onPress={()=>void openVehicle(v)}/>)}
        {!busy&&!vehicles.some(v=>v.status==='ACTIVE')&&<Text style={styles.empty}>Hiện chưa có xe sẵn sàng.</Text>}
        <ScreenTitle title="Trạm xe" subtitle="Các điểm nhận và trả xe VoltGo"/>
        {stations.slice(0,3).map(st=><Pressable key={st.id} style={styles.stationCard} onPress={()=>openDirections(st)}><Text style={styles.cardTitle}>{st.name}</Text><Text style={styles.muted}>{st.address}</Text><Text style={styles.link}>Xem trên bản đồ →</Text></Pressable>)}
      </View>}

      {tab==='vehicles'&&<View style={styles.gap}>
        <ScreenTitle title="Chọn xe điện" subtitle="Tìm xe phù hợp với hành trình của bạn"/>
        <View style={styles.homeSearch}><Ionicons name="search-outline" size={19} color="#617269"/><TextInput style={styles.searchInput} value={search} onChangeText={setSearch} placeholder="Tên xe, mã xe hoặc trạm"/>{!!search&&<Pressable onPress={()=>setSearch('')}><Ionicons name="close-circle" size={19} color="#617269"/></Pressable>}</View>{vehicleStationId!==null&&<Pressable style={styles.greenTag} onPress={()=>setVehicleStationId(null)}><Text style={styles.link}>{stations.find(s=>s.id===vehicleStationId)?.name||"Trạm đã chọn"} · Bỏ lọc</Text><Ionicons name="close" size={14} color="#087d58"/></Pressable>}
        <Pressable style={styles.filterToggle} onPress={()=>setOnlyAvailable(v=>!v)}><Text style={styles.filterText}>{onlyAvailable?'✓':'○'}  Chỉ hiển thị xe sẵn sàng</Text></Pressable>
        <Text style={styles.muted}>{filteredVehicles.length} xe phù hợp</Text>
        {filteredVehicles.map(v=><VehicleTile key={v.id} vehicle={v} base={apiBaseUrl} onPress={()=>void openVehicle(v)}/>)}
        {!busy&&filteredVehicles.length===0&&<Text style={styles.empty}>Không tìm thấy xe phù hợp.</Text>}
      </View>}

      {tab==='bookings'&&<View style={styles.gap}>
        <ScreenTitle title="Đơn thuê của tôi" subtitle="Theo dõi lịch thuê và thanh toán"/>
        <View style={styles.filterRow}>{([{key:"all",label:"Tất cả"},{key:"active",label:"Đang diễn ra"},{key:"past",label:"Lịch sử"}] as const).map(item=><Pressable accessibilityRole="button" key={item.key} onPress={()=>setBookingFilter(item.key)} style={[styles.filterChip,bookingFilter===item.key&&styles.filterChipActive]}><Text style={[styles.filterChipText,bookingFilter===item.key&&styles.filterChipTextActive]}>{item.label}</Text></Pressable>)}</View>
        {currentBookings.map(b=><Pressable key={b.id} style={[styles.bookingCard,{borderLeftWidth:3,borderLeftColor:tones[statusTone(b.status)].fg}]} onPress={()=>void openBooking(b)}>
          <View style={styles.rowBetween}><Text style={styles.cardTitle}>Đơn thuê #{b.id}</Text><StatusPill status={b.status}/></View>
          <Text style={styles.bodyText}>{b.vehicle?.model?.brand} {b.vehicle?.model?.name} · {b.vehicle?.code}</Text>
          <Text style={styles.muted}>Nhận: {dateText(b.pickupAt)}</Text><Text style={styles.muted}>Trả: {dateText(b.returnAt)}</Text>
          <View style={styles.rowBetween}><Text style={styles.price}>{money(b.rentalAmount)}</Text><Text style={styles.link}>Chi tiết →</Text></View>
        </Pressable>)}
        {!busy&&currentBookings.length===0&&<Text style={styles.empty}>Không có đơn thuê trong mục này.</Text>}
      </View>}

      {tab==='profile'&&<View style={styles.gap}>
        <ScreenTitle title="Tài khoản" subtitle="Quản lý thông tin và tiện ích cá nhân"/>
        <View style={styles.profileCard}><Text style={styles.profileAvatar}>{(user.fullName||'V').slice(0,1).toUpperCase()}</Text><View style={{flex:1,gap:3}}><Text style={styles.profileName}>{user.fullName}</Text><Text style={styles.muted}>{user.email}</Text><Text style={styles.muted}>{user.phone||'Chưa cập nhật số điện thoại'}</Text></View></View>
        <Text style={styles.sectionTitle}>Tài khoản & bảo mật</Text>
        <View style={styles.menuGroup}><MenuRow icon="person-outline" label="Chỉnh sửa hồ sơ" onPress={()=>setModal('profile-edit')}/><MenuRow icon="lock-closed-outline" tone="purple" label="Đổi mật khẩu" onPress={()=>setModal('password')}/></View>
        <Text style={styles.sectionTitle}>Tiện ích</Text>
        <View style={styles.menuGroup}><MenuRow icon="notifications-outline" tone="blue" label="Thông báo" count={unreadCount} onPress={()=>void openNotifications()}/><MenuRow icon="battery-charging-outline" tone="amber" label="Giữ pin / Đổi pin" onPress={()=>void openSwap()}/><MenuRow icon="notifications-circle-outline" tone="teal" label="Thông báo đẩy" detail={isExpoGo?'Expo Go: nhận thông báo trong app':pushEnabled?'Đang bật':'Chưa bật'} disabled={isExpoGo||pushEnabled||busy} onPress={()=>void enablePush()}/></View>
        <Text style={styles.sectionTitle}>Hệ thống</Text>
        <View style={styles.menuGroup}><MenuRow icon="server-outline" tone="slate" label="Máy chủ API" detail="Đăng xuất trước khi đổi máy chủ" onPress={()=>setModal('server')}/><MenuRow icon="log-out-outline" label="Đăng xuất" danger onPress={()=>Alert.alert('Đăng xuất','Bạn có muốn đăng xuất khỏi VoltGo?',[{text:'Ở lại',style:'cancel'},{text:'Đăng xuất',style:'destructive',onPress:()=>void logout()}])}/></View>
        <Text style={styles.smallCenter}>VoltGo Mobile · Dành cho khách hàng</Text>
      </View>}
    </ScrollView>}
    <View style={styles.bottomNav}>{tabs.map(item=><Pressable key={item.id} onPress={()=>{if(item.id==='map')setMapStationId(null);if(item.id==='vehicles')setVehicleStationId(null);setTab(item.id);setModal(null);}} style={styles.navItem} accessibilityRole="tab" accessibilityState={{selected:tab===item.id}}><View style={[styles.navIconWrap,tab===item.id&&{backgroundColor:tones[item.tone].bg}]}><Ionicons name={item.icon} size={21} color={tab===item.id?tones[item.tone].fg:colors.muted}/></View><Text style={[styles.navLabel,tab===item.id&&{color:tones[item.tone].fg,fontWeight:'700'}]}>{item.label}</Text></Pressable>)}</View>

    <Modal visible={modal!==null} animationType="slide" onRequestClose={closeModal}>
      <SafeAreaView style={styles.modalRoot}>
        <View style={styles.modalHeader}><Pressable onPress={closeModal}><Text style={styles.link}>← Đóng</Text></Pressable><Text style={styles.modalHeading}>
          {modal==='vehicle'?'Chi tiết xe':modal==='booking'?'Đặt thuê xe':modal==='booking-detail'?'Chi tiết đơn thuê':modal==='checkout'?'Thanh toán SePay':modal==='swap'?'Đổi pin':modal==='notifications'?(noticeDetail?'Chi tiết thông báo':'Thông báo'):modal==='issue'?'Báo cáo sự cố':modal==='review'?'Đánh giá xe':modal==='profile-edit'?'Chỉnh sửa hồ sơ':modal==='password'?'Đổi mật khẩu':'Cấu hình máy chủ'}
        </Text><View style={{width:42}}/></View>
        {!!error&&<Text style={styles.error}>{error}</Text>}
        {modal==='vehicle'&&selectedVehicle&&<ScrollView contentContainerStyle={styles.modalBody}>
          <VehiclePhoto vehicle={selectedVehicle} base={apiBaseUrl} large/>
          <Text style={styles.screenTitle}>{selectedVehicle.model?.brand} {selectedVehicle.model?.name}</Text><StatusPill status={selectedVehicle.status}/>
          <Text style={styles.bodyText}>{selectedVehicle.model?.specifications||'Thông tin xe đang được cập nhật.'}</Text>
          <Panel><Text style={styles.cardTitle}>Thông tin thuê</Text><Text>Giá thuê: {money(selectedVehicle.dailyRate)} / ngày</Text><Text>Tiền cọc: {money(selectedVehicle.depositAmount)}</Text><Text>Mã xe: {selectedVehicle.code}</Text><Text>Biển số: {selectedVehicle.licensePlate}</Text><Text>Trạm: {selectedVehicle.station?.name}</Text><Text style={styles.muted}>{selectedVehicle.station?.address}</Text>{selectedVehicle.station&&<Pressable style={styles.routeLink} onPress={()=>{if(selectedVehicle.station)openDirections(selectedVehicle.station);}}><Ionicons name="navigate-outline" size={17} color="#087d58"/><Text style={styles.link}>Chỉ đường tới trạm</Text></Pressable>}</Panel>
          <Panel><Text style={styles.cardTitle}>Đánh giá khách hàng</Text><Text style={styles.price}>{vehicleReviewSummary.averageRating===null?'Chưa có đánh giá':vehicleReviewSummary.averageRating+' / 5 ★'}</Text><Text style={styles.muted}>{vehicleReviewSummary.total} lượt đánh giá</Text>{vehicleReviews.slice(0,8).map(review=><View key={review.id} style={styles.historyRow}><Text style={styles.cardTitle}>{review.rating}/5 ★</Text><Text>{review.comment||'Khách hàng không để lại nhận xét.'}</Text><Text style={styles.muted}>{dateText(review.createdAt)}</Text></View>)}</Panel>
          <ActionButton title="Đặt thuê xe này" disabled={selectedVehicle.status!=='ACTIVE'} onPress={()=>startBooking(selectedVehicle)}/>
        </ScrollView>}

        {modal==='booking'&&selectedVehicle&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Text style={styles.cardTitle}>{selectedVehicle.model?.brand} {selectedVehicle.model?.name}</Text>
          <Text style={styles.sectionTitle}>Chọn trạm nhận xe</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stationChoices}>
            {availableBookingStations.map(station=><Pressable key={station.id} style={[styles.stationChoice,selectedStationId===station.id&&styles.stationChoiceActive]} onPress={()=>{
              const first=vehicles.find(vehicle=>vehicle.status==='ACTIVE'&&vehicle.station?.isActive!==false&&vehicle.station?.id===station.id);
              if(first){setSelectedStationId(station.id);setSelectedVehicle(first);setVoucherPreview(null);setAcceptedBookingTerms(false);}
            }}>
              <Text style={styles.stationChoiceText}>{station.name}</Text><Text style={styles.stationChoiceMeta}>{station.count} xe sẵn sàng</Text>
            </Pressable>)}
          </ScrollView>
          <Text style={styles.fieldLabel}>Chọn xe tại trạm đã chọn</Text>
          {availableBookingVehicles.map(vehicle=><Pressable key={vehicle.id} style={[styles.vehicleOption,selectedVehicle.id===vehicle.id&&styles.vehicleOptionActive]} onPress={()=>{
            setSelectedVehicle(vehicle);setVoucherPreview(null);setAcceptedBookingTerms(false);
          }}>
            <Text style={styles.choiceTitle}>{vehicle.model?.brand} {vehicle.model?.name}</Text>
            <Text style={styles.muted}>{vehicle.code} · {money(vehicle.dailyRate)}/ngày · Cọc {money(vehicle.depositAmount)}</Text>
          </Pressable>)}
          {!availableBookingVehicles.length&&<Text style={styles.empty}>Trạm này hiện chưa có xe sẵn sàng.</Text>}
          <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>Thời gian nhận xe</Text><ActionButton secondary title={dateText(pickupAt.toISOString())} onPress={()=>{setDatePicker('pickup');setDatePickerStage('date');setDateDraft(pickupAt);}}/></View>
          <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>Thời gian trả xe</Text><ActionButton secondary title={dateText(returnAt.toISOString())} onPress={()=>{setDatePicker('return');setDatePickerStage('date');setDateDraft(returnAt);}}/></View>
          {datePicker&&<DateTimePicker
            value={Platform.OS==='android'&&datePickerStage==='time'?dateDraft:(datePicker==='pickup'?pickupAt:returnAt)}
            mode={Platform.OS==='ios'?'datetime':datePickerStage}
            display={Platform.OS==='ios'?'spinner':datePickerStage==='date'?'calendar':'clock'}
            minimumDate={Platform.OS==='android'&&datePickerStage==='time'?undefined:(datePicker==='return'?pickupAt:new Date())}
            onChange={(event,date)=>{
              if(event.type==='set'&&date){
                if(Platform.OS==='android'&&datePickerStage==='date'){
                  setDateDraft(date);
                  setDatePickerStage('time');
                  return;
                }
                const selected=new Date(Platform.OS==='android'?dateDraft:date);
                if(Platform.OS==='android')selected.setHours(date.getHours(),date.getMinutes(),0,0);
                if(datePicker==='pickup'){
                  setPickupAt(selected);
                  if(returnAt<=selected)setReturnAt(new Date(selected.getTime()+24*60*60*1000));
                }else setReturnAt(selected);
                setVoucherPreview(null);setAcceptedBookingTerms(false);
              }
              setDatePicker(null);
              setDatePickerStage('date');
            }}
          />}
          <Panel>
            <Text style={styles.cardTitle}>Chi phí dự kiến</Text>
            <Text>Tiền thuê trước giảm: {money(rentalEstimate)}</Text>
            {voucherPreview&&<Text>Voucher {voucherCode.trim().toUpperCase()}: −{money(voucherPreview.discountAmount)}</Text>}
            <Text>Tiền thuê sau giảm: {money(discountedRentalEstimate)}</Text>
            <Text>Tiền cọc (hoàn lại theo điều kiện thuê): {money(selectedVehicle.depositAmount)}</Text>
            <Text style={styles.price}>Tổng dự kiến cần chuẩn bị: {money(discountedRentalEstimate+Number(selectedVehicle.depositAmount))}</Text>
            <Text style={styles.muted}>Tổng gồm tiền thuê và tiền cọc, chưa phải khoản đã thu. Tiền cọc được đối soát khi trả xe; phụ phí (nếu có) được thông báo riêng.</Text>
          </Panel>
          <Field label="Mã voucher (không bắt buộc)" value={voucherCode} onChangeText={v=>{setVoucherCode(v);setVoucherPreview(null);setAcceptedBookingTerms(false);}} placeholder="Nhập mã ưu đãi"/>
          <ActionButton title="Kiểm tra voucher" secondary onPress={()=>void previewVoucher()} disabled={busy||!validBookingPeriod}/>
          {voucherCode.trim()&&!voucherPreview&&<Text style={styles.muted}>Hãy kiểm tra lại voucher sau khi nhập mã hoặc thay đổi thời gian thuê.</Text>}
          {voucherPreview&&<Text style={styles.successText}>Giảm {money(voucherPreview.discountAmount)} · Còn {money(voucherPreview.finalRentalAmount)}</Text>}
          <Text style={styles.fieldLabel}>Phương thức thanh toán</Text>
          {(['CASH','TRANSFER','SEPAY'] as const).map(method=><Pressable key={method} onPress={()=>setPaymentMethod(method)} style={[styles.choice,paymentMethod===method&&styles.choiceActive]}><Text style={styles.choiceTitle}>{paymentMethod===method?'◉':'○'}  {method==='CASH'?'Tiền mặt tại trạm':method==='TRANSFER'?'Chuyển khoản ngân hàng':'SePay · Thanh toán trực tuyến'}</Text></Pressable>)}
          <Text style={styles.muted}>Tiền thuê và tiền cọc được thanh toán trong cùng một lượt nếu chọn SePay. Với tiền mặt/chuyển khoản, nhân viên xác nhận khi đối soát.</Text>
          <Pressable accessibilityRole="checkbox" accessibilityState={{checked:acceptedBookingTerms}} style={styles.termsRow} onPress={()=>setAcceptedBookingTerms(value=>!value)}>
            <Text style={[styles.termsCheck,acceptedBookingTerms&&styles.termsCheckActive]}>{acceptedBookingTerms?'✓':''}</Text>
            <Text style={styles.termsText}>Tôi đã kiểm tra thông tin xe, trạm nhận, thời gian và bảng kê chi phí dự kiến trước khi gửi yêu cầu đặt xe.</Text>
          </Pressable>
          <ActionButton title={busy?'Đang tạo đơn...':'Xác nhận đặt xe'} onPress={()=>void createBooking()} disabled={busy||!validBookingPeriod||!acceptedBookingTerms||!availableBookingVehicles.length||(Boolean(voucherCode.trim())&&!Boolean(voucherPreview))}/>
        </ScrollView>}

        {modal==='booking-detail'&&<ScrollView contentContainerStyle={styles.modalBody}>
          {!bookingDetail?<ActivityIndicator color="#087d58"/>:<>
            <View style={styles.rowBetween}><Text style={styles.screenTitle}>Đơn #{bookingDetail.id}</Text><StatusPill status={bookingDetail.status}/></View>
            <Panel><Text style={styles.cardTitle}>{bookingDetail.vehicle?.model?.brand} {bookingDetail.vehicle?.model?.name}</Text><Text>{bookingDetail.vehicle?.code} · {bookingDetail.vehicle?.station?.name}</Text><Text>Nhận: {dateText(bookingDetail.pickupAt)}</Text><Text>Trả: {dateText(bookingDetail.returnAt)}</Text><Text>Phương thức: {bookingDetail.preferredPaymentMethod||'CASH'}</Text><Text>Hạn giữ chỗ: {dateText(bookingDetail.holdExpiresAt||undefined)}</Text>{bookingDetail.vehicle?.station&&['PENDING','CONFIRMED','RENTING'].includes(bookingDetail.status)&&<Pressable style={styles.routeLink} onPress={()=>{if(bookingDetail.vehicle?.station)openDirections(bookingDetail.vehicle.station);}}><Ionicons name="navigate-outline" size={17} color="#087d58"/><Text style={styles.link}>Chỉ đường tới trạm nhận / trả xe</Text></Pressable>}</Panel>
            {paymentSummary&&<Panel><Text style={styles.cardTitle}>Tổng quan thanh toán</Text><Text>Tiền thuê: {money(paymentSummary.rental.collected)} / {money(paymentSummary.rental.amountDue)}</Text><Text>Tiền cọc đã thu: {money(paymentSummary.deposit.collected)}</Text><Text>Đã khấu trừ: {money(paymentSummary.deposit.deductions)}</Text><Text>Đã hoàn: {money(paymentSummary.deposit.refunded)}</Text><Text>Tiền cọc có thể hoàn: {money(paymentSummary.deposit.refundable)}</Text><Text>Phụ phí còn lại: {money(paymentSummary.extras.outstanding)}</Text></Panel>}
            {bookingDetail.preferredPaymentMethod==='SEPAY'&&paymentSummary&&!['CANCELLED','EXPIRED','COMPLETED'].includes(bookingDetail.status)&&(paymentSummary.rental.outstanding>0||paymentSummary.deposit.collected<paymentSummary.deposit.amountExpected)&&<ActionButton title="Thanh toán tiền thuê + tiền cọc" onPress={()=>void startCheckout(bookingDetail.id)} disabled={busy}/>}
            <Text style={[styles.syncText,syncProblem&&{color:"#986015"}]}>{syncProblem?"Đang thử kết nối lại máy chủ":"●  Tự đồng bộ trạng thái đơn và thanh toán"}{lastSync&&!syncProblem?" · "+new Date(lastSync).toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit"}):""}</Text>
            {bookingDetail.preferredPaymentMethod==='CASH'&&<Text style={styles.muted}>Vui lòng thanh toán tiền mặt tại trạm và nhận xác nhận từ nhân viên.</Text>}
            {bookingDetail.preferredPaymentMethod==='TRANSFER'&&<Text style={styles.muted}>Vui lòng làm theo hướng dẫn chuyển khoản của nhân viên. Trạng thái sẽ cập nhật sau khi đối soát.</Text>}
            <Text style={styles.sectionTitle}>Lịch sử giao dịch</Text>
            {payments.map(p=><Panel key={p.id}><Text style={styles.cardTitle}>{p.purpose==='RENT'?'Tiền thuê':p.purpose==='DEPOSIT'?'Tiền cọc':p.purpose==='REFUND'?'Hoàn tiền':'Phụ phí'} · {money(p.amount)}</Text><Text style={styles.muted}>{p.method} · {dateText(p.createdAt)}</Text>{!!p.note&&<Text>{p.note}</Text>}</Panel>)}
            {!!issues.length&&<><Text style={styles.sectionTitle}>Yêu cầu hỗ trợ</Text>{issues.map(issue=><Panel key={issue.id}><Text style={styles.cardTitle}>{issue.issueType==='LOW_BATTERY'?'Pin yếu':issue.issueType==='BREAKDOWN'?'Xe bị hỏng':issue.issueType==='ACCIDENT'?'Tai nạn':'Vấn đề khác'} · {statusLabel[issue.status]||issue.status}</Text><Text>{issue.description}</Text>{!!issue.resolutionNote&&<Text style={styles.muted}>Phản hồi: {issue.resolutionNote}</Text>}<Text style={styles.muted}>{dateText(issue.createdAt)}</Text></Panel>)}</>}
            <Text style={styles.sectionTitle}>Lịch sử trạng thái</Text>
            {history.map(h=><View key={h.id} style={styles.historyRow}><Text style={styles.cardTitle}>{statusLabel[h.toStatus]||h.toStatus}</Text><Text style={styles.muted}>{dateText(h.createdAt)} · {h.reason||''}</Text></View>)}
            {['PENDING','CONFIRMED'].includes(bookingDetail.status)&&<ActionButton title="Yêu cầu hủy đơn" secondary onPress={()=>Alert.alert('Hủy đơn thuê','Bạn có chắc muốn gửi yêu cầu hủy đơn này?', [{text:'Không',style:'cancel'},{text:'Xác nhận hủy',style:'destructive',onPress:()=>void cancelBooking()}])} disabled={busy}/>}
            {bookingDetail.status==='RENTING'&&<><ActionButton title="Báo cáo sự cố" secondary onPress={()=>setModal('issue')}/><ActionButton title="Giữ pin / Đổi pin" secondary onPress={()=>void openSwap()}/></>}
            {bookingDetail.status==='COMPLETED'&&(existingReview?<Text style={styles.successText}>Bạn đã đánh giá chuyến đi này · {existingReview.rating}/5 ★</Text>:<ActionButton title="Đánh giá xe" secondary onPress={()=>setModal('review')}/>)}
          </>}
        </ScrollView>}

        {modal==='checkout'&&checkout&&<View style={styles.flex}><Text style={styles.muted}>Không đóng ứng dụng khi đang chuyển tới cổng thanh toán. Sau khi SePay chuyển hướng về, trạng thái giao dịch sẽ tự cập nhật khi máy chủ xác nhận.</Text><WebView style={styles.flex} originWhitelist={['*']} source={{html:checkoutHtml}} onNavigationStateChange={nav=>{
          if([checkout.fields.success_url,checkout.fields.error_url,checkout.fields.cancel_url].some(url=>Boolean(url)&&nav.url.split('?')[0]===url.split('?')[0])){
            setCheckout(null);setModal('booking-detail');if(selectedBooking?.id)void loadBookingDetail(selectedBooking.id);setNotice('Đã quay lại từ cổng thanh toán. Hệ thống đang tự đối soát giao dịch.');
          }
        }}/></View>}

        {modal==='swap'&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Text style={styles.muted}>Chỉ đơn đang thuê xe mới có thể giữ lượt đổi pin. Bạn cần đến đúng trạm xe đang được ghi nhận trong đơn.</Text>
          <Text style={styles.sectionTitle}>Đơn đang sử dụng</Text>
          {bookings.filter(b=>b.status==='RENTING').map(b=><Panel key={b.id}><Text style={styles.cardTitle}>Đơn #{b.id} · {b.vehicle?.model?.name}</Text><Text>{b.vehicle?.station?.name||'Chưa rõ trạm'}</Text><Text>Pin sẵn sàng tại trạm: {batteryAvailability[b.vehicle?.station?.id||0]??'—'}</Text><ActionButton title="Giữ lượt đổi pin" onPress={()=>void reserveBattery(b)} disabled={busy||!b.vehicle?.station?.id||!(batteryAvailability[b.vehicle?.station?.id||0]>0)}/></Panel>)}
          <Text style={styles.sectionTitle}>Lượt giữ pin của tôi</Text>
          {reservations.map(r=><Panel key={r.id}><Text style={styles.cardTitle}>Lượt #{r.id} · {statusLabel[r.status]||r.status}</Text><Text>{r.station?.name||'Trạm '+r.station?.id} · {r.vehicle?.code||'Xe thuê'}</Text><Text style={styles.muted}>Hết hạn: {dateText(r.expiresAt)}</Text>{r.status==='RESERVED'&&<ActionButton title="Hủy lượt giữ pin" secondary onPress={()=>void cancelReservation(r.id)} disabled={busy}/>}</Panel>)}
          {!reservations.length&&<Text style={styles.empty}>Chưa có lượt giữ pin.</Text>}
        </ScrollView>}

        {modal==='notifications'&&<NotificationCenter items={notifications} unreadCount={unreadCount} busy={noticeBusy} loaded={noticesLoaded} detail={noticeDetail} onSelect={item=>{setNoticeDetail(item);void markNotificationRead(item);}} onBack={()=>{setNoticeDetail(null);setError('');}} onReadAll={()=>void markAllNotificationsRead()} onRefresh={()=>void reloadNotifications()} onBooking={id=>{setNoticeDetail(null);const booking=bookings.find(x=>x.id===id)||({id} as Booking);void openBooking(booking);}}/>}

        {modal==='issue'&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Text style={styles.muted}>Báo cáo sẽ được gửi tới nhân viên phụ trách đơn thuê #{selectedBooking?.id}.</Text>
          <Text style={styles.fieldLabel}>Loại sự cố</Text>
          {(['LOW_BATTERY','BREAKDOWN','ACCIDENT','OTHER'] as const).map(v=><Pressable key={v} onPress={()=>setIssueType(v)} style={[styles.choice,issueType===v&&styles.choiceActive]}><Text>{issueType===v?'◉':'○'}  {v==='LOW_BATTERY'?'Pin yếu':v==='BREAKDOWN'?'Xe bị hỏng':v==='ACCIDENT'?'Tai nạn / va chạm':'Vấn đề khác'}</Text></Pressable>)}
          <Text style={styles.fieldLabel}>Mức độ</Text>
          {(['LOW','MEDIUM','HIGH','CRITICAL'] as const).map(v=><Pressable key={v} onPress={()=>setIssueSeverity(v)} style={[styles.choice,issueSeverity===v&&styles.choiceActive]}><Text>{issueSeverity===v?'◉':'○'}  {v==='LOW'?'Thấp':v==='MEDIUM'?'Trung bình':v==='HIGH'?'Cao':'Khẩn cấp'}</Text></Pressable>)}
          <Field label="Mô tả chi tiết (tối thiểu 10 ký tự)" value={issueDescription} onChangeText={setIssueDescription} multiline placeholder="Mô tả vấn đề bạn đang gặp..."/>
          <ActionButton title={busy?'Đang gửi...':'Gửi báo cáo sự cố'} onPress={()=>void submitIssue()} disabled={busy}/>
        </ScrollView>}

        {modal==='review'&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Text style={styles.screenTitle}>Bạn đánh giá chuyến đi thế nào?</Text>
          <View style={styles.ratingRow}>{[1,2,3,4,5].map(v=><Pressable key={v} onPress={()=>setReviewRating(v)}><Text style={styles.star}>{v<=reviewRating?'★':'☆'}</Text></Pressable>)}</View>
          <Field label="Nhận xét (không bắt buộc)" value={reviewComment} onChangeText={setReviewComment} multiline placeholder="Chia sẻ trải nghiệm của bạn..."/>
          <ActionButton title="Gửi đánh giá" onPress={()=>void submitReview()} disabled={busy}/>
        </ScrollView>}

        {modal==='server'&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Text style={styles.muted}>Địa chỉ phải trỏ tới API backend và kết thúc bằng /api. Máy chủ công khai phải dùng HTTPS. Sau khi đổi backend, hãy đăng nhập lại để cấp phiên mới.</Text>
          <Text style={styles.bodyText}>{apiBaseUrl}</Text>
          <ActionButton title="Quay lại tài khoản" secondary onPress={closeModal}/>
        </ScrollView>}
        {modal==='profile-edit'&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Field label="Họ và tên" value={profileName} onChangeText={setProfileName}/>
          <Field label="Số điện thoại" value={profilePhone} onChangeText={setProfilePhone} keyboardType="phone-pad"/>
          <ActionButton title="Lưu thay đổi" onPress={()=>void saveProfile()} disabled={busy}/>
        </ScrollView>}
        {modal==='password'&&<ScrollView contentContainerStyle={styles.modalBody}>
          <Field label="Mật khẩu hiện tại" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry/>
          <Field label="Mật khẩu mới" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="Tối thiểu 8 ký tự"/>
          <ActionButton title="Cập nhật mật khẩu" onPress={()=>void changePassword()} disabled={busy||!currentPassword||newPassword.length<8}/>
        </ScrollView>}
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

export default function App(){return <SafeAreaProvider><Screen/></SafeAreaProvider>;}

const styles=StyleSheet.create({
  routeLink:{flexDirection:'row',alignItems:'center',gap:7,minHeight:44},
  menuGroup:{backgroundColor:'#fff',borderRadius:13,borderWidth:1,borderColor:colors.border,overflow:'hidden'},menuRow:{flexDirection:'row',alignItems:'center',paddingHorizontal:11,paddingVertical:9,minHeight:52,gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.border},menuIcon:{width:32,height:32,borderRadius:10,backgroundColor:'#eaf4ee',alignItems:'center',justifyContent:'center'},inlineBadge:{backgroundColor:'#d93646',borderRadius:10,minWidth:20,paddingHorizontal:5,paddingVertical:3,alignItems:'center'},inlineBadgeText:{fontSize:10,fontWeight:'700',color:'#fff'},profileCard:{flexDirection:'row',alignItems:'center',backgroundColor:'#fff',padding:12,borderRadius:13,borderWidth:1,borderColor:colors.border,gap:12},
  welcomeRow:{flexDirection:'row',alignItems:'center',gap:8},greenTag:{alignSelf:'flex-start',flexDirection:'row',alignItems:'center',gap:5,backgroundColor:'#e8f4ec',paddingHorizontal:10,paddingVertical:7,borderRadius:10},homeSearch:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:12,paddingVertical:10,minHeight:48,backgroundColor:'#fff',borderWidth:1,borderColor:colors.border,borderRadius:12},searchInput:{flex:1,fontSize:14,color:colors.ink,paddingVertical:3},quickIconWrap:{width:48,height:48,borderRadius:15,backgroundColor:'#e8f4ec',alignItems:'center',justifyContent:'center'},quickLabel:{fontSize:12,fontWeight:'600',color:colors.ink,textAlign:'center'},
  tile:{backgroundColor:'#fff',borderRadius:13,flexDirection:'row',alignItems:'center',padding:9,gap:10,borderWidth:1,borderColor:colors.border},tileCompact:{width:230},tileRow:{gap:8,paddingVertical:3},tileBody:{flex:1,gap:5},tripCard:{backgroundColor:'#fff',borderWidth:1,borderColor:'#c6e2d2',borderRadius:13,padding:12,gap:6},filterRow:{flexDirection:'row',flexWrap:'wrap',gap:8},filterChip:{paddingHorizontal:14,paddingVertical:10,borderRadius:20,backgroundColor:'#fff',borderWidth:1,borderColor:colors.border},filterChipActive:{backgroundColor:'#087d58',borderColor:'#087d58'},filterChipText:{fontSize:13,color:colors.muted,fontWeight:'600'},filterChipTextActive:{color:'#fff'},
  syncText:{fontSize:12,color:'#087d58',fontWeight:'600',paddingVertical:4},navIconWrap:{paddingHorizontal:15,paddingVertical:5,borderRadius:15},navIconWrapActive:{backgroundColor:'#e0f2e9'},
  root:{flex:1,backgroundColor:colors.background},flex:{flex:1},center:{flex:1,justifyContent:'center',alignItems:'center'},
  header:{paddingHorizontal:14,paddingVertical:7,backgroundColor:'#fff',flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:1,borderBottomColor:colors.border},
  brand:{fontSize:23,fontWeight:'800',color:'#087d58',letterSpacing:-.8},bolt:{color:'#85b84b'},headerSub:{fontSize:9,fontWeight:'800',letterSpacing:1.6,color:'#80958a',marginTop:1},
  bell:{width:42,height:42,borderRadius:21,backgroundColor:colors.blueSoft,alignItems:'center',justifyContent:'center'},bellText:{fontSize:24,color:'#087d58'},badge:{position:'absolute',right:-2,top:-2,backgroundColor:'#e64e50',color:'#fff',fontSize:10,fontWeight:'800',borderRadius:10,overflow:'hidden',paddingHorizontal:5,paddingVertical:2},
  content:{padding:12,paddingBottom:18},gap:{gap:11},hero:{backgroundColor:'#d9f2e4',borderRadius:26,padding:24,gap:12},eyebrow:{fontSize:10,fontWeight:'900',letterSpacing:1.8,color:'#16825d'},heroTitle:{fontSize:23,lineHeight:28,fontWeight:'800',color:colors.ink,letterSpacing:-1.2},heroText:{fontSize:14,lineHeight:21,color:'#557565'},
  quickGrid:{flexDirection:'row',gap:4,backgroundColor:'#fff',borderRadius:13,paddingVertical:10,paddingHorizontal:4,borderWidth:1,borderColor:colors.border},quickCard:{flex:1,alignItems:'center',justifyContent:'center',gap:6,minHeight:68},quickIcon:{fontSize:26,color:'#087d58'},cardTitle:{fontSize:14,fontWeight:'700',color:colors.ink},muted:{fontSize:12,color:colors.muted,lineHeight:17},price:{fontSize:15,fontWeight:'800',color:'#087d58'},rowBetween:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  titleWrap:{gap:3},screenTitle:{fontSize:19,fontWeight:'800',color:colors.ink,letterSpacing:-.5},sectionTitle:{fontSize:15,fontWeight:'700',color:colors.ink,marginTop:5},link:{fontSize:13,fontWeight:'800',color:'#087d58'},bodyText:{fontSize:14,color:'#354d42',lineHeight:21},
  vehicleCard:{backgroundColor:'#fff',borderRadius:18,padding:12,borderWidth:1,borderColor:colors.border,flexDirection:'row',alignItems:'center',gap:12},vehicleImage:{width:88,height:76,borderRadius:9,backgroundColor:colors.slateSoft},imagePlaceholder:{width:88,height:76,borderRadius:9,backgroundColor:colors.tealSoft,alignItems:'center',justifyContent:'center'},vehicleInfo:{flex:1,gap:4},status:{overflow:'hidden',borderRadius:10,backgroundColor:'#e6f5ec',color:'#087d58',fontSize:10,fontWeight:'800',paddingHorizontal:8,paddingVertical:5},
  stationCard:{backgroundColor:'#fff',borderRadius:12,padding:11,borderWidth:1,borderColor:colors.border,gap:5},distance:{fontWeight:'900',color:'#087d58',fontSize:13},panel:{backgroundColor:'#fff',borderRadius:12,padding:11,borderWidth:1,borderColor:colors.border,gap:8},
  bookingCard:{backgroundColor:'#fff',borderRadius:12,padding:11,borderWidth:1,borderColor:colors.border,gap:8},filterToggle:{paddingVertical:5},filterText:{fontSize:13,color:'#087d58',fontWeight:'700'},empty:{textAlign:'center',padding:22,color:colors.muted},
  mapWrap:{height:300,borderRadius:18,overflow:'hidden',borderWidth:1,borderColor:'#dfeae2'},map:{flex:1},profileAvatar:{width:46,height:46,borderRadius:23,backgroundColor:colors.purpleSoft,textAlign:'center',textAlignVertical:'center',fontSize:24,fontWeight:'800',color:colors.purple,overflow:'hidden'},profileName:{fontSize:17,fontWeight:'800',color:colors.ink},
  bottomNav:{flexDirection:'row',backgroundColor:'#fff',borderTopWidth:1,borderTopColor:colors.border,paddingTop:4,paddingBottom:3},navItem:{flex:1,alignItems:'center',justifyContent:'center',gap:2,minHeight:48},navIcon:{fontSize:20,color:'#8b9b92'},navLabel:{fontSize:11,color:colors.muted},navActive:{color:'#087d58',fontWeight:'900'},
  auth:{flexGrow:1,justifyContent:'center',padding:20,gap:12},authTitle:{fontSize:24,fontWeight:'800',color:colors.ink,marginTop:12},smallCenter:{fontSize:11,color:colors.muted,textAlign:'center',lineHeight:17,marginTop:12},
  fieldWrap:{gap:7},fieldLabel:{fontSize:12,fontWeight:'800',color:colors.muted},input:{backgroundColor:'#fff',borderWidth:1,borderColor:colors.border,borderRadius:12,paddingHorizontal:12,paddingVertical:10,minHeight:44,fontSize:14,color:colors.ink},multiline:{minHeight:105,textAlignVertical:'top'},
  button:{backgroundColor:'#087d58',borderRadius:11,padding:10,alignItems:'center',justifyContent:'center',minHeight:44},buttonText:{fontSize:14,fontWeight:'700',color:'#fff'},buttonSecondary:{backgroundColor:'#e8f4ec',borderWidth:1,borderColor:'#d2e8d9'},buttonSecondaryText:{color:'#087d58'},disabled:{opacity:.5},
  error:{color:'#a72e39',backgroundColor:'#fff0f1',padding:11,borderRadius:10,fontSize:13},notice:{backgroundColor:'#e9f7ed',padding:10},noticeText:{color:'#087d58',fontSize:12,fontWeight:'700'},errorBanner:{paddingHorizontal:12,paddingTop:8},successText:{color:'#087d58',fontWeight:'800'},
  modalRoot:{flex:1,backgroundColor:colors.background},modalHeader:{height:48,backgroundColor:'#fff',paddingHorizontal:18,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:1,borderColor:colors.border},modalHeading:{fontSize:15,fontWeight:'900',color:colors.ink},modalBody:{padding:12,paddingBottom:24,gap:10},
  detailImage:{width:'100%',height:155,borderRadius:0,backgroundColor:colors.slateSoft},detailImagePlaceholder:{height:155,borderRadius:0,backgroundColor:colors.tealSoft,alignItems:'center',justifyContent:'center'},
  choice:{backgroundColor:'#fff',borderWidth:1,borderColor:colors.border,padding:13,borderRadius:12},choiceActive:{borderColor:'#0b9469',backgroundColor:'#eff9f2'},choiceTitle:{fontWeight:'700',color:colors.ink},
  stationChoices:{flexDirection:'row',gap:8,paddingVertical:2},stationChoice:{backgroundColor:'#fff',borderWidth:1,borderColor:colors.border,padding:12,borderRadius:12,gap:4},stationChoiceActive:{borderColor:'#0b9469',backgroundColor:'#eff9f2'},stationChoiceText:{fontWeight:'800',fontSize:12,color:colors.ink},stationChoiceMeta:{fontSize:10,color:colors.muted},
  vehicleOption:{backgroundColor:'#fff',borderWidth:1,borderColor:colors.border,padding:12,borderRadius:12,gap:4},vehicleOptionActive:{borderColor:'#0b9469',backgroundColor:'#eff9f2'},
  termsRow:{flexDirection:'row',alignItems:'flex-start',gap:10,padding:12,borderRadius:12,borderWidth:1,borderColor:colors.border,backgroundColor:'#fff'},termsCheck:{width:22,height:22,borderRadius:6,borderWidth:1,borderColor:'#b7c9bd',textAlign:'center',textAlignVertical:'center',color:'#fff',fontWeight:'900',overflow:'hidden'},termsCheckActive:{backgroundColor:'#087d58',borderColor:'#087d58'},termsText:{flex:1,fontSize:12,lineHeight:18,color:colors.muted},
  historyRow:{borderLeftWidth:2,borderLeftColor:'#a7d6b8',paddingLeft:12,paddingVertical:5,gap:3},noticeCard:{backgroundColor:'#fff',borderRadius:14,padding:14,gap:6,borderWidth:1,borderColor:colors.border},unreadCard:{borderColor:'#69bd8e',backgroundColor:'#f2fbf5'},ratingRow:{flexDirection:'row',justifyContent:'center',gap:12},star:{fontSize:40,color:'#e5a62a'},
});
