import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { T } from '@/ui/kit';
import { color, radius } from '@/ui/theme';

type Pt = { x: number; y: number; r: number; stop: any; idx: number; visited: boolean; next: boolean; late: boolean };

function projectStops(stops: any[], w = 356, h = 340): Pt[] {
  if (!stops.length) return [];
  const padX = 42, padTop = 58, padBot = 68;
  const innerW = w - padX * 2, innerH = h - padTop - padBot;
  const scores = stops.map((s) => Number(s.score ?? 50));
  const minS = Math.min(...scores), maxS = Math.max(...scores);
  const rad = (s: number) => (maxS === minS ? 14 : Math.round(12 + ((s - minS) / (maxS - minS)) * 6));

  const hasGeo = stops.every((s) => typeof s.outlet?.lat === 'number' && typeof s.outlet?.lng === 'number');
  const lats = hasGeo ? stops.map((s) => s.outlet.lat as number) : [];
  const lngs = hasGeo ? stops.map((s) => s.outlet.lng as number) : [];
  const spanLat = hasGeo ? Math.max(...lats) - Math.min(...lats) : 0;
  const spanLng = hasGeo ? Math.max(...lngs) - Math.min(...lngs) : 0;
  const usable = hasGeo && (spanLat > 0.0005 || spanLng > 0.0005);
  const firstPending = stops.findIndex((s) => s.state === 'pending');

  const pts: Pt[] = stops.map((stop, idx) => {
    let x: number, y: number;
    if (usable) {
      x = padX + (spanLng > 0.0005 ? (stop.outlet.lng - Math.min(...lngs)) / spanLng : 0.5) * innerW;
      y = padTop + (spanLat > 0.0005 ? (Math.max(...lats) - stop.outlet.lat) / spanLat : 0.5) * innerH;
    } else {
      const t = stops.length === 1 ? 0.5 : idx / (stops.length - 1);
      x = padX + t * innerW;
      y = padTop + innerH / 2 + Math.sin(idx * 1.45 + 0.5) * (innerH * 0.34);
    }
    return {
      x, y, r: rad(Number(stop.score ?? 50)), stop, idx,
      visited: stop.state === 'visited',
      next: idx === firstPending,
      late: Boolean(stop.urgent) && stop.state !== 'visited',
    };
  });

  // Gentle anti-overlap pass so every stop badge is cleanly readable and tappable
  for (let k = 0; k < 20; k++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        const minD = a.r + b.r + 30;
        if (d < minD) {
          const push = (minD - d) / 2, ux = dx / d, uy = dy / d;
          a.x = Math.min(w - padX, Math.max(padX, a.x - ux * push));
          a.y = Math.min(h - padBot, Math.max(padTop, a.y - uy * push));
          b.x = Math.min(w - padX, Math.max(padX, b.x + ux * push));
          b.y = Math.min(h - padBot, Math.max(padTop, b.y + uy * push));
        }
      }
    }
  }
  return pts;
}

function pinPath(x: number, y: number, scale = 1) {
  const s = scale;
  return `M ${x} ${y} C ${x} ${y} ${x - 13 * s} ${y - 12 * s} ${x - 13 * s} ${y - 21 * s} A ${13 * s} ${13 * s} 0 1 1 ${x + 13 * s} ${y - 21 * s} C ${x + 13 * s} ${y - 12 * s} ${x} ${y} ${x} ${y} Z`;
}

function routePath(pts: Pt[]) {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(34, dist * 0.22) * (i % 2 === 0 ? -1 : 1);
    d += ` Q ${mx - (dy / dist) * bend} ${my + (dx / dist) * bend} ${b.x} ${b.y}`;
  }
  return d;
}

