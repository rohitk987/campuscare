'use client';
import {useState} from 'react';
import {ArrowRight,ChevronLeft,ChevronRight,Download} from 'lucide-react';
import CampusModel from './campus-model';
import HeroMap,{Contours} from './hero-map';
import type {HeroPin} from './hero-map';
import {CategoryChip,categorySlot} from './ui';
import {statusColor,statusLabel} from '@/lib/domain';
import {buildingOf,clock,dayWord,isFixed,isOpen,longDate,needsReview,newestFirst,numberWord,sameDay,span,startOfDay,useNow,withTechnicians} from './home-data';
import type {Complaint,Organisation,Workspace} from '@/lib/models';

type Props={org:Organisation;ws:Workspace;isAdmin:boolean;isReviewer:boolean;onOpen:(id:string)=>void;onReport:()=>void;onNavigate:(page:string)=>void;onExport:()=>void};
type Tab='all'|'you'|'tech'|'fixed';
type Moment={t:Complaint;at:number};

const HOUR=3_600_000,DAY=24*HOUR;
const joined=(parts:string[])=>parts.length<2?parts.join(''):parts.slice(0,-1).join(', ')+' and '+parts[parts.length-1];
const capital=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
const thing=(t:Complaint)=>(t.item||t.category).split(/\s+/).slice(0,2).join(' ');

/** The staff home: what needs a person now on the campus map, the book of every complaint, the day hour
    by hour, and what the weekly review will ask for. Everything comes from the workspace already loaded. */
