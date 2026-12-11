import test,{beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

// Exercise the production root component with a small hook renderer and synthetic
// API responses. Visual child components are boundaries; access effects are real.
const original={window:globalThis.window,document:globalThis.document,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
let hooks=[],cursor=0,effects=[],dirty=false,tree,visitor,delayed=[],delayWorkspace=false,rooms=[],toasts=[],people=[],mainAdmin=false;
const listeners=new Map();
const admin={id:'admin-id',email:'admin@bmsit.in',name:'Admin'},student={id:'student-id',email:'student@bmsit.in',name:'Student'};
const org={id:'bmsit-pilot',name:'BMSIT',color:'#305bea',demo:0};
const copy=value=>JSON.parse(JSON.stringify(value));
function workspace(identity){return {accessIdentity:{id:identity.id,email:identity.email},member:{id:identity.id,role:identity.role??(identity.id===admin.id?'admin':'reporter'),main:mainAdmin&&identity.id===admin.id},sites:[],buildings:[],locations:copy(rooms),members:identity.id===admin.id?copy(people):[],notifications:[],following:[],tickets:identity.id===admin.id?[{id:'private',title:'Private admin-only issue',category:'Electrical',ticket_no:'CC-1',verification:'verified',status:'open',reopen:'none',priority:'Normal',building:'A',room:'Office',floor:'1',created_at:Date.now()}]:[]};}
const harness={
 useState(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:typeof initial==='function'?initial():initial};return [hooks[index].value,next=>{hooks[index].value=typeof next==='function'?next(hooks[index].value):next;dirty=true;}];},
 useRef(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:{current:initial}};return hooks[index].value;},
 useCallback(callback,deps){const index=cursor++,previous=hooks[index];if(!previous||deps.some((value,i)=>!Object.is(value,previous.deps[i])))hooks[index]={deps,value:callback};return hooks[index].value;},
 useMemo(factory,deps){const index=cursor++,previous=hooks[index];if(!previous||deps.some((value,i)=>!Object.is(value,previous.deps[i])))hooks[index]={deps,value:factory()};return hooks[index].value;},
 useEffect(fn,deps){const index=cursor++,previous=hooks[index];if(!previous||!deps||deps.some((value,i)=>!Object.is(value,previous.deps[i]))){hooks[index]={deps,cleanup:previous?.cleanup};effects.push(()=>{previous?.cleanup?.();hooks[index].cleanup=fn();});}},
 api:async()=>({ok:true}),
 toastError:message=>toasts.push(message),
 accessStatus:async()=>({userId:visitor.id,email:visitor.email,verified:true,configured:true}),
 async read(query){
  const identity=copy(visitor);
  if(query==='op=bootstrap')return {user:identity,organisations:[{...org,role:identity.id===admin.id?'admin':'reporter'}]};
  const response=workspace(identity);
  if(delayWorkspace){delayWorkspace=false;return new Promise(resolve=>delayed.push(()=>resolve(response)));}
  return response;
 },
};
globalThis.__campuscareClientTest=harness;
const source=await readFile(new URL('../app/campuscare.tsx',import.meta.url),'utf8');
const iconNames=source.match(/import \{([^}]+)\} from 'lucide-react'/)[1].split(',');
const uiNames=['Sidebar','SidebarContent','SidebarFooter','SidebarHeader','SidebarInset','SidebarMenu','SidebarMenuButton','SidebarMenuItem','SidebarProvider','SidebarTrigger','Button','Input','Table','TableBody','TableCell','TableHead','TableHeader','TableRow','DropdownMenu','DropdownMenuTrigger','DropdownMenuContent','DropdownMenuItem','DropdownMenuSeparator','DropdownMenuLabel','Tabs','TabsList','TabsTrigger','Dialog','DialogContent','DialogHeader','DialogTitle','DialogDescription','AlertDialog','AlertDialogContent','AlertDialogHeader','AlertDialogTitle','AlertDialogDescription','AlertDialogFooter','AlertDialogCancel','AlertDialogAction','Toaster','Picker','Field','Empty','Busy','VerificationPanel','StudentAccessPanel'];
const placeholders=names=>names.map(name=>`export function ${name}(){return null;}`).join('\n');
const bundle=await build({entryPoints:['app/campuscare.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'client-test-boundaries',setup(plugin){
 plugin.onResolve({filter:/^(react(?:\/jsx-runtime)?|lucide-react|sonner|next\/image|@\/components\/ui\/.*|\.\/ui|\.\/access-panel|\.\/signin-panel|\.\/access-client|\.\/admin-dialog|\.\/report-dialog|\.\/ticket-sheet|\.\/insights-panel|\.\/app-header|\.\/home-staff|\.\/home-student|\.\/more-pages|\.\/scroll-feel|\.\/qr-labels)$/},args=>({path:args.path,namespace:'client-boundary'}));
 plugin.onLoad({filter:/.*/,namespace:'client-boundary'},args=>{
  if(args.path==='react')return {contents:"export const {useState,useEffect,useRef,useCallback,useMemo}=globalThis.__campuscareClientTest;"};
  if(args.path==='react/jsx-runtime')return {contents:"export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='fragment';"};
  if(args.path==='lucide-react')return {contents:placeholders(iconNames)};
  if(args.path==='next/image')return {contents:"export default function Image(){return null;}"};
  if(args.path==='./ui')return {contents:placeholders(['Picker','SelectField','Field','Empty','Busy','CategoryChip','PriorityBadge','Avatar','Meter','BrandMark','ThemeToggle'])+"\nexport const {api,read}=globalThis.__campuscareClientTest;export const initials=()=>'';export const ago=()=>'';"};
  if(args.path==='./access-panel')return {contents:placeholders(['VerificationPanel','StudentAccessPanel'])+"\nexport const {accessStatus}=globalThis.__campuscareClientTest;export const signOut=async()=>{};"};
  if(args.path==='./signin-panel')return {contents:"export default function VerificationPanel(){return null;}"};
  if(args.path==='./access-client')return {contents:"export const {accessStatus}=globalThis.__campuscareClientTest;export const signOut=async()=>{};"};
  if(['./admin-dialog','./report-dialog','./ticket-sheet','./insights-panel'].includes(args.path)){const name={'./admin-dialog':'AdminDialog','./report-dialog':'ReportDialog','./ticket-sheet':'TicketSheet','./insights-panel':'InsightsPanel'}[args.path];return {contents:`export default function ${name}(){return null;}`};}
  if(args.path==='./app-header')return {contents:"export default function AppHeader(){return null;}"};
  if(args.path==='./home-staff')return {contents:"export default function StaffHome(){return null;}"};
  if(args.path==='./home-student')return {contents:"export default function StudentHome(){return null;}"};
  if(args.path==='./more-pages')return {contents:placeholders(['HelpPage','ProfilePage','UpdatesPage'])};
  if(args.path==='./scroll-feel')return {contents:"export function useScrollFeel(){}"};
  if(args.path==='./qr-labels')return {contents:"export default function QrLabels(){return null;}"};
  return {contents:placeholders(uiNames)+"\nexport const toast={success(){},error:message=>globalThis.__campuscareClientTest.toastError(message)};"};
 });
}}]});
const {default:CampusCare}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function render(){dirty=false;cursor=0;tree=CampusCare({});const work=effects;effects=[];for(const effect of work)effect();}
async function flush(){for(let i=0;i<30;i++){if(dirty)render();await new Promise(resolve=>setImmediate(resolve));}if(dirty)render();}
function find(value,predicate){if(!value||typeof value!=='object')return null;if(predicate(value))return value;for(const item of Object.values(value)){if(typeof item==='function')continue;if(Array.isArray(item)){for(const child of item){const found=find(child,predicate);if(found)return found;}}else{const found=find(item,predicate);if(found)return found;}}return null;}
const containsPrivate=()=>JSON.stringify(tree).includes('Private admin-only issue');
beforeEach(()=>{
 hooks=[];cursor=0;effects=[];dirty=true;tree=null;visitor=copy(admin);delayed=[];delayWorkspace=false;rooms=[];toasts=[];people=[];mainAdmin=false;listeners.clear();
 globalThis.window={addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);},setTimeout,clearTimeout};
 globalThis.document={documentElement:{style:{setProperty(){}}}};
 globalThis.setInterval=()=>1;globalThis.clearInterval=()=>{};
});
after(()=>{for(const [key,value] of Object.entries(original)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}delete globalThis.__campuscareClientTest;});