const CSS = `
.t360-day-stage {
  position: relative;
  width: 100%;
  height: 360px;
  background: #E8EFE9;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid rgba(14, 23, 18, 0.08);
  font-family: 'Inter', 'InterTight_400Regular', system-ui, -apple-system, sans-serif;
}
.t360-day-svg {
  width: 100%;
  height: 100%;
  display: block;
  transform-origin: center;
  animation: t360d-zoom 0.9s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.t360d-road {
  fill: none;
  stroke: #FFFFFF;
  stroke-linecap: round;
  stroke-dasharray: 560;
  stroke-dashoffset: 560;
  animation: t360d-draw 0.85s cubic-bezier(0.25, 0.9, 0.35, 1) both;
}
.t360d-bldg {
  transform-box: fill-box;
  transform-origin: center bottom;
  animation: t360d-bldg 0.45s cubic-bezier(0.34, 1.4, 0.64, 1) both;
}
.t360d-route-base {
  fill: none;
  stroke: rgba(63, 98, 18, 0.48);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-dasharray: 5 8;
  opacity: 0;
  animation: t360d-fade 0.6s ease 0.75s forwards;
}
.t360d-route-done {
  fill: none;
  stroke: #65A30D;
  stroke-width: 3.5;
  stroke-linecap: round;
  stroke-dasharray: 1200;
  stroke-dashoffset: 1200;
  animation: t360d-draw 1.4s cubic-bezier(0.4, 0, 0.2, 1) 0.9s forwards;
}
.t360d-pin {
  cursor: pointer;
  transform-box: fill-box;
  transform-origin: center;
  opacity: 0;
  animation: t360d-drop 0.55s cubic-bezier(0.28, 1.42, 0.55, 1) both;
}
.t360d-halo {
  transform-box: fill-box;
  transform-origin: center;
  animation: t360d-pulse 1.9s ease-out 1.4s infinite;
}
.t360d-pill {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  font-family: 'JetBrains Mono', 'GeistMono_500Medium', ui-monospace, monospace;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  pointer-events: none;
  box-shadow: 0 4px 12px rgba(14, 23, 18, 0.12);
}
@keyframes t360d-zoom {
  from { transform: scale(1.18); opacity: 0.35; }
  to { transform: scale(1); opacity: 1; }
}
@keyframes t360d-draw { to { stroke-dashoffset: 0; } }
@keyframes t360d-fade { to { opacity: 1; } }
@keyframes t360d-bldg {
  from { transform: scaleY(0); opacity: 0; }
  to { transform: scaleY(1); opacity: 1; }
}
@keyframes t360d-drop {
  0% { transform: translateY(-28px) scale(0.7); opacity: 0; }
  70% { transform: translateY(3px) scale(1.05); opacity: 1; }
  100% { transform: translateY(0) scale(1); opacity: 1; }
}
@keyframes t360d-pulse {
  0% { transform: scale(0.85); opacity: 0.72; }
  100% { transform: scale(1.9); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .t360-day-svg, .t360d-road, .t360d-bldg, .t360d-route-base, .t360d-route-done, .t360d-pin {
    animation: none !important; opacity: 1 !important; transform: none !important; stroke-dashoffset: 0 !important;
  }
  .t360d-halo { display: none; }
}
`;

