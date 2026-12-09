import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Drive the production Locations → Add rooms panel with a small hook renderer.
// UI components are placeholders; the floor list, duplicate check, saved request and print choices are real.
let hooks=[],cursor=0,dirty=false,tree,props,calls,failure,printed,reloads;
const harness={
 useState(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:typeof initial==='function'?initial():initial};return [hooks[index].value,next=>{hooks[index].value=typeof next==='function'?next(hooks[index].value):next;dirty=true;}];},
 async api(action,data){calls.push({action,data});if(failure)throw failure;return {ok:true,id:'new-room-'+calls.length};},
};
globalThis.__campuscareRoomSurveyTest=harness;
const placeholders=names=>names.map(name=>`export function ${name}(){return null;}`).join('\n');
const bundle=await build({entryPoints:['app/room-survey.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'room-survey-boundaries',setup(plugin){
 plugin.onResolve({filter:/^(react(?:\/jsx-runtime)?|lucide-react|@\/components\/ui\/.*|\.\/ui)$/},args=>({path:args.path,namespace:'survey-boundary'}));
 plugin.onLoad({filter:/.*/,namespace:'survey-boundary'},args=>{
  if(args.path==='react')return {contents:'export const {useState}=globalThis.__campuscareRoomSurveyTest;'};
  if(args.path==='react/jsx-runtime')return {contents:"export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='fragment';"};
  if(args.path==='lucide-react')return {contents:placeholders(['Plus','Printer'])};
  if(args.path==='./ui')return {contents:placeholders(['Field','SelectField','Busy','Empty'])+'\nexport const {api}=globalThis.__campuscareRoomSurveyTest;'};
  return {contents:placeholders(['Button','Switch'])};
 });
}}]});
const {default:RoomSurvey,floorChoices}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function render(){dirty=false;cursor=0;tree=RoomSurvey(props);}
async function flush(){for(let i=0;i<20;i++){if(dirty)render();await new Promise(resolve=>setImmediate(resolve));}if(dirty)render();}
function find(predicate){const walk=value=>{if(!value||typeof value!=='object')return null;if(predicate(value))return value;for(const item of Object.values(value)){if(typeof item==='function')continue;const found=walk(item);if(found)return found;}return null;};return walk(tree);}
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):'';
const field=label=>find(node=>node.props?.label===label);
const button=label=>find(node=>typeof node.props?.onClick==='function'&&text(node.props.children)===label);
const role=name=>find(node=>node.props?.role===name);
const heading=()=>text(find(node=>node.type==='h3'));
async function choose(label,value){field(label).props.onChange(value);await flush();}
async function submit(){find(node=>node.type==='form').props.onSubmit({preventDefault(){}});await flush();}
const room=(id,floor,name,building='bsn',secluded=0)=>({id,org_id:'bmsit-pilot',building_id:building,floor,name,private:secluded});
function open(locations=[],workspace={}){
 props={org:{id:'bmsit-pilot',name:'BMSIT'},workspace:{sites:[{id:'campus',name:'BMSIT campus'}],buildings:[{id:'bsn',site_id:'campus',name:'BSN Block'},{id:'library',site_id:'campus',name:'Library'}],locations,...workspace},
  onAdded:async()=>{reloads++;const {data}=calls.at(-1);props={...props,workspace:{...props.workspace,locations:[...props.workspace.locations,room('new-room-'+calls.length,data.floor,data.name,data.buildingId,data.private?1:0)]}};},
  onPrint:(building,rooms)=>printed.push({building,rooms})};
 render();
}
beforeEach(()=>{hooks=[];cursor=0;dirty=false;tree=null;calls=[];failure=null;printed=[];reloads=0;});

test('the floor list runs from ground to 10th and Outdoor, in the building’s own spelling, then its other floors',()=>{
 assert.deepEqual(floorChoices([' 3rd Floor','Terrace','3rd floor','basement','Terrace']),['Ground floor','1st floor','2nd floor','3rd Floor','4th floor','5th floor','6th floor','7th floor','8th floor','9th floor','10th floor','Outdoor','basement','Terrace']);
 assert.equal(floorChoices([]).length,12);
});

