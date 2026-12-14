import { lazy, Suspense, useEffect, useState } from "react";
import { supabase } from "./supabase";\nimport PersonalWorkspace from "./PersonalWorkspace";
const App = lazy(()=>import("./App"));

export type Profile = {
  user_id: string;
  organization_id: string;
  role: "owner" | "admin" | "viewer" | "super_viewer" | "staff";
  employee_id: string | null;
  display_name: string | null;
  password_change_required?: boolean;
};

function withTimeout<T>(promise:Promise<T>,ms=12000):Promise<T>{
  let timer:number;
  return Promise.race([promise,new Promise<T>((_,reject)=>{timer=window.setTimeout(()=>reject(new Error("Secure connection is taking longer than expected. Please retry.")),ms);})]).finally(()=>window.clearTimeout(timer));
}

function StartupLoading(){
  return <main className="auth-check-surface" role="status" aria-live="polite"><section className="startup-card"><img className="startup-logo" src="/snote-logo.svg" alt="Snote"/><div className="startup-progress" aria-hidden="true"><span/></div><h1>Snote</h1><p>Preparing your secure workspace</p><small>Securing your session and loading your workspace…</small></section></main>;
}

export default function AuthGate({initialTab="month",personalOnly=false}:{initialTab?:string;personalOnly?:boolean}={}) {
  const [session,setSession]=useState<any>(null);
  const [profile,setProfile]=useState<Profile|null>(null);
  const [loading,setLoading]=useState(true);
  const [controlNumber,setControlNumber]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [adminMode,setAdminMode]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  async function load(s:any) {
    setSession(s);
    if(!s){setProfile(null);setError("");setLoading(false);return;}
    setLoading(true);setError("");
    try {
      let {data,error:profileError}=await supabase.from("profiles").select("*").eq("user_id",s.user.id).maybeSingle();
      if(profileError) throw profileError;
      if(!data) {
        const bootstrap=await supabase.rpc("bootstrap_attendance_owner");
        if(bootstrap.error) throw bootstrap.error;
        const retry=await supabase.from("profiles").select("*").eq("user_id",s.user.id).maybeSingle();
        if(retry.error) throw retry.error;
        data=retry.data;
      }
      setProfile(data as Profile|null);
      if(!data) setError("No profile is linked to this account. Please contact the administrator.");
    } catch(err) {
      setProfile(null);
      setError(err instanceof Error?err.message:"Unable to load your account. Check your connection and retry.");
    } finally {setLoading(false);}
  }

  useEffect(()=>{
    let active=true;
    let initialSessionResolved=false;
    const handleSession=(s:any)=>{
      // Defer database work until Supabase has released its auth event lock.
      Promise.resolve().then(()=>active?withTimeout(load(s),15000):undefined).catch(err=>{
        if(active){setError(err instanceof Error?err.message:"Secure connection unavailable. Please retry.");setLoading(false);}
      });
    };
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,s)=>{
      if(event==="INITIAL_SESSION"){
        if(initialSessionResolved)return;
        initialSessionResolved=true;
      } else {
        initialSessionResolved=true;
      }
      handleSession(s);
    });
    // Explicit initialization is a fallback for browsers where the initial auth event
    // is delayed or not delivered during hydration (which otherwise leaves the splash screen forever).
    void withTimeout(supabase.auth.getSession(),12000).then(({data,error})=>{
      if(error)throw error;
      if(!active||initialSessionResolved)return;
      initialSessionResolved=true;
      handleSession(data.session);
    }).catch(err=>{
      if(active&&!initialSessionResolved){
        setError(err instanceof Error?err.message:"Secure connection unavailable. Please retry.");
        setLoading(false);
      }
    });
    return ()=>{active=false;subscription.unsubscribe();};
  },[]);

  async function signIn(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");setSuccess("");
    try {
      if(adminMode) {
        const {error}=await supabase.auth.signInWithPassword({email,password});
        if(error) throw error;
      } else {
        const {data,error}=await supabase.functions.invoke("employee-auth",{
          body:{action:"login",controlNumber:controlNumber.trim(),password}
        });
        if(error) throw new Error(data?.error||error.message||"Unable to sign in.");
        if(data?.error) throw new Error(data.error);
        if(!data?.session?.access_token||!data?.session?.refresh_token) throw new Error("Login response was incomplete. Please contact the administrator.");
        const {error:sessionError}=await supabase.auth.setSession({
          access_token:data.session.access_token,
          refresh_token:data.session.refresh_token
        });
        if(sessionError) throw sessionError;
      }
    } catch(err) {
      setError(err instanceof Error?err.message:"Sign in failed. Please try again.");
    } finally {setBusy(false);}
  }

  async function saveNewPassword(e:React.FormEvent) {
    e.preventDefault();setError("");setSuccess("");
    if(newPassword.length<8){setError("Use at least 8 characters for your new password.");return;}
    if(newPassword==="12345678"){setError("Choose a new password. Do not keep the temporary password.");return;}
    if(newPassword!==confirmPassword){setError("The passwords do not match.");return;}
    setBusy(true);
    try {
      const {error:updateError}=await supabase.auth.updateUser({password:newPassword});
      if(updateError) throw updateError;
      const {error:flagError}=await supabase.functions.invoke("employee-auth",{body:{action:"complete-password-change",newPassword}});
      if(flagError) throw new Error(flagError.message||"Password changed, but account activation could not be completed. Please retry.");
      setProfile(prev=>prev?{...prev,password_change_required:false}:prev);
      setNewPassword("");setConfirmPassword("");
      setSuccess("Password updated. Your Snote account is ready.");
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not update the password.");
    } finally {setBusy(false);}
  }

  async function retry() {
    setLoading(true);setError("");
    try {
      const {data,error}=await withTimeout(supabase.auth.getSession(),12000);
      if(error) throw error;
      await withTimeout(load(data.session),15000);
    } catch(err) {
      setError(err instanceof Error?err.message:"Secure connection unavailable. Please retry.");
      setLoading(false);
    }
  }

  if(loading) return <StartupLoading />;

  if(!session) return <main className="login"><section className="login-card">
    <div className="brand-mark">S</div><h1>Snote</h1><p>Employee Attendance System</p>
    <form onSubmit={signIn}>
      {adminMode ? <>
        <label>Admin Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/></label>
      </> : <>
        <label>Control Number<input type="text" inputMode="numeric" value={controlNumber} onChange={e=>setControlNumber(e.target.value)} required autoComplete="username" placeholder="Enter your control number"/></label>
      </>}
      <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password" placeholder="Enter your password"/></label>
      {error&&<div className="error" role="alert">{error}</div>}
      {error.includes("taking longer")&&<button type="button" className="secondary wide" onClick={()=>void retry()}>Retry Secure Connection</button>}
      <button className="primary wide" disabled={busy}>{busy?"Please wait…":"Sign in"}</button>
    </form>
    {!adminMode&&<p className="muted" style={{marginTop:14,fontSize:12}}>First login temporary password: <b>12345678</b></p>}
    <button type="button" className="link-button" onClick={()=>{setError("");setPassword("");setAdminMode(v=>!v);}}>{adminMode?"Employee Login":"Admin Login"}</button>
    {!adminMode&&<button type="button" className="link-button" onClick={()=>setError("Forgot your password? Please contact the Snote administrator. They can reset it to the temporary password 12345678.")}>Forgot Password?</button>}
  </section></main>;

  if(!profile) return <main className="center"><h2>Account profile unavailable</h2><p>{error||"Please contact the administrator."}</p><button onClick={()=>void retry()}>Retry</button><button onClick={()=>void supabase.auth.signOut()}>Sign out</button></main>;

  if(profile.password_change_required) return <main className="login"><section className="login-card">
    <div className="brand-mark">S</div><h1>Create Your Password</h1>
    <p>{profile.display_name||"Employee"} · {profile.role==="staff"?"First login / password reset":"Account security"}</p>
    <form onSubmit={saveNewPassword}>
      <label>New Password<input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={8} required autoComplete="new-password" placeholder="At least 8 characters"/></label>
      <label>Confirm New Password<input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={8} required autoComplete="new-password" placeholder="Enter the same password again"/></label>
      {error&&<div className="error" role="alert">{error}</div>}
      {success&&<div className="notice success" role="status">{success}</div>}
      <button className="primary wide" disabled={busy}>{busy?"Saving…":"Save Password & Continue"}</button>
    </form>
    <button type="button" className="link-button" onClick={()=>void supabase.auth.signOut()}>Sign out</button>
  </section></main>;

  if(personalOnly){
    if(profile.role!=="owner") return <main className="center"><h2>Access denied</h2><p>Personal Space is available only to the workspace owner.</p><button onClick={()=>{window.location.assign("/");}}>Back to Snote</button></main>;
    return <PersonalWorkspace userId={profile.user_id} organizationId={profile.organization_id}/>;
  }

  return <Suspense fallback={<StartupLoading />}><App profile={profile} initialTab={initialTab}/></Suspense>;
}
