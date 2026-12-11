'use client';
import UrgentHelp from './urgent-help';
import {Bell,Camera,Hammer,LogOut,SearchCheck,ShieldAlert} from 'lucide-react';
import BmsitInformation from './bmsit-information';
import {CategoryChip,Empty,ThemeToggle,initials} from './ui';
import {categories,statusColor,statusLabel} from '@/lib/domain';
import {clock,dayWord,needsReview,plainStatus,useNow} from './home-data';
import type {CampusIdentity,Complaint,Organisation,Workspace} from '@/lib/models';

type Update = {id:string; ticket:Complaint; at:number; message:string; unread:boolean};

export function UpdatesPage({ws,onOpen}:{ws:Workspace;onOpen:(id:string)=>void}){
 const now=useNow();
 const tickets=new Map(ws.tickets.map(ticket=>[ticket.id,ticket]));
 const followed=new Set(ws.following);
 const {role,id:memberId}=ws.member;
 const latestNotice=new Map<string,number>();
 const updates:Update[]=[];

 // Keep original notification history for reports this account can view.
 for(const notice of ws.notifications){
  const ticket=tickets.get(notice.complaint_id);
  if(!ticket)continue;
  latestNotice.set(ticket.id,Math.max(latestNotice.get(ticket.id)??0,notice.created_at));
  updates.push({id:'notice-'+notice.id,ticket,at:notice.created_at,message:notice.message,unread:!notice.read_at});
 }

 for(const ticket of ws.tickets){
  const personal=ticket.own||followed.has(ticket.id);
  const work=role==='admin'||(role==='verifier'&&needsReview(ticket))||(role==='technician'&&ticket.assignee_id===memberId);
  const at=Math.max(ticket.created_at,ticket.updated_at||0);
  if((personal||work)&&at>(latestNotice.get(ticket.id)??0)){
   updates.push({id:'report-'+ticket.id,ticket,at,message:ticket.title,unread:false});
  }
 }

 if(!updates.length)return <Empty title="No updates yet">Report activity relevant to your role will appear here.</Empty>;
 return <ul className="updates-list">{updates.sort((a,b)=>b.at-a.at).slice(0,30).map(({id,ticket,at,message,unread})=><li key={id}>
  <button type="button" onClick={()=>onOpen(ticket.id)}>
   <span className="updates-when mono">{dayWord(at,now)}<b>{clock(at)}</b></span>
   <span className="updates-what"><span className={unread?'is-new':''}>{message}</span>
    <small>{message!==ticket.title&&ticket.title+' · '}{ticket.building} · <span className="mono">{ticket.ticket_no}</span></small>
   </span>
   <span className={'pill '+statusColor(ticket)}>{ticket.own?plainStatus(ticket):statusLabel(ticket)}</span>
  </button>
 </li>)}</ul>;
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
