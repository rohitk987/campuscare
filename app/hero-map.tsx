'use client';
/* The campus drawn from the workspace's own data: each mapped building sits where its saved centre is
   (north up, metres scaled evenly so circles stay circles), the site boundary as a dashed ring, and the
   reports pinned on their buildings. With no building mapped yet, the buildings sit on a tidy grid. */
import {useId,useMemo} from 'react';
import type {ReactNode} from 'react';
import type {Building,Site} from '@/lib/models';

export type HeroPin={id:string;buildingId:string|null;tag:string;label:string};
type Spot={x:number;y:number;r:number;w:number;h:number;name:string;shape:'ring'|'block'};
export const MAP_W=800,MAP_H=560;
const PAD=60,BAND=78,GOLDEN=2.399963;
const pct=(v:number)=>`${(v*100).toFixed(2)}%`;

/** Where each building sits on the 800 × 560 drawing, and the site rings around them. */
export function campusLayout(sites:Site[],buildings:Building[]){
 const spots=new Map<string,Spot>(),rings:{x:number;y:number;r:number}[]=[];
 const mapped=buildings.filter(b=>b.latitude!=null&&b.longitude!=null),loose=buildings.filter(b=>b.latitude==null||b.longitude==null);
 if(mapped.length){
  const lat0=mapped.reduce((s,b)=>s+b.latitude!,0)/mapped.length,lng0=mapped.reduce((s,b)=>s+b.longitude!,0)/mapped.length,k=Math.cos(lat0*Math.PI/180);
  const local=(lat:number,lng:number)=>({x:(lng-lng0)*k*111_320,y:(lat0-lat)*110_540});
  const pts=mapped.map(b=>({b,...local(b.latitude!,b.longitude!),r:Math.max(b.radius||30,12)}));
  const minX=Math.min(...pts.map(p=>p.x-p.r)),maxX=Math.max(...pts.map(p=>p.x+p.r)),minY=Math.min(...pts.map(p=>p.y-p.r)),maxY=Math.max(...pts.map(p=>p.y+p.r));
  const bottom=MAP_H-PAD-(loose.length?BAND:0),spanX=Math.max(maxX-minX,140),spanY=Math.max(maxY-minY,100);
  const scale=Math.min((MAP_W-2*PAD)/spanX,(bottom-PAD)/spanY),cx=(minX+maxX)/2,cy=(minY+maxY)/2;
  const place=(x:number,y:number)=>({x:MAP_W/2+(x-cx)*scale,y:(PAD+bottom)/2+(y-cy)*scale});
  for(const p of pts){const at=place(p.x,p.y),r=Math.min(Math.max(p.r*scale,16),90);spots.set(p.b.id,{...at,r,w:r*2,h:r*2,name:p.b.name,shape:'ring'});}
  for(const s of sites)if(s.latitude!=null&&s.longitude!=null){const q=local(s.latitude,s.longitude),at=place(q.x,q.y);rings.push({...at,r:Math.max((s.radius||150)*scale,40)});}
  loose.forEach((b,i)=>{const w=Math.min(132,(MAP_W-2*PAD)/loose.length-12),x=PAD+((MAP_W-2*PAD)/loose.length)*(i+0.5);spots.set(b.id,{x,y:MAP_H-PAD-BAND/2+8,r:18,w,h:34,name:b.name,shape:'block'});});
 }else if(buildings.length){
  const cols=Math.min(4,Math.ceil(Math.sqrt(buildings.length*1.5))),rows=Math.ceil(buildings.length/cols);
  const cw=(MAP_W-2*PAD)/cols,ch=(MAP_H-2*PAD)/rows;
  buildings.forEach((b,i)=>{const col=i%cols,row=Math.floor(i/cols),w=Math.min(cw*0.62,170),h=Math.min(ch*0.5,110);spots.set(b.id,{x:PAD+cw*(col+0.5),y:PAD+ch*(row+0.45),r:Math.min(w,h)/2,w,h,name:b.name,shape:'block'});});
 }
 return {spots,rings,unmapped:loose.length>0&&mapped.length>0};
}

