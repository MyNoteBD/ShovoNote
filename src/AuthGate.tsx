import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import App from "./App";
export type Profile = { user_id:string; organization_id:string; role:"owner"|"admin"|"viewer"|"staff"; employee_id:string|null; display_name:string|null };
export default function AuthGate(){
 const [session,setSession]=useState<any>(null),[profile,setProfile]=useState<Profile|null>(null),[loading,setLoading]=useState(true),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function load(s:any){
  setSession(s);
  if(!s){setProfile(null);setError("");setLoading(false);return;}
  setLoading(true);setError("");
  try{
   let {data,error:profileError}=await supabase.from("profiles").select("*").eq("user_id",s.user.id).maybeSingle();
   if(profileError)throw profileError;
   if(!data){
    const bootstrap=await supabase.rpc("bootstrap_attendance_owner");
    if(bootstrap.error)throw bootstrap.error;
    const retry=await supabase.from("profiles").select("*").eq("user_id",s.user.id).maybeSingle();
    if(retry.error)throw retry.error;
    data=retry.data;
   }
   setProfile(data as Profile|null);
   if(!data)setError("No profile is linked to this account. Please contact the administrator.");
  }catch(err){
   setProfile(null);
   setError(err instanceof Error?err.message:"Unable to load your account. Check your connection and retry.");
  }finally{setLoading(false);}
 }
 useEffect(()=>{
  let active=true;
  supabase.auth.getSession().then(({data,error})=>{
   if(error)throw error;
   if(active)void load(data.session);
  }).catch(err=>{if(active){setError(err instanceof Error?err.message:"Unable to connect. Please retry.");setLoading(false);}});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>{if(active)void load(s);});
  return()=>{active=false;subscription.unsubscribe();};
 },[]);
 async function signIn(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setError(error.message);setBusy(false)}
 async function retry(){setLoading(true);setError("");const {data,error}=await supabase.auth.getSession();if(error){setError(error.message);setLoading(false);return;}await load(data.session);}
 if(loading)return <main className="auth-check-surface" role="status" aria-live="polite"><p>Connecting to Snote…</p></main>;
 if(!session)return <main className="login"><section className="login-card"><div className="brand-mark">S</div><h1>Snote</h1><p>Employee Attendance System</p><form onSubmit={signIn}><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/></label>{error&&<div className="error" role="alert">{error}</div>}<button className="primary wide" disabled={busy}>Sign in</button></form></section></main>;
 if(!profile)return <main className="center"><h2>Account profile unavailable</h2><p>{error||"Please contact the administrator."}</p><button onClick={()=>void retry()}>Retry</button><button onClick={()=>void supabase.auth.signOut()}>Sign out</button></main>;
 return <App profile={profile}/>;
}
