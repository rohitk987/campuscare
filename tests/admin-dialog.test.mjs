import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Drive the production Approve member / Change access dialog with a small hook renderer.
// UI components are placeholders; the student-list check, the popup and the saved request are real.
let hooks=[],cursor=0,dirty=false,tree,props,calls,checks,status,toasts,closed,saved;
const harness={
 useState(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:typeof initial==='function'?initial():initial};return [hooks[index].value,next=>{hooks[index].value=typeof next==='function'?next(hooks[index].value):next;dirty=true;}];},
 async api(action,data){calls.push({action,data});return {ok:true};},
 async studentListStatus(email){checks.push(email);if(status instanceof Error)throw status;return status;},
 toast:{success:message=>toasts.push(message),info(){},error(){}},
};
globalThis.__campuscareAdminDialogTest=harness;
const placeholders=names=>names.map(name=>`export function ${name}(){return null;}`).join('\n');
const bundle=await build({entryPoints:['app/admin-dialog.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'admin-dialog-boundaries',setup(plugin){
 plugin.onResolve({filter:/^(react(?:\/jsx-runtime)?|sonner|@\/components\/ui\/.*|\.\/ui|\.\/access-client)$/},args=>({path:args.path,namespace:'dialog-boundary'}));
 plugin.onLoad({filter:/.*/,namespace:'dialog-boundary'},args=>{
  if(args.path==='react')return {contents:'export const {useState}=globalThis.__campuscareAdminDialogTest;'};
  if(args.path==='react/jsx-runtime')return {contents:"export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='fragment';"};
  if(args.path==='sonner')return {contents:'export const {toast}=globalThis.__campuscareAdminDialogTest;'};
  if(args.path==='./ui')return {contents:placeholders(['Field','SelectField','Busy'])+'\nexport const {api}=globalThis.__campuscareAdminDialogTest;export const getPosition=async()=>({latitude:0,longitude:0});'};
  if(args.path==='./access-client')return {contents:'export const {studentListStatus}=globalThis.__campuscareAdminDialogTest;'};
  return {contents:placeholders(['Dialog','DialogContent','DialogHeader','DialogTitle','DialogDescription','AlertDialog','AlertDialogContent','AlertDialogHeader','AlertDialogTitle','AlertDialogDescription','AlertDialogFooter','AlertDialogCancel','AlertDialogAction','Button','Switch'])};
 });
}}]});
const {default:AdminDialog}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function render(){dirty=false;cursor=0;tree=AdminDialog(props);}
async function flush(){for(let i=0;i<20;i++){if(dirty)render();await new Promise(resolve=>setImmediate(resolve));}if(dirty)render();}
function find(predicate,value=tree){if(!value||typeof value!=='object')return null;if(predicate(value))return value;for(const item of Object.values(value)){if(typeof item==='function')continue;const found=find(predicate,item);if(found)return found;}return null;}
const text=value=>typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):'';
const field=label=>find(node=>node.props?.label===label);
const button=label=>find(node=>typeof node.props?.onClick==='function'&&text(node.props.children)===label);
// The popup is the open dialog that carries the student-list question; the form dialog never contains that text.
const popup=()=>find(node=>node.props?.open===true&&typeof node.props.onOpenChange==='function'&&/Not on the student list|Their student record is not active/.test(text(node.props.children)));
const popupOpen=()=>!!popup();
async function submit(){find(node=>node.type==='form').props.onSubmit({preventDefault(){}});await flush();}
function open(record){props={config:{type:'member',record},org:{id:'bmsit-pilot'},workspace:{sites:[],buildings:[]},onClose:()=>{closed=true;},onSaved:async result=>{saved.push(result);}};render();}
const former={id:'member-1',name:'Former admin',email:'former.admin@bmsit.in',role:'admin',site_scope:'*',active:1};
beforeEach(()=>{hooks=[];cursor=0;dirty=false;tree=null;calls=[];checks=[];status='none';toasts=[];closed=false;saved=[];});

