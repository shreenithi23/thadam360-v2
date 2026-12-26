import { send } from './api';
import { whereAmI } from './checkin';

/** Checks out with a location, then submits. Safe to repeat if signal drops in between. */
export async function submitVisit(id: string, sample: any) {
  await send('POST', `/visits/${id}/checkout`, { gps: await whereAmI(sample), device_time: new Date().toISOString() })
    .catch((e) => { if (e?.code === 'invalid_state' && ['checked_out', 'auto_closed'].includes(e.details?.current_status)) return null; throw e; });
  return send('POST', `/visits/${id}/submit`);
}
