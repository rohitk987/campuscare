export const facilityKinds = ['classroom', 'lift', 'water_purifier', 'faculty_room', 'other'] as const;

export const facilityLabels: Record<(typeof facilityKinds)[number], string> = {
  classroom: 'Classroom',
  lift: 'Lift',
  water_purifier: 'Water purifier',
  faculty_room: 'Faculty room',
  other: 'Other facility',
};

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
