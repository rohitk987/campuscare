'use client';
import {useEffect,useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {Printer} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {BrandMark} from './ui';
import {compareFloorNames} from '@/lib/facilities';
import {encodeQr,qrPath} from '@/lib/qr';
import type {Building,Location as CampusLocation,Workspace} from '@/lib/models';

/** What a room's code opens: this site with the room's id, which starts a report there once the visitor is signed in. */
export const roomLink=(origin:string,roomId:string)=>`${origin}/?at=${encodeURIComponent(roomId)}`;

export function QrSvg({text,label}:{text:string;label:string}){
 const code=useMemo(()=>encodeQr(text),[text]),side=code.size+8;
 return <svg className="qr-code" viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={side} height={side} fill="#fff"/><path d={qrPath(code)} fill="#000"/></svg>;
}

/** One cut-out label: the logo, the code, the room in large type and the address the code opens. */
export function QrLabel({room,building,origin}:{room:CampusLocation;building:Building;origin:string}){
 return <figure className="qr-label"><BrandMark wordmark size={30}/><QrSvg text={roomLink(origin,room.id)} label={`QR code for ${room.name}`}/><figcaption>
  <b className="qr-label-room">{room.name}</b><span className="qr-label-place">{room.floor} · {building.name}{room.faculty_only?' · Faculty only':''}</span>
  <span className="qr-label-ask">Something broken here? Scan to report it.</span><span className="qr-label-link mono">{origin.replace(/^https?:\/\//,'')}</span>
 </figcaption></figure>;
}

/** Locations → Print QR codes: pick a building's facilities and print their labels on A4, six to a page.
 * `rooms` starts with just those rooms ticked (from Add rooms or a selected floor); without it every facility is ticked. */
export default function QrLabels({building:buildingId,rooms:only,workspace,onClose}:{building:string;rooms?:string[];workspace:Workspace;onClose:()=>void}){
 const building=workspace.buildings.find(b=>b.id===buildingId);
 const rooms=useMemo(()=>workspace.locations.filter(l=>l.building_id===buildingId).sort((a,b)=>compareFloorNames(a.floor,b.floor)||a.name.localeCompare(b.name,undefined,{numeric:true})),[workspace.locations,buildingId]);
 const [chosen,setChosen]=useState(()=>new Set(rooms.filter(room=>!only||only.includes(room.id)).map(room=>room.id)));
 // While this is open, printing shows only the labels (see .qr-print in redesign.css).
 useEffect(()=>{const root=document.documentElement;root.classList.add('qr-printing');return()=>root.classList.remove('qr-printing');},[]);
 if(!building)return null;
 const origin=window.location.origin,picked=rooms.filter(room=>chosen.has(room.id));
 const toggle=(id:string)=>setChosen(previous=>{const next=new Set(previous);if(next.has(id))next.delete(id);else next.add(id);return next;});
 const labels=picked.map(room=><QrLabel key={room.id} room={room} building={building} origin={origin}/>);
 return <><Dialog open onOpenChange={open=>!open&&onClose()}><DialogContent className="qr-dialog sm:max-w-3xl max-h-[90dvh] overflow-y-auto">
  <DialogHeader><DialogTitle>QR codes for {building.name}</DialogTitle><DialogDescription>Print on A4, cut along the dashed lines and place each label at its facility. Scanning opens the report form with that facility chosen. The location check, fresh photo and staff review still apply.</DialogDescription></DialogHeader>
  <fieldset className="qr-pick"><legend>Facilities to print</legend>{rooms.map(room=><label key={room.id}><input type="checkbox" checked={chosen.has(room.id)} onChange={()=>toggle(room.id)}/><span>{room.name}</span><small>{room.floor}</small></label>)}</fieldset>
  {!origin.startsWith('https://')&&<p className="notice">These codes open {origin}, which phones can’t reach. Print them from the public site.</p>}
  <div className="qr-preview">{labels}</div>
  <div className="form-actions"><Button type="button" variant="outline" onClick={onClose}>Close</Button><Button type="button" onClick={()=>window.print()} disabled={!picked.length}><Printer aria-hidden="true"/>Print {picked.length} {picked.length===1?'label':'labels'}</Button></div>
 </DialogContent></Dialog>{createPortal(<div className="qr-print">{labels}</div>,document.body)}</>;
}
