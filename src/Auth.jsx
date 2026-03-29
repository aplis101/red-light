import React, { useState } from 'react';
import { supabase } from './supabaseClient';

export default function Auth({ onLogin }) {
  const [loading, setLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleAuth = async (isSignUp) => {
    if (!username || !password || password.length < 6) {
      setErrorMsg('الاسم وتاريخ المرور مطلوبان (6 حروف للأمان).');
      return;
    }
    
    setLoading(true);
    setErrorMsg('');
    
    // إخفاء هوية الاسم وتحويله لإيميل وهمي مطابق لمعايير التشفير (لزيادة الأمان وعدم سحب ايميلات)
    const email = `${username.toLowerCase().trim()}@redlight.local`;

    if (isSignUp) {
      // 🚀 The Magic: Update the current Anonymous user with an email/password to save their data permanently!
      const { data, error } = await supabase.auth.updateUser({
        email,
        password,
        data: { raw_username: username }
      });
      if (error) setErrorMsg('الاسم موجود مسبقاً أو حدث خطأ: ' + error.message);
      else {
        alert('🎉 تم تأمين حسابك بنجاح! جميع إشاراتك الآن محفوظة للأبد.');
        onLogin(data.user);
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });
      if (error) setErrorMsg('اسم المستخدم أو كلمة المرور خاطئة.');
      else {
        alert('مرحباً بعودتك! تم تبديل الحساب (ملاحظة: الإشارات التي رسمتها كضيف قبل لحظات تبخرت لأنك فتحت حسابك المحفوظ).');
        onLogin(data.user);
      }
    }
    
    setLoading(false);
  };

  return (
    <div className="auth-overlay">
      <div className="auth-card">
        <button onClick={() => onLogin(null, true)} className="close-btn" style={{position:'absolute', top:'10px', left:'15px', color:'white'}}>❌</button>
        <h2>نظام حماية الحساب 🔒</h2>
        <p className="auth-desc">للحفاظ على خصوصية إشاراتك ونقلها لهاتفك الآخر، قم بتسجيل وتأمين البيانات برقم سري (لا تضع إيميل شخصي، فقط أحرف).</p>
        
        <input 
          className="auth-input" 
          type="text" 
          placeholder="اختلق اسم مستخدم (Eng)" 
          value={username} 
          onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
        />
        
        <input 
          className="auth-input" 
          type="password" 
          placeholder="كلمة مرور (6 أرقام أو حروف فأكثر)" 
          value={password} 
          onChange={(e) => setPassword(e.target.value)}
        />
        
        {errorMsg && <div className="auth-error">{errorMsg}</div>}

        <div className="auth-buttons">
          <button className="btn-auth btn-login" onClick={() => handleAuth(false)} disabled={loading}>
            {loading ? 'جاري التحقق...' : 'دخول الخريطة'}
          </button>
          <button className="btn-auth btn-signup" onClick={() => handleAuth(true)} disabled={loading}>
            {loading ? '...' : 'أنا جديد، إنشاء حسابي'}
          </button>
        </div>
      </div>
    </div>
  );
}
