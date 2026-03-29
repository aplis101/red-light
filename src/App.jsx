import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { supabase } from './supabaseClient';
import SettingsPanel from './SettingsPanel';
import Auth from './Auth';

// Helper to center map
const RecenterAutomatically = ({ position }) => {
  const map = useMap();
  useEffect(() => {
    if (position) map.setView(position, map.getZoom(), { animate: true, duration: 0.5 });
  }, [position, map]);
  return null;
};

// Custom DivIcon
const createCustomIcon = (color) => {
  const colorMap = { red: '#ff4d4d', yellow: '#ffcc00', green: '#00e676' };
  return L.divIcon({
    className: 'custom-marker',
    html: `<div class="marker-dot" style="background-color: ${colorMap[color]}"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
};

// Dynamic Countdown Timer for Traffic Lights
const TrafficTimer = ({ type, updatedAt }) => {
  const [timeLeft, setTimeLeft] = useState(0);
  const [currentColor, setCurrentColor] = useState(type);
  
  useEffect(() => {
    const cycleMs = 103000; // Red 60, Green 40, Yellow 3
    const timer = setInterval(() => {
      const now = Date.now();
      const updatedMs = new Date(updatedAt).getTime();
      const delta = now - updatedMs;
      const progress = delta % cycleMs;
      
      let state, remaining;
      if (type === 'red') {
        if (progress < 60000) { state = 'red'; remaining = 60000 - progress; }
        else if (progress < 100000) { state = 'green'; remaining = 100000 - progress; }
        else { state = 'yellow'; remaining = 103000 - progress; }
      } else if (type === 'green') {
        if (progress < 40000) { state = 'green'; remaining = 40000 - progress; }
        else if (progress < 43000) { state = 'yellow'; remaining = 43000 - progress; }
        else { state = 'red'; remaining = 103000 - progress; }
      } else { // yellow recorded
        if (progress < 3000) { state = 'yellow'; remaining = 3000 - progress; }
        else if (progress < 63000) { state = 'red'; remaining = 63000 - progress; }
        else { state = 'green'; remaining = 103000 - progress; }
      }
      
      setCurrentColor(state);
      setTimeLeft(Math.floor(remaining / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [type, updatedAt]);

  const colorMap = { red: '#ff4d4d', yellow: '#ffcc00', green: '#00e676' };
  return (
    <div style={{
      color: colorMap[currentColor],
      fontSize: '12px', fontWeight: 'bold', textShadow: '0 1px 3px black'
    }}>
      {timeLeft}s
    </div>
  );
};

function App() {
  const [currentPosition, setCurrentPosition] = useState(null);
  const [lights, setLights] = useState([]);
  const [lastEventMsg, setLastEventMsg] = useState('جاهز للتسجيل | متصل بالخادم');
  const [mapInstance, setMapInstance] = useState(null);
  const [geoStatus, setGeoStatus] = useState('locating'); 
  const [geoErrorMsg, setGeoErrorMsg] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const FALLBACK_POSITION = [-7.5, 110.5];
  const displayPosition = currentPosition || FALLBACK_POSITION;

  // Load from Supabase
  const fetchLights = async () => {
    if(!user && !isAdmin) return;
    // RLS will automatically filter, but Admin can see all.
    const { data, error } = await supabase.from('traffic_lights').select('*').eq('is_deleted', false);
    if (!error && data) setLights(data);
  };

  const checkAdmin = async (userId) => {
    const { data } = await supabase.from('profiles').select('is_admin').eq('id', userId).single();
    if(data?.is_admin) setIsAdmin(true);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if(session?.user) {
        setUser(session.user);
        checkAdmin(session.user.id);
      } else {
        // Automatically create an Anonymous session (Guest Data Mode!)
        supabase.auth.signInAnonymously().then(({ data }) => {
          if (data?.user) setUser(data.user);
        });
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if(session?.user) {
        setUser(session.user);
        checkAdmin(session.user.id);
      } else {
        // If user logged out manually, generate a new random guest session
        setUser(null);
        setIsAdmin(false);
        supabase.auth.signInAnonymously().then(({ data }) => {
          if (data?.user) setUser(data.user);
        });
      }
    });

    // Register analytics visit for page load silently
    supabase.rpc('increment_visit').catch(()=>console.log('visit not logged'));

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if(!user) return; // Don't fetch or track if not logged in
    
    fetchLights();

    // Subscribe to realtime changes! (Magic of Supabase)
    const channel = supabase.channel('schema-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'traffic_lights' }, (payload) => {
        fetchLights(); // Reload on any change to keep devices in sync
      }).subscribe();

    checkGPS();
    
    // Check actual browser permission status
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' }).then(result => {
        if(result.state === 'denied') {
          setGeoStatus('error');
          setGeoErrorMsg('إذن الموقع (GPS) مرفوض من المتصفح! ❌');
        } else if(result.state === 'prompt') {
           setGeoStatus('locating');
           setGeoErrorMsg('بانتظار موافقتك على طلب الموقع 🔒');
        }
        result.onchange = () => {
          checkGPS(); // Re-check if user changes preference
        };
      });
    }

  }, [user]);

  const checkGPS = () => {
    if ('geolocation' in navigator) {
      if (window.geoWatchId) navigator.geolocation.clearWatch(window.geoWatchId);
      setGeoStatus('locating');
      setGeoErrorMsg('جاري البحث عن GPS...');
      
      window.geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          setCurrentPosition([pos.coords.latitude, pos.coords.longitude]);
          setGeoStatus('success');
          setGeoErrorMsg('متصل بالـ GPS بدقة');
        },
        (err) => {
          setGeoStatus('error');
          if (err.code === 1) setGeoErrorMsg('تم رفض الإذن (Denied)');
          else if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost') {
            setGeoErrorMsg('المتصفح يمنع الـGPS بسبب عدم وجود HTTPS 🚫');
          }
          else setGeoErrorMsg('إشارة الـ GPS ضعيفة');
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );
    } else {
      setGeoStatus('error');
      setGeoErrorMsg('المتصفح لا يدعم تحديد الموقع');
    }
  };

  // Spatial Clustering logic (50 meters = ~0.00045 deg)
  const CLUSTER_RADIUS = 0.00045;

  const handleRecordStatus = useCallback(async (status) => {
    if (!currentPosition) {
      setLastEventMsg('جاري تحديد موقعك...');
      return;
    }

    const timestamp = Date.now();
    const timeFormatted = new Date(timestamp).toLocaleTimeString('ar-SA', { hour12: false, hour: '2-digit', minute: '2-digit', second:'2-digit' }) + '.' + (timestamp % 1000).toString().padStart(3, '0');
    const newHistoryEvent = { status, timeMs: timestamp, timeFormatted };

    setLastEventMsg('جاري الرفع للسحابة...');

    // Find if there's an existing light nearby
    const nearbyLight = lights.find(light => {
      const dist = Math.sqrt(Math.pow(light.lat - currentPosition[0], 2) + Math.pow(light.lng - currentPosition[1], 2));
      return dist <= CLUSTER_RADIUS;
    });

    if (nearbyLight) {
      // Update existing light
      const updatedHistory = [...(nearbyLight.history || []), newHistoryEvent];
      
      // Optimistic update
      setLights(prev => prev.map(l => l.id === nearbyLight.id ? { ...l, current_status: status, history: updatedHistory, updated_at: new Date().toISOString() } : l));

      await supabase.from('traffic_lights').update({
        current_status: status,
        history: updatedHistory,
        updated_at: new Date().toISOString()
      }).eq('id', nearbyLight.id);
      
      setLastEventMsg(`تم تحديث التوقيت وتغيير الحالة إلى (${status === 'red'?'حمراء':status==='yellow'?'صفراء':'خضراء'})`);
    } else {
      // Insert new light
      const newLightObj = {
        id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(), 
        lat: currentPosition[0],
        lng: currentPosition[1],
        current_status: status,
        history: [newHistoryEvent],
        is_deleted: false,
        user_id: user.id,
        updated_at: new Date().toISOString()
      };
      
      // Optimistic update
      setLights(prev => [...prev, newLightObj]);

      const { data } = await supabase.from('traffic_lights').insert([{
        lat: currentPosition[0],
        lng: currentPosition[1],
        current_status: status,
        history: [newHistoryEvent],
        user_id: user.id
      }]).select();
      
      if (data && data.length > 0) {
        setLights(prev => prev.map(l => l.id === newLightObj.id ? data[0] : l));
      }

      setLastEventMsg(`تم تسجيل إشارة جديدة موقعك (${status === 'red'?'حمراء':status==='yellow'?'صفراء':'خضراء'})`);
    }

    if (navigator.vibrate) navigator.vibrate(50);
  }, [currentPosition, lights, user]);

  const recenterMap = () => {
    if (mapInstance && currentPosition) {
      mapInstance.setView(currentPosition, 18, { animate: true });
    } else {
      checkGPS(); // Force recheck
    }
  };

  const handleLoginSuccess = (newUser, justClose = false) => {
    setShowAuthModal(false);
    if(newUser) setUser(newUser);
  };

  // Check if current user is considered an anonymous "guest"
  const isGuest = user?.is_anonymous || user?.app_metadata?.provider === 'anonymous';

  return (
    <>
      <div className="map-container">
        <MapContainer center={displayPosition} zoom={currentPosition ? 18 : 6} zoomControl={false} ref={setMapInstance}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={20} maxNativeZoom={19}
          />
          {currentPosition && (
            <Marker position={currentPosition} icon={L.divIcon({
               className: 'custom-marker',
               html: `<div class="marker-dot pulse-animation" style="background-color: #4d94ff; width: 14px; height: 14px;"></div>`, iconSize: [20, 20]
            })}><Popup>موقعك الحالي</Popup></Marker>
          )}

          {lights.map((light) => (
            <Marker key={light.id} position={[light.lat, light.lng]} icon={createCustomIcon(light.current_status)}>
              <Tooltip direction="top" offset={[0, -10]} opacity={1} permanent className="custom-tooltip" interactive={false}>
                <TrafficTimer type={light.current_status} updatedAt={light.updated_at} />
              </Tooltip>
              <Popup>
                <strong>الحالة الحالية:</strong> {light.current_status} <br/>
                تاريخ التسجيلات (History):
                <ul>
                  {light.history && light.history.map((h, i) => (
                    <li key={i}>{h.status} - {h.timeFormatted}</li>
                  ))}
                </ul>
              </Popup>
            </Marker>
          ))}
          {currentPosition && <RecenterAutomatically position={currentPosition} />}
        </MapContainer>
        <button className="recenter-btn" onClick={recenterMap}>📍</button>
        <div style={{display:'flex', gap:'10px', position:'absolute', top:'15px', right:'15px', zIndex: 1000}}>
          {isAdmin && <button className="settings-btn" onClick={() => setShowSettings(true)} style={{position:'static', background:'rgba(255,0,0,0.8)'}}>🔥 لوحة المدير</button>}
          {isGuest ? 
            <button className="settings-btn" onClick={() => setShowAuthModal(true)} style={{position:'static', background:'#4d94ff', border:'none'}}>🔒 تأمين الحساب</button>
            : 
            <>
               <button className="settings-btn" onClick={() => setShowSettings(true)} style={{position:'static'}}>⚙️ إدارة إشاراتي</button>
               <button className="settings-btn" onClick={() => supabase.auth.signOut()} style={{position:'static', fontSize:'0.8rem'}}>خروج</button>
            </>
          }
        </div>
        {isAdmin && lights.length > 50000 && <div className="admin-alert">⚠️ تحذير: قاعدة البيانات تقترب من حد الاستيعاب، يُرجى مسح القديم!</div>}
      </div>

      <div className="controls-container">
         <div className="system-status-bar">
           <div className="status-badge">
             <div className={`status-dot ${geoStatus === 'success' ? 'dot-green' : geoStatus === 'error' ? 'dot-red' : 'dot-yellow'}`}></div>
             <span>{geoStatus === 'locating' ? 'جاري البحث عن GPS...' : geoErrorMsg}</span>
           </div>
           <div style={{color: '#00e676'}}>☁️ حسابك محمي</div>
         </div>
         <div className="status-text">{lastEventMsg}</div>
         <div className="buttons-row">
            <button className="btn-traffic btn-red" onClick={() => handleRecordStatus('red')}><span className="button-icon">🔴</span><span>أحمر</span></button>
            <button className="btn-traffic btn-yellow" onClick={() => handleRecordStatus('yellow')}><span className="button-icon">🟡</span><span>أصفر</span></button>
            <button className="btn-traffic btn-green" onClick={() => handleRecordStatus('green')}><span className="button-icon">🟢</span><span>أخضر</span></button>
         </div>
      </div>

      {showAuthModal && <Auth onLogin={handleLoginSuccess} />}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} lights={lights} fetchLights={fetchLights} isAdmin={isAdmin} />}
    </>
  );
}

export default App;
