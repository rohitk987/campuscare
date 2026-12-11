export const facilityKinds = ['classroom', 'lab', 'lift', 'water_purifier', 'faculty_room', 'washroom', 'faculty_washroom', 'other'] as const;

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