/** Give each building its nearest free label cell so buildings sharing coordinates stay identifiable. */
function buildingLabels(buildings:Building[],spots:Map<string,Spot>){
 const columns=Math.max(16,Math.ceil(Math.sqrt(buildings.length*MAP_W/MAP_H)));
 const rows=Math.max(11,Math.ceil(buildings.length/columns));
 const cells=Array.from({length:columns*rows},(_,i)=>({
  x:(i%columns+0.5)*MAP_W/columns,y:(Math.floor(i/columns)+0.5)*MAP_H/rows,
 }));
 return buildings.flatMap((b,i)=>{
  const s=spots.get(b.id);
  if(!s)return [];
  const targetY=Math.min(MAP_H,s.y+(s.shape==='ring'?s.r:s.h/2)+16);
  const distance=(p:{x:number;y:number})=>(p.x-s.x)**2+(p.y-targetY)**2;
  let closest=0;
  for(let j=1;j<cells.length;j++)if(distance(cells[j])<distance(cells[closest]))closest=j;
  const [cell]=cells.splice(closest,1);
  return [{...cell,id:b.id,number:i+1,name:b.name,anchorX:s.x,anchorY:s.y,r:Math.min(18,MAP_W/columns*.42,MAP_H/rows*.42)}];
 });
}

type Props={showKey?:boolean;sites:Site[];buildings:Building[];pins:HeroPin[];selected:number;onSelect:(index:number)=>void;label:string;children?:ReactNode};

/** The map itself: hatched buildings with their names, pins with a time tag, and a loupe on the chosen one.
    `children` is the card that describes the chosen pin. */
export default function HeroMap({sites,buildings,pins,selected,onSelect,label,children,showKey=true}:Props){
 const hatch='hatch-'+useId().replace(/[^a-zA-Z0-9]/g,'');
 const layout=useMemo(()=>campusLayout(sites,buildings),[sites,buildings]);
 const labels=useMemo(()=>buildingLabels(buildings,layout.spots),[buildings,layout]);
 const placed=useMemo(()=>{
  const seen=new Map<string,number>();
  return pins.map(p=>{const s=p.buildingId?layout.spots.get(p.buildingId):undefined;if(!s||!p.buildingId)return null;const j=seen.get(p.buildingId)??0;seen.set(p.buildingId,j+1);const d=j?16*Math.sqrt(j):0,a=j*GOLDEN;return {x:s.x+d*Math.cos(a),y:s.y+d*Math.sin(a)};});
 },[pins,layout]);
 const at=placed[selected];
 return <><div className="hero-map">
  <div className="hero-map-canvas" role="group" aria-label={label}>
   <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true" className="hero-map-art">
    <defs><pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" className="hero-map-hatch-line"/></pattern></defs>
    {layout.rings.map((r,i)=><g key={i}><circle cx={r.x} cy={r.y} r={r.r} className="hero-map-ring-glow"/><circle cx={r.x} cy={r.y} r={r.r} className="hero-map-ring"/></g>)}
    {layout.unmapped&&<line x1={PAD} x2={MAP_W-PAD} y1={MAP_H-PAD-BAND+10} y2={MAP_H-PAD-BAND+10} className="hero-map-divider"/>}
    {[...layout.spots.entries()].map(([id,s])=>s.shape==='ring'
     ?<circle key={id} cx={s.x} cy={s.y} r={s.r} fill={`url(#${hatch})`} className="hero-map-building"/>
     :<rect key={id} x={s.x-s.w/2} y={s.y-s.h/2} width={s.w} height={s.h} rx="6" fill={`url(#${hatch})`} className="hero-map-building"/>)}
    {labels.map(m=><line key={m.id} x1={m.anchorX} y1={m.anchorY} x2={m.x} y2={m.y} className="hero-map-leader"/>)}
    {labels.map(m=><g key={m.id} className="hero-map-number"><title>{m.name}</title><circle cx={m.x} cy={m.y} r={m.r}/><text x={m.x} y={m.y} fontSize={m.r*1.35} textAnchor="middle" dominantBaseline="central">{m.number}</text></g>)}
   </svg>
   {layout.unmapped&&<span className="hero-map-note mono" style={{left:pct(PAD/MAP_W),top:pct((MAP_H-PAD-BAND+16)/MAP_H)}}>Not on the map yet</span>}
   {at&&<span className="hero-map-loupe" aria-hidden="true" style={{left:pct(at.x/MAP_W),top:pct(at.y/MAP_H)}}/>}
   {pins.map((p,i)=>{const q=placed[i];if(!q)return null;return <button key={p.id} type="button" className={'hero-map-pin'+(q.x>MAP_W*0.62?' is-flip':'')} aria-label={p.label} aria-pressed={i===selected} onClick={()=>onSelect(i)} style={{left:pct(q.x/MAP_W),top:pct(q.y/MAP_H),zIndex:i===selected?4:3}}><span className="hero-map-dot" aria-hidden="true"/><span className="hero-map-tag mono" aria-hidden="true">{p.tag}</span></button>;})}
  </div>
  {children}
 </div>{showKey&&labels.length>0&&<details className="map-key"><summary>Building key</summary><ol>{labels.map(m=><li key={m.id}>{m.name}</li>)}</ol></details>}</>;
}

