'use client';
import {useState} from 'react';
import type {FormEvent} from 'react';
import {Plus,Printer} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Switch} from '@/components/ui/switch';
import {api,Busy,Field,SelectField} from './ui';
import {CAMPUS_BUILDINGS,campusBuildingNamed,sameText} from '@/lib/campus';
import type {CampusBuilding} from '@/lib/campus';
import HostelOutline from './hostel-outline';
import {compareFloorNames} from '@/lib/facilities';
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
function siteContainsBuilding(site:Workspace['sites'][number],campus:CampusBuilding){
 return site.latitude!=null&&site.longitude!=null&&campus.latitude!=null&&campus.longitude!=null&&
  distance({latitude:site.latitude,longitude:site.longitude},{latitude:campus.latitude,longitude:campus.longitude})<=site.radius;
}

/** Select a site automatically only when exactly one boundary contains the building. */
export function siteForBuilding(workspace:Workspace,campus:CampusBuilding){
 const matches=workspace.sites.filter(site=>siteContainsBuilding(site,campus));
 return matches.length===1?matches[0]:undefined;
}

type Props={org:Organisation;workspace:Workspace;onAdded:()=>Promise<void>;onPrint:(building:string,rooms:string[])=>void;onAddFloor:(buildingId:string)=>void};
export default function RoomSurvey({org,workspace,onAdded,onPrint,onAddFloor}:Props){
 const [building,setBuilding]=useState(CAMPUS_BUILDINGS[0].key),[floor,setFloor]=useState(''),[siteId,setSiteId]=useState(''),[hostelOutline,setHostelOutline]=useState(''),[room,setRoom]=useState(''),[secluded,setSecluded]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[added,setAdded]=useState<{id:string;building:string;name:string;floor:string}|null>(null);
 const presets=CAMPUS_BUILDINGS.map(campus=>({value:campus.key,label:campus.name,place:savedBuilding(workspace,campus),campus}));
 const represented=new Set(presets.map(option=>option.place?.id));
 const choices=[...presets,...workspace.buildings.filter(b=>!represented.has(b.id)).map(place=>({value:place.id,label:place.name,place,campus:undefined}))];
 const selected=choices.find(option=>option.value===building)??choices[0],{place,campus}=selected;
 const savedFloors=(workspace.floors??[]).filter(f=>f.building_id===place?.id);
 const floors=savedFloors.length?savedFloors.map(f=>f.name).sort(compareFloorNames)
  :floorChoices(campus?.floors??[],place?workspace.locations.filter(l=>l.building_id===place.id).map(l=>l.floor):[]);
 const onFloor=floors.includes(floor)?floor:floors.find(choice=>sameText(choice,floor))??floors[0]??'';
 const rooms=place?workspace.locations.filter(l=>l.building_id===place.id&&(savedFloors.length?l.floor===onFloor:sameText(l.floor,onFloor))).sort((a,b)=>byName(a.name,b.name)):[];
 const mappedPreset=campus?.outlineKey||campus?.hostel;
 const matchedSite=!place&&campus?siteForBuilding(workspace,campus)??(mappedPreset&&workspace.sites.length===1?workspace.sites[0]:undefined):undefined;
 const site=matchedSite??workspace.sites.find(site=>site.id===siteId);
 const moveTo=(change:()=>void)=>{change();setAdded(null);setError('');};
 async function add(event:FormEvent){
  event.preventDefault();const name=room.trim().replace(/\s+/g,' ');if(!name||!onFloor||busy)return;
  if(rooms.some(r=>sameText(r.name,name)))return setError(`${selected.label}, ${onFloor} already has ${name}.`);
  if(!place&&!site)return setError(workspace.sites.length?'Choose the site for this building.':'Add the campus site under Locations first.');
  if(!place&&campus?.hostel&&!hostelOutline)return setError('Choose the building outline before adding its first room.');
  setBusy(true);setError('');setAdded(null);let setUp=false;
  try{
   let buildingId=place?.id;
   if(!buildingId&&site&&campus){
    const outline=campus.outlineKey||(campus.hostel?hostelOutline:undefined);
    const made=await api<{id:string}>('save_building',{orgId:org.id,siteId:site.id,name:campus.name,
     latitude:null,longitude:null,radius:campus.radius,initialFloors:campus.floors,...(outline?{footprintKey:outline}:{})});
    setUp=true;
    buildingId=made.id;
   }
   if(!buildingId)throw new Error('The building could not be saved. Refresh and try again.');
   const floorId=savedFloors.find(f=>f.name===onFloor)?.id;
   const result=await api<{id:string}>('add_location',{orgId:org.id,buildingId,...(floorId?{floorId}:{floor:onFloor}),name,private:secluded});
   await onAdded();setAdded(result.id?{id:result.id,building:buildingId,name,floor:onFloor}:null);setRoom('');setSecluded(false);
  }catch(caught){if(setUp||(caught as {status?:number}).status===409)await onAdded().catch(()=>undefined);setError((caught as Error).message);}finally{setBusy(false);}
 }
 return <section className="room-survey" aria-labelledby="room-survey-title">
  <div className="room-survey-head"><h2 id="room-survey-title">Add rooms</h2><p className="muted">Choose the building and floor, add each room by its number or name, and print its QR code for the door.</p></div>
  <form className="room-survey-form" onSubmit={add}>
   <SelectField label="Building" value={selected.value} onChange={value=>moveTo(()=>{setBuilding(value);setFloor('');setSiteId('');setHostelOutline('');})} options={choices.map(({value,label})=>({value,label}))}/>
   {!place&&!matchedSite&&workspace.sites.length>0&&<SelectField label="Site" value={siteId} onChange={value=>moveTo(()=>setSiteId(value))} options={workspace.sites.map(site=>({value:site.id,label:site.name}))}/>}
   {floors.length>0&&<SelectField label="Floor" value={onFloor} onChange={value=>moveTo(()=>setFloor(value))} options={floors.map(choice=>({value:choice,label:choice}))}/>}
   <Field label="Room number or name" value={room} onChange={value=>{setRoom(value);setError('');}} placeholder="e.g. 301 or Charles Babbage Lab" required maxLength={120}/>
   <div className="room-survey-actions">
    <div className="switch-row"><div><strong>Private area</strong><p className="body-copy">For washrooms, hostel rooms and the like: only the reporter and staff see their complaints.</p></div><Switch checked={secluded} onCheckedChange={setSecluded} aria-label="Private area"/></div>
    <Button type="submit" disabled={busy||!room.trim()||!onFloor}>{busy?<Busy/>:<Plus aria-hidden="true"/>}Add room</Button>
   </div>
  </form>
  {!place&&campus?.hostel&&<HostelOutline name={campus.name} selected={hostelOutline} onSelect={setHostelOutline} buildings={workspace.buildings}/>}
  {!place&&<p className="footnote">{selected.label} isn’t set up yet. {campus?.outlineKey
   ?'Its mapped outline will be added with its first room.'
   :campus?.hostel?'Choose the map outline for this block.'
   :'Add the building and its first floor under Locations.'}</p>}
  {place&&<Button type="button" variant="outline" size="sm" onClick={()=>onAddFloor(place.id)}>Add floor</Button>}
  {error&&<div role="alert" className="error-box">{error}</div>}
  {added&&<div className="notice room-survey-added" role="status"><span>Added <b>{added.name}</b> to {selected.label}, {added.floor}.</span><Button type="button" size="sm" onClick={()=>onPrint(added.building,[added.id])}><Printer aria-hidden="true"/>Print its QR code</Button></div>}
  <div className="room-survey-list">
   <h3>{selected.label}{onFloor?`, ${onFloor}`:''}: {rooms.length} {rooms.length===1?'room':'rooms'}</h3>
   {place&&rooms.length?<ul>{rooms.map(r=><li key={r.id}><span><b>{r.name}</b>{!!r.private&&<small className="muted">Private</small>}</span><Button type="button" variant="ghost" size="sm" onClick={()=>onPrint(place.id,[r.id])}><Printer aria-hidden="true"/>Print QR code</Button></li>)}</ul>:<p className="muted">No rooms on this floor yet.</p>}
   {place&&rooms.length>1&&<Button type="button" variant="outline" onClick={()=>onPrint(place.id,rooms.map(r=>r.id))}><Printer aria-hidden="true"/>Print all {rooms.length} on this floor</Button>}
  </div>
 </section>;
}
