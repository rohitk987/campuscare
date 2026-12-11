import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Drive the production report form with a small hook renderer. UI components are placeholders; the room from a
// scanned QR code, the location check and the step logic are real.
let hooks=[],cursor=0,dirty=false,tree,props,calls,candidates,locationError;
const harness={
 useState(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:typeof initial==='function'?initial():initial};return [hooks[index].value,next=>{hooks[index].value=typeof next==='function'?next(hooks[index].value):next;dirty=true;}];},
 useRef(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:{current:initial}};return hooks[index].value;},
 useMemo(factory,deps){const index=cursor++,previous=hooks[index];if(!previous||deps.some((value,i)=>!Object.is(value,previous.deps[i])))hooks[index]={deps,value:factory()};return hooks[index].value;},
 useEffect(){},
 async api(action,data){calls.push({action,data});if(action==='start_report'){if(locationError)throw new Error(locationError);return {sessionId:'session-1',candidates:data.qrLocationId?[]:candidates,accuracy:12};}return {ok:true};},
 toast:{success(){},error(){}},
};
globalThis.__campuscareReportDialogTest=harness;
const placeholders=names=>names.map(name=>`export function ${name}(){return null;}`).join('\n');
const bundle=await build({entryPoints:['app/report-dialog.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'report-dialog-boundaries',setup(plugin){
 plugin.onResolve({filter:/^(react(?:\/jsx-runtime)?|sonner|lucide-react|next\/image|@\/components\/ui\/.*|\.\/ui|\.\/urgent-help|\.\/photo-hash)$/},args=>({path:args.path,namespace:'report-boundary'}));
 plugin.onLoad({filter:/.*/,namespace:'report-boundary'},args=>{
  if(args.path==='react')return {contents:'export const {useState,useRef,useMemo,useEffect}=globalThis.__campuscareReportDialogTest;'};
  if(args.path==='react/jsx-runtime')return {contents:"export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='fragment';"};
  if(args.path==='sonner')return {contents:'export const {toast}=globalThis.__campuscareReportDialogTest;'};
  if(args.path==='lucide-react')return {contents:placeholders(['Check'])};
  if(args.path==='next/image')return {contents:'export default function Image(){return null;}'};
  if(args.path==='./ui')return {contents:placeholders(['Field','SelectField','Busy','CategoryChip'])+'\nexport const {api}=globalThis.__campuscareReportDialogTest;export const getPosition=async()=>({latitude:13.1335,longitude:77.5672,accuracy:12,timestamp:Date.now()});'};
  if(args.path==='./urgent-help')return {contents:'export default function UrgentHelp(){return null;}'};
  if(args.path==='./photo-hash')return {contents:'export const fileFingerprint=async()=>null;export const photoFingerprint=()=>null;'};
  return {contents:placeholders(['Dialog','DialogContent','DialogHeader','DialogTitle','DialogDescription','Button'])};
 });
}}]});
const {default:ReportDialog}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function render(){dirty=false;cursor=0;tree=ReportDialog(props);}
async function flush(){for(let i=0;i<20;i++){if(dirty)render();await new Promise(resolve=>setImmediate(resolve));}if(dirty)render();}
// The walk takes its root once: props here can be undefined, which must not restart the search at the top.
function find(predicate,root=tree){const walk=value=>{if(!value||typeof value!=='object')return null;if(predicate(value))return value;for(const item of Object.values(value)){if(typeof item==='function')continue;const found=walk(item);if(found)return found;}return null;};return walk(root);}
const text=value=>typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):'';
const field=label=>find(node=>node.props?.label===label);
const button=label=>find(node=>typeof node.props?.onClick==='function'&&text(node.props.children)===label);
const place=()=>find(node=>node.type?.name==='PlaceFromCode');
const error=()=>text(find(node=>node.props?.role==='alert'));
const submitStep=()=>find(node=>node.type==='form').props.onSubmit({preventDefault(){}});

const org={id:'bmsit-pilot',name:'BMSIT',type:'College',emergency_contact:''};
const workspace={sites:[{id:'campus',name:'BMSIT campus',enabled:1}],
 buildings:[{id:'bsn',site_id:'campus',name:'BSN Block'},{id:'library',site_id:'campus',name:'Library'}],
 locations:[{id:'bsn-301',building_id:'bsn',floor:'3rd floor',name:'BSN 301',private:0},{id:'bsn-302',building_id:'bsn',floor:'3rd floor',name:'BSN 302',private:0},{id:'babbage',building_id:'bsn',floor:'4th floor',name:'Charles Babbage Lab',private:0},{id:'reading',building_id:'library',floor:'1st floor',name:'Reading hall',private:0}],
 tickets:[],members:[],notifications:[],following:[],categories:[]};
const bsn={id:'bsn',name:'BSN Block',confident:true};
beforeEach(()=>{hooks=[];calls=[];candidates=[bsn];locationError='';props={org,workspace,place:'bsn-301',onClose(){},onCreated(){},onFollow(){}};render();});

test('a scanned room replaces the site, building, floor and room choices but keeps the location check',async()=>{
 assert.equal(field('Site'),null);assert.equal(place().props.room.name,'BSN 301');assert.equal(place().props.building,'BSN Block');
 await button('Check my location').props.onClick();await flush();
 assert.deepEqual(calls.map(c=>[c.action,c.data.qrLocationId]),[['start_report','bsn-301']]);
 assert.equal(Object.hasOwn(calls[0].data,'siteId'),false,'the server derives the building from the room');
 for(const label of ['Building or zone','Floor','Room or area'])assert.equal(field(label),null,label);
 assert.ok(field('Category'));assert.ok(place(),'the room stays on show');
 submitStep();await flush();
 assert.match(text(tree),/Photo evidence is required/,'the room counts as chosen, so the form moves on to the photo');
});

test('a reading outside the scanned room’s building stops the report there',async()=>{
 locationError='Your phone’s location reading is outside BSN Block. Go inside the building and try again.';
 await button('Check my location').props.onClick();await flush();
 assert.match(error(),/outside BSN Block/);
 assert.equal(field('Category'),null,'no description step');assert.equal(field('Building or zone'),null,'no other building offered');
 assert.ok(place(),'still the scanned room');assert.ok(button('Check my location'),'the same check can run again');
 locationError='';
 await button('Check my location').props.onClick();await flush();
 assert.ok(field('Category'),'a reading inside the block goes on');assert.equal(error(),'');
});

test('a scanned report offers no way to swap the room for another',async()=>{
 const escapes=()=>find(node=>typeof node.props?.onClick==='function'&&/place|room|building/i.test(text(node.props.children)));
 assert.equal(escapes(),null,'before the check');assert.equal(place().props.onAction,undefined);
 locationError='Your phone’s location reading is outside BSN Block. Go inside the building and try again.';await button('Check my location').props.onClick();await flush();
 assert.equal(escapes(),null,'after a failed check');
 locationError='';await button('Check my location').props.onClick();await flush();
 assert.equal(escapes(),null,'after a passing check');
 for(const label of ['Site','Building or zone','Floor','Room or area'])assert.equal(field(label),null,label);
});

test('without a code, or with a code for a room that is gone, the form asks for the site as before',async()=>{
 for(const code of [undefined,'deleted-room']){hooks=[];props={...props,place:code};render();
  assert.ok(field('Site'),String(code));assert.equal(place(),null);
  await button('Check my location').props.onClick();await flush();assert.equal(field('Building or zone').props.value,'bsn');}
});
