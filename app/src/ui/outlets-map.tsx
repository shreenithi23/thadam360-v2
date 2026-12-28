import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { T } from '@/ui/kit';
import { CITIES, LAND_PATHS, place, STATE_H, STATE_PATH, STATE_W } from '@/ui/state-map';
import { color, radius } from '@/ui/theme';

type Look = { fill: string; stroke: string; dot: string; label: string };
type Pin = { x: number; y: number; o: any; fill: string; stroke: string; dot: string; label: string };

function pinPath(x: number, y: number, s = 0.92) {
  return `M ${x} ${y} C ${x} ${y} ${x - 13 * s} ${y - 12 * s} ${x - 13 * s} ${y - 21 * s} A ${13 * s} ${13 * s} 0 1 1 ${x + 13 * s} ${y - 21 * s} C ${x + 13 * s} ${y - 12 * s} ${x} ${y} ${x} ${y} Z`;
}

function pinColors(o: any) {
  if (o.trend === 'dormant') return { fill: '#DC2626', stroke: '#FFFFFF', dot: '#FFFFFF', label: 'Stopped' };
  if (o.trend === 'declining') return { fill: '#D97706', stroke: '#FFFFFF', dot: '#FFFFFF', label: 'Declining' };
  if (o.trend === 'growing') return { fill: '#A3E635', stroke: '#0E1712', dot: '#0E1712', label: 'Growing' };
  return { fill: '#FFFFFF', stroke: '#4D7C0F', dot: '#4D7C0F', label: 'Active' };
}

const TRENDS = [{ color: '#DC2626', label: 'Stopped' }, { color: '#D97706', label: 'Declining' }, { color: '#65A30D', label: 'Growing' }];

function projectOutlets(items: any[], w: number, h: number, look: (o: any) => Look): Pin[] {
  if (!items.length) return [];
  const padX = 36, padTop = 50, padBot = 46;
  const innerW = w - padX * 2, innerH = h - padTop - padBot;

  const geoItems = items.filter((o) => typeof o.lat === 'number' && typeof o.lng === 'number');
  const lats = geoItems.map((o) => o.lat as number);
  const lngs = geoItems.map((o) => o.lng as number);
  const spanLat = geoItems.length ? Math.max(...lats) - Math.min(...lats) : 0;
  const spanLng = geoItems.length ? Math.max(...lngs) - Math.min(...lngs) : 0;
  const usable = geoItems.length > 0 && (spanLat > 0.0005 || spanLng > 0.0005);

  const pins: Pin[] = items.map((o, i) => {
    let x: number, y: number;
    if (usable && typeof o.lat === 'number' && typeof o.lng === 'number') {
      x = padX + (spanLng > 0.0005 ? (o.lng - Math.min(...lngs)) / spanLng : 0.5) * innerW;
      y = padTop + (spanLat > 0.0005 ? (Math.max(...lats) - o.lat) / spanLat : 0.5) * innerH;
    } else {
      const cols = Math.max(2, Math.ceil(Math.sqrt(items.length)));
      const row = Math.floor(i / cols), col = i % cols;
      x = padX + ((col + 0.5) / cols) * innerW;
      y = padTop + ((row + 0.5) / Math.max(1, Math.ceil(items.length / cols))) * innerH;
    }
    return { x, y, o, ...look(o) };
  });

  return spread(pins, 30, padX, w - padX, padTop, h - padBot);
}

/** Pins at their real place in the state. */
const stateOutlets = (items: any[], look: (o: any) => Look) =>
  spread(items.map((o) => ({ ...place(o.lng, o.lat), o, ...look(o) })), 21, 16, STATE_W - 16, 40, STATE_H - 50);

/** Gently moves overlapping pins apart. */
function spread(pins: Pin[], gap: number, left: number, right: number, top: number, bottom: number) {
  for (let k = 0; k < 14; k++) {
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const a = pins[i], b = pins[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        if (d < gap) {
          const push = (gap - d) / 2, ux = dx / d, uy = dy / d;
          a.x = Math.min(right, Math.max(left, a.x - ux * push));
          a.y = Math.min(bottom, Math.max(top, a.y - uy * push));
          b.x = Math.min(right, Math.max(left, b.x + ux * push));
          b.y = Math.min(bottom, Math.max(top, b.y + uy * push));
        }
      }
    }
  }
  return pins;
}

