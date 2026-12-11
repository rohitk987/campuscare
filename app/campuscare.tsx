'use client';
import {useState,useEffect,useRef,useCallback,useMemo} from 'react';
import type {FormEvent,ReactNode} from 'react';
import {Search,Clock3,Check,ImageOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from '@/components/ui/table';
import {Tabs,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction} from '@/components/ui/alert-dialog';
import {Toaster,toast} from 'sonner';
import {api,read,Picker,Field,Empty,Busy,ago,CategoryChip,PriorityBadge,Avatar,BrandMark} from './ui';
import Image from 'next/image';
import InsightsPanel from './insights-panel';
import {categories,statusLabel,statusColor} from '@/lib/domain';
import AdminDialog from './admin-dialog';
import ReportDialog from './report-dialog';
import CampusLocations from './campus-locations';
import QrLabels from './qr-labels';
import TicketSheet from './ticket-sheet';
import {StudentAccessPanel} from './access-panel';
import VerificationPanel from './signin-panel';
import {accessStatus,signOut} from './access-client';
import type {AccessStatus} from './access-client';
import AppHeader from './app-header';
import type {NavItem,NavSection} from './app-header';
import StaffHome from './home-staff';
import StudentHome from './home-student';
import {HelpPage,ProfilePage,UpdatesPage} from './more-pages';
import {useScrollFeel} from './scroll-feel';
import type {AdminDialogConfig,ApiError,CampusIdentity,Complaint,Member,Notification,Organisation,Site,Workspace} from '@/lib/models';
type ModelContextTool={name:string;description:string;inputSchema:Record<string,unknown>;annotations?:Record<string,boolean>;execute:(input:unknown)=>unknown};
type ModelContextApi={registerTool:(tool:ModelContextTool,options:{signal:AbortSignal})=>Promise<unknown>|unknown};
function assertNoToolArguments(input:unknown){if(typeof input==='object'&&input!==null&&Object.keys(input).length)throw new Error('No arguments expected.');}
function asApiError(value:unknown,fallback:string):ApiError{const message=value instanceof Error?value.message:fallback,status=typeof value==='object'&&value!==null&&'status' in value&&typeof value.status==='number'?value.status:500;return Object.assign(new Error(message),{status});}
const navigation=[{id:'overview',label:'Overview'},{id:'complaints',label:'Complaints'},{id:'verification',label:'Verification'},{id:'locations',label:'Locations'},{id:'people',label:'People'},{id:'students',label:'Student access'},{id:'insights',label:'Insights'},{id:'reports',label:'Report statistics'},{id:'repairs',label:'Completed repairs'},{id:'settings',label:'Settings'},{id:'updates',label:'Updates'},{id:'help',label:'How it works'},{id:'profile',label:'Your profile'}];
function workspaceView(value:string|null,role:string){
 const [requested,section]=value?.split(':')??[];
 const page=requested==='map'?'updates':requested;
 const reviewer=role==='admin'||role==='verifier';
 if(!navigation.some(item=>item.id===page)||
    (['people','students','settings','reports'].includes(page)&&role!=='admin')||
    (['verification','insights'].includes(page)&&!reviewer)||
    (page==='repairs'&&!reviewer&&role!=='technician'))return {page:'overview',tab:'all'};
 const sections:Record<string,string[]>={complaints:['mine','following'],verification:['mine','following'],insights:['repeats'],help:['contacts']};
 return {page,tab:sections[page]?.includes(section)?section:'all'};
}
type WorkspaceHistory={workspaceKey:string;view:string;detail:string};
function readWorkspaceHistory(workspaceKey:string):WorkspaceHistory|undefined{
 const entry=window.history?.state?.campuscareView as WorkspaceHistory|undefined;
 return entry?.workspaceKey===workspaceKey?entry:undefined;
}
function writeWorkspaceHistory(mode:'pushState'|'replaceState',entry:WorkspaceHistory){
 const history=window.history;
 if(!entry.workspaceKey||!history)return;
 try{history[mode]?.({...history.state,campuscareView:entry},'');}catch{ /* Navigation also works without browser history. */ }
}
const byPriority=(a:Complaint,b:Complaint)=>(b.priority_score??0)-(a.priority_score??0)||b.created_at-a.created_at;
export default function CampusCare({initiallyVerified=false}: {initiallyVerified?: boolean}){
 const [user,setUser]=useState<CampusIdentity|null>(null),[orgs,setOrgs]=useState<Organisation[]>([]),[orgId,setOrgId]=useState(''),[ws,setWs]=useState<Workspace|null>(null),[loading,setLoading]=useState(true),[signedOut,setSignedOut]=useState(false),[error,setError]=useState(''),[page,setPage]=useState('overview'),[search,setSearch]=useState(''),[status,setStatus]=useState('all'),[siteFilter,setSiteFilter]=useState('all'),[tab,setTab]=useState('all'),[detail,setDetail]=useState(''),[report,setReport]=useState(false),[adminDialog,setAdminDialog]=useState<AdminDialogConfig|null>(null),[deactivate,setDeactivate]=useState<Member|null>(null);
 const [verification,setVerification]=useState<AccessStatus|null>(null),requestEpoch=useRef(0),[sort,setSort]=useState('newest');
 const [reportPlace,setReportPlace]=useState(''),[qrPrint,setQrPrint]=useState<{building:string;rooms?:string[]}|null>(null),scannedLink=useRef(false);
 const org=orgs.find(o=>o.id===orgId),isAdmin=ws?.member.role==='admin',isReviewer=['admin','verifier'].includes(ws?.member.role??'');
 const viewKey=useRef('');
 const clearWorkspace=useCallback(()=>{requestEpoch.current++;viewKey.current='';setPage('overview');setTab('all');setSearch('');setStatus('all');setSiteFilter('all');setUser(null);setOrgs([]);setWs(null);setOrgId('');setDetail('');setReport(false);setReportPlace('');setQrPrint(null);setAdminDialog(null);setDeactivate(null);setLoading(false);},[]);
 const sameAccount=useCallback((access:AccessStatus)=>user?.id===access.userId&&user?.email?.trim().toLowerCase()===access.email?.trim().toLowerCase(),[user]);
 const bootstrapRef=useRef<(preferred?:string,alreadyVerified?:boolean)=>Promise<boolean>>(async()=>false);
 const accessFailure=useCallback(async(e:ApiError)=>{setError(e.message);if([401,403,428].includes(e.status)){clearWorkspace();setVerification(null);if(e.status===428){const generation=requestEpoch.current;try{const access=await accessStatus();if(generation!==requestEpoch.current)return;if(access.verified){void bootstrapRef.current();return;}setVerification(access);setSignedOut(false);}catch(next){if(generation===requestEpoch.current){setError(next instanceof Error?next.message:'Email verification could not be checked.');setSignedOut(true);}}}else setSignedOut(true);}},[clearWorkspace]);
 const bootstrap=useCallback(async(_preferred?:string,alreadyVerified=false)=>{let generation=++requestEpoch.current;setError('');try{if(!alreadyVerified){const access=await accessStatus();if(generation!==requestEpoch.current)return false;setSignedOut(false);if(!access.verified){clearWorkspace();setVerification(access);return false;}if(user&&!sameAccount(access)){clearWorkspace();generation=requestEpoch.current;}}else{setSignedOut(false);setVerification(null);}await api('initialise',{demo:false});if(generation!==requestEpoch.current)return false;const d=await read<{user:CampusIdentity;organisations:Organisation[]}>('op=bootstrap');if(generation!==requestEpoch.current)return false;if(user&&(d.user.id!==user.id||d.user.email.trim().toLowerCase()!==user.email.trim().toLowerCase())){clearWorkspace();generation=requestEpoch.current;}setUser(d.user);setOrgs(d.organisations);setOrgId(d.organisations[0]?.id||'');return true;}catch(caught){if(generation===requestEpoch.current)await accessFailure(asApiError(caught,'CampusCare could not load.'));return false;}finally{if(generation===requestEpoch.current)setLoading(false)}},[accessFailure,clearWorkspace,sameAccount,user]);
 useEffect(()=>{bootstrapRef.current=bootstrap;},[bootstrap]);
 const loadWorkspace=useCallback(async(id=orgId)=>{if(!id)return;const generation=requestEpoch.current;try{setError('');const d=await read<Workspace>('op=workspace&org='+encodeURIComponent(id));if(generation!==requestEpoch.current)return;if(user&&(d.accessIdentity?.id!==user.id||d.accessIdentity?.email!==user.email.trim().toLowerCase())){clearWorkspace();void bootstrap();return;}
 const key='campuscare:view:'+JSON.stringify([id,d.accessIdentity.id,d.member.role]);
 if(viewKey.current!==key){
  viewKey.current=key;
  let saved=null;
  try{saved=window.sessionStorage.getItem(key);}catch{ /* Storage can be disabled. */ }
  const entry=readWorkspaceHistory(key);
  const view=workspaceView(entry?.view??saved,d.member.role);
  const path=view.page+':'+view.tab;
  const ticket=entry?.view===path?entry?.detail??'':'';
  writeWorkspaceHistory('replaceState',{workspaceKey:key,view:path,detail:ticket});
  setPage(view.page);setTab(view.tab);setDetail(ticket);
 }
 setWs(d);}catch(caught){if(generation===requestEpoch.current)await accessFailure(asApiError(caught,'Workspace could not be loaded.'));}},[accessFailure,bootstrap,clearWorkspace,orgId,user]);
 useEffect(()=>{let active=true;queueMicrotask(()=>{if(active)void bootstrapRef.current(undefined,initiallyVerified)});return()=>{active=false};},[initiallyVerified]);
 useEffect(()=>{if(!orgId)return;let active=true;queueMicrotask(()=>{if(active)void loadWorkspace(orgId)});return()=>{active=false};},[orgId,loadWorkspace]);
 useEffect(()=>{const check=()=>{const generation=requestEpoch.current;if(user)void accessStatus().then(current=>{if(generation!==requestEpoch.current)return;if(!sameAccount(current)){clearWorkspace();void bootstrap();}else if(!current.verified)void accessFailure(Object.assign(new Error('Verify your college email again to continue.'),{status:428}));}).catch(caught=>{if(generation===requestEpoch.current)void accessFailure(asApiError(caught,'Email verification could not be checked.'));});};window.addEventListener('focus',check);const timer=setInterval(check,60_000);return()=>{window.removeEventListener('focus',check);clearInterval(timer);};},[accessFailure,bootstrap,clearWorkspace,sameAccount,user]);
 useEffect(()=>{if(org?.color)document.documentElement.style.setProperty('--color-org',org.color)},[org?.color]);
 const ready=!loading&&!signedOut&&!verification&&!!org&&!!ws&&!!user;
 const viewingUpdates=ready&&page==='updates';
 useEffect(()=>{
  if(!viewingUpdates)return;
  let active=true;
  const generation=requestEpoch.current;
  void api('read_notifications',{orgId}).catch(()=>undefined).then(()=>{
   if(active&&generation===requestEpoch.current)return loadWorkspace();
  });
  return()=>{active=false;};
 },[viewingUpdates,orgId,loadWorkspace]);
 useScrollFeel(page,ready);
 // A room's QR code opens /?at=<room id>. Once the workspace is ready (after sign-in if needed), start a report there.
 useEffect(()=>{
  if(!ready||!ws||scannedLink.current||typeof window==='undefined'||!window.location)return;
  scannedLink.current=true;
  const url=new URL(window.location.href),room=url.searchParams.get('at');if(!room)return;
  url.searchParams.delete('at');window.history?.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  const known=ws.locations.some(l=>l.id===room&&(!l.faculty_only||ws.member.faculty));
  queueMicrotask(()=>{if(known){setReportPlace(room);setReport(true);}else toast.error('This QR code isn’t linked to a room you can report in. Choose the place in the report form instead.');});
 },[ready,ws]);
 useEffect(()=>{if(ready&&page==='help'&&tab==='contacts')document.getElementById('contacts')?.scrollIntoView({block:'start'});},[page,tab,ready]);
 async function refresh(){if(await bootstrap())await loadWorkspace()}
 async function follow(t:Complaint){try{await api('follow',{orgId,ticketId:t.id});toast.success('You’re following this issue.');await loadWorkspace()}catch(e){toast.error((e as Error).message)}}
 const tickets=useMemo(()=>ws?.tickets??[],[ws]),pending=tickets.filter(t=>['pending','needs_info'].includes(t.verification)||t.reopen==='pending'),open=tickets.filter(t=>!['resolved','closed'].includes(t.status)&&!['duplicate','not_confirmed'].includes(t.verification)),resolved=tickets.filter(t=>['resolved','closed'].includes(t.status));
 const filtered=tickets.filter(t=>{const q=search.toLowerCase();return (!q||[t.title,t.ticket_no,t.category,t.building,t.room].some(value=>value.toLowerCase().includes(q)))&&(siteFilter==='all'||t.site_id===siteFilter)&&(status==='all'||statusLabel(t)===status)&&(page!=='verification'||pending.some(p=>p.id===t.id))&&(tab!=='mine'||t.own)&&(tab!=='following'||ws?.following.includes(t.id))});
 const hasFilters=Boolean(search)||status!=='all'||siteFilter!=='all';
 const emptyLedger=hasFilters?<Empty title="No matching complaints">Try changing your search or filters.</Empty>
  :tab==='mine'?<Empty title="You haven’t reported an issue yet">Your reports will appear here after you submit them.</Empty>
  :tab==='following'?<Empty title="You aren’t following any reports yet">Choose Follow on a shared complaint to see its updates here.</Empty>
  :page==='verification'?<Empty title="Nothing is waiting for verification">New reports and reopening requests appear here.</Empty>
  :<Empty title="No complaints yet">Reports from your accessible locations will appear here.</Empty>;
 const title=page==='complaints'&&tab==='mine'?'My reports':navigation.find(n=>n.id===page)?.label||'Overview';
 const metricEntries:Array<[string,number,string]>=[['Open complaints',open.length,'Across accessible facilities'],['Awaiting review',pending.length,'Verification and reopening'],['In progress',tickets.filter(t=>t.status==='in_progress').length,'Active repairs'],['Resolved',resolved.length,'Includes closed complaints']];
 const figures=(across=false)=><dl className={across?'figures figures--across':'figures'}>{metricEntries.map(([label,value,caption])=><div key={label}><dt>{label}</dt><dd className="num">{value}</dd><dd className="cap">{caption}</dd></div>)}</dl>;
 useEffect(()=>{
  const ctx=(document as Document & {modelContext?:ModelContextApi}).modelContext;
  if(!ctx?.registerTool)return;
  const controller=new AbortController();
  const add=(tool:ModelContextTool)=>Promise.resolve(ctx.registerTool(tool,{signal:controller.signal})).catch(()=>undefined);
  add({name:'list_visible_complaints',description:'Read the complaints currently available in the selected CampusCare workspace.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:input=>{assertNoToolArguments(input);return {workspace:org?.name,complaints:tickets.map(ticket=>({id:ticket.id,title:ticket.title,status:statusLabel(ticket),location:`${ticket.building}, ${ticket.room}`}))}}});
  add({name:'start_issue_report',description:'Open the new issue reporting form. This does not submit a complaint; location and camera checks are still required.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false},execute:input=>{assertNoToolArguments(input);if(!ws)throw new Error('Select an authenticated workspace first.');setReport(true);return {opened:true,submitted:false}}});
  return()=>controller.abort();
 },[org,tickets,ws]);
 function exportCSV(){const rows=[['Ticket','Title','Category','Location','Status','Priority','Created'],...tickets.map((t:Complaint)=>[t.ticket_no,t.title,t.category,`${t.building} / ${t.floor} / ${t.room}`,statusLabel(t),t.priority,new Date(t.created_at).toISOString()])];const safe=(v:string|number)=>{let s=String(v);if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='campuscare-complaints.csv';a.click();URL.revokeObjectURL(url);}
 /** Opens a page, or a page and tab written "page:tab" ("complaints:mine", "help:contacts"), at the top. */
 const rememberView=useCallback((view:string)=>{
  try{window.sessionStorage.setItem(viewKey.current,view);}catch{ /* Navigation still works without storage. */ }
 },[]);
 const memberRole=ws?.member.role;
 useEffect(()=>{
  if(!ready||!memberRole)return;
  const restore=()=>{
   const entry=readWorkspaceHistory(viewKey.current);
   const view=workspaceView(entry?.view??null,memberRole);
   const path=view.page+':'+view.tab;
   rememberView(path);
   if(view.page!==page){setSearch('');setStatus('all');setSiteFilter('all');}
   setPage(view.page);setTab(view.tab);
   setDetail(entry?.view===path?entry?.detail??'':'');
   setReport(false);setReportPlace('');setAdminDialog(null);setQrPrint(null);setDeactivate(null);
  };
  window.addEventListener('popstate',restore);
  return()=>window.removeEventListener('popstate',restore);
 },[memberRole,page,ready,rememberView]);
 function recordView(next:string,section:string){
  const view=next+':'+section;
  rememberView(view);
  const entry=readWorkspaceHistory(viewKey.current);
  if(entry?.view!==view||entry.detail)writeWorkspaceHistory('pushState',{workspaceKey:viewKey.current,view,detail:''});
 }
 function openDetail(id:string){
  if(id!==detail){
   const view=page+':'+tab;
   writeWorkspaceHistory(detail?'replaceState':'pushState',{workspaceKey:viewKey.current,view,detail:id});
  }
  setDetail(id);
 }
 function closeDetail(){
  if(readWorkspaceHistory(viewKey.current)?.detail===detail&&window.history?.back)window.history.back();
  else setDetail('');
 }
 function navigate(target:string,nextTab?:string){
  const [next,part]=target.split(':'),where=part??nextTab;
  const view=workspaceView([next,where].join(':'),ws?.member.role??'reporter');
  recordView(view.page,view.tab);setPage(view.page);setTab(view.tab);setDetail('');setSearch('');setStatus('all');setSiteFilter('all');
  window.scrollTo({top:0,behavior:'instant' as ScrollBehavior});

 }
 if(signedOut)return <VerificationPanel status={{}} initialError={error.startsWith('Sign in')?'':error} onVerified={()=>bootstrap()}/>;
 if(verification)return <VerificationPanel key={verification.email} status={verification} onVerified={()=>bootstrap()}/>;
 if(loading||!org||!ws||!user)return <main className="loading-page"><BrandMark size={44} wordmark/><h2>{error?'Workspace unavailable':'Opening your workspace'}</h2>{error?<><p className="body-copy">{error}</p><Button onClick={()=>{void bootstrap();void loadWorkspace()}}>Retry</Button></>:<Busy/>}</main>;
 const isStaff=['admin','verifier','technician'].includes(ws.member.role),roleLabel=ws.member.role==='admin'?'Organisation admin':ws.member.role==='technician'?'Maintenance worker':ws.member.role==='verifier'?'Verifier':'Reporter';
 const unread=ws.notifications.filter((n:Notification)=>!n.read_at).length,current=page==='complaints'&&tab==='mine'?'complaints:mine':page;
 const item=(id:string,extra?:Partial<NavItem>):NavItem=>({id,label:navigation.find(n=>n.id===id)?.label??id,...extra});
 const primary:NavItem[]=isStaff?['overview','complaints',...(isReviewer?['verification','insights']:[]),'locations',...(isAdmin?['reports']:[])].map(id=>item(id,id==='verification'?{count:pending.length}:undefined)):[];
 const sections:NavSection[]=isStaff?[{title:'WORK',items:[item('overview',{label:'Home'}),item('complaints'),...(isReviewer?[item('verification',{count:pending.length}),item('insights')]:[]),item('locations')]},...(isAdmin?[{title:'ADMIN',items:[item('reports'),item('people'),item('students'),item('settings')]}]:[]),{title:'YOU',items:[item('updates',{count:unread}),item('help'),item('profile')]}]
  :[{title:'GO TO',items:[item('overview',{label:'Home'}),item('complaints:mine',{label:'My reports',count:tickets.filter(t=>t.own).length}),item('complaints',{label:'All complaints'}),item('updates',{count:unread})]},{title:'HELP',items:[item('help'),item('help:contacts',{label:'Contacts and helplines'}),item('locations')]},{title:'YOU',items:[item('profile')]}];
 return <div className="app-shell"><Toaster position="bottom-right"/><AppHeader current={current} onNavigate={id=>navigate(id)} primary={primary} sections={sections} user={user} roleLabel={roleLabel} orgName={org.name} unread={unread} emergency={org.emergency_contact} onBell={()=>navigate('updates')} onReport={()=>setReport(true)} onSignOut={()=>void signOut()}/><main className={'main-content'+(page==='overview'?' is-home':'')} id="main">{org.demo===1&&<div className="demo-banner"><span>Demo workspace</span>Fictional sample records. Configure your boundaries before live reporting.</div>}{error&&<div role="alert" className="error-box mb-6">{error}</div>}{page==='overview'?(isStaff?<StaffHome org={org} ws={ws} isAdmin={isAdmin} isReviewer={isReviewer} onOpen={openDetail} onReport={()=>setReport(true)} onNavigate={navigate} onExport={exportCSV}/>:<StudentHome org={org} ws={ws} user={user} onOpen={openDetail} onReport={()=>setReport(true)} onNavigate={navigate}/>):<div className="page-heading"><div><h1>{title}</h1><p className="muted">{({repairs:'Completed work at your accessible locations, newest fix first.',mine:'Every report you made, and how far each one has come.',complaints:'Everything reported so far, and what happens next.',updates:isAdmin?'Recent activity across the reports you manage.':isReviewer?'Reports waiting for review and updates you follow.':ws.member.role==='technician'?'Repairs assigned to you and updates you follow.':'Activity on the reports you’ve made or follow.',help:'What you can report, what happens after you do, and who to call.',profile:'Your account, and how CampusCare looks on this device.',verification:'Look at the photos and location before sending someone.',locations:'Buildings and rooms on campus.',people:'Who is on the team and what they handle.',students:'Which batches can sign in, and until when.',reports:'How much is coming in and how fast it gets fixed.',insights:'Patterns in the complaints, and what to look at first.',settings:'Names, colours and other workspace options.'} as Record<string,string>)[page==='complaints'&&tab==='mine'?'mine':page]}</p></div><div className="row">{page==='people'&&isAdmin?<Button onClick={()=>setAdminDialog({type:'member'})}>Approve member</Button>:page==='locations'&&isAdmin?<Button onClick={()=>setAdminDialog({type:'site'})}>Add site</Button>:page==='reports'&&isAdmin?<Button variant="outline" onClick={exportCSV}>Export CSV</Button>:<Button variant={['verification','students','settings','insights'].includes(page)?'outline':'default'} onClick={()=>setReport(true)}>Report an issue</Button>}</div></div>}
 {page==='reports'&&isAdmin&&<>{figures(true)}<Reports tickets={tickets} org={org}/></>}
 {(page==='complaints'||page==='verification')&&<section className="ledger"><div className="ledger-tools"><div className="row"><Tabs value={tab} onValueChange={value=>{recordView(page,value);setTab(value);}}><TabsList><TabsTrigger value="all">All issues</TabsTrigger><TabsTrigger value="mine">My reports</TabsTrigger><TabsTrigger value="following">Following</TabsTrigger></TabsList></Tabs><span className="muted">{filtered.length} {filtered.length===1?'complaint':'complaints'}</span></div><Picker label="Sort complaints" value={sort} onChange={setSort} options={[{value:'newest',label:'Newest first'},{value:'priority',label:'Highest suggested priority first'}]}/><div className="filter-bar"><div className="search-field"><Search size={16}/><Input aria-label="Search complaints" placeholder="Search tickets, locations, issues…" value={search} onChange={e=>setSearch(e.target.value)}/></div><Picker label="Filter by status" value={status} onChange={setStatus} options={[{value:'all',label:'All statuses'},...Array.from(new Set(tickets.map(statusLabel))).map(s=>({value:s,label:s}))]}/><Picker label="Filter by site" value={siteFilter} onChange={setSiteFilter} options={[{value:'all',label:'All sites'},...ws.sites.map((s:Site)=>({value:s.id,label:s.name}))]}/></div></div><ComplaintTable empty={emptyLedger} orgId={orgId} tickets={sort==='priority'?[...filtered].sort(byPriority):filtered} open={openDetail} embedded follow={follow} following={ws.following}/></section>}
 {page==='repairs'&&isStaff&&<RepairHistory tickets={resolved} onOpen={openDetail}/>}
 {page==='insights'&&isReviewer&&<InsightsPanel openRepeats={tab==='repeats'} org={org} workspace={ws} onOpen={openDetail} onChanged={()=>loadWorkspace()}/>}
 {page==='locations'&&<CampusLocations workspace={ws} isAdmin={isAdmin} edit={setAdminDialog} printCodes={(building,rooms)=>setQrPrint({building,rooms})}/>}
 {page==='people'&&isAdmin&&<section className="ledger"><div className="section-head"><h2>Members & access</h2><span className="muted">{ws.members.filter((m:Member)=>m.active).length} active</span></div><Table><TableHeader><TableRow><TableHead>Member</TableHead><TableHead>Role</TableHead><TableHead>Site access</TableHead><TableHead>Status</TableHead><TableHead/></TableRow></TableHeader><TableBody>{ws.members.map((m:Member)=><TableRow key={m.id}><TableCell><div className="issue-cell"><strong>{m.name}</strong><small>{m.email}</small></div></TableCell><TableCell className="capitalize" data-label="Role">{m.main?'Main admin':m.role==='technician'?'Maintenance worker':m.role}{m.main&&<small className="muted block normal-case">Appoints and removes admins</small>}{!!m.faculty&&<small className="muted block normal-case">Faculty</small>}{m.role==='reporter'&&!!m.direct_sign_in&&<small className="muted block normal-case">Can sign in without the student list</small>}</TableCell><TableCell data-label="Site access">{m.site_scope==='*'?'All sites':ws.sites.filter((s:Site)=>m.site_scope.split(',').includes(s.id)).map((s:Site)=>s.name).join(', ')}</TableCell><TableCell><span className={'pill '+(!m.active?'rose':m.user_id?'green':'amber')}>{!m.active?'Inactive':m.user_id?'Active':'Approved, awaiting sign-in'}</span></TableCell><TableCell>{m.id!==ws.member.id&&(!m.main&&(m.role!=='admin'||ws.member.main)?<div className="row"><Button variant="ghost" size="sm" onClick={()=>setAdminDialog({type:'member',record:m})}>Change access</Button>{!!m.active&&<Button variant="ghost" size="sm" onClick={()=>setDeactivate(m)}>Deactivate</Button>}</div>:<small className="muted">{m.main?'Can’t be changed':'Only the main admin can change admins'}</small>)}</TableCell></TableRow>)}</TableBody></Table><p className="footnote mt-6">Approved current students join as reporters after email OTP verification. Staff access must use @bmsit.in or @bmsit.ac.in. Deactivated members cannot rejoin automatically; an administrator can switch them back on with Change access. A reporter who is not on the student list can sign in only if you allow it when approving them or in Change access. Only the main admin, the setup administrator, appoints, changes or removes admins; other admins manage verifiers, maintenance workers and reporters. Nobody can change the main admin’s access.</p></section>}
 {page==='students'&&isAdmin&&<StudentAccessPanel onAccessFailure={accessFailure}/>}
 {page==='settings'&&isAdmin&&<SettingsPanel key={org.id+org.name} org={org} onSaved={refresh} ws={ws} onLocations={()=>navigate('locations')}/>}
 {page==='updates'&&<UpdatesPage ws={ws} onOpen={openDetail}/>}
 {page==='help'&&<HelpPage org={org} onReport={()=>setReport(true)}/>}
 {page==='profile'&&<ProfilePage user={user} org={org} ws={ws} roleLabel={roleLabel} onSignOut={()=>void signOut()} onNavigate={navigate}/>}
 </main>
 <footer className="app-foot"><div><span>CampusCare, {org.name} · the facility help desk for colleges and workplaces</span><span>Location-assisted reporting</span></div></footer>
 {adminDialog&&<AdminDialog key={adminDialog.type+(adminDialog.record?.id||'')} config={adminDialog} org={org} workspace={ws} onClose={()=>setAdminDialog(null)} onSaved={async()=>{await loadWorkspace(orgId)}}/>}
 {qrPrint&&isAdmin&&<QrLabels key={qrPrint.building+(qrPrint.rooms?.join()??'')} building={qrPrint.building} rooms={qrPrint.rooms} workspace={ws} onClose={()=>setQrPrint(null)}/>}
 {report&&<ReportDialog org={org} workspace={ws} place={reportPlace||undefined} onClose={()=>{setReport(false);setReportPlace('');}} onFollow={follow} onCreated={async(id:string)=>{await loadWorkspace();openDetail(id)}}/>}
 {detail&&<TicketSheet key={detail} id={detail} org={org} workspace={ws} onClose={closeDetail} onChanged={()=>loadWorkspace()}/>}
 <AlertDialog open={!!deactivate} onOpenChange={o=>!o&&setDeactivate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Deactivate {deactivate?.name}?</AlertDialogTitle><AlertDialogDescription>This removes their access to this workspace. Existing complaint history will be retained.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={async()=>{const member=deactivate;if(!member)return;try{await api('deactivate_member',{orgId,memberId:member.id});setDeactivate(null);await loadWorkspace();toast.success('Membership deactivated.')}catch(e){toast.error((e as Error).message)}}}>Deactivate</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </div>;
}
function RepairHistory({tickets,onOpen}:{tickets:Complaint[];onOpen:(id:string)=>void}){
 const latestFirst=[...tickets].sort((a,b)=>(b.resolved_at??0)-(a.resolved_at??0));
 return <section className="ledger panel">
  {tickets.length?<Table>
   <TableHeader><TableRow><TableHead>Issue</TableHead><TableHead>Location</TableHead><TableHead>Recorded by</TableHead><TableHead>Resolved on</TableHead></TableRow></TableHeader>
   <TableBody>{latestFirst.map(t=><TableRow key={t.id}>
    <TableCell><button type="button" className="button-link" onClick={()=>onOpen(t.id)}>{t.ticket_no} · {t.title}</button></TableCell>
    <TableCell>{t.building}, {t.room}</TableCell><TableCell>{t.resolved_by||'Unavailable'}</TableCell>
    <TableCell>{t.resolved_at?new Date(t.resolved_at).toLocaleString():'Unavailable'}</TableCell>
   </TableRow>)}</TableBody>
  </Table>:<Empty title="No completed repairs yet">A repair appears here when staff mark the issue resolved.</Empty>}
 </section>;
}
type ComplaintTableProps={empty:ReactNode;orgId:string;tickets:Complaint[];open:(id:string)=>void;title?:string;extra?:ReactNode;embedded?:boolean;follow?:(ticket:Complaint)=>void|Promise<void>;following?:string[]};
function ComplaintTable({empty,orgId,tickets,open,title,extra,embedded=false,follow,following=[]}:ComplaintTableProps){
 const content=<>{title&&<div className="section-head"><div><h2>{title}</h2><p className="muted">The latest across your accessible locations.</p></div>{extra}</div>}{tickets.length?<Table className="complaints-table"><TableHeader><TableRow><TableHead>Issue</TableHead><TableHead>Location</TableHead><TableHead>Status</TableHead><TableHead>Suggested priority</TableHead><TableHead>Reported</TableHead><TableHead/></TableRow></TableHeader><TableBody>{tickets.map(ticket=><TableRow className="clickable" key={ticket.id} onClick={()=>open(ticket.id)}><TableCell><div className="issue-with-thumb">{ticket.has_photo?<Image className="thumb" src={`/api/campuscare?op=photo&org=${orgId}&id=${ticket.id}`} alt="" width={44} height={44} unoptimized loading="lazy"/>:<span className="thumb thumb-empty" aria-hidden="true"><ImageOff size={16}/></span>}<div className="issue-cell"><strong>{ticket.title}</strong><button type="button" className="row-open" aria-label={`Open ${ticket.ticket_no}, ${ticket.title}`} onClick={event=>{event.stopPropagation();open(ticket.id)}}/><small><span className="ticket-id">{ticket.ticket_no}</span><CategoryChip category={ticket.category}/></small></div></div></TableCell><TableCell><div className="issue-cell"><span>{ticket.building}</span><small>{ticket.floor}, {ticket.room}</small></div></TableCell><TableCell><div className="status-cell"><span className={'pill '+statusColor(ticket)}>{statusLabel(ticket)}</span>{ticket.assignee_name&&<small><Avatar name={ticket.assignee_name} size="sm"/>{ticket.assignee_name}</small>}</div></TableCell><TableCell data-label="Suggested priority"><PriorityBadge score={ticket.priority_score} band={ticket.priority_band}/></TableCell><TableCell className="whitespace-nowrap measured" data-label="Reported">{ago(ticket.created_at)}</TableCell><TableCell>{follow&&!ticket.own?<Button size="sm" variant="ghost" disabled={following.includes(ticket.id)} onClick={event=>{event.stopPropagation();void follow(ticket)}}>{following.includes(ticket.id)?'Following':'Follow'}</Button>:null}</TableCell></TableRow>)}</TableBody></Table>:empty}</>;
 return embedded?content:<section className="ledger panel">{content}</section>;
}
function CategoryChart({tickets}:{tickets:Complaint[]}){const groups=categories.map(name=>({name,count:tickets.filter(ticket=>ticket.category===name).length})).filter(group=>group.count).sort((a,b)=>b.count-a.count);return <section className="category-chart"><div className="section-head"><h2>Open issues by category</h2></div>{groups.length?groups.map(group=><div className="category-bar" key={group.name}><div><span>{group.name}</span><strong>{group.count}</strong></div><div className="bar-track"><span style={{width:(group.count/Math.max(1,tickets.length)*100)+'%'}}/></div></div>):<Empty title="No open issues">Categories appear as reports arrive.</Empty>}</section>}
function Reports({tickets,org}:{tickets:Complaint[];org:Organisation}){
 const [now,setNow]=useState(0);
 useEffect(()=>{const first=window.setTimeout(()=>setNow(Date.now()),0),interval=window.setInterval(()=>setNow(Date.now()),60_000);return()=>{window.clearTimeout(first);window.clearInterval(interval)}},[]);
 const done=tickets.filter((ticket):ticket is Complaint&{resolved_at:number}=>ticket.resolved_at!==null),times=done.map(ticket=>(ticket.resolved_at-ticket.created_at)/3600000).sort((a,b)=>a-b),median=times.length?(times[Math.floor((times.length-1)/2)]+times[Math.floor(times.length/2)])/2:null,overdue=tickets.filter(ticket=>['pending','needs_info'].includes(ticket.verification)&&now-ticket.created_at>org.response_hours*3600000);
 return <><div className="overview-grid overview-grid--even"><CategoryChart tickets={tickets.filter(ticket=>!['resolved','closed'].includes(ticket.status))}/><section><div className="section-head"><h2>Response & resolution</h2></div><dl className="figures"><div><dt>Median time to resolution</dt><dd className="num">{median===null?'None yet':median.toFixed(1)+' h'}</dd><dd className="cap">Based on {times.length} resolved records; includes time on hold.</dd></div><div><dt>Past review target</dt><dd className="num">{overdue.length}</dd><dd className="cap">Unverified complaints older than {org.response_hours} hours.</dd></div><div><dt>Reopening requests</dt><dd className="num">{tickets.filter(ticket=>ticket.reopen==='pending').length}</dd><dd className="cap">Waiting for staff review.</dd></div></dl></section></div><p className="footnote mt-6">Metrics use the records you are authorised to see. {org.demo?'This workspace contains fictional sample data; these are not real performance results.':'Sample size and incomplete tickets affect these figures.'}</p></>;
}
type SettingsDraft={name:string;color:string;max_accuracy:string|number;response_hours:string|number;emergency_contact:string;identifier_label:string};
type SettingsPanelProps={org:Organisation;onSaved:()=>Promise<void>;ws:Workspace;onLocations:()=>void};
function SettingsPanel({org,onSaved,ws,onLocations}:SettingsPanelProps){
 const [v,setV]=useState<SettingsDraft>({...org}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const set=(key:keyof SettingsDraft)=>(value:string)=>setV(previous=>({...previous,[key]:value}));
 async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError('');try{await api('save_settings',{orgId:org.id,name:v.name,color:v.color,max_accuracy:Number(v.max_accuracy),response_hours:Number(v.response_hours),emergency_contact:v.emergency_contact,identifier_label:v.identifier_label});toast.success('Workspace settings saved.');await onSaved()}catch(caught){setError((caught as Error).message)}finally{setBusy(false)}}
 const readiness:Array<[boolean,string]>=[[ws.sites.length>0,'Site added'],[ws.sites.some(site=>site.enabled===1),'Site boundary enabled'],[ws.buildings.some(building=>building.latitude!==null),'Building mapped'],[ws.locations.length>0,'Rooms and areas added']];
 return <div className="settings-grid"><form className="settings-form" onSubmit={save}><h2>Organisation settings</h2>{error&&<div role="alert" className="error-box">{error}</div>}<div className="form-grid"><Field label="Organisation name" value="BMSIT" onChange={()=>{}} readOnly hint="Fixed for the first campus pilot."/><Field label="Member identifier label" value={v.identifier_label} onChange={set('identifier_label')} required/><Field label="Accent colour" type="color" value={v.color} onChange={set('color')}/><Field label="Review target (hours)" type="number" min={1} max={720} value={v.response_hours} onChange={set('response_hours')} required/><div className="span-2"><Field label="Maximum location uncertainty (metres)" type="number" min={5} max={100} value={v.max_accuracy} onChange={set('max_accuracy')} hint="Test on site. Readings whose uncertainty crosses the site boundary are rejected." required/></div><div className="span-2"><Field label="Emergency contact instructions" value={v.emergency_contact} onChange={set('emergency_contact')} multiline required maxLength={200} hint="Include the name and number of any campus contact approved for urgent calls."/></div></div><div className="form-actions"><Button type="submit" disabled={busy}>{busy&&<Busy/>}Save settings</Button></div></form><aside className="well"><section><h2>Reporting readiness</h2>{readiness.map(([ready,label])=><div className={ready?'readiness is-ready':'readiness'} key={label}>{ready?<Check size={16}/>:<Clock3 size={16}/>}{label}</div>)}<Button variant="outline" onClick={onLocations}>Manage locations</Button></section><section><h2>Required for every report</h2><p className="body-copy">An active BMSIT account, an authorised site location, a freshly captured photo, and staff verification.</p><p className="body-copy mt-3">Location is collected during reporting only. GPS and camera evidence cannot independently establish whether a fault is genuine.</p></section></aside></div>;
}