/** The drifting contour lines behind both home pages' first screen. Decoration only. */
export function Contours(){
 return <svg className="home-contours" viewBox="0 0 1440 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true" data-cc-par="1"><path d="M-60 7C-22 15 93 54 170 58C247 63 323 36 400 34C477 32 553 48 630 47C707 46 783 38 860 27C937 17 1013 -15 1090 -17C1167 -19 1243 10 1320 14C1397 18 1512 8 1550 7M-60 111C-22 113 93 125 170 125C247 124 323 108 400 107C477 106 553 126 630 119C707 113 783 78 860 69C937 60 1013 61 1090 66C1167 72 1243 96 1320 103C1397 109 1512 104 1550 104M-60 212C-22 209 93 205 170 198C247 191 323 175 400 171C477 168 553 183 630 176C707 170 783 135 860 132C937 130 1013 155 1090 162C1167 169 1243 172 1320 176C1397 180 1512 183 1550 185M-60 282C-22 276 93 254 170 249C247 245 323 257 400 253C477 248 553 229 630 224C707 219 783 218 860 224C937 230 1013 254 1090 259C1167 265 1243 252 1320 255C1397 257 1512 271 1550 275M-60 331C-22 327 93 307 170 304C247 300 323 315 400 312C477 309 553 285 630 286C707 287 783 307 860 318C937 329 1013 346 1090 350C1167 353 1243 338 1320 338C1397 337 1512 345 1550 346M-60 375C-22 376 93 382 170 382C247 382 323 377 400 375C477 372 553 358 630 367C707 375 783 419 860 426C937 432 1013 407 1090 404C1167 401 1243 406 1320 406C1397 407 1512 406 1550 407M-60 425C-22 427 93 434 170 436C247 438 323 430 400 435C477 440 553 458 630 467C707 476 783 491 860 491C937 492 1013 474 1090 469C1167 465 1243 470 1320 466C1397 461 1512 445 1550 441M-60 513C-22 515 93 523 170 527C247 530 323 523 400 531C477 540 553 572 630 577C707 581 783 564 860 558C937 551 1013 544 1090 539C1167 534 1243 535 1320 529C1397 523 1512 506 1550 502M-60 609C-22 609 93 607 170 609C247 611 323 613 400 619C477 625 553 647 630 646C707 645 783 620 860 612C937 604 1013 601 1090 597C1167 593 1243 594 1320 589C1397 584 1512 572 1550 569M-60 670C-22 671 93 673 170 677C247 682 323 696 400 698C477 699 553 694 630 686C707 678 783 655 860 652C937 649 1013 671 1090 667C1167 664 1243 633 1320 631C1397 630 1512 655 1550 660M1122 250C1122 259 1109 272 1098 278C1088 285 1074 287 1060 288C1046 289 1022 290 1014 284C1007 277 1013 260 1014 250C1016 240 1013 228 1021 221C1028 214 1048 206 1060 207C1072 208 1083 218 1094 225C1104 232 1121 241 1122 250ZM1189 250C1187 266 1144 282 1122 296C1101 310 1083 331 1060 333C1037 335 996 322 981 308C967 294 972 271 971 250C969 229 957 198 972 185C987 172 1034 172 1060 175C1086 177 1109 185 1130 198C1152 210 1190 234 1189 250ZM1219 250C1214 279 1188 302 1161 325C1135 348 1094 389 1060 390C1026 390 983 351 955 328C926 305 895 279 890 250C886 221 899 169 927 151C955 134 1016 147 1060 147C1104 148 1163 137 1190 154C1216 171 1224 221 1219 250ZM1257 250C1253 291 1248 334 1215 365C1183 396 1109 438 1060 436C1011 434 966 383 923 352C879 321 803 286 799 250C796 214 859 158 903 134C946 109 1004 104 1060 101C1116 99 1208 91 1241 116C1273 141 1261 209 1257 250ZM495 560C496 570 477 586 465 593C452 601 436 604 420 605C404 606 377 606 368 599C358 591 364 573 365 560C365 547 361 532 370 523C380 515 405 507 420 508C435 510 446 523 459 531C471 540 494 550 495 560ZM556 560C554 580 516 597 493 614C470 631 447 660 420 662C393 664 349 643 331 626C313 609 315 584 312 560C309 536 293 494 311 480C329 465 387 472 420 475C453 477 485 481 508 495C530 509 559 540 556 560Z"/></svg>;
}
