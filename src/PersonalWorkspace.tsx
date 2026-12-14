"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, Bell, BookOpen, CalendarDays, Check, ChevronRight, NotebookPen, Plus, Trash2, Utensils, X } from "lucide-react";

type Food = { id:string; name:string; price:number; unit:string };
type BillLine = { id:string; date:string; foodId:string; quantity:number; remarks:string; unitPrice?:number };
type CouponCredit = { id:string; date:string; couponType:string; amount:number; remarks:string };
type Note = { id:string; title:string; body:string; updatedAt:string };
type Reminder = { id:string; title:string; dueAt:string; done:boolean };
type PersonalData = { foods:Food[]; lines:BillLine[]; couponCredits:CouponCredit[]; notes:Note[]; reminders:Reminder[] };
const defaultFoods:Food[] = [
  {id:"roti",name:"Roti",price:13,unit:"piece"},
  {id:"daal",name:"Daal",price:20,unit:"serving"},
  {id:"sobji",name:"Sobji",price:20,unit:"serving"}
];
const makeId=()=>Math.random().toString(36).slice(2,10);
const monthKey=(d:Date)=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
const readData=(key:string):PersonalData=>{
  try{const raw=localStorage.getItem(key);if(raw){const value=JSON.parse(raw);return {foods:Array.isArray(value.foods)?value.foods:defaultFoods,lines:Array.isArray(value.lines)?value.lines.map((line:BillLine)=>({...line,unitPrice:line.unitPrice??(value.foods||defaultFoods).find((food:Food)=>food.id===line.foodId)?.price??0})):[],couponCredits:Array.isArray(value.couponCredits)?value.couponCredits:[],notes:Array.isArray(value.notes)?value.notes:[],reminders:Array.isArray(value.reminders)?value.reminders:[]};}}catch{}
  return {foods:defaultFoods,lines:[],couponCredits:[],notes:[],reminders:[]};
};
const money=(n:number)=>"৳"+n.toLocaleString("en-BD",{maximumFractionDigits:2});
function DailyCouponEntry({date,credits,onAdd,onRemove}:{date:string;credits:CouponCredit[];onAdd:(date:string,type:string,amount:number,remarks:string)=>void;onRemove:(id:string)=>void}){
  const [type,setType]=useState("Tea Coupon"),[amount,setAmount]=useState(""),[remarks,setRemarks]=useState("");
  const submit=(e:FormEvent)=>{e.preventDefault();const value=type==="Tea Coupon"?60:type==="Milk Coupon"?40:Number(amount);if(!Number.isFinite(value)||value<=0)return;onAdd(date,type,value,remarks.trim());setAmount("");setRemarks("");};
  return <div className="daily-coupon-entry">
    <div className="daily-coupon-existing">{credits.map(item=><span className="daily-coupon-chip" key={item.id}><b>{item.couponType}</b> + {money(item.amount)}{item.remarks&&<small>{item.remarks}</small>}<button type="button" title="Remove coupon entry" onClick={()=>onRemove(item.id)}><X size={12}/></button></span>)}{!credits.length&&<span className="daily-coupon-empty">No coupon</span>}</div>
    <form className="daily-coupon-form" onSubmit={submit}>
      <select aria-label="Coupon type" value={type} onChange={e=>setType(e.target.value)}><option>Tea Coupon</option><option>Milk Coupon</option><option>Other Coupon</option></select>
      {type==="Other Coupon"?<input aria-label="Coupon amount" type="number" min="0.01" step="0.01" placeholder="Amount ৳" value={amount} onChange={e=>setAmount(e.target.value)} required/>:<span className="daily-coupon-fixed">{money(type==="Tea Coupon"?60:40)} fixed</span>}
      <input aria-label="Coupon remarks" placeholder="Remarks (optional)" value={remarks} onChange={e=>setRemarks(e.target.value)}/>
      <button className="personal-primary" type="submit"><Plus size={13}/> Add Coupon</button>
    </form>
  </div>;
}
function daysOf(month:string){const [y,m]=month.split("-").map(Number);return new Date(y,m,0).getDate();}

