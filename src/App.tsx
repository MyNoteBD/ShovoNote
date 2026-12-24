import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, FormEvent, CSSProperties } from "react";
import { supabase } from "./supabase";
// The XLSX compressor is loaded only when an export is requested.
import type { Profile } from "./AuthGate";
import PersonalWorkspace from "./PersonalWorkspace";
import {
  LogOut, Users, CalendarDays, Download, RefreshCw, Phone, ChevronLeft,
  ChevronRight, Search, Printer, ClipboardList, Shield, HardDrive, Plus,
  Check, X, Pencil, Upload, FileDown, UserRound, CalendarCheck, Clock,
  Camera, Save, UserCircle2, Menu
} from "lucide-react";

type Employee = {
  id:string; employee_code:string; full_name:string; department:string|null;
  designation?:string|null; email?:string|null; phone:string|null;
  joining_date?:string|null; emergency_contact?:string|null; employment_status?:"permanent"|"trainee"; permanent_effective_date?:string|null; permanent_year_cl_allowance_days?:number|null; is_active:boolean;
};
type EmployeePersonalProfile = {
  employee_id:string; organization_id:string; personal_phone:string|null; personal_email:string|null;
  emergency_contact_name:string|null; emergency_phone:string|null; emergency_relation:string|null;
  blood_group:string|null; date_of_birth:string|null; present_address:string|null;
  permanent_address:string|null; avatar_path:string|null; updated_at:string;
};
type EmployeeProfileDraft = Omit<EmployeePersonalProfile,"employee_id"|"organization_id"|"avatar_path"|"updated_at">;
type Attendance = { id?:string; employee_id:string; attendance_date:string; status:string; note?:string|null };
type DailyNote = { id:string; employee_id:string; note_date:string; note:string };
type AttendanceLeaveApproval = { id:string; attendance_id:string; employee_id:string; attendance_date:string; attendance_status:string; approval_status:"pending"|"approved"|"rejected"|"not_required"; created_at:string; reviewed_at:string|null; reviewed_by:string|null };
type OvertimeEntry = { id:string; employee_id:string; overtime_date:string; hours:number };
type Leave = {
  id:string; employee_id:string; leave_type:string; start_date:string; end_date:string;
  reason:string|null; status:string; created_at:string;
};
type Event = { id:string; event_date:string; event_type:string; title:string; notes:string|null };
type UserProfile = { user_id:string; organization_id:string; role:string; employee_id:string|null; display_name:string|null; password_change_required?:boolean };
type BackupRow = { id:string; file_name:string; storage_path:string; file_size:number; created_at:string };
type AppDataCache = {version:number; savedAt:number; employees:Employee[]; attendance:Attendance[]; dailyNotes:DailyNote[]; overtimeEntries:OvertimeEntry[]; leaves:Leave[]; attendanceLeaveApprovals:AttendanceLeaveApproval[]; events:Event[]; users:UserProfile[]; backups:BackupRow[]};
function appCacheKey(userId:string,organizationId:string,year:number){return "shovonote:data-cache:v1:"+organizationId+":"+userId+":"+year;}
function readAppCache(userId:string,organizationId:string,year:number,minimumDate?:string):AppDataCache|null{
  try{const raw=localStorage.getItem(appCacheKey(userId,organizationId,year));if(!raw)return null;const parsed=JSON.parse(raw) as AppDataCache;if(parsed.version!==1||!Array.isArray(parsed.employees)||!Array.isArray(parsed.attendance))return null;if(!minimumDate)return parsed;return {...parsed,attendance:parsed.attendance.filter(x=>x.attendance_date>=minimumDate),dailyNotes:(parsed.dailyNotes||[]).filter(x=>x.note_date>=minimumDate),overtimeEntries:(parsed.overtimeEntries||[]).filter(x=>x.overtime_date>=minimumDate),leaves:(parsed.leaves||[]).filter(x=>x.start_date>=minimumDate),attendanceLeaveApprovals:[],events:(parsed.events||[]).filter(x=>x.event_date>=minimumDate)};}catch{return null;}
}

const STATUSES = ["P","P1","P2","TS1","TS2","A","A2","C/L","C/L2","O/L","O/L2","S/L","S/L2","H","L/O","W/O","L/L","H/L","LL/2"];
const LABELS:Record<string,string> = {P:"Present · 8 Hours",P1:"Present + 1 Hour C/L",P2:"Present + 2 Hours C/L",TS1:"Present + 1 Hour Short Leave",TS2:"Present + 2 Hours Short Leave",A:"Absent",A2:"Half-day Absent","C/L":"Casual Leave","C/L2":"Half-day Casual Leave","O/L":"Official Leave","O/L2":"Half-day Official Leave","S/L":"Sick Leave","S/L2":"Half-day Sick Leave",H:"Holiday","L/O":"Lay Off","W/O":"Weekly Off","L/L":"Compensatory Weekly Off (Friday Work Exchange)","H/L":"Half-day Leave",OT:"Legacy Overtime Code","LL/2":"Legacy Leave Code"};
const PRESENT_STATUSES = ["P","P1","P2","TS1","TS2"];
const HALF_PRESENT_STATUSES = ["A2","C/L2","O/L2","S/L2","H/L","LL/2"];
const presentDayValue=(status:string)=>PRESENT_STATUSES.includes(status)?1:HALF_PRESENT_STATUSES.includes(status)?0.5:0;
const absentDayValue=(status:string)=>status==="A"?1:status==="A2"?0.5:0;
const leaveHours=(records:{status:string}[],codes:Record<string,number>)=>records.reduce((sum,row)=>sum+(codes[row.status]||0),0);
const casualLeaveHours=(records:{status:string}[])=>leaveHours(records,{"C/L":8,"C/L2":4,P1:1,P2:2});
const officialLeaveHours=(records:{status:string}[])=>leaveHours(records,{"O/L":8,"O/L2":4});
const sickLeaveHours=(records:{status:string}[])=>leaveHours(records,{"S/L":8,"S/L2":4});
const otherLeaveHours=(records:{status:string}[])=>leaveHours(records,{"H/L":4,"LL/2":4});
const LEAVE_DAY_VALUES:Record<string,number>={"O/L":1,"O/L2":0.5,"C/L":1,"C/L2":0.5,"S/L":1,"S/L2":0.5,"H/L":0.5,"LL/2":0.5,"P1":0.125,"P2":0.25,"TS1":0.125,"TS2":0.25};
const leaveDayValue=(status:string)=>LEAVE_DAY_VALUES[status]??0;
function formatDays(value:number){return Number(value.toFixed(2)).toLocaleString("en-US",{maximumFractionDigits:2});}
function formatLeaveUnits(hours:number){let remaining=Math.max(0,Math.round(hours*100)/100);const days=Math.floor(remaining/8);remaining-=days*8;const halfDays=Math.floor(remaining/4);remaining-=halfDays*4;const parts:string[]=[];if(days)parts.push(days+" "+(days===1?"Day":"Days"));if(halfDays)parts.push("Half Day");if(remaining>0)parts.push(remaining+" "+(remaining===1?"Hour":"Hours"));return parts.join(" + ")||"0";}
function clAllowanceHours(employee:Employee,year:number){if(employee.employment_status==="trainee")return 0;const effective=employee.permanent_effective_date||"";if(effective&&year<Number(effective.slice(0,4)))return 0;const days=effective&&year===Number(effective.slice(0,4))?Number(employee.permanent_year_cl_allowance_days??10):10;return Math.max(0,Math.min(10,days))*8;}
function clEligibleRecords(employee:Employee,records:Attendance[]){if(employee.employment_status==="trainee")return [];const effective=employee.permanent_effective_date||"";return effective?records.filter(row=>row.attendance_date>=effective):records;}
const DUTY_HOURS:Record<string,number> = {P:8,P1:7,P2:6,TS1:7,TS2:6,A:0,A2:0,"C/L":0,"C/L2":4,"O/L":0,"O/L2":4,"S/L":0,"S/L2":4,H:0,"L/O":0,"W/O":0,"L/L":0,"H/L":4,"LL/2":4};
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const weekday = (date:string) => WEEKDAYS[new Date(date+"T00:00:00").getDay()];
const dateKey = (d:Date) => d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const today = () => dateKey(new Date());
const PREVIEW_MODE = process.env.VITE_PREVIEW_MODE === "true";
function previewNoteCacheKey(userId:string,organizationId:string){return "shovonote:preview-notes:v1:"+organizationId+":"+userId;}