test('focus after switching from admin to student removes the old privileged workspace',async()=>{
 await flush();assert.equal(containsPrivate(),true);visitor=copy(student);listeners.get('focus')();await flush();assert.equal(containsPrivate(),false);assert.equal(hooks[0].value.id,student.id);assert.equal(hooks[3].value.member.role,'reporter');
});
test('a delayed admin workspace response cannot restore private data after an account switch',async()=>{
 await flush();const home=find(tree,node=>node.type?.name==='StaffHome');assert.ok(home);home.props.onOpen('private');await flush();const detail=find(tree,node=>node.type?.name==='TicketSheet');assert.ok(detail);
 delayWorkspace=true;const oldRequest=detail.props.onChanged();await flush();assert.equal(delayed.length,1);
 visitor=copy(student);listeners.get('focus')();await flush();assert.equal(containsPrivate(),false);assert.equal(hooks[3].value.member.role,'reporter');
 delayed[0]();await oldRequest;await flush();assert.equal(containsPrivate(),false);assert.equal(hooks[3].value.member.role,'reporter');
});
test('workspace response from a newly switched account forces a fresh bootstrap',async()=>{
 await flush();const home=find(tree,node=>node.type?.name==='StaffHome');home.props.onOpen('private');await flush();const detail=find(tree,node=>node.type?.name==='TicketSheet');visitor=copy(student);await detail.props.onChanged();await flush();assert.equal(hooks[0].value.id,student.id);assert.equal(containsPrivate(),false);
});
test('switching account during the initial workspace load cannot expose the delayed admin response',async()=>{
 delayWorkspace=true;await flush();assert.equal(delayed.length,1);assert.equal(containsPrivate(),false);visitor=copy(student);listeners.get('focus')();await flush();assert.equal(hooks[0].value.id,student.id);delayed[0]();await flush();assert.equal(containsPrivate(),false);assert.equal(hooks[3].value.member.role,'reporter');
});

