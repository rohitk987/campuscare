/**
 * BMSIT building presets for Locations. Once created, their floors can be edited in the workspace.
 * Centres and radii come from the campus map (OpenStreetMap outlines, drafted on 8 Dec 2026). They are used only when
 * a building is first set up, and can be adjusted under Locations afterwards.
 * Floor counts include the ground floor, as the pilot's main admin gave them on 9 Dec 2026: BSN Block 6 (ground to 5th,
 * which matches Seminar Hall 510 in the college's newsletters), Lab Block 6, Academic Block 4, SJB Block 5, and the
 * hostel's A, B and C blocks 3, 4 and 5. SJB Block is placed at the Silver Jubilee wing beside the Academic Block on the
 * campus map. These defaults apply to newly created buildings.
 */
export type CampusBuilding={key:string;name:string;aliases:readonly string[];latitude:number;longitude:number;radius:number;floors:readonly string[]};

const ordinal=(n:number)=>`${n}${n===1?'st':n===2?'nd':n===3?'rd':'th'} floor`;
const upTo=(top:number)=>['Ground floor',...Array.from({length:top},(_,index)=>ordinal(index+1))];
/** A building of `count` floors, counting the ground floor: 6 floors run from the ground floor to the 5th. */
const floorsOf=(count:number)=>upTo(count-1);
const blocks=(counts:readonly (readonly [string,number])[])=>counts.flatMap(([block,count])=>floorsOf(count).map(floor=>`${block} Block, ${floor.charAt(0).toLowerCase()}${floor.slice(1)}`));

export const CAMPUS_BUILDINGS:readonly CampusBuilding[]=[
 {key:'bsn',name:'BSN Block',aliases:['BSN','BS Narayan Block','B S Narayan Block'],latitude:13.13397,longitude:77.56806,radius:50,floors:floorsOf(6)},
 {key:'lab',name:'Lab Block (CV Raman Block)',aliases:['Lab Block','Laboratory Block','CV Raman Block','C V Raman Block'],latitude:13.13446,longitude:77.5681,radius:60,floors:floorsOf(6)},
 {key:'academic',name:'Academic Block',aliases:['Main Block','Main Academic Block'],latitude:13.1334,longitude:77.56728,radius:65,floors:floorsOf(4)},
 {key:'sjb',name:'SJB Block',aliases:['SJB','Silver Jubilee Block','Silver Jubilee Wing','SJ Block'],latitude:13.13338,longitude:77.56705,radius:40,floors:floorsOf(5)},
 {key:'hostel',name:'Boys’ Hostel (A, B, C blocks)',aliases:['Boys Hostel','Boys Hostel A B C Block','Hostel'],latitude:13.13512,longitude:77.56655,radius:70,floors:blocks([['A',3],['B',4],['C',5]])},
];

/** Names compare without case, spaces or punctuation, so "BS Narayan Block" and "bs-narayan block" match. */
const key=(name:string)=>name.toLowerCase().replace(/[^a-z0-9]/g,'');
export const sameText=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();

/** The fixed campus building that a saved building's name refers to, if any. */
export function campusBuildingNamed(name:string){
 const wanted=key(name);
 return wanted?CAMPUS_BUILDINGS.find(building=>[building.name,...building.aliases].some(alias=>key(alias)===wanted)):undefined;
}
