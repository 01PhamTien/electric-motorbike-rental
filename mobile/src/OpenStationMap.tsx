import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from './theme';

export type LatLng = { latitude: number; longitude: number };
type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };
type Pin = { id: number; coordinate: LatLng; selected: boolean };
export type MapHandle = {
  animateToRegion: (region: Region, duration?: number) => void;
  fitToCoordinates: (points: LatLng[], options?: { edgePadding?: { top: number; right: number; bottom: number; left: number }; animated?: boolean }) => void;
};
type Props = {
  initial: LatLng; pins: Pin[]; location: LatLng | null; route: LatLng[];
  onReady: () => void; onPan: () => void; onSelect: (id: number) => void;
};
const BASE = 'https://voltgo-map.invalid/';
const HTML = `<!doctype html><html lang="vi"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; connect-src https://tiles.openfreemap.org https://unpkg.com; img-src data: blob: https://tiles.openfreemap.org https://unpkg.com; font-src https://tiles.openfreemap.org; worker-src blob:; child-src blob:;">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<style>html,body,#map{width:100%;height:100%;margin:0;background:#e8f0eb} .pin{width:26px;height:26px;border:3px solid white;border-radius:50%;background:#159b70;box-shadow:0 2px 6px #0005;padding:0}.selected{background:#2563eb;width:32px;height:32px}.gps{width:16px;height:16px;border:3px solid white;border-radius:50%;background:#2563eb;box-shadow:0 0 0 6px #2563eb44}</style>
</head><body><div id="map"></div><script>
function send(type,id){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:type,id:id}));}
</script><script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js" onerror="send('error')"></script><script>
try {
  var map = new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:[108.2022,16.0544],zoom:12.8,maxPitch:0, attributionControl:true});
  var markers=[], gps=null, loaded=false;
  var line={type:'FeatureCollection',features:[]};
  function coord(p){return [p.longitude,p.latitude];}
  function valid(p){return p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;}
  map.on('load',function(){
    map.addSource('voltgo-route',{type:'geojson',data:line});
    map.addLayer({id:'voltgo-route-outline',type:'line',source:'voltgo-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'white','line-width':8}});
    map.addLayer({id:'voltgo-route-line',type:'line',source:'voltgo-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#2563eb','line-width':5}});
    loaded=true;send('ready');
  });
  map.on('dragstart',function(){send('pan');});
  // Individual tile failures need not hide the entire map; initial failures time out in React Native.
  map.on('webglcontextlost',function(){send('error');});
  window.voltgoMap={
    update:function(data){
      if(!loaded)return;
      markers.forEach(function(m){m.remove();});markers=[];
      data.pins.forEach(function(p){
        if(!valid(p.coordinate))return;
        var el=document.createElement('button');el.className='pin'+(p.selected?' selected':'');el.setAttribute('aria-label','Chọn trạm');
        el.addEventListener('click',function(e){e.stopPropagation();send('select',p.id);});
        markers.push(new maplibregl.Marker({element:el}).setLngLat(coord(p.coordinate)).addTo(map));
      });
      if(gps){gps.remove();gps=null;}
      if(valid(data.location)){var dot=document.createElement('div');dot.className='gps';gps=new maplibregl.Marker({element:dot}).setLngLat(coord(data.location)).addTo(map);}
      var points=data.route.filter(valid).map(coord);
      map.getSource('voltgo-route').setData({type:'FeatureCollection',features:points.length>1?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points}}]:[]});
    },
    center:function(region,duration){if(valid(region))map.easeTo({center:coord(region),zoom:Math.max(2,Math.min(19,Math.log2(360/Math.max(.001,region.longitudeDelta))-1)),duration:duration||0});},
    fit:function(points,padding,animated){
      var list=points.filter(valid);if(list.length<2)return;
      var bounds=new maplibregl.LngLatBounds(coord(list[0]),coord(list[0]));list.forEach(function(p){bounds.extend(coord(p));});
      map.fitBounds(bounds,{padding:padding||35,maxZoom:17,duration:animated?350:0});
    }
  };
}catch(e){send('error');}
</script></body></html>`;

