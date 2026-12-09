'use client';
import {useState} from 'react';
import type {FormEvent} from 'react';
import {Plus,Printer} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Switch} from '@/components/ui/switch';
import {api,Busy,Empty,Field,SelectField} from './ui';
import type {Organisation,Workspace} from '@/lib/models';

const ordinal=(n:number)=>`${n}${n===1?'st':n===2?'nd':n===3?'rd':'th'} floor`;
const STANDARD_FLOORS=['Ground floor',...Array.from({length:10},(_,i)=>ordinal(i+1)),'Outdoor'];
const OTHER='other',same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
const byName=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});

/** The floor list: ground to 10th and Outdoor, spelt as the building already spells them, then the building's other floor names. */
export function floorChoices(used:string[]){
 const names=used.map(floor=>floor.trim()).filter((floor,index,all)=>floor&&all.findIndex(other=>same(other,floor))===index);
 return [...STANDARD_FLOORS.map(floor=>names.find(name=>same(name,floor))??floor),...names.filter(name=>!STANDARD_FLOORS.some(floor=>same(floor,name))).sort(byName)];
}

type Props={org:Organisation;workspace:Workspace;onAdded:()=>Promise<void>;onPrint:(building:string,rooms:string[])=>void};
/** Locations → Add rooms: an admin surveys a building floor by floor, adds each room and prints its QR code. */
export default function RoomSurvey({org,workspace,onAdded,onPrint}:Props){
 const [building,setBuilding]=useState(''),[floor,setFloor]=useState(STANDARD_FLOORS[0]),[otherFloor,setOtherFloor]=useState(''),[room,setRoom]=useState(''),[secluded,setSecluded]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[added,setAdded]=useState<{id:string;name:string;floor:string}|null>(null);
 const place=workspace.buildings.find(b=>b.id===building)??workspace.buildings[0];
 if(!place)return <section className="room-survey"><Empty title="Add a building first">Rooms belong to a building. Add the building below, with its location, then add its rooms here.</Empty></section>;
 const floors=floorChoices(workspace.locations.filter(l=>l.building_id===place.id).map(l=>l.floor));
 const picked=floor===OTHER?OTHER:floors.find(choice=>same(choice,floor))??floors[0];
 const typed=otherFloor.trim().replace(/\s+/g,' '),onFloor=picked===OTHER?floors.find(choice=>same(choice,typed))??typed:picked;
 const rooms=onFloor?workspace.locations.filter(l=>l.building_id===place.id&&same(l.floor,onFloor)).sort((a,b)=>byName(a.name,b.name)):[];
 const siteName=(id:string)=>workspace.sites.find(s=>s.id===id)?.name;
 const moveTo=(change:()=>void)=>{change();setAdded(null);setError('');};
 async function add(event:FormEvent){
  event.preventDefault();const name=room.trim().replace(/\s+/g,' ');if(!place||!onFloor||!name||busy)return;
  if(rooms.some(r=>same(r.name,name)))return setError(`${place.name}, ${onFloor} already has ${name}.`);
  setBusy(true);setError('');setAdded(null);
  try{const result=await api<{id?:string}>('add_location',{orgId:org.id,buildingId:place.id,floor:onFloor,name,private:secluded});await onAdded();setAdded(result.id?{id:result.id,name,floor:onFloor}:null);setRoom('');setSecluded(false);}
  catch(caught){setError((caught as Error).message);}finally{setBusy(false);}
 }
 return <section className="room-survey" aria-labelledby="room-survey-title">
  <div className="room-survey-head"><h2 id="room-survey-title">Add rooms</h2><p className="muted">Choose the building and floor, then add each room as you survey it. Every room can have a QR code by its door.</p></div>
  <form className="room-survey-form" onSubmit={add}>
   <SelectField label="Building" value={place.id} onChange={value=>moveTo(()=>setBuilding(value))} options={workspace.buildings.map(b=>({value:b.id,label:workspace.sites.length>1&&siteName(b.site_id)?`${b.name} (${siteName(b.site_id)})`:b.name}))}/>
   <SelectField label="Floor" value={picked} onChange={value=>moveTo(()=>setFloor(value))} options={[...floors.map(choice=>({value:choice,label:choice})),{value:OTHER,label:'Other floor or area…'}]}/>
   {picked===OTHER&&<Field label="Floor or area name" value={otherFloor} onChange={value=>moveTo(()=>setOtherFloor(value))} placeholder="e.g. Basement or Terrace" required maxLength={80}/>}
   <Field label="Room number or name" value={room} onChange={value=>{setRoom(value);setError('');}} placeholder="e.g. BSN 301 or Charles Babbage Lab" required maxLength={120}/>
   <div className="room-survey-actions">
    <div className="switch-row"><div><strong>Private area</strong><p className="body-copy">For washrooms and similar rooms: only the reporter and staff see their complaints.</p></div><Switch checked={secluded} onCheckedChange={setSecluded} aria-label="Private area"/></div>
    <Button type="submit" disabled={busy||!onFloor||!room.trim()}>{busy?<Busy/>:<Plus aria-hidden="true"/>}Add room</Button>
   </div>
  </form>
  {error&&<div role="alert" className="error-box">{error}</div>}
  {added&&<div className="notice room-survey-added" role="status"><span>Added <b>{added.name}</b> to {place.name}, {added.floor}.</span><Button type="button" size="sm" onClick={()=>onPrint(place.id,[added.id])}><Printer aria-hidden="true"/>Print its QR code</Button></div>}
  <div className="room-survey-list">
   <h3>{place.name}, {onFloor||'no floor chosen'}: {rooms.length} {rooms.length===1?'room':'rooms'}</h3>
   {rooms.length?<ul>{rooms.map(r=><li key={r.id}><span><b>{r.name}</b>{!!r.private&&<small className="muted">Private</small>}</span><Button type="button" variant="ghost" size="sm" onClick={()=>onPrint(place.id,[r.id])}><Printer aria-hidden="true"/>Print QR code</Button></li>)}</ul>:<p className="muted">No rooms on this floor yet.</p>}
   {rooms.length>1&&<Button type="button" variant="outline" onClick={()=>onPrint(place.id,rooms.map(r=>r.id))}><Printer aria-hidden="true"/>Print all {rooms.length} on this floor</Button>}
  </div>
 </section>;
}
