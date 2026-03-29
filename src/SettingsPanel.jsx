import React, { useState } from 'react';
import { supabase } from './supabaseClient';

export default function SettingsPanel({ onClose, lights, fetchLights, isAdmin }) {
  const [activeTab, setActiveTab] = useState('active'); // 'active' or 'trash' or 'users'
  const [trashLights, setTrashLights] = useState([]);
  const [userStats, setUserStats] = useState([]);
  const [sysStats, setSysStats] = useState({ totalVisits: 0, totalLights: lights.length });

  useEffect(() => {
    if(isAdmin) {
      loadSystemStats();
    }
  }, [isAdmin]);

  const loadSystemStats = async () => {
    // Get free native visitor counter
    const { data: visitsData } = await supabase.from('site_visits').select('count').eq('id', 1).single();
    // Get exact row count for database size limits
    const { count: lightsCount } = await supabase.from('traffic_lights').select('*', { count: 'exact', head: true });
    
    setSysStats({
       totalVisits: visitsData?.count || 0,
       totalLights: lightsCount || lights.length
    });
  };

  const loadTrash = async () => {
    setActiveTab('trash');
    const { data } = await supabase.from('traffic_lights').select('*').eq('is_deleted', true);
    if(data) setTrashLights(data);
  };

  const loadUsers = async () => {
    setActiveTab('users');
    const { data: profiles } = await supabase.from('profiles').select('*');
    if (!profiles) return;
    
    // Calculate light counts per user
    const stats = profiles.map(p => {
      const userCount = lights.filter(l => l.user_id === p.id).length;
      return { ...p, count: userCount };
    }).sort((a,b) => b.count - a.count); // Descending

    setUserStats(stats);
  };

  const loadActive = () => setActiveTab('active');

  const handleDelete = async (id, isPermanent) => {
    if(isPermanent) {
      await supabase.from('traffic_lights').delete().eq('id', id);
      loadTrash();
    } else {
      await supabase.from('traffic_lights').update({ is_deleted: true }).eq('id', id);
      fetchLights();
    }
  };

  const handleRestore = async (id) => {
    await supabase.from('traffic_lights').update({ is_deleted: false }).eq('id', id);
    loadTrash();
    fetchLights();
  };

  return (
    <div className="settings-modal flex-col">
      <div className="settings-header">
         <h2>{isAdmin ? 'الإدارة العالمية 🌍' : 'إدارة الخريطة الشخصية'}</h2>
         <button onClick={onClose} className="close-btn">❌</button>
      </div>

      {isAdmin && (
        <div style={{background: '#1a1a1a', padding: '15px', borderRadius: '10px', marginBottom: '15px', display: 'flex', justifyContent: 'space-between', border: '1px solid #333'}}>
          <div style={{color: '#4d94ff'}}>👁️ إجمالي الزوار: <strong>{sysStats.totalVisits}</strong></div>
          <div style={{color: sysStats.totalLights > 40000 ? '#ff4d4d' : '#00e676'}}>
             💾 استهلاك البيانات: <strong>{sysStats.totalLights}</strong> / 50,000 إشارة
          </div>
        </div>
      )}

      <div className="tabs">
        <button className={activeTab === 'active' ? 'active-tab' : ''} onClick={loadActive}>الإشارات الحالية ({lights.length})</button>
        <button className={activeTab === 'trash' ? 'active-tab' : ''} onClick={loadTrash}>سلة المحذوفات</button>
        {isAdmin && <button className={activeTab === 'users' ? 'active-tab' : ''} style={{background: activeTab==='users'?'#ff4d4d':''}} onClick={loadUsers}>ترتيب الأعضاء</button>}
      </div>

      <div className="table-container">
        <table>
          <thead>
            {activeTab === 'users' ? (
              <tr>
                <th>المرتبة</th>
                <th>اسم المستخدم</th>
                <th>الإشارات المسجلة</th>
                <th>الرتبة</th>
                <th>تاريخ الانضمام</th>
              </tr>
            ) : (
              <tr>
                <th>تاريخ التحديث</th>
                <th>الحالة</th>
                <th>الإحداثيات</th>
                <th>إجراء</th>
              </tr>
            )}
          </thead>
          <tbody>
            {(activeTab === 'active' || activeTab === 'trash') && (activeTab === 'active' ? lights : trashLights).map(req => (
              <tr key={req.id}>
                <td style={{direction: 'ltr'}}>{new Date(req.updated_at).toLocaleString('en-GB')}</td>
                <td>{req.current_status}</td>
                <td style={{direction: 'ltr'}}>{req.lat.toFixed(4)}, {req.lng.toFixed(4)}</td>
                <td>
                  {activeTab === 'active' ? (
                     <button onClick={() => handleDelete(req.id, false)} className="btn-action btn-del">مسح</button>
                  ) : (
                     <div style={{display:'flex', gap:'5px', justifyContent:'center'}}>
                        <button onClick={() => handleRestore(req.id)} className="btn-action btn-res">استعادة</button>
                        {isAdmin && <button onClick={() => handleDelete(req.id, true)} className="btn-action btn-perm">إتلاف</button>}
                     </div>
                  )}
                </td>
              </tr>
            ))}
            
            {activeTab === 'users' && userStats.map((u, idx) => (
              <tr key={u.id}>
                <td>#{idx + 1} {idx===0?'🥇':idx===1?'🥈':idx===2?'🥉':''}</td>
                <td style={{fontWeight:'bold', color: u.is_admin ? '#ff4d4d' : 'white'}}>{u.username}</td>
                <td>{u.count} إشارة</td>
                <td>{u.is_admin ? 'مدير' : 'عضو'}</td>
                <td style={{direction: 'ltr'}}>{new Date(u.created_at).toLocaleDateString()}</td>
              </tr>
            ))}

            {(activeTab === 'active' && lights.length === 0) && <tr><td colSpan="4" style={{textAlign:'center'}}>لا توجد إشارات</td></tr>}
            {(activeTab === 'trash' && trashLights.length === 0) && <tr><td colSpan="4" style={{textAlign:'center'}}>السلة فارغة</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
