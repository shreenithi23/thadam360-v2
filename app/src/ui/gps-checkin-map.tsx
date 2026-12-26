import { ShieldCheck } from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Icon, T } from '@/ui/kit';
import { color, radius, space } from '@/ui/theme';

export type GpsCheckinMapProps = {
  shopName?: string;
  distanceM?: number;
  accuracyM?: number;
  zoneRadiusM?: number;
  verdictTitle?: string;
  verdictSubtitle?: string;
};

const CSS = `
.t360-gps-wrap {
  position: relative;
  width: 100%;
  font-family: 'Inter', 'InterTight_400Regular', system-ui, -apple-system, sans-serif;
}
.t360-gps-stage {
  position: relative;
  width: 100%;
  height: 300px;
  background: #E8EFE9;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid rgba(14, 23, 18, 0.08);
}
.t360-gps-svg {
  width: 100%;
  height: 100%;
  display: block;
  transform-origin: 184px 140px;
  animation: t360-zoom 1.1s cubic-bezier(0.22, 1, 0.36, 1) 0s both;
}
.t360-road {
  fill: none;
  stroke: #FFFFFF;
  stroke-linecap: round;
  stroke-dasharray: 520;
  stroke-dashoffset: 520;
  animation: t360-draw 0.9s cubic-bezier(0.25, 0.9, 0.35, 1) both;
}
.t360-road-1 { animation-delay: 0.15s; }
.t360-road-2 { animation-delay: 0.3s; }
.t360-road-3 { animation-delay: 0.45s; }

.t360-bldg {
  transform-box: fill-box;
  transform-origin: center bottom;
  animation: t360-bldg-up 0.45s cubic-bezier(0.34, 1.4, 0.64, 1) both;
}
.t360-b1 { animation-delay: 0.45s; }
.t360-b2 { animation-delay: 0.52s; }
.t360-b3 { animation-delay: 0.60s; }
.t360-b4 { animation-delay: 0.68s; }
.t360-bshop { animation-delay: 0.72s; }

.t360-dot {
  transform-box: fill-box;
  transform-origin: center;
  animation: t360-pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.t360-d1 { animation-delay: 0.85s; }
.t360-d2 { animation-delay: 0.95s; }
.t360-d3 { animation-delay: 1.05s; }

.t360-geofence {
  transform-box: fill-box;
  transform-origin: center;
  animation: t360-pop 0.45s cubic-bezier(0.34, 1.4, 0.64, 1) 1.0s both;
}

.t360-pin {
  transform-box: fill-box;
  transform-origin: 50% 100%;
  animation: t360-pin-drop 0.7s cubic-bezier(0.28, 1.38, 0.55, 1) 1.1s both;
}

.t360-trail {
  fill: none;
  stroke: rgba(63, 98, 18, 0.52);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 220;
  stroke-dashoffset: 220;
  animation: t360-draw-trail 1.5s cubic-bezier(0.4, 0, 0.2, 1) 1.3s both;
}

.t360-user-motion {
  opacity: 0;
  offset-path: path("M30 204 L150 185 L198 128");
  offset-distance: 0%;
  offset-rotate: 0deg;
  animation: t360-walk 1.5s cubic-bezier(0.4, 0, 0.2, 1) 1.3s both;
}

.t360-radar {
  transform-origin: 184px 140px;
  opacity: 0;
  animation: t360-fade-in 0.45s ease 1.4s forwards, t360-spin 3.2s linear 1.4s infinite;
}

.t360-ripple {
  transform-origin: 184px 140px;
  opacity: 0;
  animation: t360-ripple 2.4s ease-out 1.8s infinite;
}

.t360-center-pulse {
  transform-origin: 184px 140px;
  animation: t360-pulse-dot 1.8s ease-in-out 1.4s infinite;
}

.t360-halo {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 0;
  animation: t360-halo 2s ease-out 2.8s infinite;
}

.t360-link-line {
  opacity: 0;
  stroke-dasharray: 4 4;
  animation: t360-fade-in 0.25s ease 2.8s forwards, t360-march 0.9s linear 2.8s infinite;
}

/* HTML Overlays */
.t360-pill {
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
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 4px 14px rgba(14, 23, 18, 0.14);
}
.t360-finding {
  top: 12px;
  left: 12px;
  background: #0E1712;
  color: #FFFFFF;
  opacity: 0;
  animation: t360-finding-life 1.9s ease 0.9s forwards;
}
.t360-spinner {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  border: 2px solid rgba(163, 230, 53, 0.28);
  border-top-color: #A3E635;
  animation: t360-spin 0.8s linear infinite;
}
.t360-located {
  top: 12px;
  left: 12px;
  background: #FFFFFF;
  color: #15803D;
  border: 1px solid rgba(21, 128, 61, 0.2);
  opacity: 0;
  animation: t360-pop-in 0.35s cubic-bezier(0.34, 1.4, 0.64, 1) 2.8s forwards;
}
.t360-shop-label {
  top: 62px;
  left: 28%;
  background: #0E1712;
  color: #FFFFFF;
  font-family: 'Inter', 'InterTight_500Medium', system-ui, sans-serif;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: -0.01em;
  padding: 4px 10px;
  opacity: 0;
  animation: t360-pop-in 0.35s cubic-bezier(0.34, 1.4, 0.64, 1) 1.5s forwards;
}
.t360-you-label {
  top: 110px;
  left: 60.5%;
  background: #A3E635;
  color: #0D1510;
  border: 1px solid rgba(14, 23, 18, 0.08);
  opacity: 0;
  animation: t360-pop-in 0.35s cubic-bezier(0.34, 1.4, 0.64, 1) 2.9s forwards;
}
.t360-zone {
  bottom: 12px;
  left: 12px;
  background: rgba(255, 255, 255, 0.88);
  color: #0F1813;
  border: 1px solid rgba(14, 23, 18, 0.08);
  opacity: 0;
  animation: t360-pop-in 0.35s ease 1.6s forwards;
}

.t360-verdict {
  margin-top: 12px;
  background: #0E1712;
  border: 1px solid rgba(163, 230, 53, 0.32);
  border-radius: 18px;
  padding: 14px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  opacity: 0;
  transform: translateY(18px);
  animation: t360-slide-up 0.45s cubic-bezier(0.22, 1, 0.36, 1) 3.1s forwards;
  box-shadow: 0 10px 24px rgba(14, 23, 18, 0.22);
}
.t360-verdict-icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: #A3E635;
  color: #0D1510;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.t360-verdict-title {
  color: #FFFFFF;
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
}
.t360-verdict-sub {
  color: #99B0A2;
  font-size: 13px;
  line-height: 18px;
}

@keyframes t360-zoom {
  from { transform: translate(-18px, 14px) scale(1.45); opacity: 0.3; }
  to { transform: translate(0, 0) scale(1); opacity: 1; }
}
@keyframes t360-draw {
  to { stroke-dashoffset: 0; }
}
@keyframes t360-draw-trail {
  to { stroke-dashoffset: 0; }
}
@keyframes t360-bldg-up {
  from { transform: scaleY(0); opacity: 0; }
  to { transform: scaleY(1); opacity: 1; }
}
@keyframes t360-pop {
  from { transform: scale(0); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}
@keyframes t360-pin-drop {
  0% { transform: translateY(-70px); opacity: 0; }
  65% { transform: translateY(4px); opacity: 1; }
  85% { transform: translateY(-3px); opacity: 1; }
  100% { transform: translateY(0); opacity: 1; }
}
@keyframes t360-walk {
  0% { offset-distance: 0%; opacity: 0; }
  8% { opacity: 1; }
  100% { offset-distance: 100%; opacity: 1; }
}
@keyframes t360-fade-in {
  to { opacity: 1; }
}
@keyframes t360-spin {
  to { transform: rotate(360deg); }
}
@keyframes t360-ripple {
  0% { transform: scale(0.18); opacity: 0.72; }
  100% { transform: scale(1); opacity: 0; }
}
@keyframes t360-pulse-dot {
  0%, 100% { transform: scale(1); opacity: 0.9; }
  50% { transform: scale(1.4); opacity: 0.4; }
}
@keyframes t360-halo {
  0% { transform: scale(0.9); opacity: 0.65; }
  100% { transform: scale(2.1); opacity: 0; }
}
@keyframes t360-march {
  to { stroke-dashoffset: -16; }
}
@keyframes t360-finding-life {
  0% { opacity: 0; transform: translateY(-4px); }
  12% { opacity: 1; transform: translateY(0); }
  88% { opacity: 1; transform: translateY(0); }
  100% { opacity: 0; transform: translateY(-4px); }
}
@keyframes t360-pop-in {
  from { opacity: 0; transform: scale(0.86) translateY(4px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes t360-slide-up {
  to { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .t360-gps-svg, .t360-road, .t360-bldg, .t360-dot, .t360-geofence,
  .t360-pin, .t360-trail, .t360-user-motion, .t360-radar, .t360-ripple,
  .t360-center-pulse, .t360-halo, .t360-link-line, .t360-located,
  .t360-shop-label, .t360-you-label, .t360-zone, .t360-verdict {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
    stroke-dashoffset: 0 !important;
  }
  .t360-user-motion { offset-distance: 100% !important; }
  .t360-finding, .t360-ripple, .t360-halo { opacity: 0 !important; animation: none !important; }
}
`;