export default function PersonalWorkspace({userId,organizationId}:{userId:string;organizationId:string}){
  const storageKey="snote:personal:v1:"+organizationId+":"+userId;
  const [data,setData]=useState<PersonalData>({foods:defaultFoods,lines:[],couponCredits:[],notes:[],reminders:[]});
  const [loaded,setLoaded]=useState(false);
  const [view,setView]=useState<"home"|"notes"|"reminders"|"canteen">("home");
  const [month,setMonth]=useState(monthKey(new Date()));
  const [foodName,setFoodName]=useState("");
  const [foodPrice,setFoodPrice]=useState(""),[foodUnit,setFoodUnit]=useState("serving");
  const [showFoodManager,setShowFoodManager]=useState(false);
  const [couponDate,setCouponDate]=useState(new Date().toISOString().slice(0,10));
  const [couponType,setCouponType]=useState("Tea Coupon");
  const [couponAmount,setCouponAmount]=useState("");
  const [couponRemarks,setCouponRemarks]=useState("");
  const [noteTitle,setNoteTitle]=useState(""),[noteBody,setNoteBody]=useState("");
  const [reminderTitle,setReminderTitle]=useState(""),[reminderDue,setReminderDue]=useState("");
  const [editingNote,setEditingNote]=useState<string|null>(null);
  useEffect(()=>{setData(readData(storageKey));setLoaded(true);},[storageKey]);
  useEffect(()=>{if(loaded)localStorage.setItem(storageKey,JSON.stringify(data));},[data,loaded,storageKey]);
  const days=useMemo(()=>Array.from({length:daysOf(month)},(_,i)=>month+"-"+String(i+1).padStart(2,"0")),[month]);
  const monthLines=data.lines.filter(line=>line.date.startsWith(month));
  const lineTotal=(line:BillLine)=>Math.max(0,Number(line.quantity)||0)*(line.unitPrice??(data.foods.find(f=>f.id===line.foodId)?.price||0));
  const monthTotal=monthLines.reduce((sum,line)=>sum+lineTotal(line),0);
  const monthCredits=data.couponCredits.filter(item=>item.date.startsWith(month));
  const couponTotal=monthCredits.reduce((sum,item)=>sum+Math.max(0,Number(item.amount)||0),0);
  const netTotal=monthTotal-couponTotal;
  const open=(next:typeof view)=>setView(next);
  const changeLine=(date:string,id:string,field:"foodId"|"quantity"|"remarks",value:string)=>{
    setData(prev=>{
      const exists=prev.lines.some(line=>line.id===id);
      const selected=prev.foods.find(food=>food.id===value);
      const base=exists?prev.lines.map(line=>line.id===id?{...line,[field]:field==="quantity"?Math.max(0,Number(value)||0):value,...(field==="foodId"?{unitPrice:selected?.price??0}:{})}:line):[...prev.lines,{id,date,foodId:field==="foodId"?value:"",quantity:field==="quantity"?Math.max(0,Number(value)||1):1,remarks:field==="remarks"?value:"",unitPrice:field==="foodId"?(selected?.price??0):undefined}];
      return {...prev,lines:base};
    });
  };
  const addLine=(date:string)=>setData(prev=>({...prev,lines:[...prev.lines,{id:makeId(),date,foodId:"",quantity:1,remarks:""}]}));
  const addCouponCredit=(date:string,couponType:string,amount:number,remarks:string)=>setData(prev=>({...prev,couponCredits:[...prev.couponCredits,{id:makeId(),date,couponType,amount:couponType==="Tea Coupon"?60:couponType==="Milk Coupon"?40:amount,remarks}]}));
  const removeCouponCredit=(id:string)=>setData(prev=>({...prev,couponCredits:prev.couponCredits.filter(item=>item.id!==id)}));
  const removeLine=(id:string)=>setData(prev=>({...prev,lines:prev.lines.filter(line=>line.id!==id)}));
  const addFood=(e:FormEvent)=>{e.preventDefault();const name=foodName.trim(),price=Number(foodPrice);if(!name||!Number.isFinite(price)||price<0)return;if(data.foods.some(food=>food.name.trim().toLowerCase()===name.toLowerCase())){window.alert("This food already exists. Edit its price in the food list instead of adding it again.");return;}setData(prev=>({...prev,foods:[...prev.foods,{id:makeId(),name,price,unit:foodUnit}]}));setFoodName("");setFoodPrice("");};
  const updateFood=(id:string,field:"name"|"price"|"unit",value:string)=>setData(prev=>({...prev,foods:prev.foods.map(food=>food.id===id?{...food,[field]:field==="price"?Math.max(0,Number(value)||0):value}:food)}));
  const removeFood=(id:string)=>{if(data.lines.some(line=>line.foodId===id)){window.alert("This food is used in a bill. Remove its bill entries first.");return;}setData(prev=>({...prev,foods:prev.foods.filter(food=>food.id!==id)}));};
  const saveNote=(e:FormEvent)=>{e.preventDefault();if(!noteTitle.trim())return;setData(prev=>({...prev,notes:editingNote?prev.notes.map(n=>n.id===editingNote?{...n,title:noteTitle.trim(),body:noteBody,updatedAt:new Date().toISOString()}:n):[{id:makeId(),title:noteTitle.trim(),body:noteBody,updatedAt:new Date().toISOString()},...prev.notes]}));setNoteTitle("");setNoteBody("");setEditingNote(null);};
  const startEdit=(note:Note)=>{setEditingNote(note.id);setNoteTitle(note.title);setNoteBody(note.body);setView("notes");};
  const saveReminder=(e:FormEvent)=>{e.preventDefault();if(!reminderTitle.trim()||!reminderDue)return;setData(prev=>({...prev,reminders:[{id:makeId(),title:reminderTitle.trim(),dueAt:reminderDue,done:false},...prev.reminders]}));setReminderTitle("");setReminderDue("");};
  const title=view==="canteen"?"My Canteen Bill":view==="notes"?"My Notes":view==="reminders"?"My Reminders":"Personal";
  return <section className="personal-workspace">
    <div className="personal-heading">
      <div><p className="personal-eyebrow">PRIVATE WORKSPACE</p><h1>{title}</h1><p>Notes, reminders and your everyday personal accounts.</p></div>
      {view!=="home"&&<button className="personal-back" onClick={()=>open("home")}><ArrowLeft size={16}/> Personal Home</button>}
    </div>
    {view==="home"&&<div className="personal-grid">
      <button className="personal-card" onClick={()=>open("canteen")}><span className="personal-card-icon"><Utensils/></span><span><b>My Canteen Bill</b><small>Daily food entries and monthly totals</small></span><ChevronRight/></button>
      <button className="personal-card" onClick={()=>open("notes")}><span className="personal-card-icon"><NotebookPen/></span><span><b>My Notes</b><small>Save personal notes and useful information</small></span><ChevronRight/></button>
      <button className="personal-card" onClick={()=>open("reminders")}><span className="personal-card-icon"><Bell/></span><span><b>My Reminders</b><small>Keep track of important dates and tasks</small></span><ChevronRight/></button>
      <div className="personal-welcome"><BookOpen/><div><b>Your personal space</b><p>More personal accounts and tools can be added here later.</p></div></div>
    </div>}
    {view==="canteen"&&<>
      <div className="canteen-summary canteen-summary-wide"><div><span>Food Bill</span><b>{money(monthTotal)}</b></div><div><span>Coupon Deposits / Credits</span><b className="credit-amount">− {money(couponTotal)}</b></div><div className="canteen-grand-total"><span>{netTotal>0?"Net Payable":netTotal<0?"Advance / Refund Balance":"Net Bill"}</span><b>{money(Math.abs(netTotal))}{netTotal<0?" Advance":""}</b></div><div><span>Food Entries</span><b>{monthLines.length}</b></div></div>
      <div className="canteen-toolbar"><label>Month & Year<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><button className="personal-secondary" onClick={()=>setShowFoodManager(v=>!v)}>{showFoodManager?"Hide food list":"Manage food & prices"}</button><button className="personal-secondary" onClick={()=>window.print()}>Print Bill</button><span className="canteen-net-hint">Food bill − coupon deposits = net bill</span></div>
      {showFoodManager&&<div className="personal-panel food-manager"><div className="personal-panel-title"><div><h2>Food list & prices</h2><p>Set a price once. It fills automatically in the bill.</p></div></div>
        <div className="food-list">{data.foods.map(food=><div className="food-row" key={food.id}><input aria-label="Food name" value={food.name} onChange={e=>updateFood(food.id,"name",e.target.value)}/><label>৳ <input aria-label="Unit price" type="number" min="0" step="0.5" value={food.price} onChange={e=>updateFood(food.id,"price",e.target.value)}/></label><input aria-label="Unit" value={food.unit} onChange={e=>updateFood(food.id,"unit",e.target.value)}/><button title="Remove food" onClick={()=>removeFood(food.id)}><Trash2 size={15}/></button></div>)}</div>
        <form className="add-food-form" onSubmit={addFood}><input placeholder="New food name" value={foodName} onChange={e=>setFoodName(e.target.value)} required/><input type="number" min="0" step="0.5" placeholder="Price ৳" value={foodPrice} onChange={e=>setFoodPrice(e.target.value)} required/><select value={foodUnit} onChange={e=>setFoodUnit(e.target.value)}><option value="piece">piece</option><option value="serving">serving</option><option value="plate">plate</option><option value="cup">cup</option></select><button className="personal-primary"><Plus size={15}/> Add food</button></form>
      </div>}
      <div className="personal-panel canteen-table-panel"><div className="personal-panel-title"><div><h2>Daily food & coupon register</h2><p>Enter food and coupon deposits together under the same date.</p></div></div>
        <div className="personal-table-wrap"><table className="canteen-table"><thead><tr><th>Date</th><th>Food</th><th>Quantity</th><th>Unit Price</th><th>Amount</th><th>Remarks</th><th></th></tr></thead><tbody>
          {days.map(date=>{const rows=monthLines.filter(line=>line.date===date);const shown=rows.length?rows:[{id:"new-"+date,date,foodId:"",quantity:1,remarks:""}];const dayCoupons=monthCredits.filter(item=>item.date===date);return <>{shown.map((line,index)=><tr key={line.id}><td className="canteen-date">{index===0?<><b>{Number(date.slice(8,10))}</b><small>{new Date(date+"T00:00:00").toLocaleDateString("en-US",{weekday:"short"})}</small></>:<span className="same-date">↳</span>}</td><td><select value={line.foodId} onChange={e=>changeLine(date,line.id,"foodId",e.target.value)}><option value="">Select food</option>{data.foods.map(food=><option key={food.id} value={food.id}>{food.name}</option>)}</select></td><td><input className="quantity-input" type="number" min="0" step="0.5" value={line.quantity} onChange={e=>changeLine(date,line.id,"quantity",e.target.value)}/></td><td>{line.foodId?money(line.unitPrice??(data.foods.find(f=>f.id===line.foodId)?.price||0)):"—"}</td><td className="amount-cell">{line.foodId?money(lineTotal(line)):"—"}</td><td><input className="remarks-input" value={line.remarks} onChange={e=>changeLine(date,line.id,"remarks",e.target.value)} placeholder="Remarks"/></td><td className="canteen-actions">{rows.length>0&&<button title="Remove entry" onClick={()=>removeLine(line.id)}><X size={14}/></button>}{index===shown.length-1&&<button title="Add another food for this date" onClick={()=>addLine(date)}><Plus size={15}/></button>}</td></tr>)}<tr key={"coupon-"+date} className="daily-coupon-row"><td colSpan={7}><div className="daily-coupon-label">Daily Coupon Entry · {Number(date.slice(8,10))} {new Date(date+"T00:00:00").toLocaleDateString("en-US",{month:"short"})}</div><DailyCouponEntry date={date} credits={dayCoupons} onAdd={addCouponCredit} onRemove={removeCouponCredit}/></td></tr></>;})}
        </tbody></table></div>
      </div>
    </>}
    {view==="notes"&&<div className="personal-two-col"><div className="personal-panel"><div className="personal-panel-title"><div><h2>{editingNote?"Edit note":"Create a note"}</h2><p>Write down anything you want to keep.</p></div></div><form className="personal-form" onSubmit={saveNote}><label>Title<input value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} placeholder="Note title" required/></label><label>Note<textarea rows={5} value={noteBody} onChange={e=>setNoteBody(e.target.value)} placeholder="Write your note here..."/></label><div className="personal-form-actions"><button className="personal-primary"><Check size={15}/> Save note</button>{editingNote&&<button type="button" className="personal-secondary" onClick={()=>{setEditingNote(null);setNoteTitle("");setNoteBody("");}}>Cancel</button>}</div></form></div><div className="personal-panel"><div className="personal-panel-title"><div><h2>Saved notes</h2><p>{data.notes.length} notes</p></div></div><div className="personal-record-list">{data.notes.map(note=><article key={note.id}><div><b>{note.title}</b><small>{new Date(note.updatedAt).toLocaleString("en-GB")}</small><p>{note.body||"No additional details."}</p></div><div><button onClick={()=>startEdit(note)} title="Edit"><NotebookPen size={15}/></button><button onClick={()=>setData(prev=>({...prev,notes:prev.notes.filter(n=>n.id!==note.id)}))} title="Delete"><Trash2 size={15}/></button></div></article>)}{!data.notes.length&&<p className="personal-empty">No notes yet.</p>}</div></div></div>}
    {view==="reminders"&&<><div className="personal-panel daybell-download-panel"><div className="personal-panel-title"><div><h2>DayBell Reminder App</h2><p>Check for the latest Android app version and update DayBell. Your reminders and app data stay in place when you update without uninstalling.</p><small>Installed release: v1.0.2 · Latest release: v1.0.3</small></div><a className="personal-primary" href="/personal/daybell">Check for updates</a></div></div><div className="personal-two-col"><div className="personal-panel"><div className="personal-panel-title"><div><h2>New reminder</h2><p>Set a date and time for something important.</p></div></div><form className="personal-form" onSubmit={saveReminder}><label>Reminder<input value={reminderTitle} onChange={e=>setReminderTitle(e.target.value)} placeholder="What should you remember?" required/></label><label>Date & time<input type="datetime-local" value={reminderDue} onChange={e=>setReminderDue(e.target.value)} required/></label><button className="personal-primary"><Plus size={15}/> Add reminder</button></form></div><div className="personal-panel"><div className="personal-panel-title"><div><h2>Reminder list</h2><p>{data.reminders.filter(r=>!r.done).length} pending</p></div></div><div className="personal-record-list">{data.reminders.map(reminder=><article key={reminder.id} className={reminder.done?"is-done":""}><div><b>{reminder.title}</b><small><CalendarDays size={13}/> {new Date(reminder.dueAt).toLocaleString("en-GB")}</small></div><div><button title={reminder.done?"Mark pending":"Mark complete"} onClick={()=>setData(prev=>({...prev,reminders:prev.reminders.map(r=>r.id===reminder.id?{...r,done:!r.done}:r)}))}><Check size={15}/></button><button title="Delete" onClick={()=>setData(prev=>({...prev,reminders:prev.reminders.filter(r=>r.id!==reminder.id)}))}><Trash2 size={15}/></button></div></article>)}{!data.reminders.length&&<p className="personal-empty">No reminders yet.</p>}</div></div></div></>}
  </section>;
}