export function DailyRouteMap({ stops, territory, onOpenStop }: {
  stops: any[];
  territory?: string;
  onOpenStop: (stop: any) => void;
}) {
  const W = 356, H = 340;
  const pts = projectStops(stops, W, H);
  const fullPath = routePath(pts);
  const visitedPts = pts.filter((p) => p.visited);
  const donePath = visitedPts.length >= 2 ? routePath(visitedPts) : '';
  const doneCount = visitedPts.length;
  const nextPt = pts.find((p) => p.next);

  if (Platform.OS === 'web') {
    return (
      <div className="t360-day-stage">
        <style>{CSS}</style>
        <svg className="t360-day-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
          {/* Stylised roads */}
          <line className="t360d-road" style={{ animationDelay: '0.1s' }} x1="-10" y1="220" x2="366" y2="150" strokeWidth="20" />
          <line className="t360d-road" style={{ animationDelay: '0.25s' }} x1="110" y1="-10" x2="155" y2="350" strokeWidth="14" />
          <line className="t360d-road" style={{ animationDelay: '0.4s' }} x1="245" y1="-10" x2="295" y2="350" strokeWidth="10" />
          <line className="t360d-road" style={{ animationDelay: '0.45s' }} x1="-10" y1="88" x2="366" y2="112" strokeWidth="8" />

          {/* Rising blocks */}
          <rect className="t360d-bldg" style={{ animationDelay: '0.35s' }} x="22" y="26" width="66" height="46" rx="4" fill="#D9E2DB" />
          <rect className="t360d-bldg" style={{ animationDelay: '0.42s' }} x="178" y="34" width="54" height="58" rx="4" fill="#D9E2DB" />
          <rect className="t360d-bldg" style={{ animationDelay: '0.48s' }} x="268" y="220" width="68" height="54" rx="4" fill="#D9E2DB" />
          <rect className="t360d-bldg" style={{ animationDelay: '0.54s' }} x="26" y="254" width="70" height="48" rx="4" fill="#D9E2DB" />
          <rect className="t360d-bldg" style={{ animationDelay: '0.58s' }} x="170" y="246" width="56" height="44" rx="4" fill="#D9E2DB" />

          {/* Full dotted route + solid visited overlay */}
          {fullPath && <path className="t360d-route-base" d={fullPath} />}
          {donePath && <path className="t360d-route-done" d={donePath} />}

          {/* Subtle halo on next stop */}
          {nextPt && <circle className="t360d-halo" cx={nextPt.x} cy={nextPt.y} r="14" fill="rgba(251, 191, 36, 0.42)" />}

          {/* Teardrop map pin points anchored at (p.x, p.y) */}
          {pts.map((p, i) => {
            const fill = p.visited ? '#0E1712' : p.late ? '#DC2626' : p.next ? '#A3E635' : '#FFFFFF';
            const stroke = p.visited ? '#A3E635' : p.late ? '#FFFFFF' : p.next ? '#0E1712' : '#4D7C0F';
            const textFill = p.visited ? '#A3E635' : p.late ? '#FFFFFF' : p.next ? '#0D1510' : '#0F1813';
            const sc = p.next ? 1.16 : 0.96;
            return (
              <g
                key={p.stop.id}
                className="t360d-pin"
                style={{ animationDelay: `${0.8 + i * 0.12}s` }}
                onClick={() => onOpenStop(p.stop)}
              >
                <title>{`${p.idx + 1}. ${p.stop.outlet.name} (Score ${p.stop.score})`}</title>
                <ellipse cx={p.x} cy={p.y + 1} rx={7 * sc} ry={3 * sc} fill="rgba(14,23,18,0.22)" />
                <path d={pinPath(p.x, p.y, sc)} fill={fill} stroke={stroke} strokeWidth={p.next ? 2.2 : 1.75} strokeLinejoin="round" />
                <text x={p.x} y={p.y - 17 * sc} textAnchor="middle" fontSize={11 * sc} fontWeight="700" fill={textFill}>
                  {p.idx + 1}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="t360d-pill" style={{ top: 12, left: 12, background: '#0E1712', color: '#A3E635' }}>
          {territory ? `${territory.toUpperCase()} · ` : ''}{stops.length} STOPS
        </div>
        <div className="t360d-pill" style={{ top: 12, right: 12, background: '#FFFFFF', color: '#15803D', border: '1px solid rgba(21,128,61,0.2)' }}>
          {doneCount}/{stops.length} DONE
        </div>
        {nextPt && (
          <div className="t360d-pill" style={{ bottom: 12, left: 12, background: 'rgba(255,255,255,0.92)', color: '#0F1813', border: '1px solid rgba(14,23,18,0.08)' }}>
            NEXT: {nextPt.stop.outlet.name}
          </div>
        )}
      </div>
    );
  }

  return (
    <View style={ns.stage}>
      <Svg width="100%" height={340} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={-10} y1={220} x2={366} y2={150} stroke="#FFFFFF" strokeWidth={20} strokeLinecap="round" />
        <Line x1={110} y1={-10} x2={155} y2={350} stroke="#FFFFFF" strokeWidth={14} strokeLinecap="round" />
        <Line x1={245} y1={-10} x2={295} y2={350} stroke="#FFFFFF" strokeWidth={10} strokeLinecap="round" />
        <Rect x={22} y={26} width={66} height={46} rx={4} fill="#D9E2DB" />
        <Rect x={178} y={34} width={54} height={58} rx={4} fill="#D9E2DB" />
        <Rect x={268} y={220} width={68} height={54} rx={4} fill="#D9E2DB" />
        <Rect x={26} y={254} width={70} height={48} rx={4} fill="#D9E2DB" />
        {fullPath !== '' && <Path d={fullPath} fill="none" stroke="rgba(63,98,18,0.48)" strokeWidth={3} strokeDasharray="5 8" strokeLinecap="round" />}
        {donePath !== '' && <Path d={donePath} fill="none" stroke="#65A30D" strokeWidth={3.5} strokeLinecap="round" />}
        {pts.map((p) => {
          const fill = p.visited ? '#0E1712' : p.late ? '#DC2626' : p.next ? '#A3E635' : '#FFFFFF';
          const stroke = p.visited ? '#A3E635' : p.late ? '#FFFFFF' : p.next ? '#0E1712' : '#4D7C0F';
          const textFill = p.visited ? '#A3E635' : p.late ? '#FFFFFF' : p.next ? '#0D1510' : '#0F1813';
          const sc = p.next ? 1.16 : 0.96;
          return (
            <G key={p.stop.id}>
              <Path d={pinPath(p.x, p.y, sc)} fill={fill} stroke={stroke} strokeWidth={p.next ? 2.2 : 1.75} strokeLinejoin="round" />
              <SvgText x={p.x} y={p.y - 17 * sc} textAnchor="middle" fontSize={11 * sc} fontWeight="700" fill={textFill}>{p.idx + 1}</SvgText>
            </G>
          );
        })}
      </Svg>
      {pts.map((p) => (
        <Pressable
          key={`tap-${p.stop.id}`}
          accessibilityRole="button"
          accessibilityLabel={`Stop ${p.idx + 1}: ${p.stop.outlet.name}`}
          onPress={() => onOpenStop(p.stop)}
          style={{ position: 'absolute', left: `${(p.x / W) * 100}%`, top: `${((p.y - 18) / H) * 100}%`, width: 42, height: 46, marginLeft: -21, marginTop: -23 }}
        />
      ))}
      <View style={[ns.pill, { top: 12, left: 12, backgroundColor: color.night }]}>
        <T v="monoStrong" c={color.brandInverse}>{territory ? `${territory.toUpperCase()} · ` : ''}{stops.length} STOPS</T>
      </View>
      <View style={[ns.pill, { top: 12, right: 12, backgroundColor: '#FFFFFF' }]}>
        <T v="monoStrong" c={color.green}>{doneCount}/{stops.length} DONE</T>
      </View>
    </View>
  );
}

const ns = StyleSheet.create({
  stage: {
    height: 340,
    width: '100%',
    backgroundColor: '#E8EFE9',
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(14,23,18,0.08)',
  },
  pill: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
});