const SEA = '#D5E4E8', LAND = '#E6EBE5', HOME = '#F8FBF6';

const CSS = `
.t360-out-stage {
  position: relative;
  width: 100%;
  height: 300px;
  background: #E8EFE9;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid rgba(14, 23, 18, 0.08);
  margin-bottom: 12px;
}
.t360-out-pin {
  cursor: pointer;
  transform-box: fill-box;
  transform-origin: center bottom;
  transition: opacity 0.28s ease, transform 0.32s cubic-bezier(0.34, 1.4, 0.64, 1);
}
.t360-out-pin.is-dim {
  opacity: 0.14;
  transform: scale(0.68);
  pointer-events: none;
}
.t360-out-pin.is-active {
  opacity: 1;
  transform: scale(1);
}
.t360-out-pin.is-active:hover {
  transform: scale(1.14) translateY(-2px);
}
.t360-out-pill {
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
@media (prefers-reduced-motion: reduce) {
  .t360-out-pin { transition: none !important; }
}
`;

/** A city with pins has its name under them. The others are a dot and a quiet name. */
function cityNames(pins: Pin[]) {
  return CITIES.map((c) => {
    const at = place(...c.at), ps = pins.filter((p) => p.o.place === c.name);
    if (!ps.length) return { name: c.name, busy: false, dot: at, anchor: c.left ? 'end' as const : 'middle' as const, x: at.x - (c.left ? 5 : 0), y: at.y + (c.left ? 3 : 12) };
    return { name: c.name, busy: true, dot: at, anchor: 'middle' as const, x: ps.reduce((n, p) => n + p.x, 0) / ps.length, y: Math.max(...ps.map((p) => p.y)) + 13 };
  });
}

