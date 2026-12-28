// A simplified outline of Tamil Nadu, drawn by hand from approximate coordinates. It is a backdrop for pins, not a survey map.
type LngLat = [number, number];

const EAST_COAST: LngLat[] = [
  [80.32, 13.45], [80.33, 13.2], [80.29, 13.05], [80.25, 12.79], [80.19, 12.6], [80.0, 12.25], [79.86, 11.95], [79.78, 11.7], [79.83, 11.4], [79.86, 11.1],
  [79.85, 10.77], [79.87, 10.3], [79.55, 10.3], [79.28, 10.22], [79.22, 10.0], [79.05, 9.75], [78.93, 9.55], [78.97, 9.35], [79.12, 9.3], [79.32, 9.28], [79.3, 9.2],
  [79.1, 9.25], [78.8, 9.23], [78.5, 9.1], [78.2, 8.92], [78.17, 8.75], [78.12, 8.5], [77.98, 8.35], [77.78, 8.22], [77.55, 8.08], [77.3, 8.13], [77.1, 8.28],
];
const INLAND: LngLat[] = [
  [77.2, 8.5], [77.27, 8.75], [77.17, 9.0], [77.3, 9.3], [77.4, 9.5], [77.18, 9.6], [77.25, 9.8], [77.18, 10.02], [77.25, 10.22], [77.05, 10.33], [76.85, 10.28],
  [76.82, 10.62], [76.9, 10.78], [76.72, 11.05], [76.7, 11.2], [76.5, 11.35], [76.25, 11.5], [76.4, 11.65], [76.88, 11.6], [77.0, 11.78], [77.45, 11.8], [77.7, 12.08],
  [77.72, 12.2], [77.5, 12.3], [77.6, 12.65], [77.76, 12.85], [78.0, 12.8], [78.22, 12.72], [78.45, 12.62], [78.65, 12.95], [78.95, 13.05], [79.2, 13.02], [79.4, 13.15],
  [79.45, 13.32], [79.75, 13.25], [79.95, 13.35], [80.02, 13.52],
];
// Far enough past the edges to fill a wide screen.
const MAINLAND: LngLat[] = [[80.05, 14.2], [80.05, 30], [60, 30], [74.7, 13], [75.3, 11.9], [75.8, 11.2], [76.25, 9.95], [76.55, 8.9], [76.98, 8.36]];
const SRI_LANKA: LngLat[] = [[79.92, 9.0], [80.05, 9.35], [79.85, 9.65], [80.2, 9.83], [80.6, 9.5], [80.95, 9.2], [81.3, 8.55], [81.8, 7.5], [81.8, 5], [79.8, 5], [79.75, 8.2]];

/** The twelve territories. `left` puts a quiet name beside its dot, away from a close neighbour. */
export const CITIES: { name: string; at: LngLat; left?: boolean }[] = [
  { name: 'Chennai', at: [80.24, 13.07] }, { name: 'Vellore', at: [79.13, 12.92] }, { name: 'Salem', at: [78.15, 11.66] }, { name: 'Erode', at: [77.72, 11.34] },
  { name: 'Tirupur', at: [77.34, 11.11] }, { name: 'Coimbatore', at: [76.96, 11.01], left: true }, { name: 'Karur', at: [78.08, 10.96], left: true }, { name: 'Trichy', at: [78.7, 10.79], left: true },
  { name: 'Thanjavur', at: [79.14, 10.79] }, { name: 'Dindigul', at: [77.98, 10.37] }, { name: 'Madurai', at: [78.12, 9.93] }, { name: 'Tirunelveli', at: [77.76, 8.73] },
];

export const STATE_W = 356, STATE_H = 430;
const NORTH = 13.52, PER_DEGREE = 65, SQUASH = Math.cos((10.8 * Math.PI) / 180);

export const place = (lng: number, lat: number) => ({ x: STATE_W / 2 + (lng - 78.35) * SQUASH * PER_DEGREE, y: 22 + (NORTH - lat) * PER_DEGREE });
const path = (points: LngLat[]) => points.map(([lng, lat], i) => { const p = place(lng, lat); return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join(' ') + ' Z';

export const STATE_PATH = path([...EAST_COAST, ...INLAND]);
export const LAND_PATHS = [path([...MAINLAND, ...[...EAST_COAST].reverse()]), path(SRI_LANKA)];