test('an admin picks the building and floor, adds a room and prints its QR code straight away',async()=>{
 open([room('bsn-301','3rd floor','BSN 301'),room('lab-1','4th floor','Charles Babbage Lab')]);
 assert.equal(field('Building').props.value,'bsn');assert.deepEqual(field('Building').props.options.map(option=>option.label),['BSN Block','Library']);
 await choose('Floor','3rd floor');
 assert.equal(heading(),'BSN Block, 3rd floor: 1 room');assert.equal(button('Print all 1 on this floor'),null);
 await choose('Room number or name','  BSN   302 ');await submit();
 assert.deepEqual(calls,[{action:'add_location',data:{orgId:'bmsit-pilot',buildingId:'bsn',floor:'3rd floor',name:'BSN 302',private:false}}]);
 assert.equal(reloads,1);assert.equal(text(role('status')),'Added BSN 302 to BSN Block, 3rd floor.Print its QR code');
 // Building and floor stay chosen and the room field clears, ready for the next room.
 assert.equal(field('Building').props.value,'bsn');assert.equal(field('Floor').props.value,'3rd floor');assert.equal(field('Room number or name').props.value,'');
 button('Print its QR code').props.onClick();
 assert.deepEqual(printed,[{building:'bsn',rooms:['new-room-1']}]);
 assert.equal(heading(),'BSN Block, 3rd floor: 2 rooms');
 button('Print all 2 on this floor').props.onClick();
 assert.deepEqual(printed[1],{building:'bsn',rooms:['bsn-301','new-room-1']});
 // Each listed room prints on its own too, and moving to another floor clears the last notice.
 find(node=>node.type==='li'&&/BSN 301/.test(text(node))).props.children[1].props.onClick();
 assert.deepEqual(printed[2],{building:'bsn',rooms:['bsn-301']});
 await choose('Floor','4th floor');
 assert.equal(role('status'),null);assert.equal(heading(),'BSN Block, 4th floor: 1 room');
});

test('a room already on that floor is not added twice, whatever its case, but the same name on another floor is fine',async()=>{
 open([room('bsn-301','3rd floor','BSN 301')]);
 await choose('Floor','3rd floor');await choose('Room number or name','bsn 301');await submit();
 assert.deepEqual(calls,[]);assert.equal(text(role('alert')),'BSN Block, 3rd floor already has bsn 301.');
 await choose('Room number or name','bsn 301 ');
 assert.equal(role('alert'),null,'typing again clears the message');
 await choose('Floor','4th floor');await choose('Room number or name','BSN 301');await submit();
 assert.equal(calls.length,1);assert.equal(calls[0].data.floor,'4th floor');
});

test('Other floor or area names a new floor, and a typed floor that already exists uses its spelling',async()=>{
 open([room('bsn-301','3rd Floor','BSN 301')]);
 assert.equal(field('Floor or area name'),null);
 await choose('Floor','other');
 assert.equal(heading(),'BSN Block, no floor chosen: 0 rooms');
 await choose('Floor or area name','Basement');await choose('Room number or name','Store room');await submit();
 assert.equal(calls[0].data.floor,'Basement');
 assert.ok(field('Floor').props.options.some(option=>option.value==='Basement'),'the new floor joins the list');
 await choose('Floor or area name',' 3RD   floor ');
 assert.equal(heading(),'BSN Block, 3rd Floor: 1 room');
 await choose('Room number or name','BSN 303');await submit();
 assert.equal(calls[1].data.floor,'3rd Floor');
 // The list keeps the building's spelling instead of the standard one.
 assert.ok(field('Floor').props.options.some(option=>option.value==='3rd Floor'));assert.ok(!field('Floor').props.options.some(option=>option.value==='3rd floor'));
});

test('Private area applies to one room at a time',async()=>{
 open();
 const privacy=()=>find(node=>node.props?.['aria-label']==='Private area');
 privacy().props.onCheckedChange(true);await flush();
 await choose('Room number or name','Ladies washroom');await submit();
 assert.equal(calls[0].data.private,true);assert.equal(privacy().props.checked,false);
});

test('a failed save shows the error, keeps the typed room and offers nothing to print',async()=>{
 open();failure=new Error('Invalid building.');
 await choose('Room number or name','BSN 304');await submit();
 assert.equal(text(role('alert')),'Invalid building.');assert.equal(role('status'),null);
 assert.equal(field('Room number or name').props.value,'BSN 304');assert.equal(reloads,0);
});

test('choosing another building lists its own rooms, and sites name the buildings when there are several',async()=>{
 open([room('bsn-g1','Ground floor','BSN G01'),room('lib-g1','Ground floor','Reading hall','library')],{sites:[{id:'campus',name:'BMSIT campus'},{id:'annexe',name:'Annexe'}]});
 assert.deepEqual(field('Building').props.options.map(option=>option.label),['BSN Block (BMSIT campus)','Library (BMSIT campus)']);
 assert.equal(heading(),'BSN Block, Ground floor: 1 room');
 await choose('Building','library');
 assert.equal(heading(),'Library, Ground floor: 1 room');assert.match(text(find(node=>node.type==='ul')),/Reading hall/);
});

test('with no buildings yet the panel asks for one first',()=>{
 open([],{buildings:[]});
 assert.equal(find(node=>node.props?.title==='Add a building first')?.props.title,'Add a building first');
 assert.equal(find(node=>node.type==='form'),null);
});
