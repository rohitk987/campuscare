'use client';

import {useEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {Box, ChevronLeft, ChevronRight, MapPin, Minus, Plus, RotateCcw} from 'lucide-react';
import {landscape, mainRoad, roads} from '@/lib/bmsit-landmarks';
import {mapOutline, type MapPoint} from '@/lib/footprints';
import type {Building} from '@/lib/models';

type Point = readonly [x: number, y: number];
type Block = {id: string; name: string; height: number; levels?: number; rings: readonly (readonly Point[])[]; roof: string; wall: string; detail: string};
type Screen = {x: number; y: number; depth: number};
type ReportPin = {title: string; building: Building|undefined};
type PinGroup = {name: string; point: Point; height: number; indices: number[]};
const HOME_ANGLE = -0.36;
const W = 740, H = 435;
const PIN_TARGET = 44, PIN_SPACING = PIN_TARGET + 4;
const pinOffsets: readonly Point[] = [[0,0],[0,-1],[1,0],[-1,0],[0,1],[1,-1],[-1,-1],[1,1],[-1,1],[0,-2],[2,0],[-2,0],[0,2]];
const MIN_ZOOM = .65, MAX_ZOOM = 2.75, ZOOM_STEP = 1.25;
const clampZoom = (value:number)=>Math.min(MAX_ZOOM,Math.max(MIN_ZOOM,value));
const centre = [13.13388, 77.56794] as const;
const toLocal = ([lat,lon]:MapPoint):Point=>[(lon-centre[1])*108420,(lat-centre[0])*110630];
const campus = mapOutline('bmsit-campus')!.rings[0].map(toLocal);
const blockSpecs = [
 {id:'bsn',name:'BSN Block',height:18,levels:6,roof:'#dcd8ce',wall:'#d9cabb',detail:'BS Narayan Block · pyramid skylight above the central lobby'},
 {id:'lab',name:'Lab Block',height:20,levels:6,roof:'#dce4e5',wall:'#bccfd1',detail:'CV Raman Block · the crescent beside the sports ground'},
 {id:'academic',name:'Academic Block',height:15,levels:4,roof:'#dfd5c2',wall:'#d7bda1',detail:'Main Block · two open courtyards between its wings'},
 {id:'sjb',name:'Silver Jubilee',height:15,levels:5,roof:'#d5d3c5',wall:'#c3c5b1',detail:'Silver Jubilee Block · beside Academic Block'},
 {id:'hostel-north',name:'Hostel north outline',height:26,roof:'#c9b4a5',wall:'#d3b9a3',detail:'Boys’ hostel cluster · the public map does not label the block letters'},
 {id:'hostel-southeast',name:'Hostel southeast outline',height:17,roof:'#c9b4a5',wall:'#d3b9a3',detail:'Boys’ hostel cluster · the public map does not label the block letters'},
 {id:'hostel-west',name:'Hostel west outline',height:20,roof:'#c9b4a5',wall:'#d3b9a3',detail:'Boys’ hostel cluster · the public map does not label the block letters'},
];
const blocks:Block[] = [
 ...blockSpecs.map(spec=>({...spec,rings:mapOutline(spec.id)!.rings.map(ring=>ring.map(toLocal))})),
 {id:'canteen',name:'Kaapi Kuteera',height:6,rings:[landscape.canteen.map(toLocal)],roof:'#a65c42',wall:'#c18b63',detail:'Canteen pavilion beside the courts'},
 {id:'architecture',name:'Architecture school',height:8,rings:[landscape.architecture.map(toLocal)],roof:'#bcc6b9',wall:'#b6b7a5',detail:'BMS School of Architecture · south side of the campus'},
];
const mainChoices=['bsn','lab','academic','sjb','hostel-north'];
const scenery=Object.fromEntries(Object.entries(landscape).map(([id,ring])=>[id,ring.map(toLocal)]));
const localRoads=roads.map(road=>road.map(toLocal));
const localMainRoad=mainRoad.map(toLocal);
const worldGate=toLocal([13.13405,77.56933]);

function rectangle(x:number,y:number,width:number,length:number):Point[] {
 return [[x-width/2,y-length/2],[x+width/2,y-length/2],[x+width/2,y+length/2],[x-width/2,y+length/2]];
}

function average(ring:readonly Point[]):Point {
 return [ring.reduce((n,p)=>n+p[0],0)/ring.length,ring.reduce((n,p)=>n+p[1],0)/ring.length];
}

function area(ring:readonly Point[]) {
 return ring.reduce((total,p,i)=>{const next=ring[(i+1)%ring.length];return total+p[0]*next[1]-next[0]*p[1];},0);
}

function inside([x,y]:Point,ring:readonly Point[]) {
 let result=false;
 ring.forEach(([ax,ay],i)=>{
  const [bx,by]=ring[(i+1)%ring.length];
  if((ay>y)!==(by>y)&&x<ax+(bx-ax)*(y-ay)/(by-ay))result=!result;
 });
 return result;
}

// Individual trees are representative. Their grove follows the mapped woodland outline.
const trees:Point[]=[];
for(let x=-80;x<75;x+=9)for(let y=-140;y<10;y+=9){
 const p:Point=[x+Math.sin(x*y)*3,y+Math.cos(x+y)*2];
 if(inside(p,scenery.woodland))trees.push(p);
}

// Model parking bay and pitch details within mapped areas. Vehicle placement is illustrative.
const parkingCentre=average(scenery.parking);
const cars:Point[][]=[];
for(let x=-21;x<=21;x+=3.4)for(let y=-22;y<=22;y+=8){
 if(Math.sin(x*y)>0.5)continue;
 const car=rectangle(parkingCentre[0]+x,parkingCentre[1]+y,1.9,4.4);
 if(car.every(p=>inside(p,scenery.parking)))cars.push(car);
}
const fieldCentre=average(scenery.sportsGround);
const cricketPitch=rectangle(fieldCentre[0],fieldCentre[1],3.2,21);

function solarRows(ring:readonly Point[]) {
 const origin=average(ring);
 const [a,b]=ring;
 const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(angle),s=Math.sin(angle);
 const move=(x:number,y:number):Point=>[origin[0]+x*c-y*s,origin[1]+x*s+y*c];
 const rows:Point[][]=[];
 for(let x=-14;x<=14;x+=4)for(let y=-14;y<=14;y+=5){
  const panel=[move(x,y),move(x+1.7,y),move(x+1.7,y+3),move(x,y+3)];
  if(panel.every(p=>inside(p,ring)))rows.push(panel);
 }
 return rows;
}

const hostelPanels=new Map(blocks.filter(b=>b.id.startsWith('hostel-')).map(b=>[b.id,solarRows(b.rings[0])]));

function groupReportPins(reports: ReportPin[]) {
 const groups=new Map<string,PinGroup>();
 reports.forEach(({building},index)=>{
  if(!building)return;
  const block=blocks.find(candidate=>candidate.id===building.footprint_key);
  const point=block?average(block.rings[0]):building.latitude!=null&&building.longitude!=null?toLocal([building.latitude,building.longitude]):null;
  if(!point||(!block&&!inside(point,campus)))return;
  const key=block?`outline:${block.id}`:building.id;
  const existing=groups.get(key);
  if(existing)existing.indices.push(index);
  else groups.set(key,{name:building.name,point,height:block?.height??0,indices:[index]});
 });
 return [...groups.entries()];
}

type Props = {labelledBy: string; reports: ReportPin[]; selectedReport: number; onSelectReport: (index:number)=>void};

export default function CampusModel({labelledBy,reports,selectedReport,onSelectReport}:Props){
 const [interactive,setInteractive]=useState(false);
 const [angle,setAngle]=useState(HOME_ANGLE);
 const [top,setTop]=useState(false);
 const [selected,setSelected]=useState('');
 const [zoom,setZoom]=useState(1);
 const [sceneWidth,setSceneWidth]=useState(W);
 const rotateLeft=useRef<HTMLButtonElement>(null);
 const drawing=useRef<SVGSVGElement>(null);
 const gesture=useRef<{x:number;angle:number;moved:boolean}|null>(null);
 useEffect(()=>{if(interactive)rotateLeft.current?.focus();},[interactive]);
 useEffect(()=>{
  const svg=drawing.current;
  if(!svg)return;
  const observer=new ResizeObserver(([entry])=>{if(entry.contentRect.width)setSceneWidth(entry.contentRect.width);});
  observer.observe(svg);
  let pinchDistance=0;
  function wheel(event:WheelEvent){
   if(!event.ctrlKey||!event.cancelable)return;
   event.preventDefault();
   const delta=Math.max(-120,Math.min(120,event.deltaY));
   setZoom(value=>clampZoom(value*Math.exp(-delta/180)));
  }
  function pinch(event:TouchEvent){
   if(event.touches.length!==2){pinchDistance=0;return;}
   gesture.current=null;
   if(event.cancelable)event.preventDefault();
   const [first,second]=Array.from(event.touches);
   const distance=Math.hypot(first.clientX-second.clientX,first.clientY-second.clientY);
   if(pinchDistance&&distance){
    const ratio=distance/pinchDistance;
    setZoom(value=>clampZoom(value*ratio));
   }
   pinchDistance=distance;
  }
  svg.addEventListener('wheel',wheel,{passive:false});
  svg.addEventListener('touchstart',pinch,{passive:false});
  svg.addEventListener('touchmove',pinch,{passive:false});
  svg.addEventListener('touchend',pinch);
  svg.addEventListener('touchcancel',pinch);
  return ()=>{
   observer.disconnect();
   svg.removeEventListener('wheel',wheel);
   svg.removeEventListener('touchstart',pinch);
   svg.removeEventListener('touchmove',pinch);
   svg.removeEventListener('touchend',pinch);
   svg.removeEventListener('touchcancel',pinch);
  };
 },[]);
 const reportPins=useMemo(()=>groupReportPins(reports),[reports]);
 const selectedPin=reportPins.find(([,pin])=>pin.indices.includes(selectedReport))?.[1];
 const active=blocks.find(block=>block.id===selected);
 const c=Math.cos(angle),s=Math.sin(angle),scale=top ? .88 : 1.23,pitch=top ? 1 : 0.66;
 const project=([x,y]:Point,z=0):Screen=>{
  const depth=x*s-y*c;
  return {x:W/2+(x*c+y*s)*scale,y:H/2+(depth*pitch-z*(top?0:0.96))*scale,depth};
 };
 const target=active?project(average(active.rings[0]),active.height/2):selectedPin?project(selectedPin.point,selectedPin.height):null;
 const focus=target&&zoom>1?target:{x:W/2,y:H/2};
 const inset=1-1/zoom;
 const viewLeft=focus.x*inset,viewTop=focus.y*inset,viewWidth=W/zoom,viewHeight=H/zoom;
 const viewBox=`${viewLeft} ${viewTop} ${viewWidth} ${viewHeight}`;
 const sceneHeight=sceneWidth*H/W;
 const placedPins:{key:string;pin:PinGroup;anchor:Point;point:Point}[]=[];
 for(const [key,pin] of reportPins){
  const at=project(pin.point,pin.height);
  const anchor:Point=[(at.x-viewLeft)/viewWidth*sceneWidth,(at.y-viewTop)/viewHeight*sceneHeight];
  if(anchor[0]<0||anchor[0]>sceneWidth||anchor[1]<0||anchor[1]>sceneHeight)continue;
  const positions=pinOffsets.map(([x,y]):Point=>[
   Math.max(PIN_TARGET/2,Math.min(sceneWidth-PIN_TARGET/2,anchor[0]+x*PIN_SPACING)),
   Math.max(PIN_TARGET/2,Math.min(sceneHeight-PIN_TARGET/2,anchor[1]+y*PIN_SPACING)),
  ]);
  const point=positions.find(([x,y])=>placedPins.every(({point:[px,py]})=>Math.abs(x-px)>=PIN_SPACING||Math.abs(y-py)>=PIN_SPACING))??positions[0];
  placedPins.push({key,pin,anchor,point});
 }
 const coords=(ring:readonly Point[],z=0)=>ring.map(point=>{const p=project(point,z);return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;}).join(' ');
 const path=(rings:readonly (readonly Point[])[],z=0)=>rings.map(ring=>'M '+coords(ring,z)+' Z').join(' ');
 const labels=[
  ...blocks.filter(b=>['bsn','lab','academic','sjb','hostel-north'].includes(b.id)).map(b=>({
   id:b.id,name:b.id==='hostel-north'?'Boys’ hostel':b.name,anchor:project(average(b.rings[0]),b.height+4),
  })),
  {id:'sports',name:'Sports ground',anchor:project(average(scenery.sportsGround))},
 ].sort((a,b)=>a.anchor.y-b.anchor.y);
 const placedLabels:{id:string;name:string;anchor:Screen;x:number;y:number;width:number}[]=[];
 for(const label of labels){
  const width=label.name.length*10+12,x=Math.max(width/2+4,Math.min(W-width/2-4,label.anchor.x));
  let y=label.anchor.y-10;
  while(placedLabels.some(other=>Math.abs(other.x-x)<(other.width+width)/2&&Math.abs(other.y-y)<22))y+=22;
  placedLabels.push({...label,x,y,width});
 }
 const groups=blocks.map(block=>({block,depth:project(average(block.rings[0])).depth})).sort((a,b)=>a.depth-b.depth);
 function pointerDown(event:PointerEvent<SVGSVGElement>){
  if(!interactive||top||event.button!==0||!event.isPrimary)return;
  gesture.current={x:event.clientX,angle,moved:false};
 }
 function pointerMove(event:PointerEvent<SVGSVGElement>){
  if(!gesture.current||!event.isPrimary)return;
  const delta=event.clientX-gesture.current.x;
  if(!gesture.current.moved&&Math.abs(delta)<5)return;
  if(!gesture.current.moved){event.currentTarget.setPointerCapture(event.pointerId);gesture.current.moved=true;}
  setAngle(gesture.current.angle+delta/145);
 }
 function pointerEnd(){gesture.current=null;}
 const actions=interactive?<div className="campus-model-controls" role="group" aria-label="Map view controls">
  <button ref={rotateLeft} type="button" aria-label="Rotate left" disabled={top} onClick={()=>setAngle(a=>a-Math.PI/8)}><ChevronLeft size={18}/></button>
  <button type="button" aria-label="Rotate right" disabled={top} onClick={()=>setAngle(a=>a+Math.PI/8)}><ChevronRight size={18}/></button>
  <button type="button" aria-pressed={top} onClick={()=>{setTop(value=>!value);setAngle(top?HOME_ANGLE:0);}}>{top?'3D view':'Top view'}</button>
  <button type="button" aria-label="Reset campus view" onClick={()=>{setTop(false);setAngle(HOME_ANGLE);setSelected('');setZoom(1);}}><RotateCcw size={16}/></button>
 </div>:<button className="campus-model-start" type="button" onClick={()=>setInteractive(true)}><Box size={17} aria-hidden="true"/> Explore in 3D</button>;
 return <figure className="campus-model" aria-labelledby={labelledBy}>
  <div className={'campus-model-scene'+(interactive&&!top?' can-rotate':'')}>
   <svg ref={drawing} viewBox={viewBox} role="img" aria-label="Campus model showing BSN Block, Lab Block, Academic Block and the sports ground"
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onPointerLeave={pointerEnd}>
    <polygon points={coords(campus,-7)} fill="#98a79a" transform="translate(0 4)"/>
    <polygon points={coords(campus)} fill="#e4e6d5" stroke="#8f9e88" strokeWidth="1.2"/>
    <polyline points={coords(localMainRoad)} fill="none" stroke="#b0bcb9" strokeWidth="12"/>
    <polyline points={coords(localMainRoad)} fill="none" stroke="#e9ece1" strokeWidth="1" strokeDasharray="4 6"/>
    {localRoads.map((road,i)=><polyline key={i} points={coords(road)} fill="none" stroke="#bac1b6" strokeWidth="5.5" strokeLinejoin="round"/>)}
    <polygon points={coords(scenery.sportsGround)} fill="#bd9169" stroke="#a87d56" strokeWidth="1.2"/>
    <polygon points={coords(cricketPitch)} fill="#dec197" stroke="#a8845f" strokeWidth=".5"/>
    <polygon points={coords(scenery.parking)} fill="#a7afac" stroke="#8a9491"/>
    {cars.map((car,i)=><g key={i}>
     <polygon points={coords(car)} fill="#384a4d" opacity=".48" transform="translate(1 1)"/>
     <polygon points={coords(car,1.3)} fill={['#e3e4dd','#556c79','#626a69','#a27461'][i%4]} stroke="#50616a" strokeWidth=".3"/>
    </g>)}
    <polygon points={coords(scenery.woodland)} fill="#9cae83"/>
    <polygon points={coords(scenery.court)} fill="#728da3" stroke="#f5ebcf" strokeWidth="1.3"/>
    {groups.map(({block})=><path key={block.id} d={path(block.rings)} fillRule="evenodd" fill="#263c3b" opacity=".16" transform={top?undefined:`translate(${block.height*.42} ${block.height*.26})`}/>)}
    {trees.map((p,i)=>{
     const base=project(p),canopy=project(p,3.4+(i%5)*.6);
     return <g key={i}><ellipse cx={base.x+2} cy={base.y+2} rx="4" ry="2.6" fill="#415844" opacity=".2"/>
      <circle cx={canopy.x} cy={canopy.y} r={3+(i%4)*.38} fill={['#527e59','#62875b','#709065','#7d9c69'][i%4]}/>
      <circle cx={canopy.x-.85} cy={canopy.y-.7} r="1.7" fill="#a6bd83" opacity=".55"/></g>;
    })}
    {groups.map(({block})=>{
     const {height,rings,id}=block;
     const ringSkip=(ring:readonly Point[],inner:number)=>area(ring)*(inner?-1:1);
     const faces=top?[]:rings.flatMap((ring,index)=>ring.map((a,i)=>{
      const b=ring[(i+1)%ring.length];
      const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
      const facing=(dy*s+dx*c)*Math.sign(ringSkip(ring,index));
      return {a,b,length,facing,depth:(project(a).depth+project(b).depth)/2};
     })).filter(face=>face.facing>0).sort((a,b)=>a.depth-b.depth);
     const at=average(rings[0]),lamp=project(at,height);
     const skylight:Point[]=[[at[0]-6,at[1]-6],[at[0]+6,at[1]-6],[at[0]+6,at[1]+6],[at[0]-6,at[1]+6]];
     return <g key={id} className={interactive?'campus-model-building':undefined} onClick={()=>{if(interactive)setSelected(id);}}>
      {faces.map(({a,b,length,facing},i)=>{
       const base=project(a),end=project(b),up=project(a,height);
       const stories=block.levels??Math.max(1,Math.round(height/3.4)),windows=Math.min(18,Math.floor(length/3));
       return <g key={i} transform={`matrix(${end.x-base.x},${end.y-base.y},0,${up.y-base.y},${base.x},${base.y})`}>
        <rect width="1" height="1" fill={block.wall}/>
        <rect width="1" height="1" fill="#223d40" opacity={.07+.22*(1-facing/length)}/>
        {length>7&&Array.from({length:stories},(_,floor)=><g key={floor}>
         <rect x="0" y={(floor+.8)/stories} width="1" height={.13/stories} fill="#f8f5e9" opacity=".5"/>
         {Array.from({length:windows},(_,j)=><rect key={j} x={(j+.24)/windows} y={(floor+.22)/stories} width={.53/windows} height={.46/stories} fill={id==='lab'?'#526f78':'#647981'} opacity=".75"/>)}
        </g>)}
       </g>;
      })}
      <path d={path(rings,height)} fillRule="evenodd" fill={block.roof} stroke={selected===id?'#154a65':'#899a92'} strokeWidth={selected===id?2.5:1.05}/>
      {hostelPanels.get(id)?.map((panel,i)=><polygon key={i} points={coords(panel,height+.45)} fill="#4c6570" stroke="#9da5a1" strokeWidth=".35"/>)}
      {id==='bsn'&&skylight.map((a,i)=><polygon key={i} points={`${coords([a,skylight[(i+1)%4]],height)} ${lamp.x},${project(at,height+5).y}`}
       fill={['#7c9fac','#aac5ca','#5f8796','#94b4bf'][i]} stroke="#e3ebea" strokeWidth=".55"/>)}
     </g>;
    })}
    {placedLabels.map(({id,name,anchor,x,y})=><g key={id} className="campus-model-landmark">
     {Math.abs(y-anchor.y)>14&&<line x1={anchor.x} y1={anchor.y} x2={x} y2={y-4} stroke="#526e69" strokeWidth="1"/>}
     <text x={x} y={y} textAnchor="middle" className="campus-model-map-label">{name}</text>
    </g>)}
    <circle cx={project(worldGate).x} cy={project(worldGate).y} r="3.5" fill="#9b5436" stroke="#fff" strokeWidth="1.5"/>
   </svg>
   {placedPins.length>0&&<div className="campus-model-pins" role="group" aria-label="Reports on the campus map">
    <svg aria-hidden="true" viewBox={`0 0 ${sceneWidth} ${sceneHeight}`}>
     {placedPins.map(({key,anchor:[x,y],point:[px,py]})=>(x!==px||y!==py)&&<line key={key} x1={x} y1={y} x2={px} y2={py}/>)}
    </svg>
    {placedPins.map(({key,pin,point:[x,y]})=>{
     const current=pin.indices.indexOf(selectedReport),count=pin.indices.length;
     const label=count===1?`${reports[pin.indices[0]].title} at ${pin.name}`:`${count} reports at ${pin.name}`;
     return <button key={key} type="button" className="campus-model-report-pin" aria-label={`Show ${label}`} aria-pressed={current!==-1} title={label}
      style={{left:`${x/sceneWidth*100}%`,top:`${y/sceneHeight*100}%`}} onClick={()=>{setSelected('');onSelectReport(pin.indices[(current+1)%count]);}}>
      <span><MapPin size={14} aria-hidden="true"/>{count>1&&(count>99?'99+':count)}</span>
     </button>;
    })}
   </div>}
   {top&&<span className="campus-model-north" aria-hidden="true">↑ N</span>}
  </div>
  <div className="campus-model-toolbar">
   {actions}
   <div className="campus-model-controls campus-model-zoom" role="group" aria-label="Map zoom controls">
    <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom<=MIN_ZOOM} onClick={()=>setZoom(value=>clampZoom(value/ZOOM_STEP))}><Minus size={18}/></button>
    <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom>=MAX_ZOOM} onClick={()=>setZoom(value=>clampZoom(value*ZOOM_STEP))}><Plus size={18}/></button>
   </div>
  </div>
  {interactive&&<div className="campus-model-places" aria-label="Explore a building">
   {mainChoices.map(id=><button key={id} type="button" aria-pressed={selected===id} onClick={()=>setSelected(id)}>{id==='hostel-north'?'Boys’ hostel':blocks.find(b=>b.id===id)?.name}</button>)}
  </div>}
  {interactive&&active&&<p className="campus-model-detail" aria-live="polite">{active.detail}</p>}
  {reports[selectedReport]&&!selectedPin&&<p className="campus-model-detail muted">The selected report’s building is outside the mapped campus or has no saved location.</p>}
  <figcaption>Mapped footprints · estimated elevations · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></figcaption>
 </figure>;
}