export function OutletsMap({ allItems, activeIds, onOpenOutlet, look = pinColors, legend = TRENDS, noun = ['OUTLET', 'OUTLETS'], state = false }: {
  allItems: any[];
  activeIds: Set<string>;
  onOpenOutlet: (o: any) => void;
  look?: (o: any) => Look;
  legend?: { color: string; label: string }[];
  noun?: [string, string];
  /** Draws Tamil Nadu instead of one town's streets. Every item then needs a location. */
  state?: boolean;
}) {
  const W = STATE_W, H = state ? STATE_H : 300, size = state ? 0.72 : 0.88;
  // Coordinates stay fixed across filter switches so pins smoothly fade instead of jumping!
  const pins = useMemo(() => (state ? stateOutlets(allItems, look) : projectOutlets(allItems, W, H, look)), [allItems, look, state, H]);
  const cities = useMemo(() => (state ? cityNames(pins) : []), [pins, state]);
  const activeCount = activeIds.size;

  if (Platform.OS === 'web') {
    return (
      <div className="t360-out-stage" style={state ? { height: H, background: SEA } : undefined}>
        <style>{CSS}</style>
        <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
          {state ? <>
            {LAND_PATHS.map((d) => <path key={d} d={d} fill={LAND} />)}
            <path d={STATE_PATH} fill={HOME} stroke="#9DB5A4" strokeWidth="1.2" strokeLinejoin="round" />
            {cities.map((c) => !c.busy && <circle key={c.name} cx={c.dot.x} cy={c.dot.y} r="2.2" fill="#8FA396" />)}
          </> : <>
          <line x1="-10" y1="205" x2="366" y2="145" stroke="#FFFFFF" strokeWidth="20" strokeLinecap="round" />
          <line x1="115" y1="-10" x2="155" y2="310" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
          <line x1="250" y1="-10" x2="290" y2="310" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
          <line x1="-10" y1="84" x2="366" y2="108" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" />
          <rect x="22" y="24" width="64" height="44" rx="4" fill="#D9E2DB" />
          <rect x="180" y="34" width="52" height="56" rx="4" fill="#D9E2DB" />
          <rect x="268" y="198" width="64" height="52" rx="4" fill="#D9E2DB" />
          <rect x="26" y="224" width="66" height="46" rx="4" fill="#D9E2DB" />
          </>}

          {/* Render inactive pins behind active ones */}
          {pins
            .slice()
            .sort((a, b) => Number(activeIds.has(a.o.id)) - Number(activeIds.has(b.o.id)))
            .map((p) => {
              const on = activeIds.has(p.o.id);
              return (
                <g
                  key={p.o.id}
                  className={`t360-out-pin ${on ? 'is-active' : 'is-dim'}`}
                  onClick={() => on && onOpenOutlet(p.o)}
                >
                  <title>{`${p.o.name} · ${p.label}`}</title>
                  <ellipse cx={p.x} cy={p.y + 1} rx="6.5" ry="2.6" fill="rgba(14,23,18,0.2)" />
                  <path d={pinPath(p.x, p.y, size)} fill={p.fill} stroke={p.stroke} strokeWidth="1.6" strokeLinejoin="round" />
                  <circle cx={p.x} cy={p.y - 21 * size} r={4.1 * size} fill={p.dot} />
                </g>
              );
            })}
          {cities.map((c) => <text key={c.name} x={c.x} y={c.y} textAnchor={c.anchor} fontSize={c.busy ? 10.5 : 8.5} fontWeight={c.busy ? 700 : 500} fill={c.busy ? '#24322A' : '#6B7D72'} stroke={HOME} strokeWidth="2.5" paintOrder="stroke" fontFamily="system-ui, sans-serif">{c.name}</text>)}
        </svg>
        <div className="t360-out-pill" style={{ top: 12, left: 12, background: '#0E1712', color: '#A3E635' }}>
          {activeCount} {activeCount === 1 ? noun[0] : noun[1]}
        </div>
        <div className="t360-out-pill" style={{ bottom: 12, left: 12, background: 'rgba(255,255,255,0.92)', color: '#0F1813', gap: 10 }}>
          {legend.map((l) => <span key={l.label}><span style={{ color: l.color }}>●</span> {l.label}</span>)}
        </div>
      </div>
    );
  }

  return (
    <View style={[ns.stage, state && { height: H, backgroundColor: SEA }]}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {state ? <>
          {LAND_PATHS.map((d) => <Path key={d} d={d} fill={LAND} />)}
          <Path d={STATE_PATH} fill={HOME} stroke="#9DB5A4" strokeWidth={1.2} strokeLinejoin="round" />
        </> : <>
        <Line x1={-10} y1={205} x2={366} y2={145} stroke="#FFFFFF" strokeWidth={20} strokeLinecap="round" />
        <Line x1={115} y1={-10} x2={155} y2={310} stroke="#FFFFFF" strokeWidth={14} strokeLinecap="round" />
        <Line x1={250} y1={-10} x2={290} y2={310} stroke="#FFFFFF" strokeWidth={10} strokeLinecap="round" />
        <Rect x={22} y={24} width={64} height={44} rx={4} fill="#D9E2DB" />
        <Rect x={180} y={34} width={52} height={56} rx={4} fill="#D9E2DB" />
        <Rect x={268} y={198} width={64} height={52} rx={4} fill="#D9E2DB" />
        <Rect x={26} y={224} width={66} height={46} rx={4} fill="#D9E2DB" />
        </>}
        {pins.map((p) => {
          const on = activeIds.has(p.o.id);
          return (
            <G key={p.o.id} opacity={on ? 1 : 0.14}>
              <Path d={pinPath(p.x, p.y, size)} fill={p.fill} stroke={p.stroke} strokeWidth={1.6} strokeLinejoin="round" />
            </G>
          );
        })}
        {cities.map((c) => <SvgText key={c.name} x={c.x} y={c.y} textAnchor={c.anchor} fontSize={c.busy ? 10.5 : 8.5} fontWeight={c.busy ? '700' : '500'} fill={c.busy ? '#24322A' : '#6B7D72'}>{c.name}</SvgText>)}
      </Svg>
      {pins.filter((p) => activeIds.has(p.o.id)).map((p) => (
        <Pressable
          key={`tap-${p.o.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${p.o.name}, ${p.label}`}
          onPress={() => onOpenOutlet(p.o)}
          style={{ position: 'absolute', left: `${(p.x / W) * 100}%`, top: `${((p.y - 16) / H) * 100}%`, width: 34, height: 38, marginLeft: -17, marginTop: -19 }}
        />
      ))}
      <View style={[ns.pill, { top: 12, left: 12, backgroundColor: color.night }]}>
        <T v="monoStrong" c={color.brandInverse}>{activeCount} {activeCount === 1 ? noun[0] : noun[1]}</T>
      </View>
    </View>
  );
}

const ns = StyleSheet.create({
  stage: {
    height: 300,
    width: '100%',
    backgroundColor: '#E8EFE9',
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(14,23,18,0.08)',
    marginBottom: 12,
  },
  pill: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
});
