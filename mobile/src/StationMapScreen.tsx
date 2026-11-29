import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { OpenStationMap, type MapHandle, type LatLng } from './OpenStationMap';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

type Station={id:number;name:string;address:string;latitude:string;longitude:string;phone?:string|null;isActive:boolean};
type Mode='foot'|'car';
type RouteStep={instruction:string;distance:number;coordinate:LatLng};
type Route={coordinates:LatLng[];distance:number;duration:number;origin:LatLng;stationId:number;mode:Mode;steps:RouteStep[]};
type Props={stations:Station[];location:Location.LocationObjectCoords|null;initialStationId:number|null;onLocation:(coords:Location.LocationObjectCoords)=>void;onVehicles:(station:Station)=>void;availableCounts:Record<number,number>|null};
const green=colors.primary,ink=colors.ink,muted=colors.muted;
function point(station:Station):LatLng|null{
  const latitude=Number(station.latitude),longitude=Number(station.longitude);
  return station.latitude!=null&&station.longitude!=null&&String(station.latitude).trim()!==''&&String(station.longitude).trim()!==''&&Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180?{latitude,longitude}:null;
}
function km(a:LatLng,b:LatLng){
  const rad=(n:number)=>n*Math.PI/180;
  const x=rad(b.latitude-a.latitude),y=rad(b.longitude-a.longitude);
  const h=Math.min(1,Math.sin(x/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(y/2)**2);
  return 6371*2*Math.asin(Math.sqrt(h));
}
const distanceText=(meters:number)=>meters<1000?Math.round(meters)+' m':(meters/1000).toLocaleString('vi-VN',{maximumFractionDigits:1})+' km';
let lastRequest=0;
async function getRoute(origin:LatLng,destination:LatLng,mode:Mode,signal:AbortSignal):Promise<Omit<Route,'stationId'|'mode'|'origin'>>{
  const configured=mode==='foot'?process.env.EXPO_PUBLIC_ROUTING_FOOT_URL:process.env.EXPO_PUBLIC_ROUTING_CAR_URL;
  const base=(configured||('https://routing.openstreetmap.de/routed-'+mode+'/route/v1/driving')).replace(/\/+$/,'');
  if(!base.startsWith('https://'))throw new Error('Máy chủ chỉ đường phải dùng HTTPS.');
  if(Date.now()-lastRequest<1100)throw new Error('Vui lòng thử lại sau giây lát.');
  lastRequest=Date.now();
  const url=base+'/'+origin.longitude.toFixed(6)+','+origin.latitude.toFixed(6)+';'+destination.longitude.toFixed(6)+','+destination.latitude.toFixed(6)+'?overview=full&geometries=geojson&steps=true&alternatives=false&generate_hints=false';
  const response=await fetch(url,{signal,headers:{Accept:'application/json','User-Agent':'VoltGo-Mobile/0.1 (educational demo)'}});
  if(!response.ok)throw new Error('Dịch vụ chỉ đường chưa phản hồi. Hãy thử lại.');
  const data=await response.json();
  const first=data.routes?.[0];
  if(data.code!=='Ok'||!first||!Array.isArray(first.geometry?.coordinates)||!Number.isFinite(first.distance)||!Number.isFinite(first.duration)||first.distance<0||first.duration<0)throw new Error('Không tìm được tuyến đường phù hợp.');
  const coordinates:LatLng[]=first.geometry.coordinates.map((p:unknown)=>Array.isArray(p)&&p.length>=2&&typeof p[0]==='number'&&typeof p[1]==='number'?{latitude:p[1],longitude:p[0]}:null).filter((p:LatLng|null):p is LatLng=>p!==null&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180);
  if(coordinates.length<2)throw new Error('Dữ liệu tuyến đường không hợp lệ.');
  const steps:RouteStep[]=[];
  if(Array.isArray(first.legs))for(const leg of first.legs){
    if(!Array.isArray(leg.steps))continue;
    for(const step of leg.steps){
      const maneuver=step.maneuver,position=maneuver?.location;
      if(!Array.isArray(position)||position.length<2||!Number.isFinite(position[0])||!Number.isFinite(position[1])||!Number.isFinite(step.distance)||step.distance<0)continue;
      const direction:Record<string,string>={'left':'Rẽ trái','right':'Rẽ phải','slight left':'Chếch trái','slight right':'Chếch phải','sharp left':'Rẽ gấp trái','sharp right':'Rẽ gấp phải','straight':'Đi thẳng','uturn':'Quay đầu'};
      const type=maneuver.type;
      let instruction=type==='depart'?'Bắt đầu đi':type==='arrive'?'Đến trạm':type==='roundabout'||type==='rotary'?'Vào vòng xuyến'+(Number.isInteger(maneuver.exit)?', theo lối ra '+maneuver.exit:''):direction[maneuver.modifier]||'Tiếp tục theo tuyến';
      if(typeof step.name==='string'&&step.name.trim()&&type!=='arrive')instruction+=' · '+step.name;
      steps.push({instruction,distance:step.distance,coordinate:{latitude:position[1],longitude:position[0]}});
    }
  }
  return {coordinates,distance:first.distance,duration:first.duration,steps};
}
export function StationMapScreen({stations,location,initialStationId,onLocation,onVehicles,availableCounts}:Props){
  const map=useRef<MapHandle|null>(null);
  const [selectedId,setSelectedId]=useState<number|null>(initialStationId);
  const [query,setQuery]=useState(''),[mode,setMode]=useState<Mode>('foot');
  const [route,setRoute]=useState<Route|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [ready,setReady]=useState(false),[showSteps,setShowSteps]=useState(false);
  const request=useRef<AbortController|null>(null),sequence=useRef(0),alive=useRef(true);
  const hasCentered=useRef(false),hasGpsCentered=useRef(false),manualMap=useRef(false);
  const sorted=useMemo(()=>stations.filter(s=>s.isActive!==false).map(s=>({station:s,coordinate:point(s)})).filter((s):s is {station:Station;coordinate:LatLng}=>s.coordinate!==null).map(s=>({...s,distance:location?km(location,s.coordinate):null})).sort((a,b)=>(a.distance??Infinity)-(b.distance??Infinity)),[stations,location]);
  const selected=sorted.find(s=>s.station.id===selectedId);
  const visible=sorted.filter(s=>(s.station.name+' '+s.station.address).toLocaleLowerCase('vi-VN').includes(query.trim().toLocaleLowerCase('vi-VN')));
  const clearRoute=()=>{sequence.current+=1;request.current?.abort();request.current=null;setRoute(null);setShowSteps(false);setLoading(false);setError('');};
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;sequence.current+=1;request.current?.abort();};},[]);
  useEffect(()=>{setSelectedId(initialStationId);},[initialStationId]);
  useEffect(()=>{
    if(!ready||manualMap.current||route)return;
    if(selected){if(!hasCentered.current){hasCentered.current=true;map.current?.animateToRegion({...selected.coordinate,latitudeDelta:.035,longitudeDelta:.035},350);}return;}
    if(location&&!hasGpsCentered.current){hasGpsCentered.current=true;hasCentered.current=true;map.current?.animateToRegion({...location,latitudeDelta:.035,longitudeDelta:.035},350);return;}
    if(!hasCentered.current&&sorted[0]){hasCentered.current=true;map.current?.animateToRegion({...sorted[0].coordinate,latitudeDelta:.035,longitudeDelta:.035},350);}
  },[ready,selected,location,sorted,route]);
  useEffect(()=>{
    if(!ready||!route)return;
    map.current?.fitToCoordinates([route.origin,...route.coordinates],{edgePadding:{top:65,right:40,bottom:55,left:40},animated:true});
  },[ready,route]);
  function selectStation(id:number){
    clearRoute();setSelectedId(id);manualMap.current=true;
    const target=sorted.find(s=>s.station.id===id)?.coordinate;
    if(target)map.current?.animateToRegion({...target,latitudeDelta:.025,longitudeDelta:.025},250);
  }
  async function locate(){
    const permission=await Location.requestForegroundPermissionsAsync();
    if(permission.status!=='granted')throw new Error('Hãy cấp quyền vị trí để xác định điểm xuất phát.');
    const fix=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
    if(!alive.current)throw new Error('Đã rời bản đồ.');
    onLocation(fix.coords);
    return {latitude:fix.coords.latitude,longitude:fix.coords.longitude};
  }
  async function center(){
    try{const origin=await locate();if(alive.current)map.current?.animateToRegion({...origin,latitudeDelta:.025,longitudeDelta:.025},300);}
    catch(e){if(alive.current)setError(e instanceof Error?e.message:'Không lấy được vị trí.');}
  }
  async function plan(){
    if(!selected||loading)return;
    const destination=selected.coordinate,id=selected.station.id,chosenMode=mode;
    const seq=++sequence.current;request.current?.abort();const controller=new AbortController();request.current=controller;
    setLoading(true);setError('');setRoute(null);setShowSteps(false);
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const origin=await locate();
      if(seq!==sequence.current||!alive.current)return;
      timer=setTimeout(()=>controller.abort(),15000);
      const result=await getRoute(origin,destination,chosenMode,controller.signal);
      if(alive.current&&seq===sequence.current)setRoute({...result,origin,stationId:id,mode:chosenMode});
    }catch(e){if(alive.current&&seq===sequence.current)setError(controller.signal.aborted?'Dịch vụ chỉ đường quá thời gian chờ.':e instanceof Error?e.message:'Không tải được tuyến đường.');}
    finally{if(timer)clearTimeout(timer);if(alive.current&&seq===sequence.current){setLoading(false);request.current=null;}}
  }
  const initial=selected?.coordinate||location||sorted[0]?.coordinate||{latitude:16.0544,longitude:108.2022};
  return <View style={s.root}>
    <View style={s.search}><Ionicons name="search-outline" size={19} color={muted}/><TextInput value={query} onChangeText={value=>{setQuery(value);if(selectedId!==null){clearRoute();setSelectedId(null);}}} placeholder="Tìm trạm nhận xe" placeholderTextColor={muted} style={s.searchInput} returnKeyType="search"/>{query!==''&&<Pressable onPress={()=>setQuery('')} accessibilityLabel="Xóa tìm kiếm"><Ionicons name="close-circle" size={19} color={muted}/></Pressable>}</View>
    <View style={s.mapBox}>
      <OpenStationMap ref={map} initial={initial} pins={sorted.map(({station,coordinate})=>({id:station.id,coordinate,selected:station.id===selectedId}))} location={location} route={route?.coordinates??[]} onReady={()=>setReady(true)} onPan={()=>{manualMap.current=true;}} onSelect={selectStation}/>
      <Pressable accessibilityRole="button" accessibilityLabel="Vị trí hiện tại" style={s.locate} onPress={()=>void center()}><Ionicons name="locate-outline" size={22} color={green}/></Pressable>
      <View style={s.mapCount}><Ionicons name="location" size={13} color={colors.blue}/><Text style={s.meta}>{sorted.length} trạm</Text></View>
    </View>
    <View style={s.sheet}>
      <View style={s.handle}/>
      {selected?<ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.sheetBody}>
        <View style={s.row}><View style={{flex:1}}><Text style={s.title}>{selected.station.name}</Text><Text style={s.meta}>{selected.station.address}</Text><Text style={s.greenText}>{availableCounts?String(availableCounts[selected.station.id]??0)+' xe sẵn sàng':'Đang tải số xe'}{selected.distance!==null?' · '+distanceText(selected.distance*1000)+' đường chim bay':''}</Text></View><Pressable style={s.iconButton} accessibilityLabel="Đóng trạm" onPress={()=>{clearRoute();setSelectedId(null);}}><Ionicons name="close" size={21} color={muted}/></Pressable></View>
        <View style={s.row}>{(['foot','car'] as const).map(m=><Pressable key={m} accessibilityRole="button" accessibilityState={{selected:mode===m}} onPress={()=>{clearRoute();setMode(m);}} style={[s.mode,mode===m&&s.modeActive]}><Ionicons name={m==='foot'?'walk-outline':'car-outline'} size={17} color={mode===m?green:muted}/><Text style={mode===m?s.greenText:s.meta}>{m==='foot'?'Đi bộ':'Ô tô'}</Text></Pressable>)}</View>
        {route&&<View style={s.routeInfo}><View><Text style={s.routeValue}>{distanceText(route.distance)}</Text><Text style={s.meta}>Theo đường thực tế</Text></View><View><Text style={s.routeValue}>{Math.max(1,Math.ceil(route.duration/60))} phút</Text><Text style={s.meta}>Ước tính, không có giao thông trực tiếp</Text></View></View>}
        {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <Text style={s.meta}>Chỉ khi bấm chỉ đường, tọa độ xuất phát và trạm được gửi tới máy chủ định tuyến (OSRM mặc định, có thể lưu nhật ký). Không gửi tài khoản.</Text>
        <View style={s.row}><Pressable disabled={loading} style={[s.primary,loading&&{opacity:.5}]} onPress={()=>void plan()}>{loading?<ActivityIndicator color="white"/>:<Ionicons name="navigate-outline" size={17} color="white"/>}<Text style={s.primaryText}>{loading?'Đang tìm đường':route?'Tính lại tuyến':'Chỉ đường'}</Text></Pressable><Pressable style={s.secondary} onPress={()=>onVehicles(selected.station)}><Text style={s.greenText}>Xem xe</Text><Ionicons name="chevron-forward" size={15} color={green}/></Pressable></View>
        {route&&route.steps.length>0&&<><Pressable accessibilityRole="button" style={s.stepToggle} onPress={()=>setShowSteps(v=>!v)}><Text style={s.greenText}>{showSteps?'Ẩn các bước':'Xem hướng đi từng bước'} · {route.steps.length} bước</Text><Ionicons name={showSteps?'chevron-up':'chevron-down'} size={17} color={green}/></Pressable>
        {showSteps&&route.steps.map((step,index)=><Pressable key={index} style={s.station} onPress={()=>map.current?.animateToRegion({...step.coordinate,latitudeDelta:.007,longitudeDelta:.007},300)}><View style={s.stationIcon}><Text style={s.greenText}>{index+1}</Text></View><View style={{flex:1}}><Text style={s.stationTitle}>{step.instruction}</Text>{step.distance>0&&<Text style={s.meta}>{distanceText(step.distance)}</Text>}</View><Ionicons name="locate-outline" size={17} color={muted}/></Pressable>)}</>}
        <Pressable style={s.stepToggle} onPress={()=>void Linking.openURL('https://www.google.com/maps/dir/?api=1&destination='+selected.coordinate.latitude+','+selected.coordinate.longitude+'&travelmode='+(mode==='foot'?'walking':'driving')).catch(()=>{setError('Không mở được ứng dụng bản đồ.');})}><Text style={s.greenText}>Mở chỉ đường ngoài ứng dụng</Text><Ionicons name="open-outline" size={17} color={green}/></Pressable>
        <Text style={s.meta}>Xem trước tuyến và các bước hướng dẫn, không tự dẫn đường theo thời gian thực. Tuân thủ biển báo và điều kiện thực tế.</Text>
        <View style={s.row}><Pressable onPress={()=>void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{})}><Text style={s.credit}>© OpenStreetMap contributors · OSRM</Text></Pressable><Pressable onPress={()=>void Linking.openURL('https://www.openstreetmap.org/').catch(()=>{})}><Text style={s.credit}>Sửa bản đồ</Text></Pressable></View>
      </ScrollView>:<ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.sheetBody}>
        <Text style={s.title}>{query?'Kết quả tìm kiếm':'Trạm gần bạn'}</Text>
        {!!error&&<Text style={s.error}>{error}</Text>}
        {!location&&<Text style={s.meta}>Bật vị trí để sắp xếp trạm theo khoảng cách.</Text>}
        {visible.map(({station,distance})=><Pressable key={station.id} onPress={()=>selectStation(station.id)} style={s.station}><View style={s.stationIcon}><Ionicons name="location-outline" size={20} color={colors.blue}/></View><View style={{flex:1,gap:3}}><Text numberOfLines={1} style={s.stationTitle}>{station.name}</Text><Text numberOfLines={1} style={s.meta}>{station.address}</Text><Text style={s.greenText}>{availableCounts?String(availableCounts[station.id]??0)+' xe sẵn sàng':'Đang tải số xe'}</Text></View><View style={{alignItems:'flex-end',gap:4}}>{distance!==null&&<Text style={s.meta}>{distanceText(distance*1000)}</Text>}<Ionicons name="chevron-forward" size={17} color={muted}/></View></Pressable>)}
        {!visible.length&&<Text style={s.meta}>Không tìm thấy trạm phù hợp có tọa độ hợp lệ.</Text>}
      </ScrollView>}
    </View>
  </View>;
}
const s=StyleSheet.create({
 stepToggle:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:10,borderBottomWidth:1,borderBottomColor:colors.border},
 root:{flex:1,backgroundColor:colors.background},search:{marginHorizontal:12,marginVertical:8,backgroundColor:'white',borderRadius:12,borderWidth:1,borderColor:colors.border,flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:12,minHeight:44},searchInput:{flex:1,color:ink,fontSize:14,paddingVertical:8},mapBox:{flex:1,minHeight:180,position:'relative',overflow:'hidden'},locate:{position:'absolute',right:12,bottom:12,width:44,height:44,borderRadius:14,backgroundColor:'white',alignItems:'center',justifyContent:'center',elevation:3},mapCount:{position:'absolute',top:10,left:12,backgroundColor:'white',borderRadius:8,padding:7,flexDirection:'row',alignItems:'center',gap:4},sheet:{maxHeight:'54%',backgroundColor:'white',borderTopLeftRadius:20,borderTopRightRadius:20,paddingTop:7,elevation:5},handle:{alignSelf:'center',width:30,height:4,borderRadius:4,backgroundColor:'#d4ddd7',marginBottom:7},sheetBody:{paddingHorizontal:14,paddingBottom:13,gap:10},row:{flexDirection:'row',alignItems:'center',gap:8},title:{fontSize:17,fontWeight:'700',color:ink},stationTitle:{fontSize:14,fontWeight:'700',color:ink},meta:{fontSize:12,lineHeight:17,color:muted},greenText:{fontSize:12,fontWeight:'700',color:green},station:{flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:1,borderBottomColor:'#edf0ee',paddingVertical:9,minHeight:58},stationIcon:{width:36,height:36,borderRadius:12,backgroundColor:colors.blueSoft,alignItems:'center',justifyContent:'center'},iconButton:{width:44,height:44,alignItems:'center',justifyContent:'center'},mode:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,minHeight:40,borderRadius:10,borderWidth:1,borderColor:colors.border},modeActive:{backgroundColor:colors.tealSoft,borderColor:colors.teal},routeInfo:{flexDirection:'row',justifyContent:'space-between',gap:10,padding:10,borderRadius:12,backgroundColor:colors.blueSoft},routeValue:{fontSize:18,fontWeight:'800',color:colors.blue},primary:{flex:1,flexDirection:'row',gap:6,minHeight:44,borderRadius:11,backgroundColor:green,alignItems:'center',justifyContent:'center'},primaryText:{fontWeight:'700',fontSize:13,color:'white'},secondary:{flex:1,flexDirection:'row',gap:4,minHeight:44,borderRadius:11,borderWidth:1,borderColor:'#c8e1d2',alignItems:'center',justifyContent:'center'},error:{fontSize:12,color:'#a32f41',backgroundColor:'#fff1f2',padding:8,borderRadius:8},credit:{fontSize:10,color:green,textDecorationLine:'underline'}
});
