import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { owner, recall, remember, sendOrQueue } from './api';

export type Gps = { lat: number; lng: number; accuracy_m: number; captured_at: string; is_mock: boolean } | null;
type Place = { id: string; name: string; code?: string; lat: number | null; lng: number | null; shares_location_with?: number };

/** The list of visits Today shows. */
export const VISITS = '/visits?limit=50';

/** The phone's position, or null when it is not allowed or takes over 12 seconds. */
export async function whereAmI(sample?: Place | null): Promise<Gps> {
  // Sample data only: stand at the shop, and say so by marking the reading as mock.
  if (sample?.lat != null && sample.lng != null) return { lat: sample.lat + 0.0001, lng: sample.lng, accuracy_m: 12, captured_at: new Date().toISOString(), is_mock: true };
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return null;
    const p = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), new Promise<null>((r) => setTimeout(() => r(null), 12_000))]);
    if (!p) return null;
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: Math.min(5000, Math.round(p.coords.accuracy ?? 5000)), captured_at: new Date(p.timestamp).toISOString(), is_mock: !!p.mocked };
  } catch { return null; }
}

export async function checkIn(o: { outlet: Place; stopId?: string; qr?: string; gps: Gps; visitId: string }): Promise<string> {
  const id = `vis_${o.visitId}`;
  const body = { client_visit_id: o.visitId, outlet_id: o.outlet.id, plan_stop_id: o.stopId ?? null, qr_token: o.qr ?? null, gps: o.gps, device_time: new Date().toISOString() };
  const sent = await sendOrQueue('POST', '/visits', body, `Check-in at ${o.outlet.name}`);
  // With no signal, keep a stand-in so the visit can go on. The server decides the evidence later.
  if (!sent) await remember(`/visits/${id}`, { id, status: 'checked_in', waiting: true, outlet: o.outlet, checkin_at: null, evidence: null, exceptions: [], checklist: [], note: null, findings: [], acknowledgment: null, commitments: [], corrections: [] });
  // Today lists open visits from this copy when there is no signal.
  const open = { id, status: 'checked_in', plan_stop_id: body.plan_stop_id, checkin_at: body.device_time, bdm: { id: owner() }, outlet: { id: o.outlet.id, name: o.outlet.name } };
  const list = await recall(VISITS);
  await remember(VISITS, { ...list, items: [open, ...(list?.items ?? [])] });
  return id;
}
export const newVisitId = () => Crypto.randomUUID();
