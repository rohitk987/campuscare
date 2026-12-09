/**
 * The BMSIT campus buildings and their floors, fixed for the pilot: Locations → Add rooms offers only these.
 * Centres and radii come from the campus map (OpenStreetMap outlines, drafted on 8 Dec 2026). They are used only when
 * a building is first set up, and can be adjusted under Locations afterwards.
 * Floors: BSN Block's 5th floor is confirmed by the college's newsletters (Seminar Hall 510), and the hostel's blocks by
 * the owner (A Block up to the 3rd floor, B Block the 4th, C Block the 5th). The Lab Block and Academic Block counts are
 * estimates from the buildings' heights, to be confirmed on campus; change them here.
 */
export type CampusBuilding={key:string;name:string;aliases:readonly string[];latitude:number;longitude:number;radius:number;floors:readonly string[]};

const ordinal=(n:number)=>`${n}${n===1?'st':n===2?'nd':n===3?'rd':'th'} floor`;
const upTo=(top:number)=>['Ground floor',...Array.from({length:top},(_,index)=>ordinal(index+1))];
const blocks=(tops:readonly (readonly [string,number])[])=>tops.flatMap(([block,top])=>upTo(top).map(floor=>`${block} Block, ${floor.charAt(0).toLowerCase()}${floor.slice(1)}`));

export const CAMPUS_BUILDINGS:readonly CampusBuilding[]=[
 {key:'bsn',name:'BSN Block',aliases:['BSN','BS Narayan Block','B S Narayan Block'],latitude:13.13397,longitude:77.56806,radius:50,floors:upTo(5)},
 {key:'lab',name:'Lab Block (CV Raman Block)',aliases:['Lab Block','Laboratory Block','CV Raman Block','C V Raman Block'],latitude:13.13446,longitude:77.5681,radius:60,floors:upTo(5)},
 {key:'academic',name:'Academic Block',aliases:['Main Block','Main Academic Block'],latitude:13.1334,longitude:77.56728,radius:65,floors:upTo(4)},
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