test('changing a member to reporter who is not on the student list asks first, then saves the choice',async()=>{
 open(former);field('Role').props.onChange('reporter');await flush();
 await submit();
 assert.deepEqual(checks,['former.admin@bmsit.in']);assert.equal(calls.length,0);assert.equal(closed,false);
 assert.ok(popupOpen());assert.match(text(tree),/Not on the student list/);assert.match(text(tree),/former\.admin@bmsit\.in has no Student access record/);
 button('Let them sign in').props.onClick();await flush();
 assert.deepEqual(calls,[{action:'update_member',data:{orgId:'bmsit-pilot',memberId:'member-1',role:'reporter',site_scope:'*',active:true,direct_sign_in:true}}]);
 assert.equal(saved.length,1);assert.equal(closed,true);assert.deepEqual(toasts,['Access updated. They can sign in without being on the student list.']);
});
test('"Student list only" saves the reporter without direct sign-in, and Cancel saves nothing',async()=>{
 open(former);field('Role').props.onChange('reporter');await flush();await submit();
 popup().props.onOpenChange(false);await flush();
 assert.equal(popupOpen(),false);assert.equal(calls.length,0);assert.equal(closed,false);
 await submit();button('Student list only').props.onClick();await flush();
 assert.equal(calls.length,1);assert.equal(calls[0].data.direct_sign_in,false);
 assert.deepEqual(toasts,['Access updated. They can sign in once they are added in Student access.']);
});
test('approving a new reporter checks the typed email and sends the choice with the invitation',async()=>{
 open(undefined);field('Full name').props.onChange('New reporter');field('Approved sign-in email').props.onChange('new@bmsit.in');await flush();
 await submit();assert.deepEqual(checks,['new@bmsit.in']);assert.equal(calls.length,0);
 button('Let them sign in').props.onClick();await flush();
 assert.deepEqual(calls,[{action:'invite_member',data:{orgId:'bmsit-pilot',name:'New reporter',email:'new@bmsit.in',role:'reporter',site_scope:'*',direct_sign_in:true}}]);
 assert.deepEqual(toasts,['Member approved. They can sign in with this email.']);
});
test('no popup for students on the list, staff roles, or switching sign-in off',async()=>{
 status='active';open({...former,role:'reporter'});await submit();
 assert.deepEqual(checks,['former.admin@bmsit.in']);assert.equal(popupOpen(),false);
 assert.equal(calls.length,1);assert.equal('direct_sign_in' in calls[0].data,false);
 status='none';checks=[];calls=[];hooks=[];open(former);field('Role').props.onChange('technician');await flush();await submit();
 assert.deepEqual(checks,[]);assert.equal(calls[0].data.role,'technician');
 checks=[];calls=[];hooks=[];open({...former,role:'reporter'});find(node=>node.props?.['aria-label']==='Can sign in').props.onCheckedChange(false);await flush();await submit();
 assert.deepEqual(checks,[]);assert.equal(calls[0].data.active,false);assert.equal('direct_sign_in' in calls[0].data,false);
});
test('an inactive student record gets its own warning, and Save anyway leaves the choice unchanged',async()=>{
 status='inactive';open({...former,role:'reporter',direct_sign_in:1});await submit();
 assert.match(text(tree),/Their student record is not active/);assert.equal(button('Let them sign in'),null);assert.equal(calls.length,0);
 button('Save anyway').props.onClick();await flush();
 assert.equal(calls.length,1);assert.equal('direct_sign_in' in calls[0].data,false);assert.deepEqual(toasts,['Access updated.']);
});
test('the popup says when the reporter can already sign in without the list',async()=>{
 open({...former,role:'reporter',direct_sign_in:1});await submit();
 assert.match(text(tree),/Right now they can sign in without it\./);
 hooks=[];open({...former,role:'reporter',direct_sign_in:0});await submit();
 assert.doesNotMatch(text(tree),/Right now they can sign in/);
});
test('a failed student-list check shows the error and saves nothing',async()=>{
 status=new Error('Use an official @bmsit.in or @bmsit.ac.in email.');open(former);field('Role').props.onChange('reporter');await flush();await submit();
 assert.equal(popupOpen(),false);assert.equal(calls.length,0);
 assert.equal(text(find(node=>node.props?.role==='alert')),'Use an official @bmsit.in or @bmsit.ac.in email.');
});
test('only the main admin is offered the Organisation admin role',()=>{
 const roles=()=>field('Role').props.options.map(option=>option.value);
 open(undefined);assert.deepEqual(roles(),['reporter','verifier','technician']);assert.match(text(tree),/Only the main admin can appoint administrators/);
 hooks=[];props={...props,workspace:{...props.workspace,member:{role:'admin',main:true}}};render();
 assert.deepEqual(roles(),['reporter','verifier','technician','admin']);assert.doesNotMatch(text(tree),/Only the main admin can appoint/);
});
test('rooms in a campus building use its fixed floors; any other building keeps a typed level',async()=>{
 props={config:{type:'location',buildingId:'bsn'},org:{id:'bmsit-pilot'},workspace:{sites:[],buildings:[{id:'bsn',name:'BSN Block'},{id:'shed',name:'Sports shed'}]},onClose:()=>{closed=true;},onSaved:async result=>{saved.push(result);}};render();
 assert.deepEqual(field('Floor').props.options.map(option=>option.value),['Ground floor','1st floor','2nd floor','3rd floor','4th floor','5th floor']);
 assert.equal(field('Floor').props.value,'Ground floor');assert.equal(field('Floor or area level'),null);
 field('Room or area name').props.onChange('BSN 305');field('Floor').props.onChange('3rd floor');await flush();
 await submit();
 assert.deepEqual(calls,[{action:'add_location',data:{orgId:'bmsit-pilot',buildingId:'bsn',name:'BSN 305',floor:'3rd floor',private:false}}]);
 // Another building keeps the typed level, and switching back picks a fixed floor again.
 hooks=[];calls=[];render();
 field('Building or zone').props.onChange('shed');await flush();
 assert.equal(field('Floor'),null);field('Floor or area level').props.onChange('Outdoor');field('Room or area name').props.onChange('Shed');await flush();
 await submit();assert.equal(calls[0].data.floor,'Outdoor');
 field('Building or zone').props.onChange('bsn');await flush();
 assert.equal(field('Floor').props.value,'Ground floor','a typed level that is not one of its floors falls back to the ground floor');
 hooks=[];calls=[];render();field('Building or zone').props.onChange('shed');await flush();field('Floor or area level').props.onChange('Outdoor');await flush();
 field('Building or zone').props.onChange('bsn');field('Room or area name').props.onChange('BSN G01');await flush();await submit();
 assert.equal(calls[0].data.floor,'Ground floor','and that is the floor it saves');
});
