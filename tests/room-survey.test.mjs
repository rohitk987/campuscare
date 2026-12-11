import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Drive the production Locations → Add rooms panel with a small hook renderer.
// UI components are placeholders; the fixed buildings and floors, the duplicate check, setting up a building,
// the saved requests and the print choices are real. The stand-in server keeps its own copy of the workspace,
// and onAdded copies it into the panel, as a reload would.
let hooks=[],cursor=0,dirty=false,tree,props,calls,failure,printed,reloads,server,addedFloors;
const harness={
 useState(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:typeof initial==='function'?initial():initial};return [hooks[index].value,next=>{hooks[index].value=typeof next==='function'?next(hooks[index].value):next;dirty=true;}];},
 async api(action,data){
  calls.push({action,data});if(failure&&failure.action===action)throw failure.error;
  const id=`new-${action==='save_building'?'building':'room'}-${calls.length}`;
  if(action==='save_building')server.buildings.push({id,org_id:'bmsit-pilot',site_id:data.siteId,name:data.name,latitude:data.latitude,longitude:data.longitude,radius:data.radius});
  if(action==='add_location'){
   const floor=data.floor??server.floors.find(f=>f.id===data.floorId).name;
   server.locations.push(room(id,floor,data.name,data.buildingId,data.private?1:0));
  }
  return {ok:true,id};
 },
};
globalThis.__campuscareRoomSurveyTest=harness;
const placeholders=names=>names.map(name=>`export function ${name}(){return null;}`).join('\n');
const bundle=await build({entryPoints:['app/room-survey.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'room-survey-boundaries',setup(plugin){
 plugin.onResolve({filter:/^(react(?:\/jsx-runtime)?|lucide-react|@\/components\/ui\/.*|\.\/ui)$/},args=>({path:args.path,namespace:'survey-boundary'}));
 plugin.onLoad({filter:/.*/,namespace:'survey-boundary'},args=>{
  if(args.path==='react')return {contents:'export const {useState}=globalThis.__campuscareRoomSurveyTest;'};
  if(args.path==='react/jsx-runtime')return {contents:"export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='fragment';"};
  if(args.path==='lucide-react')return {contents:placeholders(['Plus','Printer'])};
  if(args.path==='./ui')return {contents:placeholders(['Field','SelectField','Busy'])+'\nexport const {api}=globalThis.__campuscareRoomSurveyTest;'};
  return {contents:placeholders(['Button','Switch'])};
 });
}}]});
const {default:RoomSurvey,floorChoices,savedBuilding,siteForBuilding}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const campus=await import('data:text/javascript;base64,'+Buffer.from((await build({entryPoints:['lib/campus.ts'],bundle:true,write:false,format:'esm',platform:'node'})).outputFiles[0].text).toString('base64'));
function render(){dirty=false;cursor=0;tree=RoomSurvey(props);}
async function flush(){for(let i=0;i<20;i++){if(dirty)render();await new Promise(resolve=>setImmediate(resolve));}if(dirty)render();}
function find(predicate){const walk=value=>{if(!value||typeof value!=='object')return null;if(predicate(value))return value;for(const item of Object.values(value)){if(typeof item==='function')continue;const found=walk(item);if(found)return found;}return null;};return walk(tree);}
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):'';
const field=label=>find(node=>node.props?.label===label);
const options=label=>field(label).props.options.map(option=>option.label);
const button=label=>find(node=>typeof node.props?.onClick==='function'&&text(node.props.children)===label);
const role=name=>find(node=>node.props?.role===name);
const heading=()=>text(find(node=>node.type==='h3'));
const footnote=()=>text(find(node=>node.props?.className==='footnote'));
async function choose(label,value){field(label).props.onChange(value);await flush();}
async function submit(){find(node=>node.type==='form').props.onSubmit({preventDefault(){}});await flush();}
function room(id,floor,name,building='bsn',secluded=0){return {id,org_id:'bmsit-pilot',building_id:building,floor,name,private:secluded};}
const copy=value=>JSON.parse(JSON.stringify(value));
const SITE={id:'campus',org_id:'bmsit-pilot',name:'BMSIT campus',latitude:13.13379,longitude:77.56803,radius:265,enabled:1};
function open({buildings=[{id:'bsn',org_id:'bmsit-pilot',site_id:'campus',name:'BSN Block',latitude:13.134,longitude:77.568,radius:50}],locations=[],sites=[SITE],floors=[]}={}){
 server={sites,buildings,locations,floors};
 props={org:{id:'bmsit-pilot',name:'BMSIT'},workspace:copy(server),onAdded:async()=>{reloads++;props={...props,workspace:copy(server)};},onPrint:(building,rooms)=>printed.push({building,rooms}),onAddFloor:buildingId=>addedFloors.push(buildingId)};
 render();
}
const floorsUpTo=top=>['Ground floor',...['1st','2nd','3rd','4th','5th','6th','7th'].slice(0,top).map(floor=>`${floor} floor`)];
beforeEach(()=>{hooks=[];cursor=0;dirty=false;tree=null;calls=[];failure=null;printed=[];addedFloors=[];reloads=0;server=null;});