test('refresh restores the active view for this account and role only',async()=>{
 const saved=new Map();
 globalThis.window.sessionStorage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)};
 globalThis.window.scrollTo=()=>{};
 await flush();
 find(tree,node=>node.type?.name==='AppHeader').props.onNavigate('map');
 await flush();
 assert.ok(find(tree,node=>node.type?.name==='UpdatesPage'));
 for(const hook of hooks)hook?.cleanup?.();
 hooks=[];effects=[];dirty=true;
 await flush();
 assert.ok(find(tree,node=>node.type?.name==='UpdatesPage'));
 visitor=copy(student);listeners.get('focus')();await flush();
 assert.ok(find(tree,node=>node.type?.name==='StudentHome'));
 find(tree,node=>node.type?.name==='AppHeader').props.onNavigate('repairs');
 await flush();
 assert.ok(find(tree,node=>node.type?.name==='StudentHome'));
});
test('a scanned room code opens the report form at that room once, and tidies the address',async()=>{
 rooms=[{id:'room-301',building_id:'bsn',floor:'3rd floor',name:'BSN 301',private:0}];visitor=copy(student);let address=null;
 globalThis.window.location={href:'https://campuscare-dln.pages.dev/?at=room-301'};
 globalThis.window.history={state:null,replaceState:(state,title,url)=>{address=url;}};
 await flush();
 const report=find(tree,node=>node.type?.name==='ReportDialog');assert.ok(report);assert.equal(report.props.place,'room-301');assert.equal(address,'/');
 // Submitting reloads the workspace; the code (still in this fake address) must not open the form again.
 await report.props.onCreated('new-ticket');report.props.onClose();await flush();assert.equal(find(tree,node=>node.type?.name==='ReportDialog'),null);
 listeners.get('focus')();await flush();assert.equal(find(tree,node=>node.type?.name==='ReportDialog'),null,'a code opens the form once');
});
test('a code for a room outside the workspace explains instead of opening the form',async()=>{
 visitor=copy(student);globalThis.window.location={href:'https://campuscare-dln.pages.dev/?at=room-gone'};globalThis.window.history={state:null,replaceState(){}};
 await flush();assert.equal(find(tree,node=>node.type?.name==='ReportDialog'),null);assert.match(toasts.join(' '),/isn’t linked to a room you can report in/);
});