const statusCodeLabel=(s:string)=>s==="O/L2"?"1/2 O/L":s==="C/L2"?"1/2 C/L":s==="S/L2"?"1/2 S/L":s;
const sortEmployees = (rows:Employee[]) => [...rows].sort((a,b)=>{
  const x=Number(a.employee_code),y=Number(b.employee_code);
  const xv=!!a.employee_code&&Number.isFinite(x),yv=!!b.employee_code&&Number.isFinite(y);
  if(xv&&yv)return x-y;if(xv)return -1;if(yv)return 1;
  return (a.employee_code||"").localeCompare(b.employee_code||"");
});
function downloadBlob(data:BlobPart,name:string,type="application/octet-stream"){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement("a");
  a.href=url;a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  // Give mobile browsers time to begin reading the Blob before revoking its URL.
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function csvDownload(rows:unknown[][],name:string){
  const csv="\ufeff"+rows.map(r=>r.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");
  downloadBlob(csv,name,"text/csv;charset=utf-8");
}
function StatusSelect({value,onChange,disabled=false,employmentStatus="permanent"}:{value:string;onChange:(v:string)=>void;disabled?:boolean;employmentStatus?:"permanent"|"trainee"}){
  const optionLabel=(s:string)=>s==="O/L2"?"1/2 O/L — Half-day Official Leave":s==="C/L2"?"1/2 C/L — Half-day Casual Leave":s==="S/L2"?"1/2 S/L — Half-day Sick Leave":`${s} — ${LABELS[s]}`;
  return <select className={"status "+(value?"st-"+value.replace("/","-"):"")} value={value} disabled={disabled}
    onChange={e=>onChange(e.target.value)}><option value="">Select status</option>{STATUSES.filter(s=>employmentStatus==="trainee"?!["C/L","C/L2","P1","P2"].includes(s):!["TS1","TS2"].includes(s)).map(s=><option key={s} value={s}>{optionLabel(s)}</option>)}</select>;
}
function StatusDisplay({status,overtimeHours=0,tone=""}:{status:string;overtimeHours?:number;tone?:string}){
  const halfBase:Record<string,string>={"O/L2":"O/L","C/L2":"C/L","S/L2":"S/L","LL/2":"L/L"};
  if(status==="A2")return <span className={"status-read half-status "+(tone?"tone-"+tone:"")}><b>½ A</b></span>;
  if(halfBase[status])return <span className={"status-read half-status "+(tone?"tone-"+tone:"")}><b>½ {halfBase[status]}</b></span>;
  return <span className={"status-read "+(status?"day-"+status.replace("/","-"):"")+(tone?" tone-"+tone:"")}>{status||"—"}{status==="P"&&overtimeHours>0&&<small className="p-ot-subtext">{Number(overtimeHours).toLocaleString("en-US")}Hours</small>}</span>;
}
function LeaveApprovalMark({state}:{state:string}){
  const approved=state==="approved";
  const label=approved?"Leave approved":"Leave approval pending";
  return <span className={"leave-proof-mark "+(approved?"approved":"pending")} title={label} aria-label={label}>{approved?"✓":"!"}</span>;
}
function Field({label,children}:{label:string;children:ReactNode}){
  return <label className="field"><span>{label}</span>{children}</label>;
}
const NOTE_REASON_GROUPS = [
  {label:"Illness",options:["Fever","Headache","Stomach Problem","Viral Infection","Physical Weakness","Medical Checkup","Doctor Appointment","Hospital Visit","Other Illness"]},
  {label:"Family Emergency",options:["Father Illness","Mother Illness","Spouse Illness","Child Illness","Other Family Member Illness","Family Medical Emergency","Death in Family","Funeral Ceremony","Other Family Emergency"]},
  {label:"Ceremony",options:["Own Marriage Ceremony","Relative's Wedding Ceremony","Family Invitation","Religious Ceremony","Social Event","Other Ceremony"]},
  {label:"Others",options:["Late Arrival","Urgent Household Work","Childcare","Other Specific Reason"]}
] as const;
const NOTE_REASON_GROUP_LABELS:string[] = NOTE_REASON_GROUPS.map(group=>group.label);
const NOTE_REASON_SUB_OPTIONS:Record<string,readonly string[]> = Object.fromEntries(NOTE_REASON_GROUPS.map(group=>[group.label,group.options]));
function parseReasonSelection(value:string){
  if(!value)return {group:"",sub:"",other:""};
  const separator=" — ";
  const index=value.indexOf(separator);
  if(index>=0){
    const group=value.slice(0,index);
    const rawSub=value.slice(index+separator.length);
    const customIndex=rawSub.indexOf(": ");
    const sub=customIndex>=0?rawSub.slice(0,customIndex):rawSub;
    const other=customIndex>=0?rawSub.slice(customIndex+2):"";
    if(NOTE_REASON_GROUP_LABELS.includes(group))return {group,sub,other};
  }
  const legacy:Record<string,{group:string;sub:string;other:string}> = {
    "Personal Reason":{group:"Others",sub:"Other Specific Reason",other:"Personal Reason"},
    "Medical Reason":{group:"Illness",sub:"Other Illness",other:""},
    "অসুস্থতা":{group:"Illness",sub:"Other Illness",other:""},
    "অনুষ্ঠান":{group:"Ceremony",sub:"Other Ceremony",other:""},
    "Family Emergency":{group:"Family Emergency",sub:"Other Family Emergency",other:""},
    "Transportation Problem":{group:"Others",sub:"Other Specific Reason",other:"Transportation Problem"},
    "Late Arrival":{group:"Others",sub:"Late Arrival",other:""},
    "Early Departure":{group:"Others",sub:"Other Specific Reason",other:"Early Departure"},
    "Official Work":{group:"Others",sub:"Other Specific Reason",other:"Official Work"},
    "Other":{group:"Others",sub:"Other Specific Reason",other:""}
  };
  return legacy[value]||{group:"Others",sub:"Other Specific Reason",other:value||""};
}
type DailyNoteMeta = { noteText:string; reason:string; adjustmentEnabled:boolean; leaveDate:string; dutyDate:string; duration:string };
const NOTE_META_MARKER = "\n\n<!--SHOVONOTE_ADJUSTMENT:";
function parseDailyNote(raw:string):DailyNoteMeta{
  const match=raw.match(/\n\n<!--SHOVONOTE_ADJUSTMENT:([\s\S]*?)-->$/);
  if(match){
    try{
      const meta=JSON.parse(decodeURIComponent(match[1])) as DailyNoteMeta;
      return {noteText:meta.noteText||"",reason:meta.reason||"",adjustmentEnabled:!!meta.adjustmentEnabled,leaveDate:meta.leaveDate||"",dutyDate:meta.dutyDate||"",duration:meta.duration||"1"};
    }catch{/* retain the original note if metadata is malformed */}
  }
  return {noteText:raw||"",reason:"",adjustmentEnabled:false,leaveDate:"",dutyDate:"",duration:"1"};
}
function formatLeaveDate(value:string){
  if(!value)return "";
  const [year,month,day]=value.split("-").map(Number);
  if(!year||!month||!day)return value;
  return new Date(year,month-1,day).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"});
}
function formatAdjustmentDate(value:string){
  if(!value)return "";
  return new Date(value+"T00:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"});
}
function adjustmentLabel(duration:string){
  if(duration==="1")return "1-Hour Short Leave";
  if(duration==="2")return "2-Hour Short Leave";
  if(duration==="4")return "Half-Day Leave";
  return "Full-Day Leave";
}
function adjustmentSentence(employee:string,controlNo:string,leaveDate:string,dutyDate:string,duration:string){
  if(!leaveDate||!dutyDate)return "";
  return employee+" ("+controlNo+"): "+formatAdjustmentDate(leaveDate)+" – "+adjustmentLabel(duration)+" Adjustment Against Duty Worked on "+formatAdjustmentDate(dutyDate)+".";
}
function displayDailyNote(raw:string){
  const marker=raw.lastIndexOf(NOTE_META_MARKER);
  return (marker>=0?raw.slice(0,marker):raw).trim();
}
function serializeDailyNote(meta:DailyNoteMeta,employee:string,controlNo:string){
  const visible=[meta.noteText.trim(),meta.reason.trim()?"Reason: "+meta.reason.trim():"",meta.adjustmentEnabled&&meta.leaveDate&&meta.dutyDate?"Adjustment: "+adjustmentSentence(employee,controlNo,meta.leaveDate,meta.dutyDate,meta.duration):""].filter(Boolean).join("\n\n");
  const data=encodeURIComponent(JSON.stringify(meta));
  return visible+NOTE_META_MARKER+data+"-->";
}
export default function App({profile,initialTab="month"}:{profile:Profile;initialTab?:string}){
  const canManage=["owner","admin"].includes(profile.role);
  const canSeeAll=["owner","admin","viewer","super_viewer"].includes(profile.role);
  const [cacheSeed]=useState(()=>{try{const saved=localStorage.getItem("shovonote:last-month:"+profile.user_id);const cachedYear=saved?new Date(saved+"T00:00:00").getFullYear():new Date().getFullYear();return readAppCache(profile.user_id,profile.organization_id,cachedYear,profile.role==="staff"?"2026-12-01":undefined);}catch{return null;}});
  const [employees,setEmployees]=useState<Employee[]>(cacheSeed?.employees||[]);
  const [attendance,setAttendance]=useState<Attendance[]>(cacheSeed?.attendance||[]);
  const [dailyNotes,setDailyNotes]=useState<DailyNote[]>(cacheSeed?.dailyNotes||[]);
  const [draftDailyNotes,setDraftDailyNotes]=useState<Record<string,string>>({});
  const [noteReason,setNoteReason]=useState("");
  const [noteSubReason,setNoteSubReason]=useState("");
  const [noteReasonOther,setNoteReasonOther]=useState("");
  const [noteEditMode,setNoteEditMode]=useState(false);
  const [adjustmentEnabled,setAdjustmentEnabled]=useState(false);
  const [adjustmentLeaveDate,setAdjustmentLeaveDate]=useState("");
  const [adjustmentDutyDate,setAdjustmentDutyDate]=useState("");
  const [adjustmentDuration,setAdjustmentDuration]=useState("1");
  const [overtimeEntries,setOvertimeEntries]=useState<OvertimeEntry[]>(cacheSeed?.overtimeEntries||[]);
  const [draftOT,setDraftOT]=useState<Record<string,string>>({});
  const [leaves,setLeaves]=useState<Leave[]>(cacheSeed?.leaves||[]);
  const [attendanceLeaveApprovals,setAttendanceLeaveApprovals]=useState<AttendanceLeaveApproval[]>(cacheSeed?.attendanceLeaveApprovals||[]);
  const [leaveReportYear,setLeaveReportYear]=useState(new Date().getFullYear());
  const [leaveReportMonth,setLeaveReportMonth]=useState(new Date().getMonth());
  const [leaveReportAttendance,setLeaveReportAttendance]=useState<Attendance[]>([]);
  const [leaveReportNotes,setLeaveReportNotes]=useState<DailyNote[]>([]);
  const [leaveReportLoading,setLeaveReportLoading]=useState(false);
  const [leaveDashboardYear,setLeaveDashboardYear]=useState(new Date().getFullYear());
  const [leaveDashboardAttendance,setLeaveDashboardAttendance]=useState<Attendance[]>([]);
  const [leaveDashboardOvertime,setLeaveDashboardOvertime]=useState<OvertimeEntry[]>([]);
  const [leaveDashboardError,setLeaveDashboardError]=useState("");
  const [leaveDashboardReload,setLeaveDashboardReload]=useState(0);
  const [leaveDashboardLoading,setLeaveDashboardLoading]=useState(false);
  const [leaveDashboardSort,setLeaveDashboardSort]=useState("casual-used");
  const [leaveDashboardOrder,setLeaveDashboardOrder]=useState("desc");
  const [approvalFilter,setApprovalFilter]=useState<"all"|"pending"|"rejected"|"pending-units"|"approved">("all");
  const [menuOpen,setMenuOpen]=useState(false);
  const [myLeaveYear,setMyLeaveYear]=useState(new Date().getFullYear());
  const [myLeaveMonth,setMyLeaveMonth]=useState("all");
  const [myLeaveRows,setMyLeaveRows]=useState<Attendance[]>([]);
  const [myLeaveNotes,setMyLeaveNotes]=useState<DailyNote[]>([]);
  const [myLeaveLoading,setMyLeaveLoading]=useState(false);
  const [events,setEvents]=useState<Event[]>(cacheSeed?.events||[]);
  const [users,setUsers]=useState<UserProfile[]>(cacheSeed?.users||[]);
  const [employeeProfiles,setEmployeeProfiles]=useState<EmployeePersonalProfile[]>([]);
  const [selectedProfileEmployeeId,setSelectedProfileEmployeeId]=useState(profile.employee_id||"");
  const [profileDraft,setProfileDraft]=useState<EmployeeProfileDraft>({personal_phone:"",personal_email:"",emergency_contact_name:"",emergency_phone:"",emergency_relation:"",blood_group:"",date_of_birth:"",present_address:"",permanent_address:""});
  const [profileAvatarUrl,setProfileAvatarUrl]=useState("");
  const [backups,setBackups]=useState<BackupRow[]>(cacheSeed?.backups||[]);
  const [tab,setTab]=useState(()=>{if(initialTab!=="month")return initialTab==="profile"?"employees":initialTab;try{const saved=localStorage.getItem("shovonote:last-tab:"+profile.user_id)||"month";return saved==="personal"?"month":saved==="profile"?"employees":saved;}catch{return "month";}});
  const [month,setMonth]=useState(()=>{try{const saved=localStorage.getItem("shovonote:last-month:"+profile.user_id);const parsed=saved?new Date(saved+"T00:00:00"):new Date();return parsed<new Date("2026-01-01T00:00:00")?new Date(2026,11,1):parsed;}catch{return new Date();}});
  const [busy,setBusy]=useState(false);
  const [search,setSearch]=useState("");
  const [notice,setNotice]=useState("");
  const [noticeError,setNoticeError]=useState(false);
  const [selectedDate,setSelectedDate]=useState(()=>profile.role==="staff"&&today()<"2026-12-01"?"2026-12-01":today());
  const [draftStatuses,setDraftStatuses]=useState<Record<string,string>>({});
  const [expandedCalendarEmployee,setExpandedCalendarEmployee]=useState<string|null>(()=>{try{return localStorage.getItem("shovonote:expanded-calendar-employee:"+profile.user_id)||null;}catch{return null;}});
  const [noteViewer,setNoteViewer]=useState<{employee:string;date:string;note:string}|null>(null);
  const [noteEditor,setNoteEditor]=useState<{employeeId:string;employee:string;date:string}|null>(null);
  const [bulkStatus,setBulkStatus]=useState("P");
  const [registerZoom,setRegisterZoom]=useState(()=>{try{const saved=Number(localStorage.getItem("shovonote:register-zoom:"+profile.user_id));return Number.isFinite(saved)&&saved>=50&&saved<=100?saved:100;}catch{return 100;}});
  const [bulkOTHours,setBulkOTHours]=useState("2");
  const [selectedEmployee,setSelectedEmployee]=useState(profile.employee_id||"");
  const [employeeForm,setEmployeeForm]=useState<Partial<Employee>>({});
  const [editingEmployee,setEditingEmployee]=useState<string|null>(null);
  const [showEmployeeForm,setShowEmployeeForm]=useState(false);
  const [leaveForm,setLeaveForm]=useState({leave_type:"C/L",start_date:profile.role==="staff"&&today()<"2026-12-01"?"2026-12-01":today(),end_date:profile.role==="staff"&&today()<"2026-12-01"?"2026-12-01":today(),reason:""});
  const [eventForm,setEventForm]=useState({event_date:today(),event_type:"HOLIDAY",title:"",notes:""});
  const [accessForm,setAccessForm]=useState({user_id:"",role:"staff",employee_id:"",display_name:""});
  const [managementName,setManagementName]=useState("Rumon");
  const [managementEmail,setManagementEmail]=useState("rumonmallickbata@gmail.com");
  const [roleDrafts,setRoleDrafts]=useState<Record<string,string>>({});
  const [showPasswordChange,setShowPasswordChange]=useState(false);
  const [newAccountPassword,setNewAccountPassword]=useState("");
  const [confirmAccountPassword,setConfirmAccountPassword]=useState("");
  const [includeInactive,setIncludeInactive]=useState(false);
  const year=month.getFullYear();
  const first=dateKey(new Date(year,month.getMonth(),1));
  const last=dateKey(new Date(year,month.getMonth()+1,0));
  const yearFirst=profile.role==="staff"&&year===2026?"2026-12-01":dateKey(new Date(year,0,1));
  const yearLast=dateKey(new Date(year,11,31));
  const visibleEmployees=useMemo(()=>employees.filter(e=>(includeInactive||e.is_active)&&
    (canSeeAll||e.id===profile.employee_id)),[employees,includeInactive,canSeeAll,profile.employee_id]);
  const filtered=useMemo(()=>visibleEmployees.filter(e=>(e.full_name+" "+e.employee_code+" "+(e.department||"")).toLowerCase().includes(search.toLowerCase())),[visibleEmployees,search]);
  const lookup=useMemo(()=>new Map(attendance.map(a=>[a.employee_id+"|"+a.attendance_date,a])),[attendance]);
  const dailyNoteLookup=useMemo(()=>new Map(dailyNotes.map(n=>[n.employee_id+"|"+n.note_date,n])),[dailyNotes]);
  const overtimeLookup=useMemo(()=>new Map(overtimeEntries.map(o=>[o.employee_id+"|"+o.overtime_date,o])),[overtimeEntries]);
  const approvalLookup=useMemo(()=>new Map(attendanceLeaveApprovals.map(a=>[a.employee_id+"|"+a.attendance_date,a])),[attendanceLeaveApprovals]);
  const approvalWindowRows=useMemo(()=>attendanceLeaveApprovals.filter(a=>a.attendance_date>="2026-11-01"&&a.attendance_date<="2026-12-31"&&a.approval_status!=="not_required"),[attendanceLeaveApprovals]);
  const visibleApprovalRows=useMemo(()=>approvalWindowRows.filter(a=>approvalFilter==="all"||approvalFilter==="pending"&&a.approval_status==="pending"||approvalFilter==="rejected"&&a.approval_status==="rejected"||approvalFilter==="approved"&&a.approval_status==="approved"||approvalFilter==="pending-units"&&a.approval_status==="pending"&&leaveDayValue(a.attendance_status)>0),[approvalWindowRows,approvalFilter]);
  const eventDateLookup=useMemo(()=>new Map(events.filter(ev=>ev.event_type==="HOLIDAY"||ev.event_type==="WEEKLY_OFF").map(ev=>[ev.event_date,ev])),[events]);
  const calendarTone=(date:string,status:string)=>{
    if((new Date(date+"T00:00:00").getDay()===5&&!status)||eventDateLookup.has(date)||status==="H"||status==="W/O")return "holiday";
    if(["P1","P2","C/L","C/L2","O/L","O/L2","S/L","S/L2","H/L","LL/2","A2"].includes(status))return "leave";
    return "";
  };
  const monthOTTotal=overtimeEntries.filter(o=>o.overtime_date>=first&&o.overtime_date<=last&&(!profile.employee_id||canSeeAll||o.employee_id===profile.employee_id)).reduce((sum,o)=>sum+Number(o.hours||0),0);
  const yearOTTotal=overtimeEntries.filter(o=>o.overtime_date>=yearFirst&&o.overtime_date<=yearLast&&(!profile.employee_id||canSeeAll||o.employee_id===profile.employee_id)).reduce((sum,o)=>sum+Number(o.hours||0),0);
  const employeeMap=useMemo(()=>new Map(employees.map(e=>[e.id,e])),[employees]);
  const leaveReportStart=dateKey(new Date(leaveReportYear,leaveReportMonth,1));
  const leaveReportEnd=dateKey(new Date(leaveReportYear,leaveReportMonth+1,0));
  const leaveReportRows=useMemo(()=>{
    const leaveCodes=new Set(["O/L","O/L2","C/L","C/L2","S/L","S/L2","H/L","P1","P2","TS1","TS2","LL/2"]);
    const grouped=new Map<string,Attendance[]>();
    for(const row of leaveReportAttendance){
      if(row.attendance_date<leaveReportStart||row.attendance_date>leaveReportEnd||!leaveCodes.has(row.status))continue;
      const items=grouped.get(row.employee_id)||[];items.push(row);grouped.set(row.employee_id,items);
    }
    return sortEmployees(employees).flatMap(emp=>{
      const items=(grouped.get(emp.id)||[]).sort((a,b)=>a.attendance_date.localeCompare(b.attendance_date));
      if(!items.length)return [];
      const counts:Record<string,number>={};
      let dayTotal=0;
      for(const item of items){counts[item.status]=(counts[item.status]||0)+1;dayTotal+=leaveDayValue(item.status);}
      const casualHours=casualLeaveHours(clEligibleRecords(emp,items));
      return [{employee:emp,items,counts,dayTotal,casualHours}];
    });
  },[leaveReportAttendance,employees,leaveReportStart,leaveReportEnd]);
  const leaveReportTotals=useMemo(()=>leaveReportRows.reduce((sum,row)=>({
    employees:sum.employees+1,entries:sum.entries+row.items.length,days:sum.days+row.dayTotal,
    official:sum.official+(row.counts["O/L"]||0)+(row.counts["O/L2"]||0)*0.5,
    casual:sum.casual+row.casualHours/8,casualHours:sum.casualHours+row.casualHours,
    sick:sum.sick+(row.counts["S/L"]||0)+(row.counts["S/L2"]||0)*0.5,other:sum.other+(row.counts["H/L"]||0)*0.5+(row.counts["LL/2"]||0)*0.5
  }),{employees:0,entries:0,days:0,official:0,casual:0,casualHours:0,sick:0,other:0}),[leaveReportRows]);
  const leaveReportNoteLookup=useMemo(()=>new Map(leaveReportNotes.map(n=>[n.employee_id+"|"+n.note_date,n.note])),[leaveReportNotes]);
  const casualUsageByEmployee=useMemo(()=>new Map(employees.map(emp=>[emp.id,casualLeaveHours(clEligibleRecords(emp,attendance.filter(row=>row.employee_id===emp.id&&row.attendance_date>=yearFirst&&row.attendance_date<=yearLast)))])),[employees,attendance,yearFirst,yearLast]);
  const clExhausted=(employeeId:string)=>{const emp=employeeMap.get(employeeId);return !!emp&&clAllowanceHours(emp,year)<=0?false:(casualUsageByEmployee.get(employeeId)||0)>=(emp?clAllowanceHours(emp,year):80);};
  const leaveDashboardRows=useMemo(()=>{
    const start=String(leaveDashboardYear)+"-01-01",end=String(leaveDashboardYear)+"-12-31";
    const rows=employees.filter(emp=>emp.is_active).map(employee=>{
      const records=leaveDashboardAttendance.filter(row=>row.employee_id===employee.id&&row.attendance_date>=start&&row.attendance_date<=end);
      const casualHours=casualLeaveHours(clEligibleRecords(employee,records)),casualAllowance=clAllowanceHours(employee,leaveDashboardYear),officialHours=officialLeaveHours(records),sickHours=sickLeaveHours(records);
      const presentDays=records.reduce((sum,row)=>sum+presentDayValue(row.status),0);
      const otHours=leaveDashboardOvertime.filter(row=>row.employee_id===employee.id&&row.overtime_date>=start&&row.overtime_date<=end).reduce((sum,row)=>sum+Number(row.hours||0),0);
      return {employee,casualHours,casualAllowance,casualLeft:Math.max(0,casualAllowance-casualHours),officialHours,sickHours,presentDays,otHours,records};
    });
    const value=(row:typeof rows[number])=>leaveDashboardSort==="casual-left"?row.casualLeft:leaveDashboardSort==="official"?row.officialHours:leaveDashboardSort==="present"?row.presentDays:leaveDashboardSort==="overtime"?row.otHours:row.casualHours;
    return rows.sort((a,b)=>{const delta=value(a)-value(b);return (leaveDashboardOrder==="asc"?delta:-delta)||a.employee.full_name.localeCompare(b.employee.full_name);});
  },[employees,leaveDashboardAttendance,leaveDashboardOvertime,leaveDashboardYear,leaveDashboardSort,leaveDashboardOrder]);
  const [leaveDashboardFilter,setLeaveDashboardFilter]=useState<"all"|"cl-left"|"cl-exhausted"|"ol-used">("all");
  const [leaveDashboardSearch,setLeaveDashboardSearch]=useState("");
  const leaveDashboardVisibleRows=useMemo(()=>{
    const query=leaveDashboardSearch.trim().toLowerCase();
    return leaveDashboardRows.filter(row=>{
      const matchesFilter=leaveDashboardFilter==="all"||(leaveDashboardFilter==="cl-left"&&row.employee.employment_status!=="trainee"&&row.casualLeft>0)||(leaveDashboardFilter==="cl-exhausted"&&row.employee.employment_status!=="trainee"&&row.casualAllowance>0&&row.casualLeft<=0)||(leaveDashboardFilter==="ol-used"&&row.officialHours>0);
      const matchesSearch=!query||String(row.employee.employee_code||"").toLowerCase().includes(query)||row.employee.full_name.toLowerCase().includes(query);
      return matchesFilter&&matchesSearch;
    });
  },[leaveDashboardRows,leaveDashboardFilter,leaveDashboardSearch]);
  const selectedEmployeeRow=employeeMap.get(selectedEmployee);
  const activeProfileEmployeeId=canSeeAll?selectedProfileEmployeeId:profile.employee_id||"";
  const activeProfileEmployee=employeeMap.get(activeProfileEmployeeId);
  const activeEmployeeProfile=employeeProfiles.find(row=>row.employee_id===activeProfileEmployeeId);
  const days=Array.from({length:new Date(year,month.getMonth()+1,0).getDate()},(_,i)=>i+1);
  const years=Array.from({length:12},(_,i)=>i);

  function message(text:string,error=false){setNotice(text);setNoticeError(error);}
  async function load(){
    const cached=readAppCache(profile.user_id,profile.organization_id,year,profile.role==="staff"?"2026-12-01":undefined);
    if(cached){
      setEmployees(cached.employees);setAttendance(cached.attendance);setDailyNotes(cached.dailyNotes||[]);
      setDraftDailyNotes(Object.fromEntries((cached.dailyNotes||[]).map(n=>[n.employee_id+"|"+n.note_date,n.note||""])));
      setOvertimeEntries(cached.overtimeEntries||[]);setLeaves(profile.role==="staff"?(cached.leaves||[]).filter(l=>l.start_date>="2026-12-01"):(cached.leaves||[]));setAttendanceLeaveApprovals(cached.attendanceLeaveApprovals||[]);setEvents(profile.role==="staff"?(cached.events||[]).filter(ev=>ev.event_date>="2026-12-01"):(cached.events||[]));
      if(canSeeAll){setUsers(cached.users||[]);setBackups(cached.backups||[]);}
    }
    setBusy(!cached);setNotice("");
    const fetchPaged=async<T,>(table:string,select:string,dateColumn:string):Promise<{rows:T[];error:any}>=>{
      const getPage=(offset:number)=>supabase.from(table).select(select,{count:"exact"})
        .gte(dateColumn,yearFirst).lte(dateColumn,yearLast)
        .order(dateColumn).order("employee_id").range(offset,offset+999);
      const first=await getPage(0);
      if(first.error)return {rows:[],error:first.error};
      const rows=[...((first.data||[]) as T[])];
      const total=first.count??rows.length;
      if(total<=1000)return {rows,error:null};
      const offsets=Array.from({length:Math.ceil(total/1000)-1},(_,i)=>(i+1)*1000);
      const pages=await Promise.all(offsets.map(getPage));
      const failed=pages.find(page=>page.error);
      if(failed?.error)return {rows,error:failed.error};
      for(const page of pages)rows.push(...((page.data||[]) as T[]));
      return {rows,error:null};
    };
    let tasks;try{tasks=await Promise.all([
      supabase.from("employees").select("id,employee_code,full_name,department,designation,email,phone,joining_date,emergency_contact,employment_status,permanent_effective_date,permanent_year_cl_allowance_days,is_active").order("employee_code"),
      fetchPaged<Attendance>("attendance","id,employee_id,attendance_date,status,note","attendance_date"),
      fetchPaged<DailyNote>("attendance_daily_notes","id,employee_id,note_date,note","note_date"),
      fetchPaged<OvertimeEntry>("overtime_entries","id,employee_id,overtime_date,hours","overtime_date"),
      supabase.from("leave_requests").select("id,employee_id,leave_type,start_date,end_date,reason,status,created_at").order("created_at",{ascending:false}),
      fetchPaged<AttendanceLeaveApproval>("attendance_leave_approvals","id,attendance_id,employee_id,attendance_date,attendance_status,approval_status,created_at,reviewed_at,reviewed_by","attendance_date"),
      supabase.from("calendar_events").select("id,event_date,event_type,title,notes").gte("event_date",yearFirst).lte("event_date",yearLast).order("event_date"),

    ]);}catch(error){message("Unable to load data: "+(error instanceof Error?error.message:"Please check your connection and retry."),true);setBusy(false);return;}
    const [empRes,attRes,noteRes,otRes,leaveRes,approvalRes,eventRes]=tasks;
    let refreshOk=true;
    if(empRes.error){message("Employee: "+empRes.error.message,true);refreshOk=false;}else{const sorted=sortEmployees((empRes.data||[]) as Employee[]);setEmployees(sorted);if(!selectedEmployee&&sorted[0])setSelectedEmployee(profile.employee_id||sorted[0].id);}
    if(attRes.error){message("Attendance: "+attRes.error.message,true);refreshOk=false;}else setAttendance(attRes.rows);
    if(noteRes.error){message("Daily Notes: "+noteRes.error.message,true);refreshOk=false;}else{
      const rows=[...noteRes.rows];
      if(PREVIEW_MODE){
        try{
          const local=JSON.parse(localStorage.getItem(previewNoteCacheKey(profile.user_id,profile.organization_id))||"{}") as Record<string,string|null>;
          for(const [key,note] of Object.entries(local)){
            const [employee_id,note_date]=key.split("|");
            const index=rows.findIndex(n=>n.employee_id===employee_id&&n.note_date===note_date);
            if(note===null){if(index>=0)rows.splice(index,1);}
            else{const row:DailyNote={id:index>=0?rows[index].id:"preview-"+key,employee_id,note_date,note};if(index>=0)rows[index]=row;else rows.push(row);}
          }
        }catch{/* ignore malformed preview-only local note data */}
      }
      setDailyNotes(rows);setDraftDailyNotes(Object.fromEntries(rows.map(n=>[n.employee_id+"|"+n.note_date,n.note||""])));
    }
    if(otRes.error){message("OT Data: "+otRes.error.message,true);refreshOk=false;}else setOvertimeEntries(otRes.rows);
    if(leaveRes.error){message("Leave Data: "+leaveRes.error.message,true);refreshOk=false;}else setLeaves((leaveRes.data||[]) as Leave[]);
    if(approvalRes.error){message("Leave Approval: "+approvalRes.error.message,true);refreshOk=false;}else setAttendanceLeaveApprovals(approvalRes.rows);
    if(eventRes.error){message("Calendar: "+eventRes.error.message,true);refreshOk=false;}else setEvents((eventRes.data||[]) as Event[]);
    if(refreshOk){
      const snapshot:AppDataCache={version:1,savedAt:Date.now(),employees:sortEmployees((empRes.data||[]) as Employee[]),attendance:attRes.rows,dailyNotes:noteRes.rows,overtimeEntries:otRes.rows,leaves:(leaveRes.data||[]) as Leave[],attendanceLeaveApprovals:approvalRes.rows,events:(eventRes.data||[]) as Event[],users:canSeeAll?users:(cached?.users||[]),backups:canSeeAll?backups:(cached?.backups||[])};
      try{localStorage.setItem(appCacheKey(profile.user_id,profile.organization_id,year),JSON.stringify(snapshot));}catch{message("Data refreshed, but device storage is full. Clear browser cache to enable offline cache.",true);}
    }
    setBusy(false);
  }
  useEffect(()=>{void load();},[year,profile.user_id]);
  useEffect(()=>{if(canSeeAll&&!selectedProfileEmployeeId&&employees.length)setSelectedProfileEmployeeId(employees[0].id);},[canSeeAll,selectedProfileEmployeeId,employees]);
  useEffect(()=>{
    if(tab!=="profile"&&tab!=="employees")return;
    let cancelled=false;
    supabase.from("employee_profiles").select("*").eq("organization_id",profile.organization_id).then(({data,error})=>{
      if(cancelled)return;
      if(error){message("Employee Profiles: "+error.message,true);return;}
      setEmployeeProfiles((data||[]) as EmployeePersonalProfile[]);
    });
    return ()=>{cancelled=true;};
  },[tab,profile.organization_id]);
  useEffect(()=>{
    if(tab!=="access"||!canSeeAll)return;
    let cancelled=false;
    supabase.from("profiles").select("user_id,organization_id,role,employee_id,display_name,password_change_required").eq("organization_id",profile.organization_id).order("display_name").then(({data,error})=>{
      if(cancelled)return;
      if(error){message("User Access: "+error.message,true);return;}
      setUsers((data||[]) as UserProfile[]);
    });
    return ()=>{cancelled=true;};
  },[tab,canSeeAll,profile.organization_id]);
  useEffect(()=>{
    if(tab!=="backups"||!canSeeAll)return;
    let cancelled=false;
    supabase.from("backup_files").select("id,file_name,storage_path,file_size,created_at").order("created_at",{ascending:false}).then(({data,error})=>{
      if(cancelled)return;
      if(error){message("Backups: "+error.message,true);return;}
      setBackups((data||[]) as BackupRow[]);
    });
    return ()=>{cancelled=true;};
  },[tab,canSeeAll]);
  useEffect(()=>{
    if(tab!=="profile"&&tab!=="employees"||!activeProfileEmployeeId)return;
    const row=employeeProfiles.find(item=>item.employee_id===activeProfileEmployeeId);
    setProfileDraft({personal_phone:row?.personal_phone||"",personal_email:row?.personal_email||"",emergency_contact_name:row?.emergency_contact_name||"",emergency_phone:row?.emergency_phone||"",emergency_relation:row?.emergency_relation||"",blood_group:row?.blood_group||"",date_of_birth:row?.date_of_birth||"",present_address:row?.present_address||"",permanent_address:row?.permanent_address||""});
  },[tab,activeProfileEmployeeId,employeeProfiles]);
  useEffect(()=>{
    let cancelled=false;
    if(tab!=="profile"&&tab!=="employees"||!activeEmployeeProfile?.avatar_path){setProfileAvatarUrl("");return;}
    supabase.storage.from("employee-avatars").createSignedUrl(activeEmployeeProfile.avatar_path,3600).then(({data,error})=>{if(!cancelled)setProfileAvatarUrl(error?"":data?.signedUrl||"");});
    return ()=>{cancelled=true;};
  },[tab,activeProfileEmployeeId,activeEmployeeProfile?.avatar_path]);
  useEffect(()=>{
    if(tab!=="leave-report"||!canSeeAll)return;
    let cancelled=false;
    const start=dateKey(new Date(leaveReportYear,leaveReportMonth,1));
    const end=dateKey(new Date(leaveReportYear,leaveReportMonth+1,0));
    const fetchMonth=async<T,>(table:string,select:string,dateColumn:string):Promise<T[]>=>{
      let rows:T[]=[];
      for(let offset=0;;offset+=1000){
        const page=await supabase.from(table).select(select)
          .eq("organization_id",profile.organization_id)
          .gte(dateColumn,start).lte(dateColumn,end)
          .order(dateColumn).range(offset,offset+999);
        if(page.error)throw page.error;
        const part=(page.data||[]) as T[];rows=rows.concat(part);if(part.length<1000)break;
      }
      return rows;
    };
    setLeaveReportLoading(true);
    setLeaveReportAttendance([]);setLeaveReportNotes([]);
    Promise.all([
      fetchMonth<Attendance>("attendance","id,employee_id,attendance_date,status,note","attendance_date"),
      fetchMonth<DailyNote>("attendance_daily_notes","id,employee_id,note_date,note","note_date")
    ]).then(([attRows,noteRows])=>{
      if(cancelled)return;
      setLeaveReportAttendance(attRows);setLeaveReportNotes(noteRows);
    }).catch(error=>{if(!cancelled)message("Monthly Leave Report: "+(error?.message||"Unable to load records"),true);})
      .finally(()=>{if(!cancelled)setLeaveReportLoading(false);});
    return ()=>{cancelled=true;};
  },[tab,leaveReportYear,leaveReportMonth,profile.user_id,profile.organization_id,canSeeAll]);
  useEffect(()=>{
    if(tab!=="leave-dashboard"||!canSeeAll)return;
    let cancelled=false;
    const start=String(leaveDashboardYear)+"-01-01",end=String(leaveDashboardYear)+"-12-31";
    const fetchYear=async<T,>(table:string,select:string,dateColumn:string):Promise<T[]>=>{
      const first=await supabase.from(table).select(select,{count:"exact"}).gte(dateColumn,start).lte(dateColumn,end).order(dateColumn).order("employee_id").range(0,999);
      if(first.error)throw first.error;
      const rows=[...((first.data||[]) as T[])];
      const total=first.count??rows.length;
      if(total<=1000)return rows;
      const offsets=Array.from({length:Math.ceil(total/1000)-1},(_,i)=>(i+1)*1000);
      const pages=await Promise.all(offsets.map(offset=>supabase.from(table).select(select).gte(dateColumn,start).lte(dateColumn,end).order(dateColumn).order("employee_id").range(offset,offset+999)));
      const failed=pages.find(page=>page.error);
      if(failed?.error)throw failed.error;
      for(const page of pages)rows.push(...((page.data||[]) as T[]));
      return rows;
    };
    const loadYear=async()=>{
      setLeaveDashboardLoading(true);setLeaveDashboardError("");setLeaveDashboardAttendance([]);setLeaveDashboardOvertime([]);
      try{
        const [attendanceRows,otRows]=await Promise.all([
          fetchYear<Attendance>("attendance","id,employee_id,attendance_date,status,note","attendance_date"),
          fetchYear<OvertimeEntry>("overtime_entries","id,employee_id,overtime_date,hours","overtime_date")
        ]);
        if(!cancelled){setLeaveDashboardAttendance(attendanceRows);setLeaveDashboardOvertime(otRows);}
      }catch(error){
        if(!cancelled)setLeaveDashboardError(error&&typeof error==="object"&&"message" in error?String((error as {message?:unknown}).message||"Unable to load annual records."):"Unable to load annual records.");
      }finally{if(!cancelled)setLeaveDashboardLoading(false);}
    };
    void loadYear();
    return ()=>{cancelled=true;};
  },[tab,leaveDashboardYear,leaveDashboardReload,profile.organization_id,canSeeAll]);
  useEffect(()=>{
    if(tab!=="my-leave-history"||profile.role!=="staff"||!profile.employee_id)return;
    let cancelled=false;
    const start=myLeaveMonth==="all"?String(myLeaveYear)+"-01-01":String(myLeaveYear)+"-"+String(Number(myLeaveMonth)+1).padStart(2,"0")+"-01";
    const end=myLeaveMonth==="all"?String(myLeaveYear)+"-12-31":dateKey(new Date(myLeaveYear,Number(myLeaveMonth)+1,0));
    const from=start<"2026-12-01"?"2026-12-01":start;
    setMyLeaveLoading(true);setMyLeaveRows([]);setMyLeaveNotes([]);
    Promise.all([
      supabase.from("attendance").select("id,employee_id,attendance_date,status,note").eq("employee_id",profile.employee_id).gte("attendance_date",from).lte("attendance_date",end).in("status",["C/L","C/L2","O/L","O/L2","S/L","S/L2","H/L","LL/2","P1","P2"]).order("attendance_date",{ascending:false}),
      supabase.from("attendance_daily_notes").select("id,employee_id,note_date,note").eq("employee_id",profile.employee_id).gte("note_date",from).lte("note_date",end)
    ]).then(([attendanceResult,noteResult])=>{
      if(cancelled)return;
      if(attendanceResult.error)throw attendanceResult.error;
      if(noteResult.error)throw noteResult.error;
      setMyLeaveRows((attendanceResult.data||[]) as Attendance[]);
      setMyLeaveNotes((noteResult.data||[]) as DailyNote[]);
    }).catch(error=>{if(!cancelled)message("My Leave History: "+(error?.message||"Unable to load leave records."),true);})
      .finally(()=>{if(!cancelled)setMyLeaveLoading(false);});
    return ()=>{cancelled=true;};
  },[tab,myLeaveYear,myLeaveMonth,profile.user_id,profile.employee_id,profile.role]);
  useEffect(()=>{try{localStorage.setItem("shovonote:last-tab:"+profile.user_id,tab);localStorage.setItem("shovonote:last-month:"+profile.user_id,dateKey(new Date(year,month.getMonth(),1)));localStorage.setItem("shovonote:expanded-calendar-employee:"+profile.user_id,expandedCalendarEmployee||"");}catch{/* Browser storage may be unavailable; keep the current session working. */}},[tab,year,month.getMonth(),expandedCalendarEmployee,profile.user_id]);
  useEffect(()=>{const now=new Date();const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);const timer=window.setTimeout(()=>{const current=today();setSelectedDate(current);const d=new Date(current+"T00:00:00");setMonth(new Date(d.getFullYear(),d.getMonth(),1));},midnight.getTime()-now.getTime()+50);return ()=>window.clearTimeout(timer);},[selectedDate]);
  function shiftSelectedDate(offset:number){const d=new Date(selectedDate+"T00:00:00");d.setDate(d.getDate()+offset);const next=dateKey(d);if(profile.role==="staff"&&next<"2026-12-01")return;setSelectedDate(next);setMonth(new Date(d.getFullYear(),d.getMonth(),1));}
  const scrollRestorePending=useRef(true);
  const restoreScrollRef=useRef<()=>void>(()=>{});
  useEffect(()=>{
    const key="shovonote:scroll-position:"+profile.user_id;
    let frame=0;
    let restoreFrame=0;
    let restoring=true;
    const readSaved=()=>{
      try{const value=Number(localStorage.getItem(key)||0);return Number.isFinite(value)&&value>0?value:0;}catch{return 0;}
    };
    const save=()=>{
      if(restoring)return;
      try{localStorage.setItem(key,String(window.scrollY));}catch{}
    };
    const onScroll=()=>{
      if(restoring||frame)return;
      frame=window.requestAnimationFrame(()=>{frame=0;save();});
    };
    const restore=()=>{
      if(restoreFrame)window.cancelAnimationFrame(restoreFrame);
      const target=readSaved();
      if(!target){restoring=false;return;}
      restoreFrame=window.requestAnimationFrame(()=>{
        restoreFrame=window.requestAnimationFrame(()=>{
          if(document.visibilityState==="visible")window.scrollTo({top:target,behavior:"instant"});
          restoring=false;
          restoreFrame=0;
        });
      });
    };
    restoreScrollRef.current=restore;
    const onPageHide=()=>{restoring=false;if(frame){window.cancelAnimationFrame(frame);frame=0;}save();};
    const onVisibility=()=>{
      if(document.visibilityState==="hidden")onPageHide();
      else if(scrollRestorePending.current)restore();
    };
    window.addEventListener("scroll",onScroll,{passive:true});
    window.addEventListener("pagehide",onPageHide);
    window.addEventListener("beforeunload",onPageHide);
    const onPageShow=(event:PageTransitionEvent)=>{if(event.persisted)restore();};
    window.addEventListener("pageshow",onPageShow);
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      if(frame)window.cancelAnimationFrame(frame);
      if(restoreFrame)window.cancelAnimationFrame(restoreFrame);
      onPageHide();
      window.removeEventListener("scroll",onScroll);
      window.removeEventListener("pagehide",onPageHide);
      window.removeEventListener("beforeunload",onPageHide);
      window.removeEventListener("pageshow",onPageShow);
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[profile.user_id]);
  const tabScrollFirstRun=useRef(true);
  useEffect(()=>{
    const key="shovonote:scroll-position:"+profile.user_id+":"+tab;
    let frame=0;
    let restoreFrame=0;
    let restoring=true;
    let userMoved=false;
    const save=()=>{
      if(restoring)return;
      try{localStorage.setItem(key,String(window.scrollY));}catch{}
    };
    const onScroll=()=>{
      if(restoring||frame)return;
      frame=window.requestAnimationFrame(()=>{frame=0;save();});
    };
    const cancelRestoreOnInput=()=>{
      userMoved=true;
      if(restoreFrame){window.cancelAnimationFrame(restoreFrame);restoreFrame=0;}
      restoring=false;
    };
    const restore=()=>{
      if(tabScrollFirstRun.current){tabScrollFirstRun.current=false;restoring=false;return;}
      let target=0;
      try{target=Number(localStorage.getItem(key)||0);}catch{}
      if(!Number.isFinite(target)||target<=0){restoring=false;return;}
      restoreFrame=window.requestAnimationFrame(()=>{
        restoreFrame=window.requestAnimationFrame(()=>{
          if(!userMoved&&document.visibilityState==="visible"){
            window.scrollTo({top:target,behavior:"instant"});
          }
          restoring=false;
          restoreFrame=0;
        });
      });
    };
    restore();
    window.addEventListener("scroll",onScroll,{passive:true});
    window.addEventListener("wheel",cancelRestoreOnInput,{passive:true,once:true});
    window.addEventListener("touchstart",cancelRestoreOnInput,{passive:true,once:true});
    window.addEventListener("pointerdown",cancelRestoreOnInput,{passive:true,once:true});
    window.addEventListener("keydown",cancelRestoreOnInput,{once:true});
    return ()=>{
      if(frame)window.cancelAnimationFrame(frame);
      if(restoreFrame)window.cancelAnimationFrame(restoreFrame);
      restoring=false;
      save();
      window.removeEventListener("scroll",onScroll);
      window.removeEventListener("wheel",cancelRestoreOnInput);
      window.removeEventListener("touchstart",cancelRestoreOnInput);
      window.removeEventListener("pointerdown",cancelRestoreOnInput);
      window.removeEventListener("keydown",cancelRestoreOnInput);
    };
  },[tab,profile.user_id]);
  const skipInitialScrollEffect=useRef(true);
  useEffect(()=>{
    if(skipInitialScrollEffect.current){skipInitialScrollEffect.current=false;return;}
    if(busy||!scrollRestorePending.current)return;
    scrollRestorePending.current=false;
    restoreScrollRef.current();
  },[busy,profile.user_id,employees.length,attendance.length]);
  useEffect(()=>{
    const onWheel=(event:WheelEvent)=>{
      const target=event.target instanceof Element?event.target:null;
      const register=target?.closest<HTMLElement>(".register-table-wrap");
      if(register&&Math.abs(event.deltaY)>0){
        const maxScroll=register.scrollHeight-register.clientHeight;
        const atTop=register.scrollTop<=0;
        const atBottom=register.scrollTop>=maxScroll-1;
        if(maxScroll>1&&((event.deltaY<0&&atTop)||(event.deltaY>0&&atBottom))){
          window.scrollBy({top:event.deltaY,left:0,behavior:"smooth"});
          event.preventDefault();
          return;
        }
      }
      if(!event.shiftKey||Math.abs(event.deltaY)<1)return;
      const tables=Array.from(document.querySelectorAll<HTMLElement>(".table-wrap")).filter(el=>el.scrollWidth>el.clientWidth+4&&el.getBoundingClientRect().height>0);
      if(!tables.length)return;
      const active=tables.find(el=>{const r=el.getBoundingClientRect();return r.top<window.innerHeight&&r.bottom>0;})||tables[0];
      active.scrollLeft+=event.deltaY;
      event.preventDefault();
    };
    document.addEventListener("wheel",onWheel,{passive:false});
    return()=>document.removeEventListener("wheel",onWheel);
  },[tab]);
  useEffect(()=>{const allowed=canSeeAll?["employees","month","year","leaves",...(canManage?["leave-approval"]:[]),...(canSeeAll?["leave-dashboard","leave-report"]:[]),"calendar","overtime",...(canSeeAll?["access","backups"]:[])]:["employees","mine","leaves","my-leave-history","overtime"];if(!allowed.includes(tab))setTab(allowed[0]);},[tab,canSeeAll,canManage]);
  async function setStatus(employeeId:string,date:string,status:string){
    if(!canManage)return;
    const targetEmployee=employeeMap.get(employeeId);
    if(targetEmployee?.employment_status==="trainee"&&["C/L","C/L2","P1","P2"].includes(status)){message("Trainee employees are not eligible for C/L.",true);return;}
    setBusy(true);
    const old=lookup.get(employeeId+"|"+date);
    let result;
    if(!status&&old?.id)result=await supabase.from("attendance").delete().eq("id",old.id);
    else if(old?.id)result=await supabase.from("attendance").update({status}).eq("id",old.id);
    else if(status)result=await supabase.from("attendance").upsert({organization_id:profile.organization_id,employee_id:employeeId,attendance_date:date,status,entered_by:profile.user_id},{onConflict:"employee_id,attendance_date"});
    if(result?.error)message(result.error.message,true);else{message("Attendance saved.");await load();}
    setBusy(false);
  }
  function stageStatus(employeeId:string,date:string,status:string){setDraftStatuses(prev=>({...prev,[employeeId+"|"+date]:status}));}
  function openNoteEditor(employeeId:string,employee:string,date:string){if(!canManage){const note=dailyNotes.find(n=>n.employee_id===employeeId&&n.note_date===date)?.note;if(note)setNoteViewer({employee,date,note});return;}
    const saved=dailyNotes.find(n=>n.employee_id===employeeId&&n.note_date===date)?.note||"";
    const meta=parseDailyNote(saved);
    const key=employeeId+"|"+date;
    setDraftDailyNotes(prev=>({...prev,[key]:meta.noteText}));
    const reasonSelection=parseReasonSelection(meta.reason);
    setNoteReason(reasonSelection.group);
    setNoteSubReason(reasonSelection.sub);
    setNoteReasonOther(reasonSelection.other);
    setNoteEditMode(false);
    setAdjustmentEnabled(meta.adjustmentEnabled);
    setAdjustmentLeaveDate(meta.leaveDate||date);
    setAdjustmentDutyDate(meta.dutyDate||"");
    setAdjustmentDuration(meta.duration||"1");
    setNoteEditor({employeeId,employee,date});
  }
  async function saveDailyNote(employeeId:string,date:string){
    if(!canManage)return;
    const key=employeeId+"|"+date;
    const employee=employeeMap.get(employeeId);
    if(noteReason&&!noteSubReason){message("Please select a sub-reason.",true);return;}
    const selectedSubReason=noteSubReason.trim();
    const reasonText=noteReason?(noteReason+" — "+selectedSubReason+(selectedSubReason.startsWith("Other")&&noteReasonOther.trim()?": "+noteReasonOther.trim():"")):"";
    const meta:DailyNoteMeta={noteText:(draftDailyNotes[key]||"").trim(),reason:reasonText,adjustmentEnabled,leaveDate:adjustmentLeaveDate,dutyDate:adjustmentDutyDate,duration:adjustmentDuration};
    if(adjustmentEnabled&&(!meta.leaveDate||!meta.dutyDate)){message("Select both the leave date and the duty date for this adjustment.",true);return;}
    const hasContent=!!(meta.noteText||meta.reason||meta.adjustmentEnabled);
    const note=hasContent?serializeDailyNote(meta,employee?.full_name||noteEditor?.employee||"",employee?.employee_code||""):"";
    const existing=dailyNotes.find(n=>n.employee_id===employeeId&&n.note_date===date);
    if(existing?.note===note){setNoteEditor(null);return;}
    if(PREVIEW_MODE){
      try{
        const storageKey=previewNoteCacheKey(profile.user_id,profile.organization_id);
        const local=JSON.parse(localStorage.getItem(storageKey)||"{}") as Record<string,string|null>;
        local[key]=note||null;
        localStorage.setItem(storageKey,JSON.stringify(local));
        setDailyNotes(prev=>{
          const next=prev.filter(n=>!(n.employee_id===employeeId&&n.note_date===date));
          return note?[...next,{id:"preview-"+key,employee_id:employeeId,note_date:date,note}]:next;
        });
        message("Preview note saved locally. Production database was not changed.");
        setNoteEditor(null);
      }catch(err){message(err instanceof Error?err.message:"Could not save preview note locally.",true);}
      return;
    }
    setBusy(true);
    const result=note
      ? await supabase.from("attendance_daily_notes").upsert({organization_id:profile.organization_id,employee_id:employeeId,note_date:date,note,updated_by:profile.user_id,updated_at:new Date().toISOString()},{onConflict:"organization_id,employee_id,note_date"})
      : existing?await supabase.from("attendance_daily_notes").delete().eq("id",existing.id):{error:null};
    if(result.error)message(result.error.message,true);else{message("Daily note saved");setNoteEditor(null);await load();}
    setBusy(false);
  }
  async function saveStagedStatus(employeeId:string,date:string){
    const key=employeeId+"|"+date;const status=draftStatuses[key];
    if(status===undefined)return;
    await setStatus(employeeId,date,status);
    setDraftStatuses(prev=>{const next={...prev};delete next[key];return next;});
  }
  async function saveOvertime(employeeId:string,date:string,hoursText:string){
    if(!canManage)return;setBusy(true);const key=employeeId+"|"+date;const existing=overtimeLookup.get(key);const raw=hoursText.trim();let result:any;
    if((!raw||Number(raw)===0)&&existing)result=await supabase.from("overtime_entries").delete().eq("id",existing.id);
    else if(raw){const hours=Number(raw);if(!Number.isFinite(hours)||hours<0||hours>24){message("OT Hours must be between 0 and 24",true);setBusy(false);return;}if(hours===0){message("No OT — existing entry cleared");}else if(existing)result=await supabase.from("overtime_entries").update({hours,entered_by:profile.user_id,updated_at:new Date().toISOString()}).eq("id",existing.id);else result=await supabase.from("overtime_entries").insert({organization_id:profile.organization_id,employee_id:employeeId,overtime_date:date,hours,entered_by:profile.user_id});}
    if(result?.error)message(result.error.message,true);else message("Overtime hours saved.");setDraftOT(prev=>{const next={...prev};delete next[key];return next;});await load();setBusy(false);
  }
  async function updateAllOT(){
    if(!canManage)return;
    const hours=Number(bulkOTHours);
    if(!Number.isFinite(hours)||hours<0||hours>24){message("OT Hours must be between 0 and 24",true);return;}
    const active=employees.filter(e=>e.is_active);
    const action=hours===0?"clear OT for":"set OT to "+hours+" Hours for";
    if(!window.confirm(selectedDate+" — "+action+" all "+active.length+" active employees?"))return;
    setBusy(true);
    const result=hours===0
      ? await supabase.from("overtime_entries").delete().eq("overtime_date",selectedDate).in("employee_id",active.map(e=>e.id))
      : await supabase.from("overtime_entries").upsert(active.map(e=>({organization_id:profile.organization_id,employee_id:e.id,overtime_date:selectedDate,hours,entered_by:profile.user_id})),{onConflict:"organization_id,employee_id,overtime_date"});
    const error=result.error;
    if(error)message(error.message,true);else message(hours===0?"OT cleared for all active employees": "OT updated for all active employees: "+hours+" Hours");
    await load();setBusy(false);
  }
  function exportOTMonth(){const rows:unknown[][]=[["Control No","Employee","Date","OT Hours"]];employees.filter(e=>e.is_active&&(!profile.employee_id||canSeeAll||e.id===profile.employee_id)).forEach(e=>days.forEach(d=>{const date=dateKey(new Date(year,month.getMonth(),d));const entry=overtimeLookup.get(e.id+"|"+date);if(entry)rows.push([e.employee_code,e.full_name,date,Number(entry.hours)]);}));csvDownload(rows,"overtime-"+first.slice(0,7)+".csv");}
  async function updateAll(status:string){
    if(!canManage)return;
    const label=LABELS[status]||status;
    if(!window.confirm("Set "+label+" for all active employees on "+selectedDate+"? This will overwrite existing attendance entries for that date."))return;
    setBusy(true);
    const activeEmployees=employees.filter(e=>e.is_active&&(e.employment_status!=="trainee"||!["C/L","C/L2","P1","P2"].includes(status)));
    if(!activeEmployees.length){message("No eligible employees for this C/L status.",true);return;}
    const rows=activeEmployees.map(e=>({organization_id:profile.organization_id,employee_id:e.id,attendance_date:selectedDate,status,entered_by:profile.user_id}));
    const {error}=await supabase.from("attendance").upsert(rows,{onConflict:"employee_id,attendance_date"});
    if(error)message(error.message,true);else message("Attendance status "+status+" saved for all active employees on "+selectedDate+".");
    await load();setBusy(false);
  }
  function monthlyRegisterHtml(){
    const roster=sortEmployees(employees.filter(e=>e.is_active&&(!profile.employee_id||canSeeAll||e.id===profile.employee_id)));
    const esc=(value:unknown)=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
    const statusStyle=(status:string,date:string)=>{
      if(!status)return new Date(date+"T00:00:00").getDay()===5?"background:#f1f2f2;color:#777;":"";
      if(status==="H"||status==="W/O"||status==="L/L")return "background:#fde9e9;color:#a23b42;font-weight:bold;";
      if(["P1","P2","C/L","C/L2","O/L","O/L2","S/L","H/L","LL/2"].includes(status))return "background:#fff1d8;color:#805b1c;font-weight:bold;";
      if(PRESENT_STATUSES.includes(status))return "background:#e8f4eb;color:#1c6545;font-weight:bold;";
      if(status==="A"||status==="A2")return "background:#fce9e6;color:#a13b2d;font-weight:bold;";
      return "background:#f0f3f1;color:#53645b;font-weight:bold;";
    };
    const dayHeaders=days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return '<th class="day"><span>'+weekday(date)+'</span><b>'+d+'</b></th>';}).join("");
    const body=roster.map(emp=>{
      const records=days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));const status=lookup.get(emp.id+"|"+date)?.status||"";return {date,status};});
      const present=records.reduce((sum,x)=>sum+presentDayValue(x.status),0);
      const casualHours=casualLeaveHours(clEligibleRecords(emp,attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)));
      const casual=formatLeaveUnits(casualHours);
      const official=formatLeaveUnits(officialLeaveHours(records));
      const sick=formatLeaveUnits(sickLeaveHours(records));
      const otherLeave=formatLeaveUnits(otherLeaveHours(records));
      const absent=records.reduce((sum,x)=>sum+absentDayValue(x.status),0);
      const duty=records.reduce((sum,x)=>sum+(DUTY_HOURS[x.status]??0),0);
      const ot=days.reduce((sum,d)=>sum+Number(overtimeLookup.get(emp.id+"|"+dateKey(new Date(year,month.getMonth(),d)))?.hours||0),0);
      const cells=records.map(x=>'<td class="mark" style="'+statusStyle(x.status,x.date)+'">'+esc(x.status)+'</td>').join("");
      return '<tr><td class="code">'+esc(emp.employee_code)+'</td><td class="employee">'+esc(emp.full_name)+'</td><td class="dept">'+esc(emp.department||"")+'</td>'+cells+
        '<td class="total">'+formatDays(present)+'</td><td class="total">'+casual+'</td><td class="total">'+official+'</td><td class="total">'+sick+'</td><td class="total">'+otherLeave+'</td><td class="total">'+formatDays(absent)+'</td><td class="total">'+duty+'</td><td class="total">'+ot+'</td></tr>';
    }).join("");
    const dailyPresent=days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return '<td class="mark total">'+formatDays(roster.reduce((sum,emp)=>sum+presentDayValue(lookup.get(emp.id+"|"+date)?.status||""),0))+'</td>';}).join("");
    const grandRecords=roster.flatMap(emp=>days.map(d=>({status:lookup.get(emp.id+"|"+dateKey(new Date(year,month.getMonth(),d)))?.status||""})));
    const grandPresent=grandRecords.reduce((sum,x)=>sum+presentDayValue(x.status),0);
    const grandCasual=formatLeaveUnits(roster.reduce((sum,emp)=>sum+casualLeaveHours(clEligibleRecords(emp,attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last))),0));
    const grandOfficial=formatLeaveUnits(officialLeaveHours(grandRecords));
    const grandSick=formatLeaveUnits(sickLeaveHours(grandRecords));
    const grandOther=formatLeaveUnits(otherLeaveHours(grandRecords));
    const grandAbsent=formatDays(grandRecords.reduce((sum,x)=>sum+absentDayValue(x.status),0));
    const grandDuty=grandRecords.reduce((sum,x)=>sum+(DUTY_HOURS[x.status]??0),0);
    const grandOT=overtimeEntries.filter(x=>x.overtime_date>=first&&x.overtime_date<=last&&roster.some(e=>e.id===x.employee_id)).reduce((sum,x)=>sum+Number(x.hours||0),0);
    const grandDailyPresent=days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return '<td class="mark total">'+formatDays(roster.reduce((sum,emp)=>sum+presentDayValue(lookup.get(emp.id+"|"+date)?.status||""),0))+'</td>';}).join("");
    const grandFooter='<tr class="grand-total"><td colspan="3">GRAND TOTAL</td>'+grandDailyPresent+'<td>'+formatDays(grandPresent)+'</td><td>'+grandCasual+'</td><td>'+grandOfficial+'</td><td>'+grandSick+'</td><td>'+grandOther+'</td><td>'+grandAbsent+'</td><td>'+grandDuty+'</td><td>'+grandOT+'</td></tr>';
    return '<!doctype html><html><head><meta charset="utf-8"><title>Attendance Register - '+MONTHS[month.getMonth()]+' '+year+'</title><style>'+
      '@page{size:A3 landscape;margin:8mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#1f3329;margin:0}h1{font-size:19px;text-align:center;margin:0 0 4px;letter-spacing:.5px}h2{font-size:14px;text-align:center;margin:0 0 5px;color:#315744}.meta{text-align:center;font-size:9px;margin-bottom:10px;color:#52685e}.summary{display:flex;justify-content:space-between;font-size:9px;margin:5px 0 8px}.register{width:100%;border-collapse:collapse;table-layout:fixed}.register th,.register td{border:1px solid #9eada4;padding:3px 2px;text-align:center;font-size:8px;line-height:1.15}.register thead th{background:#e8f0ea;color:#254a38;font-weight:bold}.register th.day{width:19px}.register th.day span{display:block;font-size:6px;color:#66796d}.register th.day b{display:block;font-size:8px}.register .code{width:42px;font-weight:bold}.register .employee{width:125px;text-align:left;padding-left:5px;font-weight:bold}.register .dept{width:58px}.register .mark{width:19px}.register .total{background:#f0f4f1;font-weight:bold;width:48px}.register tbody tr:nth-child(even){background:#fafcfb}.register tfoot td{background:#eaf1ec;font-weight:bold}.register tfoot tr.grand-total td{background:#dcebe0;color:#173f2b;border-top:2px solid #557b62;font-size:8px}.legend{font-size:8px;margin-top:8px;line-height:1.7}.legend b{margin-right:8px}.footnote{font-size:7px;color:#607268;margin-top:5px}@media screen{body{padding:16px}.register{min-width:1100px}.sheet{overflow:auto}}'+
      '</style></head><body><h1>EMPLOYEE ATTENDANCE REGISTER</h1><h2>'+MONTHS[month.getMonth()].toUpperCase()+' '+year+'</h2><div class="meta">Monthly Attendance &amp; Duty Record · Snote</div><div class="summary"><span>Total Employees: <b>'+roster.length+'</b></span><span>Present Entries: <b>'+grandPresent+'</b></span><span>Total Duty Hours: <b>'+grandDuty+'</b></span><span>Total OT Hours: <b>'+grandOT+'</b></span></div><div class="sheet"><table class="register"><thead><tr><th rowspan="2">Control<br>No.</th><th rowspan="2">Employee Name</th><th rowspan="2">Dept.</th>'+days.map(d=>'<th class="day"><span>'+weekday(dateKey(new Date(year,month.getMonth(),d)))+'</span></th>').join("")+'<th rowspan="2">Present</th><th rowspan="2">C/L</th><th rowspan="2">O/L</th><th rowspan="2">S/L</th><th rowspan="2">Other Leave</th><th rowspan="2">Absent</th><th rowspan="2">Duty<br>Hrs</th><th rowspan="2">OT<br>Hrs</th></tr><tr>'+days.map(d=>'<th class="day"><b>'+d+'</b></th>').join("")+'</tr></thead><tbody>'+body+'</tbody><tfoot><tr><td colspan="3">Daily Present</td>'+dailyPresent+'<td colspan="8">Daily employee presence totals</td></tr>'+grandFooter+'</tfoot></table></div><div class="legend"><b>Status Legend:</b> P = Present · P1/P2 = Short Leave · A = Absent · C/L = Casual Leave · C/L2 = Half-day Casual Leave · O/L = Official Leave · O/L2 = Half-day Official Leave · S/L = Sick Leave · H = Holiday · W/O = Weekly Off · L/L = Compensatory Off · H/L = Half-day Leave · L/O = Lay Off</div><div class="footnote">Blank cells indicate no attendance entry. Duty hours are calculated from saved attendance statuses. OT hours are shown separately.</div></body></html>';
  }
  function exportMonthHtml(){downloadBlob(monthlyRegisterHtml(),"Attendance-"+first.slice(0,7)+".html","text/html;charset=utf-8");message("Monthly HTML register downloaded.");}
  async function exportMonthExcel(){
    const {zipSync,strToU8}=await import("fflate");
    const roster=sortEmployees(employees.filter(e=>e.is_active&&(!profile.employee_id||canSeeAll||e.id===profile.employee_id)));
    const headers=["Control No","Employee Name","Department",...days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return weekday(date)+" "+d;}),"Present","C/L","O/L","S/L","Other Leave","Absent","Duty Hours","OT Hours"];
    const rows:unknown[][]=[["EMPLOYEE ATTENDANCE REGISTER"],[MONTHS[month.getMonth()]+" "+year],headers];
    for(const emp of roster){
      const records=days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return {date,status:lookup.get(emp.id+"|"+date)?.status||""};});
      const present=records.reduce((sum,x)=>sum+presentDayValue(x.status),0);
      const casualHours=casualLeaveHours(clEligibleRecords(emp,attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)));
      const officialHours=officialLeaveHours(records);
      const sick=formatLeaveUnits(sickLeaveHours(records));
      const otherLeave=formatLeaveUnits(otherLeaveHours(records));
      const absent=records.reduce((sum,x)=>sum+absentDayValue(x.status),0);
      const duty=records.reduce((sum,x)=>sum+(DUTY_HOURS[x.status]??0),0);
      const ot=overtimeEntries.filter(x=>x.employee_id===emp.id&&x.overtime_date>=first&&x.overtime_date<=last).reduce((sum,x)=>sum+Number(x.hours||0),0);
      rows.push([emp.employee_code,emp.full_name,emp.department||"",...records.map(x=>x.status),present,formatLeaveUnits(casualHours),officialHours/8,sickLeaveHours(records)/8,otherLeaveHours(records)/8,absent,duty,ot]);
    }
    const employeeFirstRow=4;
    const employeeLastRow=rows.length;
    const totalRowIndex=rows.length+1;
    rows.push(["GRAND TOTAL","","",...days.map(()=>0),0,0,0,0,0,0,0,0]);
    const xmlEscape=(value:unknown)=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&apos;");
    const columnName=(index:number)=>{let name="";while(index>0){const remainder=(index-1)%26;name=String.fromCharCode(65+remainder)+name;index=Math.floor((index-1)/26);}return name;};
    const lastColumn=columnName(headers.length);
    const sheetData=rows.map((row,rowIndex)=>'<row r="'+(rowIndex+1)+'">'+row.map((value,colIndex)=>{
      const cellRef=columnName(colIndex+1)+(rowIndex+1);
      if(rowIndex+1===totalRowIndex){
        if(colIndex===0)return '<c r="'+cellRef+'" t="inlineStr"><is><t>GRAND TOTAL</t></is></c>';
        if(colIndex<3)return '<c r="'+cellRef+'"/>';
        if(colIndex===4+days.length){const total=roster.reduce((sum,emp)=>sum+casualLeaveHours(clEligibleRecords(emp,attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last))),0);return '<c r="'+cellRef+'" t="inlineStr"><is><t>'+xmlEscape(formatLeaveUnits(total))+'</t></is></c>';}
        const column=columnName(colIndex+1);
        const formula=colIndex<3+days.length
          ? 'COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"P\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"P1\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"P2\")+0.5*(COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"A2\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"C/L2\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"O/L2\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"S/L2\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"H/L\")+COUNTIF('+column+employeeFirstRow+':'+column+employeeLastRow+',\"LL/2\"))'
          : 'SUM('+column+employeeFirstRow+':'+column+employeeLastRow+')';
        const cached=colIndex<3+days.length?0:rows.slice(employeeFirstRow-1,employeeLastRow).reduce((sum,r)=>sum+Number(r[colIndex]||0),0);
        return '<c r="'+cellRef+'"><f>'+formula+'</f><v>'+cached+'</v></c>';
      }
      if(value===null||value===undefined||value==="")return '<c r="'+cellRef+'"/>';
      if(typeof value==="number"&&Number.isFinite(value))return '<c r="'+cellRef+'"><v>'+value+'</v></c>';
      return '<c r="'+cellRef+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEscape(value)+'</t></is></c>';
    }).join("")+'</row>').join("");
    const widths=[12,28,18,...days.map(()=>8),10,22,18,16,10,10,12,10];
    const cols=widths.map((width,index)=>'<col min="'+(index+1)+'" max="'+(index+1)+'" width="'+width+'" customWidth="1"/>').join("");
    const worksheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:'+lastColumn+rows.length+'"/><sheetViews><sheetView workbookViewId="0"><pane xSplit="3" ySplit="3" topLeftCell="D4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'+cols+'</cols><sheetData>'+sheetData+'</sheetData><mergeCells count="2"><mergeCell ref="A1:'+lastColumn+'1"/><mergeCell ref="A2:'+lastColumn+'2"/></mergeCells></worksheet>';
    const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const files:Record<string,Uint8Array>={
      "[Content_Types].xml":strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
      "_rels/.rels":strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      "xl/workbook.xml":strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Monthly Register" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels":strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
      "xl/styles.xml":strToU8(styles),
      "xl/worksheets/sheet1.xml":strToU8(worksheet)
    };
    const bytes=zipSync(files,{level:6});
    downloadBlob(bytes as unknown as BlobPart,"Attendance-"+first.slice(0,7)+".xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    message("Excel workbook downloaded.");
  }
  function exportMonthPdf(){
    const printWindow=window.open("","_blank");
    if(!printWindow){message("Allow pop-ups to export the monthly PDF.",true);return;}
    printWindow.document.open();printWindow.document.write(monthlyRegisterHtml());printWindow.document.close();
    window.setTimeout(()=>{printWindow.focus();printWindow.print();},500);
  }
  function exportEmployees(){
    csvDownload([["Control No","Name","Department","Designation","Phone","Email","Joining Date","Active"],...employees.map(e=>[e.employee_code,e.full_name,e.department,e.designation,e.phone,e.email,e.joining_date,e.is_active?"Yes":"No"])],"employees.csv");
  }
  const totals=(id:string)=>{const rows=attendance.filter(a=>a.employee_id===id&&a.attendance_date>=yearFirst&&a.attendance_date<=yearLast);const employee=employeeMap.get(id);const casualHours=employee?casualLeaveHours(clEligibleRecords(employee,rows)):casualLeaveHours(rows);const allowance=employee?clAllowanceHours(employee,year):80;const eligibleRows=employee?clEligibleRecords(employee,rows):rows;const statusTotals:{s:string;n:number|string}[]=STATUSES.map(s=>{const count=(s==="C/L"||s==="C/L2"||s==="P1"||s==="P2"?eligibleRows:rows).filter(a=>a.status===s).length;const unitHours:Record<string,number>={P:8,P1:1,P2:2,A:8,A2:4,"C/L":8,"C/L2":4,"O/L":8,"O/L2":4,"S/L":8,"S/L2":4,"H/L":4,"LL/2":4};return {s,n:unitHours[s]!==undefined?formatLeaveUnits(count*unitHours[s]):count};});return statusTotals.concat([{s:"C/L Used",n:formatLeaveUnits(casualHours)},{s:"C/L Left",n:formatLeaveUnits(Math.max(0,allowance-casualHours))},{s:"O/L Used",n:formatLeaveUnits(officialLeaveHours(rows))},{s:"S/L Used",n:formatLeaveUnits(sickLeaveHours(rows))},{s:"Other Leave Used",n:formatLeaveUnits(otherLeaveHours(rows))}]);};
  const monthCount=(status:string)=>status==="P"?attendance.filter(a=>a.attendance_date>=first&&a.attendance_date<=last).reduce((sum,a)=>sum+presentDayValue(a.status),0):attendance.filter(a=>a.status===status&&a.attendance_date>=first&&a.attendance_date<=last).length;
  async function saveEmployee(e:FormEvent){
    e.preventDefault();if(!canManage)return;setBusy(true);
    const payload={organization_id:profile.organization_id,employee_code:employeeForm.employee_code||"",full_name:employeeForm.full_name||"",department:employeeForm.department||null,designation:employeeForm.designation||null,email:employeeForm.email||null,phone:employeeForm.phone||null,joining_date:employeeForm.joining_date||null,emergency_contact:employeeForm.emergency_contact||null,employment_status:employeeForm.employment_status||"permanent",permanent_effective_date:employeeForm.employment_status==="permanent"?(employeeForm.permanent_effective_date||null):employeeForm.permanent_effective_date||null,permanent_year_cl_allowance_days:Math.max(0,Math.min(10,Number(employeeForm.permanent_year_cl_allowance_days??10))),is_active:employeeForm.is_active!==false};
    const result=editingEmployee?await supabase.from("employees").update(payload).eq("id",editingEmployee):await supabase.from("employees").insert(payload);
    if(result.error)message(result.error.message,true);else{message("Employee details saved.");setShowEmployeeForm(false);setEditingEmployee(null);setEmployeeForm({});await load();}
    setBusy(false);
  }
  function editEmployee(e:Employee){setEditingEmployee(e.id);setEmployeeForm({...e,permanent_year_cl_allowance_days:e.permanent_year_cl_allowance_days??10});setShowEmployeeForm(true);}
  async function submitLeave(e:React.FormEvent){
    e.preventDefault();const employeeId=canManage?selectedEmployee:profile.employee_id;
    if(leaveForm.leave_type.startsWith("C/L")&&employees.find(emp=>emp.id===employeeId)?.employment_status==="trainee"){message("Trainee employees are not eligible for C/L.",true);return;}
    if(!employeeId){message("Please select an employee.",true);return;}
    setBusy(true);
    const payload={organization_id:profile.organization_id,employee_id:employeeId,leave_type:leaveForm.leave_type,start_date:leaveForm.start_date,end_date:leaveForm.end_date,reason:leaveForm.reason||null,status:"pending"};
    const {error}=await supabase.from("leave_requests").insert(payload);
    if(error)message(error.message,true);else{message("Leave request submitted.");setLeaveForm({leave_type:"C/L",start_date:today(),end_date:today(),reason:""});await load();}
    setBusy(false);
  }
  async function reviewAttendanceApproval(id:string,status:"approved"|"rejected"){
    if(!canManage)return;
    if(status==="rejected"&&!window.confirm("Reject this leave entry? Use this when the required physical form was not submitted within the allowed period."))return;
    setBusy(true);
    const reviewedAt=new Date().toISOString();
    const {data,error}=await supabase.from("attendance_leave_approvals").update({approval_status:status,reviewed_by:profile.user_id,reviewed_at:reviewedAt}).eq("id",id).eq("approval_status","pending").select("id,attendance_id,employee_id,attendance_date,attendance_status,approval_status,created_at,reviewed_at,reviewed_by").maybeSingle();
    if(error)message(error.message,true);
    else if(!data)message("This item was already reviewed or could not be updated. Refresh and check access.",true);
    else{
      setAttendanceLeaveApprovals(prev=>prev.map(a=>a.id===id?data as AttendanceLeaveApproval:a));
      message(status==="approved"?"Approved — the marker is now green.":"Rejected — the rejection is saved in the approval history.");
    }
    setBusy(false);
  }
  async function reviewLeave(id:string,status:string){
    if(!canManage)return;
    const item=leaves.find(l=>l.id===id);
    if(status==="approved"&&item?.leave_type.startsWith("C/L")&&employees.find(emp=>emp.id===item.employee_id)?.employment_status==="trainee"){message("This employee is a Trainee and is not eligible for C/L. Change employment status first.",true);return;}
    if(status==="approved"&&!item){message("Leave request not found. Refresh and try again.",true);return;}
    setBusy(true);
    const {error}=await supabase.from("leave_requests").update({status,reviewed_by:profile.user_id}).eq("id",id);
    if(error){message(error.message,true);setBusy(false);return;}
    if(status==="approved"&&item){
      const rows:any[]=[];
      const cursor=new Date(item.start_date+"T00:00:00");
      const end=new Date(item.end_date+"T00:00:00");
      while(cursor<=end){
        rows.push({organization_id:profile.organization_id,employee_id:item.employee_id,attendance_date:dateKey(cursor),status:item.leave_type,entered_by:profile.user_id,note:"Approved leave"});
        cursor.setDate(cursor.getDate()+1);
      }
      if(rows.length){
        const applied=await supabase.from("attendance").upsert(rows,{onConflict:"employee_id,attendance_date"});
        if(applied.error){
          const rollback=await supabase.from("leave_requests").update({status:"pending",reviewed_by:null}).eq("id",id);
          message(rollback.error
            ?"Attendance could not be updated and the request could not be returned to Pending. Please reconcile this request manually: "+applied.error.message
            :"Attendance could not be updated, so the leave request was returned to Pending: "+applied.error.message,true);
          await load();setBusy(false);return;
        }
      }
    }
    message(status==="approved"?"Leave request approved.":"Leave request rejected.");
    await load();setBusy(false);
  }
  async function saveEvent(e:React.FormEvent){
    e.preventDefault();if(!canManage)return;setBusy(true);
    const {error}=await supabase.from("calendar_events").insert({organization_id:profile.organization_id,event_date:eventForm.event_date,event_type:eventForm.event_type,title:eventForm.title,notes:eventForm.notes||null});
    if(error){message(error.message,true);setBusy(false);return;}
    let attendanceError:string|null=null;
    if(eventForm.event_type==="HOLIDAY"||eventForm.event_type==="WEEKLY_OFF"){
      const status=eventForm.event_type==="HOLIDAY"?"H":"W/O";
      const rows=employees.filter(emp=>emp.is_active).map(emp=>({organization_id:profile.organization_id,employee_id:emp.id,attendance_date:eventForm.event_date,status,entered_by:profile.user_id}));
      const result=await supabase.from("attendance").upsert(rows,{onConflict:"employee_id,attendance_date"});
      attendanceError=result.error?.message||null;
    }
    message(attendanceError
      ?"Calendar event saved, but attendance could not be updated: "+attendanceError
      :"Calendar event saved.",!!attendanceError);
    setEventForm({event_date:today(),event_type:"HOLIDAY",title:"",notes:""});
    await load();setBusy(false);
  }
  async function deleteEvent(id:string){
    if(!canManage||!window.confirm("Delete this calendar event?"))return;
    const {error}=await supabase.from("calendar_events").delete().eq("id",id);
    if(error)message(error.message,true);else{message("Calendar event deleted.");await load();}
  }
  async function saveUserRole(userId:string){
    if(!canManage||userId===profile.user_id)return;
    const nextRole=roleDrafts[userId];
    if(!["staff","viewer","super_viewer","admin"].includes(nextRole||""))return;
    setBusy(true);
    const {error}=await supabase.from("profiles").update({role:nextRole}).eq("user_id",userId).eq("organization_id",profile.organization_id);
    if(error)message(error.message,true);else{setRoleDrafts(prev=>({...prev,[userId]:nextRole}));message("Account role updated.");await load();}
    setBusy(false);
  }
  async function saveAccess(e:React.FormEvent){
    e.preventDefault();if(!canManage)return;
    if(!accessForm.user_id.trim()){message("Enter the Supabase Auth User ID.",true);return;}
    setBusy(true);
    const payload={user_id:accessForm.user_id.trim(),organization_id:profile.organization_id,role:accessForm.role,employee_id:accessForm.role==="staff"?(accessForm.employee_id||null):null,display_name:accessForm.display_name||null};
    const {error}=await supabase.from("profiles").upsert(payload,{onConflict:"user_id"});
    if(error)message(error.message,true);else{message("Access profile saved.");setAccessForm({user_id:"",role:"staff",employee_id:"",display_name:""});await load();}
    setBusy(false);
  }
  async function removeAccess(userId:string){
    if(!canManage||userId===profile.user_id||!window.confirm("Remove this access profile?"))return;
    const {error}=await supabase.from("profiles").delete().eq("user_id",userId);
    if(error)message(error.message,true);else{message("Access profile removed.");await load();}
  }
  async function createManagementAccount(e:React.FormEvent){
    e.preventDefault();if(!canManage)return;
    const displayName=managementName.trim(),email=managementEmail.trim().toLowerCase();
    if(!displayName||!/^\S+@\S+\.\S+$/.test(email)){message("Enter a valid name and email address.",true);return;}
    if(!window.confirm("Create a read-only Super Viewer account for "+displayName+" ("+email+")?"))return;
    setBusy(true);
    const {data,error}=await supabase.functions.invoke("employee-auth",{body:{action:"create-management-account",displayName,email}});
    if(error||data?.error)message(data?.error||error?.message||"Management account creation failed.",true);
    else{message("Super Viewer account created for "+data.displayName+". Login email: "+data.email+" · Temporary password: "+data.temporaryPassword+". Change the password after signing in.");setManagementName("");setManagementEmail("");await load();}
    setBusy(false);
  }
  async function provisionEmployeeAccounts(){
    if(!canManage)return;setBusy(true);
    const {data,error}=await supabase.functions.invoke("employee-auth",{body:{action:"provision-all"}});
    if(error||data?.error)message(data?.error||error?.message||"Could not create employee accounts.",true);
    else message(`Employee logins created: ${data.created}. Already active: ${data.already}. Total employees: ${data.total}.`+(data.failures?.length?` Failed: ${data.failures.join("; ")}`:""),!!data.failures?.length);
    await load();setBusy(false);
  }
  async function resetEmployeePassword(controlNumber:string){
    if(!canManage||!window.confirm(`Reset password for Control Number ${controlNumber}? The employee will need to create a new password at the next login.`))return;
    setBusy(true);
    const {data,error}=await supabase.functions.invoke("employee-auth",{body:{action:"reset-password",controlNumber}});
    if(error||data?.error)message(data?.error||error?.message||"Password reset failed.",true);
    else message(`Password reset for ${controlNumber}. Temporary password: 12345678. The employee must create a new password at next login.`);
    await load();setBusy(false);
  }
  async function saveEmployeeProfile(){
    if(!activeProfileEmployeeId||!activeProfileEmployee){message("Select an employee profile first.",true);return;}
    if(profileDraft.personal_phone&&!/^[+0-9()\\s-]{7,20}$/.test(profileDraft.personal_phone)){message("Enter a valid personal phone number.",true);return;}
    if(profileDraft.emergency_phone&&!/^[+0-9()\\s-]{7,20}$/.test(profileDraft.emergency_phone)){message("Enter a valid emergency phone number.",true);return;}
    setBusy(true);
    const payload={employee_id:activeProfileEmployeeId,organization_id:profile.organization_id,...Object.fromEntries(Object.entries(profileDraft).map(([key,value])=>[key,value?.trim()?value.trim():null]))};
    const {data,error}=await supabase.from("employee_profiles").upsert(payload,{onConflict:"employee_id"}).select("*").single();
    if(error)message("Profile could not be saved: "+error.message,true);
    else{setEmployeeProfiles(rows=>[...rows.filter(row=>row.employee_id!==activeProfileEmployeeId),data as EmployeePersonalProfile]);message("Employee profile saved successfully.");}
    setBusy(false);
  }
  async function uploadEmployeeAvatar(file?:File){
    if(!file||!activeProfileEmployeeId)return;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){message("Choose a JPG, PNG or WebP image.",true);return;}
    if(file.size>3*1024*1024){message("Profile picture must be 3 MB or smaller.",true);return;}
    setBusy(true);
    const path=activeProfileEmployeeId+"/profile-photo";
    const {error:uploadError}=await supabase.storage.from("employee-avatars").upload(path,file,{upsert:true,contentType:file.type,cacheControl:"3600"});
    if(uploadError){message("Photo upload failed: "+uploadError.message,true);setBusy(false);return;}
    const payload={employee_id:activeProfileEmployeeId,organization_id:profile.organization_id,...Object.fromEntries(Object.entries(profileDraft).map(([key,value])=>[key,value?.trim()?value.trim():null])),avatar_path:path};
    const {data,error}=await supabase.from("employee_profiles").upsert(payload,{onConflict:"employee_id"}).select("*").single();
    if(error)message("Photo uploaded but profile could not be updated: "+error.message,true);
    else{setEmployeeProfiles(rows=>[...rows.filter(row=>row.employee_id!==activeProfileEmployeeId),data as EmployeePersonalProfile]);message("Profile picture updated.");}
    setBusy(false);
  }
  async function changeOwnPassword(){
    if(newAccountPassword.length<8){message("New password must contain at least 8 characters.",true);return;}
    if(newAccountPassword!==confirmAccountPassword){message("New passwords do not match.",true);return;}
    if(newAccountPassword==="12345678"){message("Choose a password other than the temporary password.",true);return;}
    setBusy(true);
    const {error}=await supabase.auth.updateUser({password:newAccountPassword});
    if(error)message(error.message,true);else{message("Password updated successfully.");setShowPasswordChange(false);setNewAccountPassword("");setConfirmAccountPassword("");}
    setBusy(false);
  }
  async function makeBackup(){
    if(!canManage)return;
    setBusy(true);
    try{
      const fetchAll=async(table:string,orderColumns:string[])=>{
        const getPage=(offset:number)=>{
          let query=supabase.from(table).select("*",{count:"exact"}).eq("organization_id",profile.organization_id);
          for(const column of orderColumns)query=query.order(column,{ascending:true});
          return query.range(offset,offset+999);
        };
        const first=await getPage(0);
        if(first.error)throw new Error(table+" backup: "+first.error.message);
        const rows=[...(first.data||[])];
        const total=first.count??rows.length;
        if(total<=1000)return rows;
        const offsets=Array.from({length:Math.ceil(total/1000)-1},(_,i)=>(i+1)*1000);
        const pages=await Promise.all(offsets.map(getPage));
        const failed=pages.find(page=>page.error);
        if(failed?.error)throw new Error(table+" backup: "+failed.error.message);
        for(const page of pages)rows.push(...(page.data||[]));
        return rows;
      };
      const [allEmployees,allAttendance,allDailyNotes,allMonthlyNotes,allOT,allLeaves,allApprovals,allEvents,allEmployeeProfiles]=await Promise.all([
        fetchAll("employees",["employee_code","id"]),
        fetchAll("attendance",["attendance_date","employee_id"]),
        fetchAll("attendance_daily_notes",["note_date","employee_id"]),
        fetchAll("attendance_monthly_notes",["month_start","employee_id"]),
        fetchAll("overtime_entries",["overtime_date","employee_id"]),
        fetchAll("leave_requests",["created_at","id"]),
        fetchAll("attendance_leave_approvals",["attendance_date","employee_id"]),
        fetchAll("calendar_events",["event_date","id"]),
        fetchAll("employee_profiles",["employee_id"])
      ]);
      const payload={
        app:"Snote Employee Attendance System",version:2,created_at:new Date().toISOString(),
        organization_id:profile.organization_id,employees:allEmployees,attendance:allAttendance,
        attendance_daily_notes:allDailyNotes,attendance_monthly_notes:allMonthlyNotes,
        overtime_entries:allOT,leave_requests:allLeaves,
        attendance_leave_approvals:allApprovals,calendar_events:allEvents,employee_profiles:allEmployeeProfiles
      };
      const blob=new Blob([JSON.stringify(payload)],{type:"application/json"});
      const fileName="snote-backup-"+today()+".json";
      const path=profile.organization_id+"/"+Date.now()+"-"+fileName;
      const {error:uploadError}=await supabase.storage.from("workledger-backups").upload(path,blob,{contentType:"application/json",upsert:false});
      if(uploadError)throw new Error("Backup upload failed: "+uploadError.message);
      const {error:metaError}=await supabase.from("backup_files").insert({
        organization_id:profile.organization_id,storage_path:path,file_name:fileName,
        content_type:"application/json",file_size:blob.size,uploaded_by:profile.user_id
      });
      if(metaError){
        await supabase.storage.from("workledger-backups").remove([path]);
        throw new Error("Backup metadata could not be saved: "+metaError.message);
      }
      message("Complete backup saved. "+allAttendance.length+" attendance rows and "+allDailyNotes.length+" daily notes included.");
      await load();
    }catch(error){
      message(error instanceof Error?error.message:"Backup failed. Please retry.",true);
    }finally{setBusy(false);}
  }
  async function downloadBackup(path:string,name:string){
    const {data,error}=await supabase.storage.from("workledger-backups").download(path);
    if(error){message(error.message,true);return;}
    if(data)downloadBlob(data,name,"application/json");
  }
  async function restoreBackup(file:File){
    if(!canManage)return;
    if(!window.confirm("Restore this backup? Matching records will be updated and missing records will be added. No records will be deleted."))return;
    setBusy(true);
    try{
      const raw=JSON.parse(await file.text());
      if(raw.organization_id!==profile.organization_id)throw new Error("This backup belongs to a different organization.");
      const groups:[string,any[]][]=[["employees",raw.employees||[]],["attendance",raw.attendance||[]],["attendance_leave_approvals",raw.attendance_leave_approvals||[]],["attendance_monthly_notes",raw.attendance_monthly_notes||[]],["attendance_daily_notes",raw.attendance_daily_notes||[]],["overtime_entries",raw.overtime_entries||[]],["leave_requests",raw.leave_requests||[]],["calendar_events",raw.calendar_events||[]],["employee_profiles",raw.employee_profiles||[]]];
      for(const [table,rows] of groups){
        if(!rows.length)continue;
        const safe=rows.map(row=>({...row}));
        const {error}=await supabase.from(table).upsert(safe);
        if(error)throw new Error(table+": "+error.message);
      }
      message("Backup restored successfully.");await load();
    }catch(err){message(err instanceof Error?err.message:"Backup restore failed.",true);}
    setBusy(false);
  }
  async function deleteBackup(id:string,path:string){
    if(!canManage||!window.confirm("Delete this backup permanently?"))return;
    const {error:storageError}=await supabase.storage.from("workledger-backups").remove([path]);
    if(storageError){message(storageError.message,true);return;}
    const {error}=await supabase.from("backup_files").delete().eq("id",id);
    if(error)message(error.message,true);else{message("Backup deleted.");await load();}
  }

  const tabs=[

    {id:"employees",label:"Employee",icon:<Users/>},
    ...(canSeeAll?[{id:"month",label:"Monthly Register",icon:<CalendarDays/>},{id:"year",label:"Annual Calendar",icon:<CalendarCheck/>}]:[{id:"mine",label:"My Attendance",icon:<UserRound/>}]),
    ...(!canSeeAll?[{id:"my-leave-history",label:"My Leave History",icon:<ClipboardList/>}]:[]),
    {id:"overtime",label:"OT Entry",icon:<Clock/>},
    {id:"leaves",label:"Leave Request",icon:<ClipboardList/>},
    ...(canManage?[{id:"leave-approval",label:"Leave Approval",icon:<Check/>}]:[]),
    ...(canSeeAll?[{id:"leave-dashboard",label:"Annual Leave Dashboard",icon:<CalendarCheck/>},{id:"leave-report",label:"Monthly Leave",icon:<ClipboardList/>}]:[]),
    ...(canSeeAll?[{id:"calendar",label:"Leave & Holiday",icon:<CalendarDays/>}]:[]),
    ...(canSeeAll?[{id:"access",label:"Access",icon:<Shield/>},{id:"backups",label:"Backup",icon:<HardDrive/>}]:[])
  ];
  const currentTitle=tabs.find(t=>t.id===tab)?.label||"Employee Attendance System";
  return <div className="shell">
    <main className="main">
      <header className="topbar"><button type="button" className="menu-toggle" aria-expanded={menuOpen} aria-label="Open navigation menu" onClick={()=>setMenuOpen(open=>!open)}><Menu size={19}/><span>Menu</span></button><div className="brand"><img className="brand-logo" src="/snote-logo.svg" alt="Snote — Employee Attendance System" /><div className="brand-caption"><p>{currentTitle} · Developed by Shovo Sarker</p></div></div><div className="actions header-actions">{profile.role==="owner"&&<button className="personal-shortcut" type="button" onClick={()=>{window.location.assign("/personal");}}><span>Personal Space</span><span aria-hidden="true">↗</span></button>}<button className="icon-btn" onClick={()=>void load()} title="Refresh"><RefreshCw/><span>Refresh</span></button><button className="icon-btn" onClick={()=>window.print()} title="Print / PDF"><Printer/><span>Print</span></button><button onClick={()=>{setShowPasswordChange(true);setNewAccountPassword("");setConfirmAccountPassword("");}}>Change Password</button><button onClick={()=>supabase.auth.signOut()}><LogOut/> <span>Sign Out</span></button></div></header>
      {menuOpen&&<><button type="button" className="menu-backdrop" aria-label="Close menu" onClick={()=>setMenuOpen(false)}/><nav className="app-menu" aria-label="Main navigation"><div className="app-menu-heading"><b>Navigation</b><button type="button" onClick={()=>setMenuOpen(false)} aria-label="Close menu"><X size={17}/></button></div>{tabs.map(t=><button key={t.id} type="button" aria-current={tab===t.id?"page":undefined} title={"Open "+t.label} className={tab===t.id?"active":""} onClick={()=>{setTab(t.id);setMenuOpen(false);window.scrollTo({top:0,behavior:"smooth"});}}>{t.icon}{t.label}</button>)}</nav></>}
      {notice&&<div className={noticeError?"notice error":"notice success"}>{notice}</div>}
      {tab!=="access"&&tab!=="backups"&&tab!=="personal"&&<section className="stats">
        <div><span>Total Employees</span><strong>{canSeeAll?employees.filter(e=>e.is_active).length:(profile.employee_id?1:0)}</strong></div>
        <div><span>This Month Present (Days)</span><strong>{canSeeAll?monthCount("P"):attendance.filter(a=>a.employee_id===profile.employee_id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((sum,a)=>sum+presentDayValue(a.status),0)}</strong></div>
        <div><span>This Month OT (Hours)</span><strong>{monthOTTotal.toLocaleString("en-US")}</strong></div>
        <div className="pending-leave-stat" role={canManage?"button":undefined} tabIndex={canManage?0:undefined} aria-label={canManage?"Open pending leave approvals":"Pending leave requests"} title={canManage?"Open Pending Leave Approval":undefined} style={canManage?{cursor:"pointer"}:undefined} onClick={canManage?()=>{setTab("leave-approval");window.scrollTo({top:0,behavior:"smooth"});}:undefined} onKeyDown={canManage?e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setTab("leave-approval");window.scrollTo({top:0,behavior:"smooth"});}}:undefined}><span>Pending Leave (Requests)</span><strong>{canManage?approvalWindowRows.filter(a=>a.approval_status==="pending").length:leaves.filter(l=>l.status==="pending"&&l.employee_id===profile.employee_id).length}</strong></div>
      </section>}

      {(tab==="month"||tab==="year"||tab==="mine")&&<div className="toolbar">
        <div className="month-nav"><button disabled={profile.role==="staff"&&year===2026&&month.getMonth()===11} onClick={()=>setMonth(new Date(year,month.getMonth()-1,1))}><ChevronLeft/></button><b>{MONTHS[month.getMonth()]} {year}</b>{tab==="mine"&&<span className="employee-month-leave-summary">{totals(profile.employee_id||"").filter(t=>["C/L Left","O/L Used","S/L Used"].includes(t.s)).map(t=><small key={t.s}>{t.s}: <strong>{t.n}</strong></small>)}</span>}<button onClick={()=>setMonth(new Date(year,month.getMonth()+1,1))}><ChevronRight/></button></div>
        <div className="actions entry-toolbar-actions">{(tab==="month"||tab==="mine")&&<label className="register-zoom-control"><span>Zoom <b>{registerZoom}%</b></span><input aria-label="Monthly register zoom" type="range" min="50" max="100" step="5" value={registerZoom} onChange={e=>{const value=Number(e.target.value);setRegisterZoom(value);try{localStorage.setItem("shovonote:register-zoom:"+profile.user_id,String(value));}catch{}}}/></label>}{canManage&&tab==="month"&&<><Field label="Entry "><div className="entry-date-control"><button type="button" className="date-step-button" aria-label="Previous day" title="Previous day" onClick={()=>shiftSelectedDate(-1)}><ChevronLeft size={17}/></button><input type="date" value={selectedDate} onChange={e=>{if(!e.target.value)return;setSelectedDate(e.target.value);const d=new Date(e.target.value+"T00:00:00");setMonth(new Date(d.getFullYear(),d.getMonth(),1));}}/><button type="button" className="date-step-button" aria-label="Next day" title="Next day" onClick={()=>shiftSelectedDate(1)}><ChevronRight size={17}/></button></div><small className="weekday-hint">{weekday(selectedDate)}day</small></Field><Field label="All  "><select value={bulkStatus} onChange={e=>setBulkStatus(e.target.value)}>{STATUSES.filter(s=>s!=="TS1"&&s!=="TS2").map(s=><option key={s} value={s}>{s} · {LABELS[s]}</option>)}</select></Field><button className="primary bulk-action" onClick={()=>void updateAll(bulkStatus)} disabled={busy}>Update All Status</button></>}{canSeeAll&&<><button onClick={exportMonthHtml}><Download/> HTML</button><button onClick={exportMonthExcel}><FileDown/> Excel</button><button onClick={exportMonthPdf}><Printer/> PDF</button></> }</div>
      </div>}
      {tab==="overtime"&&<><div className="toolbar"><div className="month-nav"><button disabled={profile.role==="staff"&&year===2026&&month.getMonth()===11} onClick={()=>setMonth(new Date(year,month.getMonth()-1,1))}><ChevronLeft/></button><b>{MONTHS[month.getMonth()]} {year} · OT</b><button onClick={()=>setMonth(new Date(year,month.getMonth()+1,1))}><ChevronRight/></button></div><div className="actions">{canManage&&<><Field label="OT Entry "><div className="entry-date-control"><button type="button" className="date-step-button" aria-label="Previous day" title="Previous day" onClick={()=>shiftSelectedDate(-1)}><ChevronLeft size={17}/></button><input type="date" value={selectedDate} onChange={e=>{if(!e.target.value)return;setSelectedDate(e.target.value);const d=new Date(e.target.value+"T00:00:00");setMonth(new Date(d.getFullYear(),d.getMonth(),1));}}/><button type="button" className="date-step-button" aria-label="Next day" title="Next day" onClick={()=>shiftSelectedDate(1)}><ChevronRight size={17}/></button></div><small className="weekday-hint">{weekday(selectedDate)}day</small></Field><Field label="All OT Hours"><select value={bulkOTHours} onChange={e=>setBulkOTHours(e.target.value)}><option value="0">No OT (0 Hours)</option>{Array.from({length:48},(_,i)=>(i+1)*0.5).map(h=><option key={h} value={h}>{h} Hours</option>)}</select></Field><button className="primary bulk-action" onClick={()=>void updateAllOT()} disabled={busy}>Update All</button></>}<button onClick={exportOTMonth}><Download/> CSV</button></div></div><div className="ot-summary"><strong> Total OT: {monthOTTotal.toLocaleString("en-US")} Hours</strong><span>Selected : {selectedDate}</span></div><div className="table-wrap"><table><thead><tr><th>Control No</th><th> Name</th>{days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return <th key={d} className={date===selectedDate?"selected-date-head":""}><span className={"weekday-head "+(new Date(date+"T00:00:00").getDay()===5?"friday-label":"")}>{weekday(date)}</span><b>{d}</b></th>;})}<th>Total OT Hours</th></tr></thead><tbody>{filtered.map(emp=><tr key={emp.id}><td>{emp.employee_code}</td><td className="name-cell">{emp.full_name}{clExhausted(emp.id)&&<span className="cl-exhausted-badge">C/L শেষ</span>}<small>{emp.department||""}</small></td>{days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));const key=emp.id+"|"+date;const entry=overtimeLookup.get(key);const draft=draftOT[key];const selected=date===selectedDate;return <td key={d} className={selected?"selected-date-cell":""}>{selected&&canManage?<div className="cell-editor"><input className="status ot-hour-input" type="number" min="0" max="24" step="0.25" placeholder="h" value={draft===undefined?(entry?String(entry.hours):""):draft} disabled={busy} onChange={e=>setDraftOT(prev=>({...prev,[key]:e.target.value}))}/><button className="save-cell" disabled={busy||draft===undefined} onClick={()=>void saveOvertime(emp.id,date,draft)}>Save</button></div>:<span className="ot-hour-value">{entry?Number(entry.hours).toLocaleString("en-US")+"h":""}</span>}</td>;})}<td>{overtimeEntries.filter(o=>o.employee_id===emp.id&&o.overtime_date>=first&&o.overtime_date<=last).reduce((sum,o)=>sum+Number(o.hours||0),0).toLocaleString("en-US")} h</td></tr>)}</tbody></table></div></>}
      {(tab==="month"||tab==="mine")&&<><div className="table-wrap register-table-wrap" style={{zoom:1,height:"74vh",maxHeight:"74vh","--register-zoom-factor":1} as CSSProperties}><table><thead><tr><th>Control No</th><th> Name</th>{days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return <th key={d} className={date===selectedDate?"selected-date-head":""}><span className={"weekday-head "+(new Date(date+"T00:00:00").getDay()===5?"friday-label":"")}>{weekday(date)}</span><b>{d}</b></th>;})}<th>Present</th><th>C/L</th><th>Short Leave</th><th>O/L</th><th>S/L</th><th>Other Leave</th><th>Absent</th><th>Duty Hours</th><th>OT Hours</th></tr></thead><tbody>
        {filtered.map(emp=><tr key={emp.id}><td>{emp.employee_code}</td><td className="name-cell">{emp.full_name}{clExhausted(emp.id)&&<span className="cl-exhausted-badge">C/L শেষ</span>}<small>{emp.department||""}</small></td>
          {days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));const key=emp.id+"|"+date;const st=lookup.get(key)?.status||"";const dayNote=dailyNoteLookup.get(key)?.note;const otEntry=overtimeLookup.get(key);const tone=calendarTone(date,st);const approvalRecord=approvalLookup.get(emp.id+"|"+date);const approval=approvalRecord&&approvalRecord.approval_status!=="not_required"?approvalRecord.approval_status:null;const isSelected=date===selectedDate;const draft=draftStatuses[key];return <td key={d} className={(isSelected?"selected-date-cell ":"")+(tone==="holiday"?"official-holiday-cell ":tone==="leave"?"personal-leave-cell ":"")}>{isSelected&&canManage?<div className="cell-editor"><span className="status-approval-wrap" title="Double-click to add or edit note" onDoubleClick={()=>openNoteEditor(emp.id,emp.full_name,date)}><StatusSelect value={draft===undefined?st:draft} disabled={busy} employmentStatus={emp.employment_status||"permanent"} onChange={v=>stageStatus(emp.id,date,v)}/>{approval&&<LeaveApprovalMark state={approval}/>}</span><button className="save-cell" disabled={busy||draft===undefined} onClick={()=>void saveStagedStatus(emp.id,date)}>Save</button></div>:<span className="date-cell-content"><span className="status-approval-wrap" title={dayNote?"Attendance note available":"No attendance note"} onDoubleClick={()=>openNoteEditor(emp.id,emp.full_name,date)}><StatusDisplay status={st} overtimeHours={otEntry?.hours||0} tone={tone}/>{approval&&<LeaveApprovalMark state={approval}/>}</span>{dayNote&&<button type="button" className="note-indicator" title="Open saved attendance note (read-only for Super Viewer)" aria-label={"View note for "+emp.full_name+" on "+date} onClick={()=>openNoteEditor(emp.id,emp.full_name,date)}><ClipboardList size={13}/></button>}</span>}</td>;})}
          <td>{attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((sum,a)=>sum+presentDayValue(a.status),0)}</td><td>{formatLeaveUnits(emp.employment_status==="trainee"?0:casualLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)))}</td><td>{formatLeaveUnits(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((sum,a)=>sum+(a.status==="TS1"?1:a.status==="TS2"?2:0),0))}</td><td>{formatLeaveUnits(officialLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)))}</td><td>{formatLeaveUnits(sickLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)))}</td><td>{formatLeaveUnits(otherLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)))}</td><td>{formatDays(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((sum,a)=>sum+absentDayValue(a.status),0))}</td><td>{attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((sum,a)=>sum+(DUTY_HOURS[a.status]??0),0)} h</td><td>{overtimeEntries.filter(o=>o.employee_id===emp.id&&o.overtime_date>=first&&o.overtime_date<=last).reduce((sum,o)=>sum+Number(o.hours||0),0)} h</td></tr>)}
        <tr className="monthly-grand-total"><td colSpan={2}>GRAND TOTAL</td>{days.map(d=>{const date=dateKey(new Date(year,month.getMonth(),d));return <td key={d}>{formatDays(filtered.reduce((sum,emp)=>sum+presentDayValue(lookup.get(emp.id+"|"+date)?.status||""),0))}</td>;})}<td>{formatDays(filtered.reduce((sum,emp)=>sum+attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((n,a)=>n+presentDayValue(a.status),0),0))}</td><td>{formatLeaveUnits(filtered.reduce((sum,emp)=>sum+casualLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)),0))}</td><td>{formatLeaveUnits(filtered.reduce((sum,emp)=>sum+attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((n,a)=>n+(a.status==="TS1"?1:a.status==="TS2"?2:0),0),0))}</td><td>{formatLeaveUnits(filtered.reduce((sum,emp)=>sum+officialLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)),0))}</td><td>{formatLeaveUnits(filtered.reduce((sum,emp)=>sum+sickLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)),0))}</td><td>{formatLeaveUnits(filtered.reduce((sum,emp)=>sum+otherLeaveHours(attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last)),0))}</td><td>{formatDays(filtered.reduce((sum,emp)=>sum+attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((n,a)=>n+absentDayValue(a.status),0),0))}</td><td>{filtered.reduce((sum,emp)=>sum+attendance.filter(a=>a.employee_id===emp.id&&a.attendance_date>=first&&a.attendance_date<=last).reduce((n,a)=>n+(DUTY_HOURS[a.status]??0),0),0)} h</td><td>{filtered.reduce((sum,emp)=>sum+overtimeEntries.filter(o=>o.employee_id===emp.id&&o.overtime_date>=first&&o.overtime_date<=last).reduce((n,o)=>n+Number(o.hours||0),0),0)} h</td></tr>
      </tbody></table></div></>}
      
      {tab==="year"&&<><div className="calendar-year-picker"><label>Calendar  <select value={year} onChange={e=>setMonth(new Date(Number(e.target.value),profile.role==="staff"&&Number(e.target.value)===2026?11:month.getMonth(),1))}>{Array.from({length:Math.max(1,new Date().getFullYear()+11-2026)},(_,i)=>2026+i).map(y=><option key={y} value={y}>{y}</option>)}</select></label><span className="muted">Select an employee to view all available months</span></div><div className="employee-list calendar-employee-list">{filtered.map(emp=><div className="calendar-employee" key={emp.id}><button className={"calendar-employee-toggle "+(expandedCalendarEmployee===emp.id?"expanded":"")} onClick={()=>setExpandedCalendarEmployee(prev=>prev===emp.id?null:emp.id)}><span><b>{emp.employee_code}</b><strong>{emp.full_name}{clExhausted(emp.id)&&<span className="cl-exhausted-badge">C/L শেষ</span>}</strong></span><span>{expandedCalendarEmployee===emp.id?"Hide calendar":"View calendar"} <span className="toggle-mark">{expandedCalendarEmployee===emp.id?"−":"＋"}</span></span></button>{expandedCalendarEmployee===emp.id&&<article className="employee-year calendar-expanded"><div className="months annual-calendar-months">{years.map(i=>{const count=new Date(year,i+1,0).getDate();const offset=new Date(year,i,1).getDay();return <div className="mini-month" key={i}><b>{MONTHS[i]}</b><div className="days"><span className="weekday-label">Sun</span><span className="weekday-label">Mon</span><span className="weekday-label">Tue</span><span className="weekday-label">Wed</span><span className="weekday-label">Thu</span><span className="weekday-label friday-label">Fri</span><span className="weekday-label">Sat</span>{Array.from({length:offset},(_,n)=><span className="calendar-empty-day" key={"blank"+n}/>)}{Array.from({length:count},(_,d)=>{const date=dateKey(new Date(year,i,d+1));const st=lookup.get(emp.id+"|"+date)?.status||"";const dayNote=dailyNoteLookup.get(emp.id+"|"+date)?.note;const otEntry=overtimeLookup.get(emp.id+"|"+date);const tone=calendarTone(date,st);const isOff=tone==="holiday"&&!st;return <span title={date+(st?" · "+(LABELS[st]||st):isOff?" · Off":"")+(dayNote?" · Double-click to view reason/note":"")} role={dayNote?"button":undefined} tabIndex={dayNote?0:undefined} onDoubleClick={dayNote?()=>setNoteViewer({employee:emp.full_name,date,note:dayNote}):undefined} onKeyDown={dayNote?e=>{if(e.key==="Enter"){e.preventDefault();setNoteViewer({employee:emp.full_name,date,note:dayNote});}}:undefined} className={"annual-calendar-day "+(st&&st!=="P"?"annual-leave-day ":tone==="holiday"?"official-holiday-cell ":"")+(st?"day-"+st.replace("/","-"):"")+(dayNote?" has-day-note":"")} key={d}><span className="calendar-day-number">{d+1}</span>{st&&<span className="calendar-day-status"><StatusDisplay status={st} tone={tone}/></span>}{isOff&&<small className="calendar-off-label">Off</small>}{otEntry&&Number(otEntry.hours)>0&&<small className="annual-ot-hours" title={Number(otEntry.hours)+ " hours overtime"} aria-label={Number(otEntry.hours)+ " hours overtime"}>{Number(otEntry.hours).toLocaleString("en-US")}H</small>}</span>;})}</div></div>;})}</div><div className="totals">{totals(emp.id).map(t=><span key={t.s}><StatusDisplay status={t.s}/>: <b>{t.n}</b></span>)}</div></article>}</div>)}</div></>}
      {tab==="employees"&&<>{canSeeAll&&<><div className="toolbar"><div className="search"><Search/><input placeholder="Name  Control Number with " value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="actions"><label className="checkline"><input type="checkbox" checked={includeInactive} onChange={e=>setIncludeInactive(e.target.checked)}/> Include inactive</label><button onClick={exportEmployees}><Download/> CSV</button>{canManage&&<button className="primary" onClick={()=>{setEditingEmployee(null);setEmployeeForm({is_active:true});setShowEmployeeForm(true)}}><Plus/> Add Employee</button>}</div></div>
        <div className="employee-list">{filtered.map(emp=><div className="employee-row" key={emp.id}><div><b>{emp.employee_code} · {emp.full_name}{emp.employment_status==="trainee"?<span className="trainee-badge">Trainee</span>:<span className="permanent-badge">Permanent</span>}{emp.employment_status!=="trainee"&&clExhausted(emp.id)&&<span className="cl-exhausted-badge">C/L শেষ</span>}</b><small>{emp.department||"—"} · {emp.designation||"—"} {emp.phone||""} {!emp.is_active?" · Inactive":""}</small></div><div className="actions">{emp.phone&&<a className="call" href={"tel:"+emp.phone}><Phone/> Call</a>}{canManage&&<button onClick={()=>editEmployee(emp)}><Pencil/> Edit</button>}</div></div>)}</div>
        {showEmployeeForm&&<div className="modal-backdrop"><form className="modal" onSubmit={saveEmployee}><div className="modal-head"><h2>{editingEmployee?" Data ":"Add Employee"}</h2><button type="button" onClick={()=>setShowEmployeeForm(false)}><X/></button></div><div className="form-grid">
          <Field label="Control Number"><input value={employeeForm.employee_code||""} onChange={e=>setEmployeeForm({...employeeForm,employee_code:e.target.value})}/></Field>
          <Field label=" Name *"><input required value={employeeForm.full_name||""} onChange={e=>setEmployeeForm({...employeeForm,full_name:e.target.value})}/></Field>
          <Field label="Department"><input value={employeeForm.department||""} onChange={e=>setEmployeeForm({...employeeForm,department:e.target.value})}/></Field>
          <Field label="Designation"><input value={employeeForm.designation||""} onChange={e=>setEmployeeForm({...employeeForm,designation:e.target.value})}/></Field>
          <Field label="Employment Status"><select value={employeeForm.employment_status||"permanent"} onChange={e=>{const next=e.target.value as "permanent"|"trainee";const wasTrainee=editingEmployee?employeeMap.get(editingEmployee)?.employment_status==="trainee":false;setEmployeeForm({...employeeForm,employment_status:next,...(next==="permanent"&&wasTrainee?{permanent_effective_date:today(),permanent_year_cl_allowance_days:10}:{})});}}><option value="permanent">Permanent</option><option value="trainee">Trainee</option></select></Field>
           {employeeForm.employment_status!=="trainee"&&<><Field label="Permanent Effective Date"><input type="date" value={employeeForm.permanent_effective_date||""} onChange={e=>setEmployeeForm({...employeeForm,permanent_effective_date:e.target.value})}/></Field><Field label="Permanent-Year C/L Allowance (Days)"><input type="number" min="0" max="10" step="0.5" value={employeeForm.permanent_year_cl_allowance_days??10} onChange={e=>setEmployeeForm({...employeeForm,permanent_year_cl_allowance_days:Number(e.target.value)})}/></Field></>}
          <Field label="Phone"><input value={employeeForm.phone||""} onChange={e=>setEmployeeForm({...employeeForm,phone:e.target.value})}/></Field>
          <Field label="Email"><input type="email" value={employeeForm.email||""} onChange={e=>setEmployeeForm({...employeeForm,email:e.target.value})}/></Field>
          <Field label="Joining "><input type="date" value={employeeForm.joining_date||""} onChange={e=>setEmployeeForm({...employeeForm,joining_date:e.target.value})}/></Field>
          <Field label="Emergency Contact"><input value={employeeForm.emergency_contact||""} onChange={e=>setEmployeeForm({...employeeForm,emergency_contact:e.target.value})}/></Field>
        </div><label className="checkline"><input type="checkbox" checked={employeeForm.is_active!==false} onChange={e=>setEmployeeForm({...employeeForm,is_active:e.target.checked})}/> Active Employee</label><div className="modal-actions"><button type="button" onClick={()=>setShowEmployeeForm(false)}>Cancel</button><button className="primary" disabled={busy}>Save</button></div></form></div>}
      </>}</>}
      {tab==="leave-dashboard"&&canSeeAll&&<section className="leave-dashboard-page"><div className="panel"><div className="leave-report-heading"><div><h3>Annual Leave & Attendance Dashboard</h3><p className="muted">Yearly employee-wise C/L, O/L, S/L, Present and OT records. Permanent employees receive 10 days by default; the HR-set allowance applies only in the year they become Permanent.</p></div><div className="leave-report-filters"><Field label="Year"><select value={leaveDashboardYear} onChange={e=>setLeaveDashboardYear(Number(e.target.value))}>{Array.from({length:15},(_,i)=>new Date().getFullYear()-7+i).map(y=><option key={y} value={y}>{y}</option>)}</select></Field><Field label="Sort by"><select value={leaveDashboardSort} onChange={e=>setLeaveDashboardSort(e.target.value)}><option value="casual-used">C/L Used</option><option value="casual-left">C/L Remaining</option><option value="official">O/L Used</option><option value="present">Present Days</option><option value="overtime">OT Hours</option></select></Field><Field label="Order"><select value={leaveDashboardOrder} onChange={e=>setLeaveDashboardOrder(e.target.value)}><option value="desc">High to Low</option><option value="asc">Low to High</option></select></Field></div></div><div className="leave-dashboard-summary"><button type="button" className={"leave-summary-card "+(leaveDashboardFilter==="all"?"selected":"")} onClick={()=>setLeaveDashboardFilter("all")}><span>Employees</span><b>{leaveDashboardRows.length}</b><small>Show all</small></button><button type="button" className={"leave-summary-card "+(leaveDashboardFilter==="cl-exhausted"?"selected":"")} onClick={()=>setLeaveDashboardFilter("cl-exhausted")}><span>C/L Exhausted</span><b className="danger-number">{leaveDashboardRows.filter(row=>row.employee.employment_status!=="trainee"&&row.casualAllowance>0&&row.casualLeft<=0).length}</b><small>View employees</small></button><button type="button" className={"leave-summary-card "+(leaveDashboardFilter==="cl-left"?"selected":"")} onClick={()=>setLeaveDashboardFilter("cl-left")}><span>C/L Left</span><b className="success-number">{leaveDashboardRows.filter(row=>row.employee.employment_status!=="trainee"&&row.casualLeft>0).length}</b><small>View remaining balance</small></button><div><span>Total C/L Used</span><b>{formatLeaveUnits(leaveDashboardRows.reduce((sum,row)=>sum+row.casualHours,0))}</b></div><button type="button" className={"leave-summary-card "+(leaveDashboardFilter==="ol-used"?"selected":"")} onClick={()=>setLeaveDashboardFilter("ol-used")}><span>Total O/L Used</span><b>{formatLeaveUnits(leaveDashboardRows.reduce((sum,row)=>sum+row.officialHours,0))}</b><small>View O/L employees</small></button><div><span>Total Present</span><b>{formatLeaveUnits(leaveDashboardRows.reduce((sum,row)=>sum+row.presentDays*8,0))}</b></div><div><span>Total OT Hours</span><b>{leaveDashboardRows.reduce((sum,row)=>sum+row.otHours,0).toLocaleString("en-US")}</b></div></div><p className="leave-report-footnote">Red C/L status means the employee has used the full C/L allowance set for that year. Half-day and short-leave entries are converted using the existing attendance rules.</p></div>{leaveDashboardLoading?<div className="panel muted">Loading annual employee records…</div>:leaveDashboardError?<div className="panel notice error">Unable to load Annual Leave Dashboard: {leaveDashboardError} <button type="button" onClick={()=>setLeaveDashboardReload(value=>value+1)}>Retry</button></div>:<><div className="leave-dashboard-list-tools"><div className="leave-dashboard-filter-label"><b>{leaveDashboardFilter==="cl-left"?"Employees with C/L balance":leaveDashboardFilter==="cl-exhausted"?"Employees with exhausted C/L":leaveDashboardFilter==="ol-used"?"Employees who used O/L":"Employee leave balances"}</b><small>{leaveDashboardVisibleRows.length} employee(s) · {leaveDashboardYear}</small></div><label className="leave-dashboard-search"><Search size={17}/><input aria-label="Search employee by Control No. or name" placeholder="Search by Control No. or employee name…" value={leaveDashboardSearch} onChange={e=>setLeaveDashboardSearch(e.target.value)}/>{leaveDashboardSearch&&<button type="button" onClick={()=>setLeaveDashboardSearch("")}>Clear</button>}</label></div><div className="table-wrap leave-dashboard-table-wrap"><table><thead><tr><th>Control No.</th><th>Employee</th><th>C/L Allowance</th><th>C/L Used</th><th>C/L Remaining</th><th>O/L Used</th><th>S/L Used</th><th>Present</th><th>OT Hours</th><th>Details</th></tr></thead><tbody>{leaveDashboardVisibleRows.map(row=><tr key={row.employee.id}><td>{row.employee.employee_code}</td><td className="name-cell">{row.employee.full_name}{row.employee.employment_status==="trainee"?<span className="trainee-badge">Trainee</span>:<span className="permanent-badge">Permanent</span>}{row.employee.employment_status!=="trainee"&&row.casualAllowance>0&&row.casualLeft<=0&&<span className="cl-exhausted-badge">C/L শেষ</span>}<small>{row.employee.department||""}</small></td><td>{formatLeaveUnits(row.casualAllowance)}</td><td>{formatLeaveUnits(row.casualHours)}</td><td className={row.casualLeft<=0?"leave-balance-empty":"leave-balance-available"}>{formatLeaveUnits(row.casualLeft)}</td><td>{formatLeaveUnits(row.officialHours)}</td><td>{formatLeaveUnits(row.sickHours)}</td><td>{formatLeaveUnits(row.presentDays*8)}</td><td>{row.otHours.toLocaleString("en-US")}</td><td><small>{row.records.length} attendance records</small></td></tr>)}</tbody></table>{!leaveDashboardVisibleRows.length&&<div className="leave-dashboard-empty">No matching employees found. Check the Control No. or change the selected filter.</div>}</div></>}</section>}
      {tab==="leave-report"&&canSeeAll&&<section className="leave-report-page">
        <div className="panel">
          <div className="leave-report-heading"><div><h3>Monthly Leave Dashboard</h3><p className="muted">Choose a year and month to review every employee’s leave dates, leave type and recorded reason. Present (P) and normal holidays are excluded.</p></div><div className="leave-report-filters">
            <Field label="Year"><select value={leaveReportYear} onChange={e=>setLeaveReportYear(Number(e.target.value))}>{Array.from({length:15},(_,i)=>new Date().getFullYear()-7+i).map(y=><option key={y} value={y}>{y}</option>)}</select></Field>
            <Field label="Month"><select value={leaveReportMonth} onChange={e=>setLeaveReportMonth(Number(e.target.value))}>{MONTHS.map((m,i)=><option key={m} value={i}>{m}</option>)}</select></Field>
          </div></div>
          <div className="leave-report-summary">
            <div><span>Employees on leave</span><b>{leaveReportTotals.employees}</b></div>
            <div><span>Leave entries</span><b>{leaveReportTotals.entries}</b></div>
            <div><span>Total leave days*</span><b>{formatLeaveUnits(leaveReportTotals.days*8)}</b></div>
            <div><span>Official Leave</span><b>{formatLeaveUnits(leaveReportTotals.official*8)}</b></div>
            <div><span>Casual Leave</span><b>{formatLeaveUnits(leaveReportTotals.casualHours)}</b></div>
            <div><span>Sick Leave</span><b>{formatLeaveUnits(leaveReportTotals.sick*8)}</b></div>
            <div><span>Other Leave</span><b>{formatLeaveUnits(leaveReportTotals.other*8)}</b></div>
          </div>
          <p className="leave-report-footnote">*Half-day leave counts as 0.5 day. P1/P2 count as 1/8 and 1/4 day respectively. Entry totals show the number of dates recorded.</p>
        </div>
        {leaveReportLoading?<div className="panel muted">Loading monthly leave records…</div>:!leaveReportRows.length?<div className="panel muted">No leave entries found for {MONTHS[leaveReportMonth]} {leaveReportYear}.</div>:
        <div className="table-wrap leave-report-table-wrap"><table className="leave-report-table"><thead><tr><th>Control No.</th><th>Employee</th><th>Leave days*</th><th>O/L</th><th>C/L Used (Days + Hours)</th><th>S/L</th><th>Other</th><th>Dates · Type · Reason</th></tr></thead><tbody>
          {leaveReportRows.map(row=><tr key={row.employee.id}><td>{row.employee.employee_code}</td><td className="name-cell">{row.employee.full_name}<small>{row.employee.department||""}</small></td><td><b>{formatLeaveUnits(row.dayTotal*8)}</b><small>{row.items.length} date(s)</small></td><td>{formatLeaveUnits(((row.counts["O/L"]||0)+(row.counts["O/L2"]||0)*0.5)*8)}</td><td>{formatLeaveUnits(row.casualHours)}</td><td>{formatLeaveUnits(((row.counts["S/L"]||0)+(row.counts["S/L2"]||0)*0.5)*8)}</td><td>{formatLeaveUnits(((row.counts["H/L"]||0)+(row.counts["LL/2"]||0))*4)}</td><td><div className="leave-report-details">{row.items.map(item=>{const rawNote=(item.note||leaveReportNoteLookup.get(item.employee_id+"|"+item.attendance_date)||"").trim();const parsed=parseDailyNote(rawNote);const reason=[parsed.reason,parsed.noteText].filter(Boolean).join(" · ");return <div className="leave-report-detail" key={item.id||item.attendance_date}><b>({formatLeaveDate(item.attendance_date)})</b><span className="leave-report-code">{statusCodeLabel(item.status)} · {LABELS[item.status]||item.status}</span><span className="leave-report-reason">{reason||"Reason not recorded"}</span></div>;})}</div></td></tr>)}
        </tbody></table></div>}
      </section>}
      {tab==="leave-approval"&&canManage&&<><div className="panel"><h3>Leave Approval · November–December 2026</h3><p className="muted">Only leave and short-leave entries recorded in November and December 2026 are shown here. Verify the physical leave form before approving. Reject an entry when its required physical form was not submitted within the allowed period.</p><div className="approval-summary"><button type="button" className={approvalFilter==="pending"?"active":""} aria-pressed={approvalFilter==="pending"} onClick={()=>setApprovalFilter(approvalFilter==="pending"?"all":"pending")}><b>{approvalWindowRows.filter(a=>a.approval_status==="pending").length}</b> Pending</button><button type="button" className={approvalFilter==="rejected"?"active":""} aria-pressed={approvalFilter==="rejected"} onClick={()=>setApprovalFilter(approvalFilter==="rejected"?"all":"rejected")}><b>{approvalWindowRows.filter(a=>a.approval_status==="rejected").length}</b> Rejected</button><button type="button" className={approvalFilter==="pending-units"?"active":""} aria-pressed={approvalFilter==="pending-units"} onClick={()=>setApprovalFilter(approvalFilter==="pending-units"?"all":"pending-units")}><b>{formatLeaveUnits(approvalWindowRows.filter(a=>a.approval_status==="pending").reduce((sum,a)=>sum+leaveDayValue(a.attendance_status),0)*8)}</b> Pending Leave Units</button><button type="button" className={approvalFilter==="approved"?"active":""} aria-pressed={approvalFilter==="approved"} onClick={()=>setApprovalFilter(approvalFilter==="approved"?"all":"approved")}><b>{approvalWindowRows.filter(a=>a.approval_status==="approved").length}</b> Confirmed</button></div></div><div className="employee-list">{[...visibleApprovalRows].sort((a,b)=>{const rank=(s:string)=>s==="pending"?0:s==="approved"?1:s==="rejected"?2:3;return rank(a.approval_status)-rank(b.approval_status)||b.attendance_date.localeCompare(a.attendance_date);}).map(a=>{const emp=employeeMap.get(a.employee_id);const state=a.approval_status;return <div className="employee-row leave-approval-row" key={a.id}><div><b>{emp?.employee_code||"—"} · {emp?.full_name||"Employee"}</b><small>{a.attendance_date} · {a.attendance_status} · {LABELS[a.attendance_status]||a.attendance_status} · {LEAVE_DAY_VALUES[a.attendance_status]!==undefined?"Count: "+formatLeaveUnits(leaveDayValue(a.attendance_status)*8):"No leave debit"} · {emp?.department||"—"}</small><span className={"leave-status "+(state==="approved"?"approved":state==="rejected"?"rejected":"pending")}>{state==="approved"?"Confirmed":state==="rejected"?"Rejected — physical form not submitted":"Pending — physical form awaited"}</span></div>{state==="pending"?<div className="actions"><button className="approve" disabled={busy} onClick={()=>void reviewAttendanceApproval(a.id,"approved")}><Check/> Approve</button><button className="reject" disabled={busy} onClick={()=>void reviewAttendanceApproval(a.id,"rejected")}><X/> Reject</button></div>:state==="approved"?<LeaveApprovalMark state="approved"/>:<span className="leave-proof-mark rejected" title="Leave rejected" aria-label="Leave rejected"><X/></span>}</div>;})}{!visibleApprovalRows.length&&<div className="panel muted">{approvalFilter==="all"?"No leave entries found for November–December 2026.":approvalFilter==="pending"?"No pending entries found.":approvalFilter==="rejected"?"No rejected entries found.":approvalFilter==="approved"?"No confirmed entries found.":"No pending leave units found."}</div>}</div></>}
      {tab==="my-leave-history"&&profile.role==="staff"&&<section className="my-leave-history">
        <div className="panel">
          <div className="my-leave-heading"><div><h3>My Leave History</h3><p className="muted">All recorded leave dates, including past and current dates. Present days are not included.</p></div>
            <div className="my-leave-filters">
              <Field label="Year"><select value={myLeaveYear} onChange={e=>setMyLeaveYear(Number(e.target.value))}>{Array.from({length:10},(_,i)=>new Date().getFullYear()-5+i).map(y=><option key={y} value={y}>{y}</option>)}</select></Field>
              <Field label="Month"><select value={myLeaveMonth} onChange={e=>setMyLeaveMonth(e.target.value)}><option value="all">All Months</option>{MONTHS.map((m,i)=><option key={m} value={String(i)}>{m}</option>)}</select></Field>
            </div>
          </div>
          <div className="my-leave-count"><b>{myLeaveRows.length}</b><span>Recorded leave date(s)</span></div>
        </div>
        {myLeaveLoading?<div className="panel muted">Loading your leave history…</div>:!myLeaveRows.length?<div className="panel muted">No leave records found for the selected period.</div>:
          <div className="employee-list my-leave-list">{myLeaveRows.map(row=>{
            const raw=row.note||myLeaveNotes.find(n=>n.employee_id===row.employee_id&&n.note_date===row.attendance_date)?.note||"";
            const parsed=parseDailyNote(raw);
            const reason=[parsed.reason,parsed.noteText].filter(Boolean).join(" · ");
            return <div className="employee-row my-leave-row" key={row.id||row.attendance_date}>
              <div><b>{formatLeaveDate(row.attendance_date)} · {statusCodeLabel(row.status)}</b>
                <small>{LABELS[row.status]||row.status} · {reason||"Reason not recorded"}</small></div>
              <span className={"leave-status "+(row.status==="P1"||row.status==="P2"?"pending":"approved")}>{row.status==="P1"||row.status==="P2"?"Short Leave":"Recorded"}</span>
            </div>;
          })}</div>}
        <div className="panel my-leave-applications"><h3>Leave Applications</h3><LeaveTable leaves={leaves.filter(l=>l.employee_id===profile.employee_id)} employeeMap={employeeMap}/></div>
      </section>}
      {tab==="leaves"&&<><div className="panel"><h3>{canManage?"Leave  ":"Leave  Submit Date"}</h3>{profile.role==="staff"&&<form onSubmit={submitLeave} className="form-grid"><Field label="Leave Type"><select value={leaveForm.leave_type} onChange={e=>setLeaveForm({...leaveForm,leave_type:e.target.value})}>{["C/L","O/L","S/L","H/L"].map(s=><option key={s} value={s}>{s} · {LABELS[s]}</option>)}</select></Field><Field label="Start "><input type="date" required min={profile.role==="staff"?"2026-12-01":undefined} value={leaveForm.start_date} onChange={e=>setLeaveForm({...leaveForm,start_date:e.target.value})}/></Field><Field label="End "><input type="date" required min={profile.role==="staff"&&leaveForm.start_date<"2026-12-01"?"2026-12-01":leaveForm.start_date} value={leaveForm.end_date} onChange={e=>setLeaveForm({...leaveForm,end_date:e.target.value})}/></Field><Field label="Reason"><input value={leaveForm.reason} onChange={e=>setLeaveForm({...leaveForm,reason:e.target.value})}/></Field><button className="primary" disabled={busy}> Submit Date</button></form>}</div>
        <LeaveTable leaves={canSeeAll?leaves:leaves.filter(l=>l.employee_id===profile.employee_id)} employeeMap={employeeMap} canReview={canManage} onReview={reviewLeave}/></>}
      {tab==="calendar"&&<>{canManage&&<div className="panel"><h3>Leave / Holiday / Weekly Off Add Please</h3><form className="form-grid" onSubmit={saveEvent}><Field label=""><input type="date" required value={eventForm.event_date} onChange={e=>setEventForm({...eventForm,event_date:e.target.value})}/></Field><Field label="Type"><select value={eventForm.event_type} onChange={e=>setEventForm({...eventForm,event_type:e.target.value})}><option value="HOLIDAY">Holiday / Public Leave</option><option value="WEEKLY_OFF">Weekly Off / Weekly Off</option><option value="NOTICE">Other Notice</option></select></Field><Field label="Title"><input required value={eventForm.title} onChange={e=>setEventForm({...eventForm,title:e.target.value})}/></Field><Field label="Description"><input value={eventForm.notes} onChange={e=>setEventForm({...eventForm,notes:e.target.value})}/></Field><button className="primary" disabled={busy}><Plus/> Event Add Please</button></form><p className="muted">Adding a Holiday will mark all active employees as H. Adding a Weekly Off will mark them as W/O.</p></div>}<div className="employee-list">{events.map(ev=><div className="employee-row" key={ev.id}><div><b>{ev.event_date} · {ev.title}</b><small>{ev.event_type==="HOLIDAY"?"Holiday":ev.event_type==="WEEKLY_OFF"?"Weekly Off":"Notice"} · {ev.notes||""}</small></div>{canManage&&<button onClick={()=>void deleteEvent(ev.id)}><X/> Delete</button>}</div>)}</div></>}
      {tab==="personal"&&<PersonalWorkspace userId={profile.user_id} organizationId={profile.organization_id}/> }\n      {tab==="employees"&&<section className="profile-page">
        <div className="panel profile-panel">
          <div className="profile-page-heading"><div><h3>Employee Profile</h3><p className="muted">Keep your essential contact and emergency details up to date for office records.</p></div>{canSeeAll&&<Field label="Select Employee"><select value={activeProfileEmployeeId} onChange={e=>setSelectedProfileEmployeeId(e.target.value)}>{sortEmployees(employees).map(emp=><option key={emp.id} value={emp.id}>{emp.employee_code} · {emp.full_name}</option>)}</select></Field>}</div>
          {!activeProfileEmployee?<div className="muted">This account is not linked to an employee record. Ask the administrator to link your Control Number before creating an employee profile.</div>:<>
            <div className="profile-identity">
              <div className="profile-avatar">{profileAvatarUrl?<img src={profileAvatarUrl} alt="Employee profile"/>:<span>{activeProfileEmployee.full_name.split(/\s+/).map(part=>part[0]).slice(0,2).join("").toUpperCase()}</span>}</div>
              <div className="profile-identity-main"><h2>{activeProfileEmployee.full_name}</h2><b>Control No. {activeProfileEmployee.employee_code}</b><p>{[activeProfileEmployee.designation,activeProfileEmployee.department].filter(Boolean).join(" · ")||"Employee"}</p><small>Joining Date: {activeProfileEmployee.joining_date||"Not recorded"}</small></div>
              {(canManage||profile.role==="staff")&&<label className="profile-photo-button"><Camera size={16}/> {busy?"Please wait…":"Upload Photo"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} hidden onChange={e=>{const file=e.target.files?.[0];if(file)void uploadEmployeeAvatar(file);e.currentTarget.value="";}}/></label>}
            </div>
            <div className="profile-readonly-grid"><div><span>Work Phone</span><b>{activeProfileEmployee.phone||"Not recorded"}</b></div><div><span>Work Email</span><b>{activeProfileEmployee.email||"Not recorded"}</b></div><div><span>Department</span><b>{activeProfileEmployee.department||"Not recorded"}</b></div><div><span>Designation</span><b>{activeProfileEmployee.designation||"Not recorded"}</b></div></div>
            <div className="profile-section-title"><h4>Personal & Emergency Information</h4><span>Visible to authorized office administrators</span></div>
            <form className="form-grid profile-form" onSubmit={e=>{e.preventDefault();void saveEmployeeProfile();}}>
              <Field label="Personal Phone"><input type="tel" maxLength={20} value={profileDraft.personal_phone||""} disabled={busy||!(canManage||profile.role==="staff")} placeholder="e.g. 01XXXXXXXXX" onChange={e=>setProfileDraft({...profileDraft,personal_phone:e.target.value})}/></Field>
              <Field label="Personal Email"><input type="email" maxLength={120} value={profileDraft.personal_email||""} disabled={busy||!(canManage||profile.role==="staff")} placeholder="name@example.com" onChange={e=>setProfileDraft({...profileDraft,personal_email:e.target.value})}/></Field>
              <Field label="Emergency Contact Name"><input maxLength={100} value={profileDraft.emergency_contact_name||""} disabled={busy||!(canManage||profile.role==="staff")} onChange={e=>setProfileDraft({...profileDraft,emergency_contact_name:e.target.value})}/></Field>
              <Field label="Emergency Phone"><input type="tel" maxLength={20} value={profileDraft.emergency_phone||""} disabled={busy||!(canManage||profile.role==="staff")} placeholder="Emergency contact number" onChange={e=>setProfileDraft({...profileDraft,emergency_phone:e.target.value})}/></Field>
              <Field label="Relationship"><select value={profileDraft.emergency_relation||""} disabled={busy||!(canManage||profile.role==="staff")} onChange={e=>setProfileDraft({...profileDraft,emergency_relation:e.target.value})}><option value="">Select relationship</option>{["Spouse","Father","Mother","Brother","Sister","Son","Daughter","Other"].map(x=><option key={x}>{x}</option>)}</select></Field>
              <Field label="Blood Group"><select value={profileDraft.blood_group||""} disabled={busy||!(canManage||profile.role==="staff")} onChange={e=>setProfileDraft({...profileDraft,blood_group:e.target.value})}><option value="">Select blood group</option>{["A+","A-","B+","B-","AB+","AB-","O+","O-","Unknown"].map(x=><option key={x}>{x}</option>)}</select></Field>
              <Field label="Date of Birth"><input type="date" value={profileDraft.date_of_birth||""} disabled={busy||!(canManage||profile.role==="staff")} onChange={e=>setProfileDraft({...profileDraft,date_of_birth:e.target.value})}/></Field>
              <div className="profile-form-spacer"/>
              <Field label="Present Address"><textarea rows={2} maxLength={500} value={profileDraft.present_address||""} disabled={busy||!(canManage||profile.role==="staff")} onChange={e=>setProfileDraft({...profileDraft,present_address:e.target.value})}/></Field>
              <Field label="Permanent Address"><textarea rows={2} maxLength={500} value={profileDraft.permanent_address||""} disabled={busy||!(canManage||profile.role==="staff")} onChange={e=>setProfileDraft({...profileDraft,permanent_address:e.target.value})}/></Field>
              {(canManage||profile.role==="staff")&&<div className="profile-save-row"><span>Only you and authorized administrators can access this information.</span><button className="primary" disabled={busy}><Save size={15}/> {busy?"Saving…":"Save Profile"}</button></div>}
            </form>
          </>}
        </div>
      </section>}
      {tab==="access"&&profile.role==="super_viewer"&&<><div className="panel"><h3>Access Directory · Read Only</h3><p className="muted">Account access and assigned roles. Changes are disabled.</p></div><div className="employee-list">{users.map(u=>{const emp=employees.find(e=>e.id===u.employee_id);return <div className="employee-row" key={u.user_id}><div><b>{u.display_name||emp?.full_name||"Account"}</b><small>{emp?emp.employee_code+" · ":""}{u.role==="owner"?"Owner":u.role==="admin"?"Admin":u.role==="viewer"?"Viewer":u.role==="super_viewer"?"Super Viewer":"Employee"} · {u.password_change_required?"Password setup required":"Account active"}</small></div></div>;})}{!users.length&&<p className="muted pad">No access profiles available.</p>}</div></>}{tab==="access"&&canManage&&<><div className="panel"><h3>Access Roles</h3><p className="muted">Assign an existing account its access level. Super Viewer can view all workspace records but cannot make changes.</p><div className="employee-list">{users.map(u=><div className="employee-row" key={"role-"+u.user_id}><div><b>{u.display_name||employees.find(e=>e.id===u.employee_id)?.full_name||"Account"}</b><small>{u.user_id===profile.user_id?"Current account":u.role}</small></div><div className="actions"><select aria-label="Account role" value={roleDrafts[u.user_id]??u.role} disabled={busy||u.role==="owner"||u.user_id===profile.user_id} onChange={e=>setRoleDrafts(prev=>({...prev,[u.user_id]:e.target.value}))}><option value="staff">Employee</option><option value="viewer">Viewer</option><option value="super_viewer">Super Viewer · Read Only</option><option value="admin">Admin</option></select><button disabled={busy||u.role==="owner"||u.user_id===profile.user_id||(roleDrafts[u.user_id]??u.role)===u.role} onClick={()=>void saveUserRole(u.user_id)}>Save Role</button></div></div>)}</div></div><div className="panel"><h3>Management Read-Only Account</h3><p className="muted">Create a management login without an employee Control Number. Super Viewer can view all employee accounts and workspace records, but cannot edit attendance, leave, employee details, access roles, or backups.</p><form className="form-grid" onSubmit={createManagementAccount}><Field label="Management Name"><input value={managementName} maxLength={80} required disabled={busy} onChange={e=>setManagementName(e.target.value)} placeholder="e.g. Rumon"/></Field><Field label="Login Email"><input type="email" value={managementEmail} maxLength={160} required disabled={busy} onChange={e=>setManagementEmail(e.target.value)} placeholder="name@example.com"/></Field><div className="actions"><button className="primary" type="submit" disabled={busy}>{busy?"Please wait…":"Create Super Viewer Account"}</button></div></form><p className="muted">Temporary password: 12345678. After login, open Change Password and set a private password.</p></div><div className="panel"><h3>Employee Login Accounts</h3><p className="muted">Create login accounts for all active employees. Each employee signs in with their Control Number and temporary password 12345678. On first login, Snote requires a new password before showing any attendance information.</p><div className="actions"><button className="primary" disabled={busy} onClick={()=>void provisionEmployeeAccounts()}>{busy?"Please wait…":"Create Employee Login Accounts"}</button></div><p className="muted">Forgotten passwords can be reset here. A reset signs the employee out and requires a new password at the next login.</p></div><div className="employee-list">{sortEmployees(employees).map(emp=>{const account=users.find(u=>u.employee_id===emp.id);return <div className="employee-row" key={emp.id}><div><b>{emp.employee_code} · {emp.full_name}{clExhausted(emp.id)&&<span className="cl-exhausted-badge">C/L শেষ</span>}</b><small>{account?`Login active · ${account.password_change_required?"Password setup required":"Password set"}`:"Login not created"}</small></div><div className="actions">{account&&<button disabled={busy} onClick={()=>void resetEmployeePassword(emp.employee_code)}>Reset Password</button>}</div></div>;})}</div></>}
      {tab==="backups"&&profile.role==="super_viewer"&&<><div className="panel"><h3>Backup Records · Read Only</h3><p className="muted">Backup records are visible here. Creating, restoring, downloading, or deleting backups is disabled.</p></div><div className="employee-list">{backups.map(b=><div className="employee-row" key={b.id}><div><b>{b.file_name}</b><small>{new Date(b.created_at).toLocaleString("en-US")} · {(b.file_size/1024).toFixed(1)} KB</small></div></div>)}{!backups.length&&<p className="muted pad">No backups available.</p>}</div></>}{tab==="backups"&&canManage&&<><div className="panel"><h3>Database Backup</h3><p className="muted">Create a complete JSON backup of employees, attendance, leave, overtime, notes, and calendar records. Files are stored in private storage.</p><div className="actions"><button className="primary" disabled={busy} onClick={()=>void makeBackup()}><HardDrive/> Create Backup</button><label className="upload-btn"><Upload/> Restore Backup<input type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void restoreBackup(f);e.currentTarget.value="";}}/></label></div></div><div className="employee-list">{backups.map(b=><div className="employee-row" key={b.id}><div><b>{b.file_name}</b><small>{new Date(b.created_at).toLocaleString("en-US")} · {(b.file_size/1024).toFixed(1)} KB</small></div><div className="actions"><button onClick={()=>void downloadBackup(b.storage_path,b.file_name)}><FileDown/> Download</button><button onClick={()=>void deleteBackup(b.id,b.storage_path)}><X/> Delete</button></div></div>)}{!backups.length&&<p className="muted pad">No backups available.</p>}</div></>}
      {showPasswordChange&&<div className="modal-backdrop" onClick={()=>setShowPasswordChange(false)}><section className="modal" role="dialog" aria-modal="true" aria-label="Change password" onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>Change Password</h2><button type="button" onClick={()=>setShowPasswordChange(false)}><X/></button></div><div className="form-grid"><Field label="New Password"><input type="password" minLength={8} autoComplete="new-password" value={newAccountPassword} onChange={e=>setNewAccountPassword(e.target.value)}/></Field><Field label="Confirm New Password"><input type="password" minLength={8} autoComplete="new-password" value={confirmAccountPassword} onChange={e=>setConfirmAccountPassword(e.target.value)}/></Field></div><div className="modal-actions"><button type="button" onClick={()=>setShowPasswordChange(false)}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={()=>void changeOwnPassword()}>Save Password</button></div></section></div>}
      {noteViewer&&<div className="modal-backdrop" onClick={()=>setNoteViewer(null)}><section className="modal note-viewer" role="dialog" aria-modal="true" aria-label="Attendance note" onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>Attendance Note</h2><button type="button" onClick={()=>setNoteViewer(null)}><X/></button></div><p className="muted">{noteViewer.employee} · {noteViewer.date}</p><div className="note-viewer-text">{displayDailyNote(noteViewer.note)}</div><div className="modal-actions"><button className="primary" onClick={()=>setNoteViewer(null)}>Close</button></div></section></div>}
      {noteEditor&&<div className="modal-backdrop" onClick={()=>setNoteEditor(null)}><section className="modal note-viewer" role="dialog" aria-modal="true" aria-label="Attendance note" onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>Attendance Note</h2><button type="button" onClick={()=>setNoteEditor(null)}><X/></button></div><p className="muted">{noteEditor.employee} · {noteEditor.date}</p>{!noteEditMode?<><div className="note-view-section"><label className="note-field-label">Note</label><div className="note-viewer-text">{displayDailyNote(dailyNotes.find(n=>n.employee_id===noteEditor.employeeId&&n.note_date===noteEditor.date)?.note||"")||<span className="muted">No note has been added yet.</span>}</div></div><div className="modal-actions"><button type="button" onClick={()=>setNoteEditor(null)}>Close</button><button type="button" className="primary" onClick={()=>setNoteEditMode(true)}><Pencil size={15}/> Edit Note</button></div></>:<><div className="note-form-section"><label className="note-field-label">Note</label><textarea className="note-editor-input" rows={4} placeholder="Write note for this date..." value={draftDailyNotes[noteEditor.employeeId+"|"+noteEditor.date]??""} disabled={busy} onChange={e=>setDraftDailyNotes(prev=>({...prev,[noteEditor.employeeId+"|"+noteEditor.date]:e.target.value}))}/></div><div className="note-form-section"><label className="note-field-label" htmlFor="note-reason">Main Reason</label><select id="note-reason" className="note-reason-input" value={noteReason} disabled={busy} onChange={e=>{setNoteReason(e.target.value);setNoteSubReason("");setNoteReasonOther("");}}><option value="">Select reason</option>{NOTE_REASON_GROUPS.map(group=><option key={group.label} value={group.label}>{group.label}</option>)}</select>{!!noteReason&&<><label className="note-field-label" htmlFor="note-sub-reason">Sub Reason</label><select id="note-sub-reason" className="note-reason-input" value={noteSubReason} disabled={busy} onChange={e=>{setNoteSubReason(e.target.value);setNoteReasonOther("");}}><option value="">Select sub reason</option>{(NOTE_REASON_SUB_OPTIONS[noteReason]||[]).map(reason=><option key={reason} value={reason}>{reason}</option>)}</select>{noteSubReason.startsWith("Other")&&<input className="note-reason-input" placeholder="Write the specific reason..." value={noteReasonOther} disabled={busy} onChange={e=>setNoteReasonOther(e.target.value)}/>}</>}</div><div className="note-adjustment-box"><label className="note-adjustment-toggle"><input type="checkbox" checked={adjustmentEnabled} disabled={busy} onChange={e=>setAdjustmentEnabled(e.target.checked)}/> <b>Leave Adjustment</b></label>{adjustmentEnabled&&<><div className="note-adjustment-grid"><label><span>Leave Date</span><input type="date" value={adjustmentLeaveDate} disabled={busy} onChange={e=>setAdjustmentLeaveDate(e.target.value)}/></label><label><span>Duty Worked Date</span><input type="date" value={adjustmentDutyDate} disabled={busy} onChange={e=>setAdjustmentDutyDate(e.target.value)}/></label><label><span>Leave Duration</span><select value={adjustmentDuration} disabled={busy} onChange={e=>setAdjustmentDuration(e.target.value)}><option value="1">1 Hour · Short Leave</option><option value="2">2 Hours · Short Leave</option><option value="4">Half Day · 4 Hours</option><option value="8">Full Day · 8 Hours</option></select></label></div><div className="note-adjustment-preview"><b>Generated Note Preview</b><p>{adjustmentSentence(employeeMap.get(noteEditor.employeeId)?.full_name||noteEditor.employee,employeeMap.get(noteEditor.employeeId)?.employee_code||"",adjustmentLeaveDate,adjustmentDutyDate,adjustmentDuration)||"Select both dates to generate the adjustment note."}</p></div></>}</div><div className="modal-actions"><button type="button" onClick={()=>{setNoteEditMode(false);setNoteEditor(null);}}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={()=>void saveDailyNote(noteEditor.employeeId,noteEditor.date)}>Save Note</button></div></>}</section></div>}
      <footer>Employee Attendance System · Secure access · Secure Attendance Workspace · Developed by Shovo Sarker</footer>
    </main>
  </div>;
}
function LeaveTable({leaves,employeeMap,canReview=false,onReview}:{leaves:Leave[];employeeMap:Map<string,Employee>;canReview?:boolean;onReview?:(id:string,status:string)=>void}){
  if(!leaves.length)return <div className="panel muted">No leave records available.</div>;
  return <div className="employee-list">{leaves.map(l=><div className="employee-row leave-row" key={l.id}><div><b>{employeeMap.get(l.employee_id)?.full_name||"Employee"} · {l.leave_type}</b><small>{formatLeaveDate(l.start_date)} → {formatLeaveDate(l.end_date)} · {l.reason||"Reason provided available"} · <span className={"leave-status "+l.status}>{l.status==="pending"?"Pending":l.status==="approved"?"Approved":"Rejected"}</span></small></div>{canReview&&l.status==="pending"&&<div className="actions"><button className="approve" onClick={()=>onReview?.(l.id,"approved")}><Check/> Approve</button><button className="reject" onClick={()=>onReview?.(l.id,"rejected")}><X/> Reject</button></div>}</div>)}</div>;
}