export const OpenStationMap = forwardRef<MapHandle, Props>(function OpenStationMap(
  { initial, pins, location, route, onReady, onPan, onSelect }, ref
) {
  const web = useRef<WebView>(null);
  const readyRef = useRef(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const send = (method: 'update' | 'center' | 'fit', args: unknown[]) => {
    if (!readyRef.current) return;
    web.current?.injectJavaScript('if(window.voltgoMap){window.voltgoMap.' + method + '.apply(null,' + JSON.stringify(args) + ');}true;');
  };
  useImperativeHandle(ref, () => ({
    animateToRegion: (region, duration = 300) => send('center', [region, duration]),
    fitToCoordinates: (points, options) => send('fit', [points, options?.edgePadding, options?.animated ?? true]),
  }));
  useEffect(() => {
    if (status === 'ready') send('update', [{ pins, location, route }]);
  }, [status, pins, location, route]);
  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(() => { readyRef.current = false; setStatus('error'); }, 25000);
    return () => clearTimeout(timer);
  }, [attempt, status]);
  function fail() { readyRef.current = false; setStatus('error'); }
  function retry() { readyRef.current = false; setStatus('loading'); setAttempt(v => v + 1); }
  return <View style={StyleSheet.absoluteFill}>
    {status !== 'error' && <WebView
      key={attempt}
      ref={web}
      source={{ html: HTML, baseUrl: BASE }}
      style={{ flex: 1, backgroundColor: '#e8f0eb' }}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={r => r.url === BASE || r.url === 'about:blank'}
      javaScriptEnabled
      domStorageEnabled={false}
      mixedContentMode="never"
      allowFileAccess={false}
      allowUniversalAccessFromFileURLs={false}
      javaScriptCanOpenWindowsAutomatically={false}
      setSupportMultipleWindows={false}
      onError={fail}
      onRenderProcessGone={fail}
      onMessage={e => {
        try {
          const message = JSON.parse(e.nativeEvent.data);
          if (message.type === 'ready' && !readyRef.current) {
            readyRef.current = true;
            setStatus('ready');
            send('center', [{ ...initial, latitudeDelta: .045, longitudeDelta: .045 }, 0]);
            if (route.length > 1) send('fit', [route, { top: 65, right: 40, bottom: 55, left: 40 }, false]);
            onReady();
          } else if (message.type === 'select' && readyRef.current && pins.some(p => p.id === message.id)) onSelect(message.id);
          else if (message.type === 'pan' && readyRef.current) onPan();
          else if (message.type === 'error') fail();
        } catch { /* Ignore malformed bridge messages. */ }
      }}
    />}
    {status !== 'ready' && <View style={[StyleSheet.absoluteFill, styles.message]}>
      {status === 'loading' ? <><ActivityIndicator color={colors.primary}/><Text style={styles.text}>Đang tải bản đồ…</Text></> : <>
        <Text style={styles.text}>Không tải được bản đồ. Bạn vẫn có thể chọn trạm và xem hướng đi ở danh sách bên dưới.</Text>
        <Pressable onPress={retry}><Text style={styles.action}>Thử lại bản đồ</Text></Pressable>
      </>}
    </View>}
    <Pressable accessibilityRole="link" style={styles.credit} onPress={() => void Linking.openURL('https://openfreemap.org/').catch(() => {})}><Text style={styles.creditText}>OpenFreeMap · © OpenStreetMap</Text></Pressable>
  </View>;
});
const styles = StyleSheet.create({
  message: { backgroundColor: '#e8f0eb', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  text: { color: colors.muted, textAlign: 'center', fontSize: 13 },
  action: { color: colors.primary, fontWeight: '700', padding: 8 },
  credit: { position: 'absolute', bottom: 0, left: 0, backgroundColor: '#ffffffdd', padding: 3 },
  creditText: { color: colors.muted, fontSize: 9 },
});