// People: who is the main admin, and which rows offer Change access and Deactivate to the signed-in admin.
const person=(id,name,role,extra={})=>({id,org_id:org.id,user_id:'user-'+id,email:id+'@bmsit.in',name,role,site_scope:'*',active:1,...extra});
const words=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(words).join(''):value&&typeof value==='object'?words(value.props?.children):'';
async function peopleRows(){
 globalThis.window.scrollTo=()=>{};
 await flush();find(tree,node=>node.type?.name==='AppHeader').props.onNavigate('people');await flush();
 return find(tree,node=>node.type?.name==='TableBody').props.children.map(row=>{const cells=row.props.children;return {name:words(cells[0].props.children.props.children[0]),role:words(cells[1]),actions:words(cells[4])};});
}
test('People marks the main admin, and another admin can change only the roles below admin',async()=>{
 people=[person('main','Main admin person','admin',{main:true}),person('admin-id','Admin','admin'),person('second','Second admin','admin'),person('verifier','Verifier','verifier'),person('worker','Worker','technician')];
 assert.deepEqual(await peopleRows(),[
  {name:'Main admin person',role:'Main adminAppoints and removes admins',actions:'Can’t be changed'},
  {name:'Admin',role:'admin',actions:''},
  {name:'Second admin',role:'admin',actions:'Only the main admin can change admins'},
  {name:'Verifier',role:'verifier',actions:'Change accessDeactivate'},
  {name:'Worker',role:'Maintenance worker',actions:'Change accessDeactivate'},
 ]);
});
test('the main admin can change other admins but not their own row',async()=>{
 mainAdmin=true;people=[person('admin-id','Admin','admin',{main:true}),person('second','Second admin','admin'),person('verifier','Verifier','verifier',{active:0})];
 assert.deepEqual(await peopleRows(),[
  {name:'Admin',role:'Main adminAppoints and removes admins',actions:''},
  {name:'Second admin',role:'admin',actions:'Change accessDeactivate'},
  {name:'Verifier',role:'verifier',actions:'Change access'},
 ]);
});


test('only admins see and can reopen Report statistics',async()=>{
 globalThis.window.scrollTo=()=>{};
 let saved='reports:all';
 globalThis.window.sessionStorage={getItem:()=>saved,setItem:(_key,value)=>{saved=value;}};
 const hasReports=()=>find(tree,node=>node.type?.name==='Reports');
 const header=()=>find(tree,node=>node.type?.name==='AppHeader').props;
 const hasLink=()=>[...header().primary,...header().sections.flatMap(section=>section.items)].some(item=>item.id==='reports');
 await flush();
 assert.ok(hasReports());
 assert.equal(hasLink(),true);
 for(const role of ['reporter','verifier','technician']){
  visitor={...student,id:role,role};saved='reports:all';
  listeners.get('focus')();await flush();
  assert.equal(hasLink(),false,role);
  assert.equal(hasReports(),null,role);
  header().onNavigate('reports');await flush();
  assert.equal(hasReports(),null,role);
  assert.equal(saved,'overview:all',role);
 }
});

test('browser history restores workspace pages, selected tabs, and complaint details',async()=>{
 globalThis.window.scrollTo=()=>{};
 const entries=[null];
 let position=0;
 const activate=offset=>{
  position+=offset;
  listeners.get('popstate')();
 };
 globalThis.window.history={
  get state(){return entries[position];},
  replaceState(state){entries[position]=state;},
  pushState(state){entries.splice(position+1);entries.push(state);position++;},
  back(){activate(-1);},
  forward(){activate(1);},
 };
 const header=()=>find(tree,node=>node.type?.name==='AppHeader').props;
 const ticket=()=>find(tree,node=>node.type?.name==='TicketSheet');
 await flush();
 header().onNavigate('complaints:mine');await flush();
 header().onNavigate('updates');await flush();
 assert.equal(header().current,'updates');
 window.history.back();await flush();
 assert.equal(header().current,'complaints:mine');
 window.history.back();await flush();
 assert.equal(header().current,'overview');
 header().onNavigate('complaints');await flush();
 const search=()=>find(tree,node=>node.props?.['aria-label']==='Search complaints');
 search().props.onChange({target:{value:'Private'}});await flush();
 find(tree,node=>node.type?.name==='ComplaintTable').props.open('private');await flush();
 assert.equal(ticket().props.id,'private');
 window.history.back();await flush();
 assert.equal(ticket(),null);
 assert.equal(search().props.value,'Private');
 window.history.forward();await flush();
 assert.equal(ticket().props.id,'private');
 ticket().props.onClose();await flush();
 assert.equal(ticket(),null);
 assert.equal(header().current,'complaints');
});