export function GpsCheckinMap({
  shopName = 'Sri Murugan Stores',
  distanceM = 11,
  accuracyM = 12,
  zoneRadiusM = 75,
  verdictTitle = 'Corroborated',
  verdictSubtitle = 'QR and GPS agree',
}: GpsCheckinMapProps) {
  if (Platform.OS === 'web') {
    return (
      <div className="t360-gps-wrap">
        <style>{CSS}</style>
        <div className="t360-gps-stage">
          <svg className="t360-gps-svg" viewBox="0 0 356 300" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id="t360RadarGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#A3E635" stopOpacity="0" />
                <stop offset="100%" stopColor="#65A30D" stopOpacity="0.28" />
              </linearGradient>
            </defs>

            {/* White roads */}
            <line className="t360-road t360-road-1" x1="-10" y1="210" x2="366" y2="150" strokeWidth="22" />
            <line className="t360-road t360-road-2" x1="120" y1="-10" x2="160" y2="310" strokeWidth="14" />
            <line className="t360-road t360-road-3" x1="250" y1="-10" x2="290" y2="310" strokeWidth="10" />

            {/* Surrounding buildings */}
            <rect className="t360-bldg t360-b1" x="24" y="30" width="80" height="60" rx="4" fill="#D9E2DB" />
            <rect className="t360-bldg t360-b2" x="180" y="40" width="58" height="80" rx="4" fill="#D9E2DB" />
            <rect className="t360-bldg t360-b3" x="190" y="210" width="80" height="62" rx="4" fill="#D9E2DB" />
            <rect className="t360-bldg t360-b4" x="30" y="230" width="70" height="50" rx="4" fill="#D9E2DB" />

            {/* Target shop building */}
            <rect className="t360-bldg t360-bshop" x="152" y="118" width="64" height="44" rx="5" fill="#CAD7CE" stroke="#A5B8AB" strokeWidth="1.5" />

            {/* Nearby outlet dots */}
            <circle className="t360-dot t360-d1" cx="92" cy="140" r="5" fill="#7C8F82" />
            <circle className="t360-dot t360-d2" cx="300" cy="96" r="5" fill="#7C8F82" />
            <circle className="t360-dot t360-d3" cx="60" cy="190" r="5" fill="#7C8F82" />

            {/* Geofence */}
            <circle className="t360-geofence" cx="184" cy="140" r="96" fill="rgba(163, 230, 53, 0.14)" stroke="#4D7C0F" strokeWidth="1.5" strokeDasharray="6 6" />

            {/* Radar wedge */}
            <path className="t360-radar" d="M184 140 L184 44 A96 96 0 0 1 252 72 Z" fill="url(#t360RadarGrad)" />

            {/* Ripple ring & center pulse */}
            <circle className="t360-ripple" cx="184" cy="140" r="96" fill="none" stroke="#65A30D" strokeWidth="2" />
            <circle className="t360-center-pulse" cx="184" cy="140" r="8" fill="#FBBF24" />

            {/* Walking trail */}
            <path className="t360-trail" d="M30 204 L150 185 L198 128" />

            {/* Dashed link line from user to center */}
            <line className="t360-link-line" x1="198" y1="128" x2="184" y2="140" stroke="#0E1712" strokeWidth="1.75" />

            {/* Shop pin */}
            <g className="t360-pin">
              <path d="M184 144 C184 144 166 131 166 121 A18 18 0 1 1 202 121 C202 131 184 144 184 144 Z" fill="#0E1712" />
              <circle cx="184" cy="125" r="6" fill="#A3E635" />
            </g>

            {/* User marker walking along the trail */}
            <g className="t360-user-motion">
              <circle className="t360-halo" cx="0" cy="0" r="12" fill="rgba(163, 230, 53, 0.38)" />
              <circle cx="0" cy="0" r="7" fill="#A3E635" stroke="#FFFFFF" strokeWidth="3" />
            </g>
          </svg>

          {/* Status overlays */}
          <div className="t360-pill t360-finding">
            <span className="t360-spinner" />
            FINDING YOU
          </div>
          <div className="t360-pill t360-located">LOCATED · ±{accuracyM} M</div>
          <div className="t360-pill t360-shop-label">{shopName}</div>
          <div className="t360-pill t360-you-label">YOU · {distanceM} M</div>
          <div className="t360-pill t360-zone">{zoneRadiusM} m zone</div>
        </div>

        {/* Verdict card slides up at 3.1s */}
        <div className="t360-verdict">
          <div className="t360-verdict-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </div>
          <div>
            <div className="t360-verdict-title">{verdictTitle}</div>
            <div className="t360-verdict-sub">{verdictSubtitle}</div>
          </div>
        </div>
      </div>
    );
  }

  // Native fallback (Android/iOS) so APK builds stay clean with identical theme
  return (
    <View style={{ width: '100%' }}>
      <View style={ns.stage}>
        <Svg width="100%" height={300} viewBox="0 0 356 300">
          <Defs>
            <LinearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#A3E635" stopOpacity="0" />
              <Stop offset="100%" stopColor="#65A30D" stopOpacity="0.28" />
            </LinearGradient>
          </Defs>
          <Line x1={-10} y1={210} x2={366} y2={150} stroke="#FFFFFF" strokeWidth={22} strokeLinecap="round" />
          <Line x1={120} y1={-10} x2={160} y2={310} stroke="#FFFFFF" strokeWidth={14} strokeLinecap="round" />
          <Line x1={250} y1={-10} x2={290} y2={310} stroke="#FFFFFF" strokeWidth={10} strokeLinecap="round" />
          <Rect x={24} y={30} width={80} height={60} rx={4} fill="#D9E2DB" />
          <Rect x={180} y={40} width={58} height={80} rx={4} fill="#D9E2DB" />
          <Rect x={190} y={210} width={80} height={62} rx={4} fill="#D9E2DB" />
          <Rect x={30} y={230} width={70} height={50} rx={4} fill="#D9E2DB" />
          <Rect x={152} y={118} width={64} height={44} rx={5} fill="#CAD7CE" stroke="#A5B8AB" strokeWidth={1.5} />
          <Circle cx={92} cy={140} r={5} fill="#7C8F82" />
          <Circle cx={300} cy={96} r={5} fill="#7C8F82" />
          <Circle cx={60} cy={190} r={5} fill="#7C8F82" />
          <Circle cx={184} cy={140} r={96} fill="rgba(163,230,53,0.14)" stroke="#4D7C0F" strokeWidth={1.5} strokeDasharray="6 6" />
          <Path d="M184 140 L184 44 A96 96 0 0 1 252 72 Z" fill="url(#rg)" />
          <Path d="M30 204 L150 185 L198 128" fill="none" stroke="rgba(63,98,18,0.52)" strokeWidth={3} strokeLinecap="round" />
          <Line x1={198} y1={128} x2={184} y2={140} stroke="#0E1712" strokeWidth={1.75} strokeDasharray="4 4" />
          <Path d="M184 144 C184 144 166 131 166 121 A18 18 0 1 1 202 121 C202 131 184 144 184 144 Z" fill="#0E1712" />
          <Circle cx={184} cy={125} r={6} fill="#A3E635" />
          <Circle cx={198} cy={128} r={7} fill="#A3E635" stroke="#FFFFFF" strokeWidth={3} />
        </Svg>
        <View style={[ns.pill, { top: 12, left: 12, backgroundColor: '#FFFFFF' }]}>
          <T v="monoStrong" c={color.green}>LOCATED · ±{accuracyM} M</T>
        </View>
        <View style={[ns.pill, { top: 62, left: '28%', backgroundColor: color.night }]}>
          <T v="smallStrong" c={color.white}>{shopName}</T>
        </View>
        <View style={[ns.pill, { top: 110, left: '60%', backgroundColor: color.brand }]}>
          <T v="monoStrong" c={color.brandInk}>YOU · {distanceM} M</T>
        </View>
        <View style={[ns.pill, { bottom: 12, left: 12, backgroundColor: 'rgba(255,255,255,0.9)' }]}>
          <T v="monoStrong" c={color.ink}>{zoneRadiusM} m zone</T>
        </View>
      </View>
      <View style={ns.verdict}>
        <View style={ns.verdictIcon}>
          <Icon as={ShieldCheck} size={22} c={color.brandInk} />
        </View>
        <View style={{ flex: 1 }}>
          <T v="bodyStrong" c={color.white}>{verdictTitle}</T>
          <T v="small" c={color.nightMuted}>{verdictSubtitle}</T>
        </View>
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
  },
  pill: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  verdict: {
    marginTop: 12,
    backgroundColor: color.night,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
    borderRadius: radius.md,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  verdictIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: color.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
