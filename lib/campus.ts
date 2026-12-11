import {mapOutline,outlineCentre} from './footprints';
import {distance} from './domain';

export type CampusBuilding={
 key:string;name:string;aliases:readonly string[];latitude:number|null;longitude:number|null;
 radius:number;floors:readonly string[];outlineKey?:string;hostel?:boolean;
};

export function mappedBoundary(key:string){
 const outline=mapOutline(key);
 if(!outline)throw new Error('Unknown map outline.');
 const centre=outlineCentre(outline);
 const radius=Math.ceil(Math.max(...outline.rings[0].map(([latitude,longitude])=>distance(centre,{latitude,longitude}))));
 return {...centre,radius};
}

export const BMSIT_SITE_DEFAULT={name:'BMSIT campus',...mappedBoundary('bmsit-campus')};

const ordinal=(n:number)=>`${n}${n===1?'st':n===2?'nd':n===3?'rd':'th'} floor`;
const upTo=(top:number)=>['Ground floor',...Array.from({length:top},(_,index)=>ordinal(index+1))];
/** A building of `count` floors, counting the ground floor: 6 floors run from the ground floor to the 5th. */
const floorsOf=(count:number)=>upTo(count-1);
const namedOutline=(key:string,name:string,aliases:string[],count:number):CampusBuilding=>({
 key,name,aliases,...mappedBoundary(key),outlineKey:key,floors:floorsOf(count),
});

export const CAMPUS_BUILDINGS:readonly CampusBuilding[]=[
 namedOutline('bsn','BSN Block',['BSN','BS Narayan Block','B S Narayan Block'],6),
 namedOutline('lab','Lab Block (CV Raman Block)',['Lab Block','Laboratory Block','CV Raman Block','C V Raman Block'],6),
 namedOutline('academic','Academic Block',['Main Block','Main Academic Block'],4),
 namedOutline('sjb','SJB Block',['SJB','Silver Jubilee Block','Silver Jubilee Wing','SJ Block'],5),
 {key:'academic-extension',name:'Extended Academic Block',aliases:['Extended Academic'],latitude:null,longitude:null,radius:35,floors:[]},
 ...(['A','B','C'] as const).map((letter,index):CampusBuilding=>({
  key:'hostel-'+letter.toLowerCase(),name:`Boys’ Hostel ${letter} Block`,
  aliases:[`Boys Hostel Block ${letter}`,`Boys Hostel ${letter}-Block`],
  latitude:null,longitude:null,radius:35,floors:floorsOf(index+3),hostel:true,
 })),
];

/** Names compare without case, spaces or punctuation, so "BS Narayan Block" and "bs-narayan block" match. */
const key=(name:string)=>name.toLowerCase().replace(/[^a-z0-9]/g,'');
export const sameText=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();

/** The campus preset that a saved building's name refers to, if any. */
export function campusBuildingNamed(name:string){
 const wanted=key(name);
 return wanted?CAMPUS_BUILDINGS.find(building=>[building.name,...building.aliases].some(alias=>key(alias)===wanted)):undefined;
}
