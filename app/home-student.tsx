'use client';
import UrgentHelp from './urgent-help';
import {useState} from 'react';
import {ArrowRight,Bell,BookOpen,Camera,ChevronLeft,ChevronRight,CircleCheck,ListChecks,Map as MapIcon,Phone,ShieldAlert,UserRound} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import HomeHero from './home-hero';
import {categorySlot} from './ui';
import {statusColor,statusLabel} from '@/lib/domain';
import {STAGES,awaitingConfirmation,buildingOf,clock,dayWord,firstName,isOpen,newestFirst,numberWord,plainStatus,stage,useNow,weather} from './home-data';
import type {CampusIdentity,Complaint,Organisation,Workspace} from '@/lib/models';

type Props={org:Organisation;ws:Workspace;user:CampusIdentity;onOpen:(id:string)=>void;onReport:()=>void;onNavigate:(page:string,tab?:string)=>void};
type Tile={key:string;title:string;text:string;icon:LucideIcon;go:()=>void;badge?:number;dark?:boolean};

/** The reporter's home: their own reports pinned on the campus map with how far each has come, the things
    they can do as tiles, and short panels on their reports, their updates and the campus right now. */
export default function StudentHome({org,ws,user,onOpen,onReport,onNavigate}:Props){
 const now=useNow();
 const [picked,setPicked]=useState(0);
 const mine=ws.tickets.filter(t=>t.own).sort(newestFirst);
 const index=Math.min(picked,Math.max(0,mine.length-1)),card=mine[index];
 const confirm=mine.filter(awaitingConfirmation),unread=ws.notifications.filter(n=>!n.read_at).length;
 const when=(at:number)=>{const day=dayWord(at,now);return day==='Today'?clock(at):`${day} ${clock(at)}`;};
 const step=(by:number)=>setPicked((index+by+mine.length)%mine.length);
 const openMine=mine.filter(isOpen).length;
 const lead=mine.length?`You’ve made ${numberWord(mine.length).toLowerCase()} ${mine.length===1?'report':'reports'}${openMine?`, with ${numberWord(openMine).toLowerCase()} still open`:''}.`:'Nothing reported yet. Spotted something broken on campus? Report it in a minute, with a photo.';

 const tiles:Tile[]=[
  {key:'report',title:'Report an issue',text:'Stand there, snap a photo, send. It takes a minute.',icon:Camera,go:onReport,dark:true},
  {key:'mine',title:'My reports',text:mine.length?`Track ${mine.length===1?'your report':`all ${numberWord(mine.length).toLowerCase()} of yours`}, step by step.`:'Everything you report shows up here.',icon:ListChecks,go:()=>onNavigate('complaints','mine'),badge:mine.length||undefined},
  {key:'map',title:'Campus map',text:'What’s broken where, block by block.',icon:MapIcon,go:()=>onNavigate('map')},
  {key:'updates',title:'Updates',text:unread?`${numberWord(unread)} new since you last looked.`:'News on your reports, as it happens.',icon:Bell,go:()=>onNavigate('updates'),badge:unread||undefined},
  {key:'confirm',title:'Confirm a fix',text:confirm.length?`${confirm[0].title}. Is it working now?`:'Nothing to confirm right now.',icon:CircleCheck,go:()=>confirm.length?onOpen(confirm[0].id):onNavigate('complaints','mine'),badge:confirm.length||undefined},
  {key:'help',title:'How it works',text:'What you can report and what each status means.',icon:BookOpen,go:()=>onNavigate('help')},
  {key:'contacts',title:'Contacts',text:'College office, hostel, IT and the helpline.',icon:Phone,go:()=>onNavigate('help','contacts')},
  {key:'profile',title:'Your profile',text:'Your details, the theme and signing out.',icon:UserRound,go:()=>onNavigate('profile')}];

 const blocks=ws.buildings.map(b=>{const open=ws.tickets.filter(t=>isOpen(t)&&buildingOf(t,ws)===b.id).length;return {id:b.id,name:b.name,open,...weather(open)};}).sort((a,b)=>b.open-a.open||a.name.localeCompare(b.name)).slice(0,4);

 return <div className="home home-student">
  <HomeHero orgName={org.name} now={now} headline={`Hi, ${firstName(user.name)}.`} lead={lead}
   workspace={ws} reports={mine} selected={index} onSelect={setPicked} actions={<>
    <button type="button" className="home-button is-primary" onClick={onReport}><Camera size={18} aria-hidden="true"/>Report an issue</button>
    <button type="button" className="home-button" onClick={()=>onNavigate('map')}><MapIcon size={18} aria-hidden="true"/>Open the full map</button>
   </>}>
   {card&&<div className="home-card" aria-live="polite">
       <div className="home-card-top"><span className="home-card-kind"><i style={{background:`var(--color-category-${categorySlot(card.category)})`}} aria-hidden="true"/>{card.category}</span><span className="mono">{dayWord(card.created_at,now)}</span></div>
       <p className="home-card-time mono">{clock(card.created_at)}</p>
       <p className="home-card-issue">{card.title}</p>
       <p className="home-card-place">{card.building}, {card.room}</p>
       <Track t={card}/>
       <div className="home-card-action">
        {awaitingConfirmation(card)?<button type="button" className="home-card-go is-amber" onClick={()=>onOpen(card.id)}>Fixed. Is it working? Confirm</button>
        :card.verification==='needs_info'?<button type="button" className="home-card-go is-amber" onClick={()=>onOpen(card.id)}>Add the detail staff asked for</button>
        :<button type="button" className="home-card-go" onClick={()=>onOpen(card.id)}>Open the report</button>}
       </div>
       <div className="home-card-foot">
        <button type="button" className="home-card-step" aria-label="Previous report" onClick={()=>step(-1)} disabled={mine.length<2}><ChevronLeft size={18}/></button>
        <span className={'pill '+statusColor(card)}>{plainStatus(card)}</span>
        <button type="button" className="home-card-step" aria-label="Next report" onClick={()=>step(1)} disabled={mine.length<2}><ChevronRight size={18}/></button>
       </div>
      </div>}
  </HomeHero>

  <section className="home-section" aria-labelledby="go-title">
   <h2 id="go-title" className="home-kicker">What do you want to do?</h2>
   <div className="home-tiles">{tiles.map(tile=><button key={tile.key} type="button" className={'home-tile'+(tile.dark?' is-dark':'')} onClick={tile.go}>
    <span className="home-tile-icon" aria-hidden="true"><tile.icon size={22}/></span>
    {tile.badge?<span className="home-tile-badge mono" aria-label={`${tile.badge} waiting`}>{tile.badge}</span>:null}
    <span className="home-tile-title">{tile.title}</span>
    <span className="home-tile-text">{tile.text}</span>
   </button>)}</div>
  </section>

  <section className="home-section home-panels" aria-label="At a glance">
   <section className="home-panel" aria-labelledby="panel-mine">
    <div className="home-panel-head"><h2 id="panel-mine">Your reports</h2><button type="button" className="button-link" onClick={()=>onNavigate('complaints','mine')}>See all</button></div>
    {mine.length?<ul>{mine.slice(0,3).map(t=><li key={t.id}><button type="button" onClick={()=>onOpen(t.id)}><i style={{background:`var(--color-category-${categorySlot(t.category)})`}} aria-hidden="true"/><span><b>{t.title}</b><small>{t.building}, {t.room}</small></span><span className={'pill '+statusColor(t)}>{statusLabel(t)}</span></button></li>)}</ul>:<p className="home-empty">You haven’t reported anything yet.</p>}
   </section>
   <section className="home-panel" aria-labelledby="panel-updates">
    <div className="home-panel-head"><h2 id="panel-updates">Latest updates</h2><button type="button" className="button-link" onClick={()=>onNavigate('updates')}>See all</button></div>
    {ws.notifications.length?<ul>{ws.notifications.slice(0,3).map(n=><li key={n.id}><button type="button" onClick={()=>onOpen(n.complaint_id)}><span className="mono home-panel-time">{when(n.created_at)}</span><span><b className={n.read_at?'':'is-new'}>{n.message}</b></span></button></li>)}</ul>:<p className="home-empty">News on your reports will appear here.</p>}
   </section>
   <section className="home-panel" aria-labelledby="panel-campus">
    <div className="home-panel-head"><h2 id="panel-campus">Campus right now</h2><button type="button" className="button-link" onClick={()=>onNavigate('map')}>Open the map</button></div>
    {blocks.length?<ul>{blocks.map(b=><li key={b.id}><button type="button" onClick={()=>onNavigate('map')}><i className={'home-sky is-'+b.tone} aria-hidden="true"/><span><b>{b.name}</b><small>{b.open?`${b.open} open ${b.open===1?'report':'reports'}`:'Nothing open'}</small></span><span className="home-panel-word">{b.word}</span></button></li>)}</ul>:<p className="home-empty">Buildings appear here once they’re set up.</p>}
   </section>
  </section>

  <section className="home-section" aria-label="Emergencies">
   <div className="home-alarm">
    <span className="home-alarm-icon" aria-hidden="true"><ShieldAlert size={24}/></span>
    <div><p className="home-alarm-title">Something dangerous? Call, don’t report.</p><UrgentHelp instructions={org.emergency_contact}/></div>
    <button type="button" className="home-button is-light" onClick={()=>onNavigate('help','contacts')}>Contacts<ArrowRight size={16} aria-hidden="true"/></button>
   </div>
  </section>
 </div>;
}

/** The four steps, filled up to where this report has got. */
export function Track({t}:{t:Complaint}){
 const at=stage(t),stopped=['not_confirmed','duplicate'].includes(t.verification);
 return <ol className={'home-track'+(stopped?' is-stopped':'')} aria-label={`Progress: ${stopped?plainStatus(t):STAGES[at]}`}>
  <li className="home-track-bar" aria-hidden="true"><span style={{width:`${(at/3)*100}%`}}/></li>
  {STAGES.map((label,i)=><li key={label} className={(i<=at?'is-done':'')+(i===at?' is-now':'')}><i aria-hidden="true"/><span>{label}</span></li>)}
 </ol>;
}