test('campus presets use their own default floors counted from the ground floor',()=>{
 open();
 assert.deepEqual(options('Building'),['BSN Block','Lab Block (CV Raman Block)','Academic Block','SJB Block','Extended Academic Block','Boys’ Hostel A Block','Boys’ Hostel B Block','Boys’ Hostel C Block']);
 assert.deepEqual(options('Floor'),floorsUpTo(5));
 const byKey=Object.fromEntries(campus.CAMPUS_BUILDINGS.map(building=>[building.key,building.floors]));
 // Six floors run from the ground floor to the 5th, and so on.
 assert.deepEqual(byKey.lab,floorsUpTo(5));assert.deepEqual(byKey.academic,floorsUpTo(3));assert.deepEqual(byKey.sjb,floorsUpTo(4));
 assert.deepEqual(byKey['hostel-a'],floorsUpTo(2));
 assert.deepEqual(byKey['hostel-b'],floorsUpTo(3));
 assert.deepEqual(byKey['hostel-c'],floorsUpTo(4));
});

test('saved buildings are matched to the campus buildings by name, whatever the spelling',()=>{
 const named=name=>campus.campusBuildingNamed(name)?.key;
 assert.deepEqual(['BSN Block','bsn block','B.S. Narayan Block','Lab Block','CV Raman Block','Lab Block (CV Raman Block)','Main Block','Academic block','SJB Block','Silver Jubilee Block','Boys’ Hostel A Block','Boys Hostel Block C'].map(named),['bsn','bsn','bsn','lab','lab','lab','academic','academic','sjb','sjb','hostel-a','hostel-c']);
 assert.equal(named('Sports shed'),undefined);assert.equal(named(''),undefined);
 // A building's other floors stay listed after its fixed ones, so rooms already saved there still show.
 assert.deepEqual(floorChoices(['Ground floor','1st floor'],['1ST FLOOR',' Terrace ','terrace','Basement']),['Ground floor','1st floor','Basement','Terrace']);
});

test('an admin picks the building and floor, adds a room and prints its QR code straight away',async()=>{
 open({locations:[room('bsn-301','3rd floor','BSN 301'),room('lab-1','4th floor','Charles Babbage Lab')]});
 await choose('Floor','3rd floor');
 assert.equal(heading(),'BSN Block, 3rd floor: 1 room');assert.equal(footnote(),'');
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
 find(node=>node.type==='li'&&/BSN 301/.test(text(node))).props.children[1].props.onClick();
 assert.deepEqual(printed[2],{building:'bsn',rooms:['bsn-301']});
 await choose('Floor','4th floor');
 assert.equal(role('status'),null,'moving to another floor clears the last notice');assert.equal(heading(),'BSN Block, 4th floor: 1 room');
});

test('a campus building that isn’t set up yet is added at its place on the campus map with its first room',async()=>{
 const far={...SITE,id:'annexe',name:'Annexe',latitude:13.2,longitude:77.6,radius:100};
 open({sites:[far,SITE]});
 await choose('Building','academic');
 assert.deepEqual(options('Floor'),floorsUpTo(3));assert.match(footnote(),/Academic Block isn’t set up yet/);assert.equal(heading(),'Academic Block, Ground floor: 0 rooms');
 await choose('Floor','2nd floor');await choose('Room number or name','Seminar Hall II');await submit();
 assert.deepEqual(calls,[
  {action:'save_building',data:{orgId:'bmsit-pilot',siteId:'campus',name:'Academic Block',latitude:null,longitude:null,radius:campus.CAMPUS_BUILDINGS.find(b=>b.key==='academic').radius,initialFloors:floorsUpTo(3),footprintKey:'academic'}},
  {action:'add_location',data:{orgId:'bmsit-pilot',buildingId:'new-building-1',floor:'2nd floor',name:'Seminar Hall II',private:false}},
 ]);
 assert.equal(reloads,1);assert.equal(footnote(),'','the building is set up now');assert.equal(heading(),'Academic Block, 2nd floor: 1 room');
 button('Print its QR code').props.onClick();assert.deepEqual(printed,[{building:'new-building-1',rooms:['new-room-2']}]);
 // The next room goes under the same building.
 await choose('Room number or name','Seminar Hall III');await submit();
 assert.deepEqual(calls.slice(2).map(call=>[call.action,call.data.buildingId]),[['add_location','new-building-1']]);
 assert.equal(server.buildings.length,2);
 assert.equal(siteForBuilding({sites:[far]},campus.CAMPUS_BUILDINGS[0]),undefined);
});

