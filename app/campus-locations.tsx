'use client';

import {useEffect, useRef, useState} from 'react';
import {Button} from '@/components/ui/button';
import {compareFloorNames, facilityLabels, type FacilityKind} from '@/lib/facilities';
import type {AdminDialogConfig, Building, Workspace} from '@/lib/models';
import {mapOutline} from '@/lib/footprints';
import {Empty, SelectField} from './ui';

type Props = {
  workspace: Workspace;
  isAdmin: boolean;
  edit: (config: AdminDialogConfig) => void;
  printCodes: (buildingId: string, facilities?: string[]) => void;
};

function floorsFor(workspace: Workspace, buildingId: string) {
  return (workspace.floors??[]).filter(floor=>floor.building_id===buildingId).sort((a,b)=>compareFloorNames(a.name,b.name));
}

export default function CampusLocations({workspace, isAdmin, edit, printCodes}: Props) {
  const [openId, setOpenId] = useState('');
  return <div className="sites">
    {!workspace.sites.length && <Empty title="No sites yet">Add a site before setting up buildings and facilities.</Empty>}
    {workspace.sites.map(site => {
      const buildings = workspace.buildings.filter(building=>building.site_id===site.id);
      const open = buildings.find(building=>building.id===openId);
      return <section className="site" key={site.id}>
        <div className="section-head">
          <div><h2>{site.name}</h2>
            {site.latitude==null||site.longitude==null?<p className="muted">Reporting boundary needs setup</p>:<p className="muted facts">
              <span>{site.latitude.toFixed(5)}, {site.longitude.toFixed(5)}</span><span>{site.radius} m radius</span>
            </p>}
          </div>
          <div className="row">
            <span className={'pill '+(site.enabled?'green':'amber')}>{site.enabled?'Reporting enabled':'Setup required'}</span>
            {isAdmin && <Button variant="outline" size="sm" onClick={()=>edit({type:'site',record:site})}>Edit site boundary</Button>}
          </div>
        </div>
        <div className="location-grid">{buildings.map(building=>{
          const outline=mapOutline(building.footprint_key);
          const floors=floorsFor(workspace,building.id);
          return <div className="building" key={building.id}>
            <div className="building-head">
              <h3>{building.name}</h3>
              <Button type="button" variant="outline" size="sm" aria-expanded={openId===building.id}
                aria-label={isAdmin?`Edit ${building.name}`:`View floors in ${building.name}`}
                onClick={()=>setOpenId(current=>current===building.id?'':building.id)}>{isAdmin?'Edit':'View floors'}</Button>
            </div>
            <p className="muted">{outline?<a className="button-link" href={`https://www.openstreetmap.org/${outline.source}`} target="_blank" rel="noreferrer">Mapped boundary</a>
              :building.latitude==null?'Boundary needs setup':`${building.radius} m reporting radius`}</p>
            {floors.length>0&&<ul className="building-floor-summary" aria-label={`Floors in ${building.name}`}>
              {floors.map(floor=><li key={floor.id}>{floor.name}</li>)}
            </ul>}
          </div>;
        })}</div>
        {open&&<BuildingFloors key={open.id} building={open} workspace={workspace} isAdmin={isAdmin} edit={edit} printCodes={printCodes}/>}
        {isAdmin&&<div className="site-actions"><Button variant="outline" onClick={()=>edit({type:'building',record:{site_id:site.id}})}>Add building or zone</Button></div>}
      </section>;
    })}
  </div>;
}

function BuildingFloors({building,workspace,isAdmin,edit,printCodes}:Props & {building:Building}) {
  const [selectedId,setSelectedId]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();},[]);
  const floors=floorsFor(workspace,building.id);
  const floor=floors.find(floor=>floor.id===selectedId)??floors[0];
  const buildingFacilities=workspace.locations.filter(location=>location.building_id===building.id);
  const facilities=buildingFacilities.filter(location=>location.floor===floor?.name)
    .sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  return <section className="building-floors" aria-labelledby="building-floors-title">
    <div className="section-head">
      <h3 ref={heading} tabIndex={-1} id="building-floors-title">{building.name}</h3>
      {isAdmin&&<div className="row">
        <Button variant="outline" size="sm" onClick={()=>edit({type:'building',record:building})}>Edit boundary</Button>
        <Button variant="outline" size="sm" onClick={()=>edit({type:'floor',buildingId:building.id})}>Add floor</Button>
        {!!buildingFacilities.length&&<Button variant="outline" size="sm" onClick={()=>printCodes(building.id)}>Print building QR codes</Button>}
      </div>}
    </div>
    {!floor?<p className="muted">No floors yet.</p>:<>
      <div className="building-floor-actions">
        <SelectField label="Floor" value={floor.id} onChange={setSelectedId} options={floors.map(entry=>({value:entry.id,label:entry.name}))}/>
        {isAdmin&&<div className="row">
          <Button variant="outline" size="sm" onClick={()=>edit({type:'floor',buildingId:building.id,record:floor})}>Rename floor</Button>
          <Button size="sm" onClick={()=>edit({type:'location',buildingId:building.id,floorId:floor.id})}>Add facility</Button>
        </div>}
      </div>
      {facilities.length?<ul className="room-list">{facilities.map(facility=><li key={facility.id}>
        <div><strong>{facility.name}</strong><small className="block">{facilityLabels[facility.kind as FacilityKind]??facilityLabels.other}
          {facility.faculty_only?' · Faculty only':facility.private?' · Private reports':''}</small></div>
        {isAdmin&&<div className="row">
          <Button variant="ghost" size="sm" aria-label={`Edit ${facility.name}`} onClick={()=>edit({type:'location',buildingId:building.id,floorId:floor.id,record:facility})}>Edit</Button>
          <Button variant="ghost" size="sm" aria-label={`Print QR for ${facility.name}`} onClick={()=>printCodes(building.id,[facility.id])}>Print QR</Button>
        </div>}
      </li>)}</ul>:<p className="muted">No facilities on this floor yet.</p>}
      {isAdmin&&facilities.length>1&&<Button variant="outline" size="sm" onClick={()=>printCodes(building.id,facilities.map(facility=>facility.id))}>Print floor QR codes</Button>}
    </>}
  </section>;
}
