'use client';

import {useId, type ReactNode} from 'react';
import CampusModel from './campus-model';
import {buildingOf, longDate} from './home-data';
import {Contours} from './hero-map';
import type {Complaint, Workspace} from '@/lib/models';

type Props = {
 orgName: string;
 now: number;
 headline: string;
 lead: string;
 actions: ReactNode;
 workspace: Workspace;
 reports: Complaint[];
 selected: number;
 onSelect: (index:number)=>void;
 children?: ReactNode;
};

export default function HomeHero({orgName,now,headline,lead,actions,workspace,reports,selected,onSelect,children}:Props){
 const titleId=useId(),mapTitleId=useId();
 const buildings=new Map(workspace.buildings.map(building=>[building.id,building]));
 const pins=reports.map(report=>({
  title:report.title,
  building:buildings.get(buildingOf(report,workspace)??''),
 }));

 return <section className="home-hero" aria-labelledby={titleId}>
  <Contours/>
  <div className="home-hero-in">
   <div className="home-hero-copy">
    <p className="home-eyebrow mono">{now?`${longDate(now)} · ${orgName}`:orgName}</p>
    <h1 id={titleId} className="home-title is-big">{headline}</h1>
    <p className="home-lead">{lead}</p>
    <div className="home-actions">{actions}</div>
    {children}
   </div>
   <div className="home-hero-map">
    <h2 id={mapTitleId} className="home-map-title">Explore BMSIT</h2>
    <CampusModel labelledBy={mapTitleId} reports={pins} selectedReport={selected} onSelectReport={onSelect}/>
   </div>
  </div>
 </section>;
}