test('if the room fails after its building was set up, the panel reloads so the building isn’t added twice',async()=>{
 open({buildings:[]});
 await choose('Building','hostel-b');await choose('Floor','3rd floor');
 find(node=>node.props?.name==='Boys’ Hostel B Block'&&typeof node.props.onSelect==='function').props.onSelect('hostel-west');await flush();
 failure={action:'add_location',error:new Error('The room could not be saved.')};
 await choose('Room number or name','B-305');await submit();
 assert.equal(text(role('alert')),'The room could not be saved.');assert.equal(reloads,1);assert.equal(field('Room number or name').props.value,'B-305');
 assert.equal(savedBuilding(props.workspace,campus.CAMPUS_BUILDINGS.find(building=>building.key==='hostel-b')).id,'new-building-1');assert.equal(footnote(),'');
 failure=null;await submit();
 assert.deepEqual(calls.map(call=>call.action),['save_building','add_location','add_location']);
 assert.deepEqual(calls[2].data,{orgId:'bmsit-pilot',buildingId:'new-building-1',floor:'3rd floor',name:'B-305',private:false});
});

test('a saved building under another name is used, and its other floors still show',async()=>{
 open({buildings:[{id:'cv',org_id:'bmsit-pilot',site_id:'campus',name:'CV Raman Block',latitude:13.1345,longitude:77.5681,radius:60}],locations:[room('cv-t','Terrace','Solar plant','cv'),room('cv-1','1st Floor','CAD Lab','cv')]});
 await choose('Building','lab');
 assert.equal(footnote(),'');assert.deepEqual(options('Floor'),[...floorsUpTo(5),'Terrace']);
 await choose('Floor','1st floor');assert.equal(heading(),'Lab Block (CV Raman Block), 1st floor: 1 room');
 await choose('Floor','Terrace');assert.match(text(find(node=>node.type==='ul')),/Solar plant/);
 await choose('Room number or name','Water tank');await submit();
 assert.deepEqual(calls,[{action:'add_location',data:{orgId:'bmsit-pilot',buildingId:'cv',floor:'Terrace',name:'Water tank',private:false}}]);
});

test('a room already on that floor is not added twice, whatever its case, but the same name on another floor is fine',async()=>{
 open({locations:[room('bsn-301','3rd floor','BSN 301')]});
 await choose('Floor','3rd floor');await choose('Room number or name','bsn 301');await submit();
 assert.deepEqual(calls,[]);assert.equal(text(role('alert')),'BSN Block, 3rd floor already has bsn 301.');
 await choose('Room number or name','bsn 301 ');assert.equal(role('alert'),null,'typing again clears the message');
 await choose('Floor','4th floor');await choose('Room number or name','BSN 301');await submit();
 assert.equal(calls.length,1);assert.equal(calls[0].data.floor,'4th floor');
});

test('Private area applies to one room at a time',async()=>{
 open();
 const privacy=()=>find(node=>node.props?.['aria-label']==='Private area');
 privacy().props.onCheckedChange(true);await flush();
 await choose('Room number or name','Ladies washroom');await submit();
 assert.equal(calls[0].data.private,true);assert.equal(privacy().props.checked,false);
});

test('a failed save shows the error, keeps the typed room and sets nothing up',async()=>{
 open();failure={action:'add_location',error:new Error('Invalid building.')};
 await choose('Room number or name','BSN 304');await submit();
 assert.equal(text(role('alert')),'Invalid building.');assert.equal(role('status'),null);
 assert.equal(field('Room number or name').props.value,'BSN 304');assert.equal(reloads,0);
});

test('a mapped preset outside multiple site boundaries asks where to attach its outline',async()=>{
 const far={...SITE,id:'annexe',name:'Annexe',latitude:13.2,longitude:77.6,radius:100};
 open({sites:[far,{...far,id:'second-site'}],buildings:[]});
 await choose('Room number or name','G01');await submit();
 assert.deepEqual(calls,[]);
 assert.equal(text(role('alert')),'Choose the site for this building.');
 await choose('Site','annexe');await submit();
 assert.deepEqual(calls[0],{action:'save_building',data:{
  orgId:'bmsit-pilot',siteId:'annexe',name:'BSN Block',latitude:null,longitude:null,radius:campus.CAMPUS_BUILDINGS[0].radius,initialFloors:floorsUpTo(5),footprintKey:'bsn',
 }});
 assert.equal(calls[1].action,'add_location');
});

test('quick entry uses saved floors and can add a floor to a custom building',async()=>{
 const custom={id:'extension',site_id:'campus',name:'Extended Academic Block'};
 open({buildings:[custom],floors:[{id:'lobby',building_id:'extension',name:'Lobby'},{id:'sixth',building_id:'extension',name:'6th floor'}]});
 await choose('Building','academic-extension');
 assert.deepEqual(options('Floor'),['6th floor','Lobby']);
 await choose('Floor','6th floor');
 await choose('Room number or name','Lecture 601');await submit();
 assert.equal(calls[0].data.floorId,'sixth');
 assert.equal(calls[0].data.buildingId,'extension');
 assert.equal(heading(),'Extended Academic Block, 6th floor: 1 room');
 button('Add floor').props.onClick();
 assert.deepEqual(addedFloors,['extension']);
});
