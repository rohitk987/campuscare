'use client';
import {useState} from 'react';
import type {FormEvent} from 'react';
import {Plus,Printer} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Switch} from '@/components/ui/switch';
import {api,Busy,Field,SelectField} from './ui';
import {CAMPUS_BUILDINGS,campusBuildingNamed,sameText} from '@/lib/campus';
import type {CampusBuilding} from '@/lib/campus';
import {distance} from '@/lib/domain';
import type {Organisation,Workspace} from '@/lib/models';

const byName=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});

/** A building's fixed floors, then any other floor its saved rooms already use, so those rooms still show. */
export function floorChoices(fixed:readonly string[],used:string[]){
 const others=used.map(floor=>floor.trim()).filter((floor,index,all)=>floor&&!fixed.some(choice=>sameText(choice,floor))&&all.findIndex(other=>sameText(other,floor))===index);
 return [...fixed,...others.sort(byName)];
}
/** The saved building for a fixed campus building, matched by its name or another name it goes by. */
export function savedBuilding(workspace:Workspace,campus:CampusBuilding){return workspace.buildings.find(building=>campusBuildingNamed(building.name)?.key===campus.key);}
/** Where a campus building is set up: the site whose circle holds its centre, otherwise the first site. */
export function siteForBuilding(workspace:Workspace,campus:CampusBuilding){
 return workspace.sites.find(site=>site.latitude!=null&&site.longitude!=null&&distance({latitude:site.latitude,longitude:site.longitude},campus)<=site.radius)??workspace.sites[0];
}

type Props={org:Organisation;workspace:Workspace;onAdded:()=>Promise<void>;onPrint:(building:string,rooms:string[])=>void};
/** Locations → Add rooms: the campus buildings and their floors are fixed; an admin adds each room and prints its QR code. */
export default function RoomSurvey({org,workspace,onAdded,onPrint}:Props){
 const [building,setBuilding]=useState(CAMPUS_BUILDINGS[0].key),[floor,setFloor]=useState(''),[room,setRoom]=useState(''),[secluded,setSecluded]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[added,setAdded]=useState<{id:string;building:string;name:string;floor:string}|null>(null);
 const campus=CAMPUS_BUILDINGS.find(choice=>choice.key===building)??CAMPUS_BUILDINGS[0],place=savedBuilding(workspace,campus);
 const floors=floorChoices(campus.floors,place?workspace.locations.filter(l=>l.building_id===place.id).map(l=>l.floor):[]);
 const onFloor=floors.find(choice=>sameText(choice,floor))??floors[0];
 const rooms=place?workspace.locations.filter(l=>l.building_id===place.id&&sameText(l.floor,onFloor)).sort((a,b)=>byName(a.name,b.name)):[];
 const moveTo=(change:()=>void)=>{change();setAdded(null);setError('');};
 async function add(event:FormEvent){
  event.preventDefault();const name=room.trim().replace(/\s+/g,' ');if(!name||busy)return;
  if(rooms.some(r=>sameText(r.name,name)))return setError(`${campus.name}, ${onFloor} already has ${name}.`);
  const site=place?undefined:siteForBuilding(workspace,campus);
  if(!place&&!site)return setError('Add the campus site under Locations first.');
  setBusy(true);setError('');setAdded(null);let setUp=false;
  try{
   // A campus building that isn't set up yet is added at its place on the campus map, then the room goes under it.
   let buildingId=place?.id;
   if(!buildingId&&site){const made=await api<{id?:string}>('save_building',{orgId:org.id,siteId:site.id,name:campus.name,latitude:campus.latitude,longitude:campus.longitude,radius:campus.radius});setUp=true;buildingId=made.id;}
   if(!buildingId)throw new Error(`${campus.name} was set up. Add the room again.`);
   const result=await api<{id?:string}>('add_location',{orgId:org.id,buildingId,floor:onFloor,name,private:secluded});
   await onAdded();setAdded(result.id?{id:result.id,building:buildingId,name,floor:onFloor}:null);setRoom('');setSecluded(false);
  }catch(caught){if(setUp)await onAdded().catch(()=>undefined);setError((caught as Error).message);}finally{setBusy(false);}
 }
 return <section className="room-survey" aria-labelledby="room-survey-title">
  <div className="room-survey-head"><h2 id="room-survey-title">Add rooms</h2><p className="muted">Choose the building and floor, add each room by its number or name, and print its QR code for the door.</p></div>
  <form className="room-survey-form" onSubmit={add}>
   <SelectField label="Building" value={campus.key} onChange={value=>moveTo(()=>setBuilding(value))} options={CAMPUS_BUILDINGS.map(choice=>({value:choice.key,label:choice.name}))}/>
   <SelectField label="Floor" value={onFloor} onChange={value=>moveTo(()=>setFloor(value))} options={floors.map(choice=>({value:choice,label:choice}))}/>
   <Field label="Room number or name" value={room} onChange={value=>{setRoom(value);setError('');}} placeholder="e.g. 301 or Charles Babbage Lab" required maxLength={120}/>
   <div className="room-survey-actions">
    <div className="switch-row"><div><strong>Private area</strong><p className="body-copy">For washrooms, hostel rooms and the like: only the reporter and staff see their complaints.</p></div><Switch checked={secluded} onCheckedChange={setSecluded} aria-label="Private area"/></div>
    <Button type="submit" disabled={busy||!room.trim()}>{busy?<Busy/>:<Plus aria-hidden="true"/>}Add room</Button>
   </div>
  </form>
  {!place&&<p className="footnote">{campus.name} isn’t set up yet. Adding its first room sets it up at its place on the campus map; you can adjust that under Locations.</p>}
  {error&&<div role="alert" className="error-box">{error}</div>}
  {added&&<div className="notice room-survey-added" role="status"><span>Added <b>{added.name}</b> to {campus.name}, {added.floor}.</span><Button type="button" size="sm" onClick={()=>onPrint(added.building,[added.id])}><Printer aria-hidden="true"/>Print its QR code</Button></div>}
  <div className="room-survey-list">
   <h3>{campus.name}, {onFloor}: {rooms.length} {rooms.length===1?'room':'rooms'}</h3>
   {place&&rooms.length?<ul>{rooms.map(r=><li key={r.id}><span><b>{r.name}</b>{!!r.private&&<small className="muted">Private</small>}</span><Button type="button" variant="ghost" size="sm" onClick={()=>onPrint(place.id,[r.id])}><Printer aria-hidden="true"/>Print QR code</Button></li>)}</ul>:<p className="muted">No rooms on this floor yet.</p>}
   {place&&rooms.length>1&&<Button type="button" variant="outline" onClick={()=>onPrint(place.id,rooms.map(r=>r.id))}><Printer aria-hidden="true"/>Print all {rooms.length} on this floor</Button>}
  </div>
 </section>;
}
