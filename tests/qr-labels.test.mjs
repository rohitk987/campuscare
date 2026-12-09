import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Drive the production QR label sheet with a small hook renderer: which rooms start ticked, and what Print covers.
let hooks=[],cursor=0,tree,props;
const harness={
 useState(initial){const index=cursor++;if(!hooks[index])hooks[index]={value:typeof initial==='function'?initial():initial};return [hooks[index].value,next=>{hooks[index].value=typeof next==='function'?next(hooks[index].value):next;}];},
 useMemo:make=>make(),useEffect(){},
 createPortal:children=>({type:'portal',props:{children}}),
};
globalThis.__campuscareQrLabelsTest=harness;
globalThis.window={location:{origin:'https://campuscare.example'}};
globalThis.document={body:{},documentElement:{classList:{add(){},remove(){}}}};
const placeholders=names=>names.map(name=>`export function ${name}(){return null;}`).join('\n');
const bundle=await build({entryPoints:['app/qr-labels.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'qr-labels-boundaries',setup(plugin){
 plugin.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-dom|lucide-react|@\/components\/ui\/.*|\.\/ui)$/},args=>({path:args.path,namespace:'qr-boundary'}));
 plugin.onLoad({filter:/.*/,namespace:'qr-boundary'},args=>{
  if(args.path==='react')return {contents:'export const {useState,useMemo,useEffect}=globalThis.__campuscareQrLabelsTest;'};
  if(args.path==='react/jsx-runtime')return {contents:"export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='fragment';"};
  if(args.path==='react-dom')return {contents:'export const {createPortal}=globalThis.__campuscareQrLabelsTest;'};
  if(args.path==='lucide-react')return {contents:placeholders(['Printer'])};
  if(args.path==='./ui')return {contents:placeholders(['BrandMark'])};
  return {contents:placeholders(['Dialog','DialogContent','DialogDescription','DialogHeader','DialogTitle','Button'])};
 });
}}]});
const {default:QrLabels}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function render(){cursor=0;tree=QrLabels(props);}
function findAll(predicate){const found=[];const walk=value=>{if(!value||typeof value!=='object')return;if(predicate(value))found.push(value);for(const item of Object.values(value))if(typeof item!=='function')walk(item);};walk(tree);return found;}
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):'';
const ticked=()=>findAll(node=>node.type==='label').filter(label=>label.props.children[0].props.checked).map(label=>text(label.props.children[1]));
const printButton=()=>findAll(node=>typeof node.props?.onClick==='function'&&/^Print \d+ labels?$/.test(text(node.props.children)))[0];
const room=(id,floor,name,building='bsn')=>({id,org_id:'bmsit-pilot',building_id:building,floor,name,private:0});
function open(rooms){
 props={building:'bsn',rooms,onClose(){},workspace:{sites:[],buildings:[{id:'bsn',site_id:'campus',name:'BSN Block'}],locations:[room('lab-2','4th floor','Von Neumann Lab'),room('bsn-302','3rd floor','BSN 302'),room('bsn-301','3rd floor','BSN 301'),room('lib-1','Ground floor','Reading hall','library')]}};
 render();
}
beforeEach(()=>{hooks=[];cursor=0;tree=null;});

test('from a building card every room in that building starts ticked',()=>{
 open(undefined);
 assert.deepEqual(ticked(),['BSN 301','BSN 302','Von Neumann Lab']);assert.equal(text(printButton().props.children),'Print 3 labels');
 assert.equal(findAll(node=>node.type==='portal').length,1);
});

test('from Add rooms only the chosen rooms start ticked, and the rest can still be added',()=>{
 open(['bsn-302']);
 assert.deepEqual(ticked(),['BSN 302']);assert.equal(text(printButton().props.children),'Print 1 label');
 findAll(node=>node.type==='label').find(label=>text(label.props.children[1])==='BSN 301').props.children[0].props.onChange();
 render();
 assert.deepEqual(ticked(),['BSN 301','BSN 302']);assert.equal(text(printButton().props.children),'Print 2 labels');
});

test('a chosen room from another building is ignored',()=>{
 open(['lib-1','bsn-301']);
 assert.deepEqual(ticked(),['BSN 301']);
});
