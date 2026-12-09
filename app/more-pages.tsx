'use client';
import UrgentHelp from './urgent-help';
import {useState} from 'react';
import {Bell,Camera,ChevronLeft,ChevronRight,Hammer,LogOut,SearchCheck,ShieldAlert} from 'lucide-react';
import HeroMap from './hero-map';
import type {HeroPin} from './hero-map';
import BmsitInformation from './bmsit-information';
import {Track} from './home-student';
import {CategoryChip,Empty,ThemeToggle,categorySlot,initials} from './ui';
import {categories,statusColor,statusLabel} from '@/lib/domain';
import {buildingOf,clock,dayWord,isOpen,newestFirst,plainStatus,useNow,weather} from './home-data';
import type {CampusIdentity,Organisation,Workspace} from '@/lib/models';

const thing=(item:string,category:string)=>(item||category).split(/\s+/).slice(0,2).join(' ');

/** Every open report on the campus map, and each building's "weather" beside it. */
export function MapPage({ws,onOpen}:{ws:Workspace;onOpen:(id:string)=>void}){
 const now=useNow();
 const [picked,setPicked]=useState(0);
 const open=ws.tickets.filter(isOpen).sort(newestFirst).slice(0,24),index=Math.min(picked,Math.max(0,open.length-1)),card=open[index];
 const when=(at:number)=>{const day=dayWord(at,now);return day==='Today'?clock(at):`${day} ${clock(at)}`;};
 const pins:HeroPin[]=open.map(t=>({id:t.id,buildingId:buildingOf(t,ws),tag:`${clock(t.created_at)} ${thing(t.item,t.category)}`,label:`Show the ${when(t.created_at)} report, ${t.title}, ${t.building}`}));
 const blocks=ws.buildings.map((b,i)=>{const count=ws.tickets.filter(t=>isOpen(t)&&buildingOf(t,ws)===b.id).length;return {id:b.id,number:i+1,name:b.name,count,...weather(count)};}).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
 const step=(by:number)=>setPicked((index+by+open.length)%open.length);
 return <div className="map-page">
  <div className="map-page-map">
   <HeroMap showKey={false} sites={ws.sites} buildings={ws.buildings} pins={pins} selected={index} onSelect={setPicked} label="Campus map with numbered buildings and recent open reports">
    {card?<div className="home-card" aria-live="polite">
     <div className="home-card-top"><span className="home-card-kind"><i style={{background:`var(--color-category-${categorySlot(card.category)})`}} aria-hidden="true"/>{card.category}</span><span className="mono">{dayWord(card.created_at,now)}</span></div>
     <p className="home-card-time mono">{clock(card.created_at)}</p>
     <p className="home-card-issue">{card.title}</p>
     <p className="home-card-place">{card.building}, {card.room}</p>
     <Track t={card}/>
     <div className="home-card-foot">
      <button type="button" className="home-card-step" aria-label="Previous report" onClick={()=>step(-1)} disabled={open.length<2}><ChevronLeft size={18}/></button>
      <button type="button" className="home-card-go" onClick={()=>onOpen(card.id)}>Open it</button>
      <button type="button" className="home-card-step" aria-label="Next report" onClick={()=>step(1)} disabled={open.length<2}><ChevronRight size={18}/></button>
     </div>
    </div>:<div className="home-card is-quiet"><p className="home-card-issue">No open reports.</p><p className="home-card-place">There are no open issues visible to you on this map.</p></div>}
   </HeroMap>
  </div>
  <aside className="map-page-side" aria-labelledby="sky-title">
   <h2 id="sky-title">Building by building</h2>
   {blocks.length?<ul>{blocks.map(b=><li key={b.id}><i className={'home-sky is-'+b.tone} aria-hidden="true"/><span><b>{b.number}. {b.name}</b><small>{b.count?`${b.count} open ${b.count===1?'report':'reports'}`:'Nothing open'}</small></span><span className="home-panel-word">{b.word}</span></li>)}</ul>:<Empty title="No buildings yet">An administrator adds buildings under Locations.</Empty>}
   <p className="footnote">Clear means nothing is open, mostly clear one report, cloudy two or three, and stormy four or more. Reporters’ names never appear on the map.</p>
  </aside>
 </div>;
}

/** Updates on the reports this person made or follows, newest first. */
export function UpdatesPage({ws,onOpen}:{ws:Workspace;onOpen:(id:string)=>void}){
 const now=useNow();
 if(!ws.notifications.length)return <Empty title="No updates yet">When staff check, assign or fix one of your reports, it shows up here.</Empty>;
 return <ul className="updates-list">{ws.notifications.map(n=>{const t=ws.tickets.find(ticket=>ticket.id===n.complaint_id);return <li key={n.id}><button type="button" onClick={()=>onOpen(n.complaint_id)}>
  <span className="updates-when mono">{dayWord(n.created_at,now)}<b>{clock(n.created_at)}</b></span>
  <span className="updates-what"><span className={n.read_at?'':'is-new'}>{n.message}</span>{t&&<small>{t.title} · {t.building} · <span className="mono">{t.ticket_no}</span></small>}</span>
  {t&&<span className={'pill '+statusColor(t)}>{t.own?plainStatus(t):statusLabel(t)}</span>}
 </button></li>;})}</ul>;
}