export default function StaffHome({org,ws,isAdmin,isReviewer,onOpen,onReport,onNavigate,onExport}:Props){
 const now=useNow();
 const [picked,setPicked]=useState(0),[tab,setTab]=useState<Tab>('all');
 const tickets=[...ws.tickets].sort(newestFirst),technician=ws.member.role==='technician';
 const mine=(t:Complaint)=>t.assignee_id===ws.member.id&&!isFixed(t);
 const review=tickets.filter(needsReview),verify=review.filter(t=>t.reopen!=='pending'),reopen=review.filter(t=>t.reopen==='pending');
 const assign=isAdmin?tickets.filter(t=>t.verification==='verified'&&t.status==='awaiting_assignment'):[];
 const busy=tickets.filter(withTechnicians),jobs=tickets.filter(mine),open=tickets.filter(isOpen);
 const yours=(t:Complaint)=>isReviewer?needsReview(t)||assign.includes(t):mine(t);
 const first=isReviewer?[...review,...assign]:technician?jobs:[];
 const focus=[...first,...open.filter(t=>!first.includes(t))].slice(0,6);
 const index=Math.min(picked,Math.max(0,focus.length-1)),card=focus[index];
 const pins:HeroPin[]=focus.map(t=>({id:t.id,buildingId:buildingOf(t,ws),tag:`${clock(t.created_at)} ${thing(t)}`,label:`Show the ${clock(t.created_at)} report, ${t.title}`}));
 const need=review.length+assign.length;

 let headline:string,lead:string,primary:{label:string;go:()=>void};
 if(technician){
  headline=jobs.length?`${numberWord(jobs.length)} ${jobs.length===1?'job is':'jobs are'} yours.`:'No jobs are waiting for you.';
  const going=jobs.filter(t=>t.status==='in_progress').length,held=jobs.filter(t=>t.status==='on_hold').length;
  lead=jobs.length?capital(joined([going&&`${numberWord(going).toLowerCase()} under way`,held&&`${numberWord(held).toLowerCase()} on hold`,jobs.length-going-held&&`${numberWord(jobs.length-going-held).toLowerCase()} not started`].filter((p):p is string=>!!p)))+'.':'New jobs appear here as soon as an administrator assigns them.';
  primary={label:jobs.length?'Open your jobs':'Open the complaints',go:()=>onNavigate('complaints')};
 }else if(isReviewer){
  headline=need?`${numberWord(need)} ${need===1?'report needs':'reports need'} you.`:'Nothing needs you right now.';
  const parts=[verify.length&&`${numberWord(verify.length).toLowerCase()} to verify`,assign.length&&`${numberWord(assign.length).toLowerCase()} to assign`,reopen.length&&`${numberWord(reopen.length).toLowerCase()} asking to be reopened`].filter((p):p is string=>!!p);
  lead=(parts.length?capital(joined(parts))+'.':tickets.length?'Every report has been checked.':'No reports have arrived yet.')+(busy.length?` ${numberWord(busy.length)} more ${busy.length===1?'is':'are'} with technicians.`:'');
  primary=need?{label:`Review the ${need===1?'one':numberWord(need).toLowerCase()}`,go:()=>onNavigate(verify.length||reopen.length?'verification':'complaints')}:{label:'Open the complaints',go:()=>onNavigate('complaints')};
 }else{
  headline=open.length?`${numberWord(open.length)} open ${open.length===1?'report':'reports'}.`:'Nothing is open right now.';
  lead=busy.length?`${numberWord(busy.length)} ${busy.length===1?'is':'are'} with technicians.`:'Reports appear here as people send them.';
  primary={label:'Open the complaints',go:()=>onNavigate('complaints')};
 }
 const latest=tickets[0];
 const when=(at:number)=>{const day=dayWord(at,now);return day==='Today'?clock(at):`${day} ${clock(at)}`;};
 const step=(by:number)=>setPicked((index+by+focus.length)%focus.length);

 const tabs:{id:Tab;label:string;count:number}[]=[{id:'all',label:'All issues',count:tickets.length},{id:'you',label:'Needs you',count:tickets.filter(yours).length},{id:'tech',label:'With technicians',count:busy.length},{id:'fixed',label:'Fixed',count:tickets.filter(isFixed).length}];
 const rows=tickets.filter(t=>tab==='all'||(tab==='you'&&yours(t))||(tab==='tech'&&withTechnicians(t))||(tab==='fixed'&&isFixed(t))).slice(0,8);

 // The day, hour by hour: today when anything happened today, else the last day anything did.
 const stamps=tickets.flatMap(t=>[t.created_at,t.updated_at,t.resolved_at??0]),last=Math.max(0,...stamps);
 const dayStart=now&&stamps.some(v=>v&&sameDay(v,now))?startOfDay(now):last?startOfDay(last):0,inDay=(v:number|null)=>!!v&&!!dayStart&&v>=dayStart&&v<dayStart+DAY;
 const lines:{label:string;shape:string;events:Moment[]}[]=[
  {label:'Reported',shape:'dot',events:tickets.filter(t=>inDay(t.created_at)).map(t=>({t,at:t.created_at}))},
  {label:'Updated',shape:'diamond',events:tickets.filter(t=>inDay(t.updated_at)&&t.updated_at-t.created_at>60_000&&t.updated_at!==t.resolved_at).map(t=>({t,at:t.updated_at}))},
  {label:'Fixed',shape:'tri',events:tickets.filter(t=>inDay(t.resolved_at)).map(t=>({t,at:t.resolved_at!}))}];
 const hours=lines.flatMap(l=>l.events.map(e=>(e.at-dayStart)/HOUR));
 const lo=Math.max(0,Math.min(8,Math.floor(Math.min(24,...hours)/2)*2)),hi=Math.min(24,Math.max(18,Math.ceil((Math.max(0,...hours)+0.5)/2)*2));
 const x=(at:number)=>((at-dayStart)/HOUR-lo)/(hi-lo)*100,ticks=Array.from({length:(hi-lo)/2+1},(_,i)=>lo+i*2);
 const newest=Math.max(0,...lines.flatMap(l=>l.events.map(e=>e.at)));
 const laid=lines.map(l=>{const lanes:number[]=[];return {...l,events:[...l.events].sort((a,b)=>a.at-b.at).map(e=>{const p=x(e.at);let lane=lanes.findIndex(end=>p-end>=21);if(lane<0){lane=lanes.length;lanes.push(p);}else lanes[lane]=p;return {...e,p,lane};}),lanes:Math.max(1,lanes.length)};});
 const today=!!now&&dayStart===startOfDay(now);

 // What the weekly review asks: the oldest report still waiting, and the week in four numbers.
 const waiting=[...review].sort((a,b)=>a.created_at-b.created_at)[0];
 const weekAgo=now?now-7*DAY:0,month=now?now-30*DAY:0;
 const reportedWeek=weekAgo?tickets.filter(t=>t.created_at>=weekAgo):[],fixedWeek=weekAgo?tickets.filter(t=>(t.resolved_at??0)>=weekAgo).length:0;
 const fixes=tickets.filter(t=>t.resolved_at&&(!month||t.resolved_at>=month)).map(t=>t.resolved_at!-t.created_at).sort((a,b)=>a-b);
 const median=fixes.length?(fixes[Math.floor((fixes.length-1)/2)]+fixes[Math.floor(fixes.length/2)])/2:null;
 const kinds=Object.entries(reportedWeek.reduce<Record<string,number>>((all,t)=>({...all,[t.category]:(all[t.category]??0)+1}),{})).sort((a,b)=>b[1]-a[1]).slice(0,3);

 return <div className="home home-staff">
  <section className="home-hero" aria-labelledby="home-title">
   <Contours/>
   <div className="home-hero-in">
    <div className="home-hero-copy">
     <p className="home-eyebrow mono">{now?`${longDate(now)} · ${org.name}`:org.name}</p>
     <h1 id="home-title" className="home-title">{headline}</h1>
     <p className="home-lead">{lead}</p>
     <div className="home-actions">
      <button type="button" className="home-button is-primary" onClick={primary.go}>{primary.label}</button>
      <button type="button" className="home-button" onClick={onReport}>Report an issue</button>
     </div>
     {latest&&<p className="home-note"><span className="mono">{when(latest.created_at)}</span> latest report, from {latest.building}.</p>}
    </div>
    <div className="home-hero-map">
     <HeroMap sites={ws.sites} buildings={ws.buildings} pins={pins} selected={index} onSelect={setPicked} label="Campus map of the reports that need attention">
      {card?<div className="home-card" aria-live="polite">
       <div className="home-card-top"><span className="home-card-kind"><i style={{background:`var(--color-category-${categorySlot(card.category)})`}} aria-hidden="true"/>{card.category}</span><span className="mono">{dayWord(card.created_at,now)}</span></div>
       <p className="home-card-time mono">{clock(card.created_at)}</p>
       <p className="home-card-issue">{card.title}</p>
       <p className="home-card-place">{card.building}, {card.room}</p>
       <dl className="home-card-facts">
        <div><dt>Ticket</dt><dd className="mono">{card.ticket_no}</dd></div>
        <div><dt>Priority</dt><dd>{card.priority_band?`${card.priority_band}, ${card.priority_score}`:card.priority}</dd></div>
        <div><dt>Status</dt><dd>{statusLabel(card)}</dd></div>
        <div><dt>Reported by</dt><dd>{card.reporter_name||'Not given'}</dd></div>
       </dl>
       <div className="home-card-foot">
        <button type="button" className="home-card-step" aria-label="Previous report" onClick={()=>step(-1)} disabled={focus.length<2}><ChevronLeft size={18}/></button>
        <button type="button" className="home-card-go" onClick={()=>onOpen(card.id)}>{isReviewer&&needsReview(card)?'Review it':'Open it'}</button>
        <button type="button" className="home-card-step" aria-label="Next report" onClick={()=>step(1)} disabled={focus.length<2}><ChevronRight size={18}/></button>
       </div>
      </div>:<div className="home-card is-quiet"><p className="home-card-issue">No open reports.</p><p className="home-card-place">When someone reports a problem, it shows up on this map.</p></div>}
     </HeroMap>
    </div>
   </div>
  </section>

  <div className="home-section"><CampusModel/></div>

  <section className="home-section" aria-labelledby="book-title">
   <div className="home-book">
    <div className="home-book-head">
     <div><h2 id="book-title" className="home-h2">The book</h2><p className="home-sub">{org.name}, every complaint, newest first.</p></div>
     <div className="home-tabs" role="group" aria-label="Show">{tabs.map(t=><button key={t.id} type="button" aria-pressed={tab===t.id} onClick={()=>setTab(t.id)}>{t.label}<span className="mono">{t.count}</span></button>)}</div>
    </div>
    {rows.length?<div className="home-book-scroll"><table className="home-book-table">
     <thead><tr><th scope="col">When</th><th scope="col">Category</th><th scope="col">Issue</th><th scope="col">Place</th><th scope="col">Ticket</th><th scope="col">Status</th><th scope="col">Reported by</th></tr></thead>
     <tbody>{rows.map(t=><tr key={t.id} className="clickable" onClick={()=>onOpen(t.id)}>
      <td className="mono">{when(t.created_at)}</td>
      <td><CategoryChip category={t.category}/></td>
      <td className="home-book-issue"><button type="button" className="row-open" aria-label={`Open ${t.ticket_no}, ${t.title}`} onClick={event=>{event.stopPropagation();onOpen(t.id);}}/>{t.title}</td>
      <td>{t.building}<small>{t.room}</small></td>
      <td className="mono">{t.ticket_no}</td>
      <td><span className={'pill '+statusColor(t)}>{statusLabel(t)}</span></td>
      <td>{t.reporter_name||'Not given'}</td>
     </tr>)}</tbody>
    </table></div>:<p className="home-empty">Nothing here right now.</p>}
    <div className="home-book-foot"><button type="button" className="button-link" onClick={()=>onNavigate('complaints')}>See all {tickets.length} complaints<ArrowRight size={16} aria-hidden="true"/></button></div>
   </div>
  </section>

  <section className="home-section" aria-labelledby="day-title">
   <div className="home-day-head"><h2 id="day-title" className="home-h2">{dayStart?(today?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'long'}).format(dayStart))+', by the hour':'By the hour'}</h2>{dayStart>0&&<p className="home-sub">{longDate(dayStart)}, {org.name}</p>}</div>
   {dayStart?<div className="home-day-scroll"><div className="home-day">
    <div className="home-day-row home-day-scale"><span/><div className="home-day-track">{ticks.map(h=><span key={h} className="mono" style={{left:`${(h-lo)/(hi-lo)*100}%`}}>{String(h).padStart(2,'0')}:00</span>)}</div></div>
    {laid.map(line=><div key={line.label} className="home-day-row" style={{['--lanes' as string]:line.lanes}}>
     <span className="home-day-label">{line.label}</span>
     <div className="home-day-track">
      {ticks.map(h=><i key={h} className="home-day-hour" style={{left:`${(h-lo)/(hi-lo)*100}%`}} aria-hidden="true"/>)}
      {line.events.length?line.events.map(e=><button key={e.t.id+line.label} type="button" className={'home-day-event shape-'+line.shape+(e.at===newest?' is-latest':'')+(e.p>70?' is-flip':'')} style={{left:`${e.p}%`,top:`${e.lane*68+10}px`}} onClick={()=>onOpen(e.t.id)} aria-label={`${line.label} at ${clock(e.at)}: ${e.t.title}, ${e.t.building}`}>
       <i aria-hidden="true"/><span><b className="mono">{clock(e.at)}</b>{e.t.title}<small className="mono">{e.t.building}</small></span>
      </button>):<span className="home-day-none">None</span>}
     </div>
    </div>)}
   </div></div>:<p className="home-empty">Nothing has been reported yet.</p>}
  </section>

  <section className="home-section home-review" aria-labelledby="review-title">
   <div className="home-review-copy">
    <h2 id="review-title" className="home-h2">Ready when the review comes</h2>
    <p className="home-lead">Use these records for the weekly facilities review.</p>
    <ul className="home-review-list">
     <li><button type="button" onClick={()=>onNavigate('reports')}><b>Report statistics</b><span>See report totals and time to resolution.</span><ArrowRight size={18} aria-hidden="true"/></button></li>
     <li><button type="button" onClick={()=>onNavigate('repairs')}><b>Repairs</b><span>Completed repairs, who recorded each fix and when.</span><ArrowRight size={18} aria-hidden="true"/></button></li>
     {isReviewer&&<li><button type="button" onClick={()=>onNavigate('insights:repeats')}><b>Repeats</b><span>Rooms with repeated problems.</span><ArrowRight size={18} aria-hidden="true"/></button></li>}
    </ul>
   </div>
   <div className="home-review-board">
    {waiting?<div className="home-card is-static">
     <div className="home-card-top"><span className="home-card-kind"><i style={{background:`var(--color-category-${categorySlot(waiting.category)})`}} aria-hidden="true"/>Oldest waiting</span><span className="mono">{now?span(now-waiting.created_at):''}</span></div>
     <p className="home-card-time mono">{clock(waiting.created_at)}</p>
     <p className="home-card-issue">{waiting.title}</p>
     <p className="home-card-place">{waiting.building}, {waiting.room} · {dayWord(waiting.created_at,now)}</p>
     <div className="home-card-foot"><button type="button" className="home-card-go" onClick={()=>onOpen(waiting.id)}>Review it</button></div>
    </div>:<div className="home-card is-static is-quiet"><p className="home-card-issue">Nothing is waiting.</p><p className="home-card-place">{tickets.length?'No reports are waiting for review.':'No reports have arrived yet.'}</p></div>}
    <div className="home-week">
     <p className="home-week-title">This week</p>
     <p className="home-sub mono">{weekAgo?`${new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'}).format(weekAgo)} to ${new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'}).format(now)}`:org.name}</p>
     <dl className="home-week-figures">
      <div><dt>Reported</dt><dd className="mono">{reportedWeek.length}</dd></div>
      <div><dt>Fixed</dt><dd className="mono">{fixedWeek}</dd></div>
      <div><dt>Open now</dt><dd className="mono">{open.length}</dd></div>
      <div><dt>Typical fix</dt><dd className="mono">{median===null?'None yet':span(median)}</dd></div>
     </dl>
     {kinds.length>0&&<ul className="home-week-kinds">{kinds.map(([name,count])=><li key={name}><CategoryChip category={name}/><span className="mono">{count}</span></li>)}</ul>}
     <button type="button" className="home-button" onClick={onExport}><Download size={16} aria-hidden="true"/>Export CSV</button>
    </div>
   </div>
  </section>
 </div>;
}
