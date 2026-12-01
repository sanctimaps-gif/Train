import { buildLine } from '../src/rail/LineBuilder.js';

export function sampleLine() {
  return buildLine({
    start: { x: 0, z: 0, heading: 0, elevation: 10 },
    plan: [['straight', 700], ['curve', 600, 30, 60], ['straight', 900], ['curve', 800, -20, 60], ['straight', 600]],
    stations: [
      { id: 'A', name: 'A', at: 150, platformLength: 160, terminus: 'start' },
      { id: 'B', name: 'B', at: 1700, platformLength: 180, loop: 'left' },
      { id: 'C', name: 'C', at: 2650, platformLength: 160, terminus: 'end' },
    ],
    speedZones: [{ from: 0, to: 300, limit: 60 }],
  });
}

