import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Line, Path, Rect } from 'react-native-svg';
import { T } from '@/ui/kit';
import { color, radius } from '@/ui/theme';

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

function projectOutlets(items: any[], w = 356, h = 300): Pin[] {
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
    return { x, y, o, ...pinColors(o) };
  });

  // Gentle anti-overlap pass
  for (let k = 0; k < 14; k++) {
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const a = pins[i], b = pins[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        if (d < 30) {
          const push = (30 - d) / 2, ux = dx / d, uy = dy / d;
          a.x = Math.min(w - padX, Math.max(padX, a.x - ux * push));
          a.y = Math.min(h - padBot, Math.max(padTop, a.y - uy * push));
          b.x = Math.min(w - padX, Math.max(padX, b.x + ux * push));
          b.y = Math.min(h - padBot, Math.max(padTop, b.y + uy * push));
        }
      }
    }
  }
  return pins;
}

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

export function OutletsMap({ allItems, activeIds, onOpenOutlet }: {
  allItems: any[];
  activeIds: Set<string>;
  onOpenOutlet: (o: any) => void;
}) {
  const W = 356, H = 300;
  // Coordinates stay fixed across filter switches so pins smoothly fade instead of jumping!
  const pins = useMemo(() => projectOutlets(allItems, W, H), [allItems]);
  const activeCount = activeIds.size;

  if (Platform.OS === 'web') {
    return (
      <div className="t360-out-stage">
        <style>{CSS}</style>
        <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
          <line x1="-10" y1="205" x2="366" y2="145" stroke="#FFFFFF" strokeWidth="20" strokeLinecap="round" />
          <line x1="115" y1="-10" x2="155" y2="310" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
          <line x1="250" y1="-10" x2="290" y2="310" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
          <line x1="-10" y1="84" x2="366" y2="108" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" />
          <rect x="22" y="24" width="64" height="44" rx="4" fill="#D9E2DB" />
          <rect x="180" y="34" width="52" height="56" rx="4" fill="#D9E2DB" />
          <rect x="268" y="198" width="64" height="52" rx="4" fill="#D9E2DB" />
          <rect x="26" y="224" width="66" height="46" rx="4" fill="#D9E2DB" />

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
                  <path d={pinPath(p.x, p.y, 0.88)} fill={p.fill} stroke={p.stroke} strokeWidth="1.6" strokeLinejoin="round" />
                  <circle cx={p.x} cy={p.y - 18.5} r="3.6" fill={p.dot} />
                </g>
              );
            })}
        </svg>
        <div className="t360-out-pill" style={{ top: 12, left: 12, background: '#0E1712', color: '#A3E635' }}>
          {activeCount} {activeCount === 1 ? 'OUTLET' : 'OUTLETS'}
        </div>
        <div className="t360-out-pill" style={{ bottom: 12, left: 12, background: 'rgba(255,255,255,0.92)', color: '#0F1813', gap: 10 }}>
          <span><span style={{ color: '#DC2626' }}>●</span> Stopped</span>
          <span><span style={{ color: '#D97706' }}>●</span> Declining</span>
          <span><span style={{ color: '#65A30D' }}>●</span> Growing</span>
        </div>
      </div>
    );
  }

  return (
    <View style={ns.stage}>
      <Svg width="100%" height={300} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={-10} y1={205} x2={366} y2={145} stroke="#FFFFFF" strokeWidth={20} strokeLinecap="round" />
        <Line x1={115} y1={-10} x2={155} y2={310} stroke="#FFFFFF" strokeWidth={14} strokeLinecap="round" />
        <Line x1={250} y1={-10} x2={290} y2={310} stroke="#FFFFFF" strokeWidth={10} strokeLinecap="round" />
        <Rect x={22} y={24} width={64} height={44} rx={4} fill="#D9E2DB" />
        <Rect x={180} y={34} width={52} height={56} rx={4} fill="#D9E2DB" />
        <Rect x={268} y={198} width={64} height={52} rx={4} fill="#D9E2DB" />
        <Rect x={26} y={224} width={66} height={46} rx={4} fill="#D9E2DB" />
        {pins.map((p) => {
          const on = activeIds.has(p.o.id);
          return (
            <G key={p.o.id} opacity={on ? 1 : 0.14}>
              <Path d={pinPath(p.x, p.y, 0.88)} fill={p.fill} stroke={p.stroke} strokeWidth={1.6} strokeLinejoin="round" />
            </G>
          );
        })}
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
        <T v="monoStrong" c={color.brandInverse}>{activeCount} {activeCount === 1 ? 'OUTLET' : 'OUTLETS'}</T>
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
