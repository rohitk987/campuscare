'use client';

import {Button} from '@/components/ui/button';
import {compareFloorNames, facilityKinds, facilityLabels} from '@/lib/facilities';
import type {AdminDialogConfig, Workspace} from '@/lib/models';
import {mapOutline} from '@/lib/footprints';
import {Empty} from './ui';

type Props = {
  workspace: Workspace;
  isAdmin: boolean;
  edit: (config: AdminDialogConfig) => void;
  printCodes: (buildingId: string, facilities?: string[]) => void;
};

export default function CampusLocations({workspace, isAdmin, edit, printCodes}: Props) {
  return <div className="sites">
    {!workspace.sites.length && <Empty title="No sites yet">Add a site before setting up buildings and facilities.</Empty>}
    {workspace.sites.map(site => <section className="site" key={site.id}>
      <div className="section-head">
        <div><h2>{site.name}</h2><p className="muted">{site.radius} m reporting area</p></div>
        <div className="row">
          <span className={'pill '+(site.enabled?'green':'amber')}>{site.enabled?'Reporting enabled':'Setup required'}</span>
          {isAdmin && <Button variant="outline" size="sm" onClick={()=>edit({type:'site',record:site})}>Edit boundary</Button>}
        </div>
      </div>
      <div className="location-grid">{workspace.buildings.filter(b=>b.site_id===site.id).map(building=>{
        const facilities=workspace.locations.filter(l=>l.building_id===building.id);
        const outline=mapOutline(building.footprint_key);
        const floors=(workspace.floors??[]).filter(f=>f.building_id===building.id).sort((a,b)=>compareFloorNames(a.name,b.name));
        return <div className="building" key={building.id}>
          <div className="building-head">
            <h3>{building.name}</h3>
            {isAdmin && <button type="button" className="button-link" onClick={()=>edit({type:'building',record:building})}>Edit building</button>}
          </div>
          <p className="muted">{outline?<a className="button-link" href={`https://www.openstreetmap.org/${outline.source}`} target="_blank" rel="noreferrer">Mapped outline · OpenStreetMap</a>
           :building.latitude==null?'Building boundary needs setup':`${building.radius} m reporting area`}</p>
          {floors.map(floor=>{
            const onFloor=facilities.filter(l=>l.floor===floor.name);
            if(!isAdmin&&!onFloor.length)return null;
            return <section className="mt-3" key={floor.id}>
              <div className="building-head">
                <h4>{floor.name}</h4>
                {isAdmin && <button type="button" className="button-link" onClick={()=>edit({type:'floor',buildingId:building.id,record:floor})}>Edit floor</button>}
              </div>
              <ul className="room-list">{onFloor.map(facility=>{
                const kind=facilityKinds.find(kind=>kind===facility.kind)??'other';
                return <li key={facility.id}>
                  <span>{facility.name}</span>
                  <small>{facilityLabels[kind]}{facility.faculty_only?' · Faculty only':facility.private?' · Private reports':''}</small>
                  {isAdmin && <button type="button" className="button-link" aria-label={`Edit ${facility.name}`} onClick={()=>edit({type:'location',buildingId:building.id,floorId:floor.id,record:facility})}>Edit</button>}
                </li>;
              })}</ul>
              {isAdmin && <div className="row">
                <Button variant="ghost" size="sm" onClick={()=>edit({type:'location',buildingId:building.id,floorId:floor.id})}>Add facility</Button>
                {!!onFloor.length && <Button variant="ghost" size="sm" onClick={()=>printCodes(building.id,onFloor.map(facility=>facility.id))}>Print floor QR codes</Button>}
              </div>}
            </section>;
          })}
          {isAdmin && <div className="row mt-3">
            <Button variant="outline" size="sm" onClick={()=>edit({type:'floor',buildingId:building.id})}>Add floor</Button>
            {!!facilities.length && <Button variant="outline" size="sm" onClick={()=>printCodes(building.id)}>Print QR codes</Button>}
          </div>}
        </div>;
      })}</div>
      {isAdmin && <div className="site-actions"><Button variant="outline" onClick={()=>edit({type:'building',record:{site_id:site.id}})}>Add building or zone</Button></div>}
    </section>)}
    {isAdmin && <Button variant="outline" onClick={()=>edit({type:'site'})}>Add site</Button>}
  </div>;
}
