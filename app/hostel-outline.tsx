import {Button} from '@/components/ui/button';
import {HOSTEL_OUTLINE_KEYS,mapOutline,outlineCentre} from '@/lib/footprints';
import type {Building} from '@/lib/models';

export default function HostelOutline({name,selected,onSelect,buildings,buildingId}:{
 name:string;selected:string;onSelect:(key:string)=>void;buildings:Building[];buildingId?:string;
}){
 const choices=HOSTEL_OUTLINE_KEYS.map(key=>({key,outline:mapOutline(key)!,used:buildings.find(b=>b.id!==buildingId&&b.footprint_key===key)}));
 const project=(lat:number,lon:number)=>[16+(lon-77.56614)*190000,16+(13.13559-lat)*190000];
 return <fieldset className="space-y-2">
  <legend className="font-semibold">Map outline for {name}</legend>
  <p className="body-copy">Match the block to its outline. The map has the building shapes, but doesn’t label them A, B or C.</p>
  <svg className="w-full max-w-xs rounded border" viewBox="0 0 180 190" role="img" aria-label="Three boys’ hostel outlines, with north at the top">
   <text x="154" y="18" fontSize="10" fill="currentColor">N ↑</text>
   {choices.map(({key,outline,used},index)=>{
    const centre=outlineCentre(outline),[x,y]=project(centre.latitude,centre.longitude);
    return <g key={key}>
     <polygon points={outline.rings[0].map(([lat,lon])=>project(lat,lon).join(',')).join(' ')}
      fill={key===selected?'var(--color-org, #447c6c)':'none'} stroke="currentColor" opacity={used?0.4:1}/>
     <text x={x} y={y+4} textAnchor="middle" fontSize="12" fill={key===selected?'white':'currentColor'}>{index+1}</text>
    </g>;
   })}
  </svg>
  <div className="row flex-wrap">
   {choices.map(({key,outline,used},index)=><Button key={key} type="button" size="sm" variant={key===selected?'default':'outline'}
    aria-pressed={key===selected} disabled={!!used} onClick={()=>onSelect(key)}>{index+1}. {used?.name??outline.label}</Button>)}
  </div>
  <a className="button-link" href="https://www.openstreetmap.org/#map=19/13.13515/77.56655" target="_blank" rel="noreferrer">Open hostel area on OpenStreetMap</a>
  <p className="footnote">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
 </fieldset>;
}
