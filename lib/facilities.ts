export const facilityKinds = ['classroom', 'lab', 'lift', 'water_purifier', 'faculty_room', 'washroom', 'faculty_washroom', 'other'] as const;
export type FacilityKind = (typeof facilityKinds)[number];

export const facilityLabels: Record<(typeof facilityKinds)[number], string> = {
  classroom: 'Classroom',
  lab: 'Lab',
  lift: 'Lift',
  water_purifier: 'Water purifier',
  faculty_room: 'Faculty room',
  washroom: 'Washroom',
  faculty_washroom: 'Faculty washroom',
  other: 'Other facility',
};

export const isFacultyFacility=(kind:string|undefined)=>kind==='faculty_room'||kind==='faculty_washroom';

const ordinals = ['ground', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

export function numberedFloorName(floor: number) {
  if (floor === 0) return 'Ground floor';
  const last = floor % 10;
  const suffix = floor % 100 >= 11 && floor % 100 <= 13 ? 'th' : ['th','st','nd','rd'][last] ?? 'th';
  return floor > 0 ? `${floor}${suffix} floor` : `${floor} floor`;
}

export function normalizeFloorName(name: string) {
  const floor = floorNumber(name);
  return Number.isSafeInteger(floor) ? numberedFloorName(floor) : name.trim();
}

function floorNumber(name: string) {
  const label = name.trim().toLowerCase().replace(/^floor\s+|\s+floor$/g, '');
  if (label === 'g') return 0;
  const number = /^(-?\d+)(?:st|nd|rd|th)?$/.exec(label);
  if (number) return Number(number[1]);
  const ordinal = ordinals.indexOf(label);
  return ordinal < 0 ? Infinity : ordinal;
}

export function compareFloorNames(a: string, b: string) {
  const first = floorNumber(a), second = floorNumber(b);
  return first === second ? a.localeCompare(b, undefined, {numeric: true}) : first - second;
}
