import {BMSIT_FOOTPRINTS} from './bmsit-footprints.ts';

export type MapPoint = readonly [latitude: number, longitude: number];
export interface MappedFootprint {
  source: string;
  label: string;
  // The first ring is the exterior. Later rings are courtyards cut out of it.
  rings: readonly (readonly MapPoint[])[];
}

export const HOSTEL_OUTLINE_KEYS = ['hostel-north', 'hostel-southeast', 'hostel-west'] as const;

export function mapOutline(key: string | null | undefined) {
  return key && Object.hasOwn(BMSIT_FOOTPRINTS,key) ? BMSIT_FOOTPRINTS[key] : undefined;
}

function inRing(latitude: number, longitude: number, ring: readonly MapPoint[]) {
  let inside = false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [aLat,aLon]=ring[j], [bLat,bLon]=ring[i];
    const dLat=bLat-aLat,dLon=bLon-aLon;
    const cross=(latitude-aLat)*dLon-(longitude-aLon)*dLat;
    if(Math.abs(cross)<=1e-10*Math.hypot(dLat,dLon) &&
     latitude>=Math.min(aLat,bLat)-1e-10&&latitude<=Math.max(aLat,bLat)+1e-10&&
     longitude>=Math.min(aLon,bLon)-1e-10&&longitude<=Math.max(aLon,bLon)+1e-10)return true;
    if((aLat>latitude)!==(bLat>latitude)&&longitude<aLon+dLon*(latitude-aLat)/dLat)inside=!inside;
  }
  return inside;
}

export function insideFootprint(latitude:number,longitude:number,outline:MappedFootprint) {
  const [outer,...holes]=outline.rings;
  return inRing(latitude,longitude,outer)&&!holes.some(ring=>inRing(latitude,longitude,ring));
}

export function outlineCentre(outline:MappedFootprint) {
  const latitudes=outline.rings[0].map(([lat])=>lat),longitudes=outline.rings[0].map(([,lon])=>lon);
  return {latitude:(Math.min(...latitudes)+Math.max(...latitudes))/2,longitude:(Math.min(...longitudes)+Math.max(...longitudes))/2};
}