const EXAMPLES:Record<string,string>={Electrical:'Fans, lights, switches, sockets',Plumbing:'Taps, leaks, blocked washrooms',Furniture:'Benches, desks, chairs, doors','Classroom technology':'Projectors, smart boards, mics','Drinking water':'Water coolers and RO units',Appliances:'Washing machines, geysers',Lifts:'Stuck, noisy or jerky lifts','Gym equipment':'Machines, benches, weights',Other:'Anything else that’s broken'};
const WORDS:[string,string][]=[['Pending verification','Staff haven’t checked it yet.'],['Needs information','Staff need one more detail from you. Open the report to add it.'],['Awaiting assignment','Checked and real. Waiting for a technician.'],['Assigned','A technician has it.'],['In progress','It’s being fixed.'],['On hold','Paused, usually while a part arrives.'],['Resolved','Marked as fixed. Say whether it works, or ask to reopen it.'],['Closed','Fixed and confirmed.'],['Reopening requested','It broke again or was never fixed. Staff will look again.'],['Not confirmed','Staff couldn’t confirm the problem from the photo and place.'],['Duplicate','Someone reported the same problem first. Follow theirs instead.']];

/** How CampusCare works, what can be reported, what the status words mean, and who to call. */
export function HelpPage({org,onReport}:{org:Organisation;onReport:()=>void}){
 return <div className="help-page">
  <ol className="help-steps">
   <li><span className="help-step-icon" aria-hidden="true"><Camera size={22}/></span><h2>Report it on the spot</h2><p>Stand where the problem is. CampusCare checks you’re on campus, then you take a fresh photo and say what’s wrong.</p></li>
   <li><span className="help-step-icon" aria-hidden="true"><SearchCheck size={22}/></span><h2>Staff check it</h2><p>A verifier looks at the photo and the place. If something’s unclear, they ask you for one more detail.</p></li>
   <li><span className="help-step-icon" aria-hidden="true"><Hammer size={22}/></span><h2>It gets fixed</h2><p>A technician is assigned and you get an update at each step. When it’s fixed, confirm it works or ask to reopen it.</p></li>
  </ol>
  <button type="button" className="home-button is-primary help-report" onClick={onReport}><Camera size={18} aria-hidden="true"/>Report an issue</button>
  <section className="help-section" aria-labelledby="kinds-title">
   <h2 id="kinds-title" className="home-h2">What you can report</h2>
   <ul className="help-kinds">{categories.map(name=><li key={name}><CategoryChip category={name}/><span>{EXAMPLES[name]??'Facility problems of this kind'}</span></li>)}</ul>
  </section>
  <section className="help-section help-columns" aria-label="Status words and contacts">
   <section aria-labelledby="words-title">
    <h2 id="words-title" className="home-h2">What the status words mean</h2>
    <dl className="help-words">{WORDS.map(([word,meaning])=><div key={word}><dt>{word}</dt><dd>{meaning}</dd></div>)}</dl>
   </section>
   <section id="contacts" aria-labelledby="contacts-title" className="help-contacts">
    <h2 id="contacts-title" className="home-h2">Contacts</h2>
    <div className="home-alarm is-compact"><span className="home-alarm-icon" aria-hidden="true"><ShieldAlert size={22}/></span><div><p className="home-alarm-title">Something dangerous? Call, don’t report.</p><UrgentHelp instructions={org.emergency_contact}/></div></div>
    <BmsitInformation/>
   </section>
  </section>
 </div>;
}

/** Who is signed in, in which role, and the two things a person changes about their own session. */
export function ProfilePage({user,org,ws,roleLabel,onSignOut,onNavigate}:{user:CampusIdentity;org:Organisation;ws:Workspace;roleLabel:string;onSignOut:()=>void;onNavigate:(page:string,tab?:string)=>void}){
 const mine=ws.tickets.filter(t=>t.own).length,unread=ws.notifications.filter(n=>!n.read_at).length;
 return <div className="profile-page">
  <section className="profile-card" aria-label="Your account">
   <span className="profile-face" aria-hidden="true">{initials(user.name)}</span>
   <div><h2>{user.name}</h2><p className="mono">{user.email}</p><p>{roleLabel}, {org.name}</p></div>
  </section>
  <dl className="profile-figures">
   <div><dt>Reports you made</dt><dd className="mono">{mine}</dd><dd><button type="button" className="button-link" onClick={()=>onNavigate('complaints','mine')}>See them</button></dd></div>
   <div><dt>Reports you follow</dt><dd className="mono">{ws.following.length}</dd><dd><button type="button" className="button-link" onClick={()=>onNavigate('complaints','following')}>See them</button></dd></div>
   <div><dt>New updates</dt><dd className="mono">{unread}</dd><dd><button type="button" className="button-link" onClick={()=>onNavigate('updates')}><Bell size={14} aria-hidden="true"/>Open updates</button></dd></div>
  </dl>
  <section className="profile-actions" aria-label="This device">
   <div><h2>Light or dark</h2><p>Saved on this device only.</p><ThemeToggle label/></div>
   <div><h2>Sign out</h2><p>You’ll need your college email and a new code to sign back in.</p><button type="button" className="home-button" onClick={onSignOut}><LogOut size={16} aria-hidden="true"/>Sign out</button></div>
  </section>
 </div>;
}
