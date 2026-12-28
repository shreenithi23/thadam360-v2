import { useRouter } from 'expo-router';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldCheck, Sparkles, TrendingDown } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import { useApi } from '@/lib/api';
import { CATEGORY, dayMonth, dueText, istDate, longDay, plural, today } from '@/lib/format';
import { Bar, Empty, Icon, Loading, More, Notice, Row, Section, T, TabScreen, Tag } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { cardShadow, color, glassIcon, MARGIN, radius, space } from '@/ui/theme';
import { useTheme } from '@/ui/theme-context';

const REVIEW: Record<string, string> = {
  territory_mismatch: 'Outside own territory',
  shared_location: 'Shared location',
  status_conflict: 'Marked inactive, still billing',
  merged_outlet: 'Listed twice, counted once',
  incomplete_record: 'Incomplete record',
};

/** Radial donut gauge for Visit Trust Score inside the dark hero. */
function TrustRing({ pct }: { pct: number }) {
  const size = 80, stroke = 8, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r}
          stroke={color.brand} strokeWidth={stroke} fill="none"
          strokeDasharray={`${circ} ${circ}`} strokeDashoffset={offset}
          strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T v="heading" c={color.white}>{clamped}%</T>
          <T v="mono" c={color.nightMuted} style={{ fontSize: 9 }}>TRUST</T>
        </View>
      </View>
    </View>
  );
}

/** Multi-segment SVG Donut Chart for Visit Proof Quality. */
function ProofDonut({ proven, single, weak }: { proven: number; single: number; weak: number }) {
  const total = proven + single + weak;
  const size = 132, stroke = 16, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const segs = [
    { val: proven, c: color.brand, label: 'Proven' },
    { val: single, c: '#F59E0B', label: 'Partial' },
    { val: weak, c: '#EF4444', label: 'Unverified' },
  ];
  let acc = 0;
  return (
    <View style={s.donutRow}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.rule} strokeWidth={stroke} fill="none" />
          {total > 0 && segs.map((seg) => {
            if (!seg.val) return null;
            const len = (seg.val / total) * circ;
            const offset = -acc;
            acc += len;
            return (
              <Circle
                key={seg.label}
                cx={size / 2} cy={size / 2} r={r}
                stroke={seg.c} strokeWidth={stroke} fill="none"
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
          })}
        </Svg>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <T v="titleM">{total}</T>
            <T v="mono" c={color.slate}>VISITS</T>
          </View>
        </View>
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        {segs.map((seg) => {
          const pct = total ? Math.round((seg.val / total) * 100) : 0;
          return (
            <View key={seg.label} style={s.legendRow}>
              <View style={[s.dot, { backgroundColor: seg.c }]} />
              <T v="smallStrong" style={{ flex: 1 }}>{seg.label}</T>
              <T v="monoStrong" c={color.slate}>{seg.val} ({pct}%)</T>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Vertical SVG Column Chart comparing route completion % across territories. */
function TerritoryBars({ items }: { items: any[] }) {
  if (!items.length) return <Empty text="No territory data yet." />;
  const W = 320, H = 156, padTop = 26, padBot = 30, plotH = H - padTop - padBot;
  const slot = W / items.length;
  const barW = Math.min(36, slot * 0.56);
  return (
    <Svg width="100%" height={164} viewBox={`0 0 ${W} ${H}`}>
      {[0, 0.5, 1].map((g) => (
        <Rect key={g} x={8} y={padTop + plotH * (1 - g)} width={W - 16} height={1} fill={color.rule} />
      ))}
      {items.map((r, i) => {
        const pct = r.planned ? Math.round((r.submitted / r.planned) * 100) : 0;
        const h = Math.max(6, (pct / 100) * plotH);
        const cx = slot * i + slot / 2;
        const x = cx - barW / 2;
        const y = padTop + plotH - h;
        const fill = pct >= 70 ? color.brand : pct >= 40 ? '#F59E0B' : '#CBD5E1';
        const short = (r.bdm?.territory ?? '').slice(0, 7);
        return (
          <G key={r.bdm.id}>
            <SvgText x={cx} y={y - 7} textAnchor="middle" fontSize={10.5} fontWeight="700" fill={color.ink}>{pct}%</SvgText>
            <Rect x={x} y={y} width={barW} height={h} rx={7} fill={fill} />
            <SvgText x={cx} y={H - 10} textAnchor="middle" fontSize={10} fontWeight="500" fill={color.slate}>{short}</SvgText>
          </G>
        );
      })}
    </Svg>
  );
}

/** Compact KPI signal tile for the 4-up top strip. */
function PulseCard({ icon, label, value, hint, tone = 'neutral' }: {
  icon: any; label: string; value: string; hint: string; tone?: 'positive' | 'warning' | 'danger' | 'neutral';
}) {
  const palette = {
    positive: { bg: color.greenSoft, fg: color.green },
    warning: { bg: color.amberSoft, fg: color.amber },
    danger: { bg: color.redSoft, fg: color.red },
    neutral: { bg: color.brandSoft, fg: color.brandDark },
  }[tone];
  return (
    <View style={[s.pulseCard, { backgroundColor: color.surface, borderColor: color.rule }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={[s.pulseIcon, { backgroundColor: palette.bg }]}>
          <Icon as={icon} size={16} c={palette.fg} />
        </View>
        <T v="titleM" c={color.ink}>{value}</T>
      </View>
      <T v="smallStrong" c={color.ink} style={{ marginTop: 8 }}>{label}</T>
      <T v="mono" c={color.slate} numberOfLines={1}>{hint}</T>
    </View>
  );
}

export default function Overview() {
  useTheme();
  const router = useRouter(), inset = useSafeAreaInsets(), to = (p: string) => () => router.push(p as any);
  const team = useApi('/dashboard/today');
  const proof = useApi('/dashboard/evidence');
  const neglected = useApi('/dashboard/neglected');
  const barriers = useApi('/dashboard/barriers');
  const promises = useApi('/dashboard/commitments');
  const review = useApi('/dashboard/anomalies');
  const digest = useApi('/dashboard/digest');
  const all = [team, proof, neglected, barriers, promises, review, digest];
  const error = all.find((x) => x.error)?.error;
  const refresh = () => all.forEach((x) => x.reload());

  const visits: any[] = proof.data?.items ?? [];
  const proven = visits.filter((v) => v.label === 'corroborated').length;
  const single = visits.filter((v) => v.label === 'single_signal' || v.label === 'partial').length;
  const weak = Math.max(0, visits.length - proven - single);
  const trustPct = visits.length ? Math.round((proven / visits.length) * 100) : 0;

  const teamItems: any[] = team.data?.items ?? [];
  const totalPlanned = teamItems.reduce((sum, r) => sum + Number(r.planned ?? 0), 0);
  const totalSubmitted = teamItems.reduce((sum, r) => sum + Number(r.submitted ?? 0), 0);
  const execPct = totalPlanned ? Math.round((totalSubmitted / totalPlanned) * 100) : 0;

  const out: any[] = neglected.data?.items ?? [];
  const late: any[] = promises.data?.overdue ?? [];
  const escalated: any[] = promises.data?.escalated ?? [];
  const rescheduled: any[] = promises.data?.rescheduled_twice ?? [];
  const undated: any[] = promises.data?.undated ?? [];
  const anomalies: any[] = review.data?.items ?? [];

  const barrierItems: any[] = [...(barriers.data?.items ?? [])].sort((a, b) => Number(b.count ?? 0) - Number(a.count ?? 0));
  const totalBarriers = barrierItems.reduce((sum, b) => sum + Number(b.count ?? 0), 0);
  const topBarrier = barrierItems[0];

  const insights: string[] = [];
  if (topBarrier && totalBarriers > 0) {
    const share = Math.round((topBarrier.count / totalBarriers) * 100);
    insights.push(`${CATEGORY[topBarrier.category] ?? topBarrier.category} drives ${share}% of reported ordering barriers.`);
  }
  if (teamItems.length > 0) {
    const lagging = [...teamItems]
      .filter((r) => r.planned > 0)
      .sort((a, b) => a.submitted / a.planned - b.submitted / b.planned)[0];
    if (lagging) {
      const pct = Math.round((lagging.submitted / lagging.planned) * 100);
      insights.push(`${lagging.bdm.territory} is at ${pct}% route completion (${lagging.submitted}/${lagging.planned}).`);
    }
  }
  if (escalated.length > 0 || out.length > 0) {
    insights.push(`${plural(escalated.length, 'escalated promise')} and ${plural(out.length, 'neglected outlet')} need attention.`);
  }

  const digestHeadlines: string[] = digest.data?.headlines?.length ? digest.data.headlines : insights;
  const digestActions: string[] = digest.data?.actions ?? [];
  const isAiDigest = digest.data?.generated_by === 'agent';

  return (
    <TabScreen
      refreshing={all.some((x) => x.loading && x.data)}
      onRefresh={refresh}
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={s.heroTop}>
            <T v="small" c={color.nightMuted}>{longDay(team.data?.date ?? today())} · All territories</T>
            <View style={s.livePill}>
              <T v="monoStrong" c={color.brandInverse}>LIVE CRM</T>
            </View>
          </View>
          <View style={s.heroBody}>
            <View style={{ flex: 1 }}>
              <T v="titleL" c={color.white} accessibilityRole="header">Team overview</T>
              <T v="small" c={color.nightMuted} style={{ marginTop: 4 }}>
                {visits.length ? `${proven} of ${visits.length} visits corroborated today.` : 'Waiting for today’s submitted visits.'}
              </T>
            </View>
            <TrustRing pct={trustPct} />
          </View>
          <Stats
            items={[
              { value: team.data ? `${execPct}%` : '–', label: 'route done' },
              { value: neglected.data ? String(out.length) : '–', label: 'neglected' },
              { value: promises.data ? String(late.length) : '–', label: late.length === 1 ? 'late promise' : 'late promises' },
            ]}
          />
        </Night>
      }
    >
      {error && <Notice icon={RefreshCw} tone="danger" title="Some figures did not load" text={error} action={{ label: 'Try again', onPress: refresh }} />}
      {all.every((x) => !x.data && !x.error) && <Loading />}

      {/* 4-up KPI Signal Strip */}
      <View style={s.kpiGrid}>
        <PulseCard icon={CheckCircle2} label="Completion" value={team.data ? `${totalSubmitted}/${totalPlanned}` : '–'} hint={`${execPct}% submitted`} tone={execPct >= 70 ? 'positive' : execPct >= 40 ? 'warning' : 'neutral'} />
        <PulseCard icon={Clock} label="Promise risk" value={promises.data ? String(late.length) : '–'} hint={`${rescheduled.length} moved 2+ times`} tone={late.length > 0 ? 'danger' : 'positive'} />
        <PulseCard icon={TrendingDown} label="Undated" value={promises.data ? String(undated.length) : '–'} hint="need a due date" tone={undated.length > 0 ? 'warning' : 'positive'} />
        <PulseCard icon={AlertTriangle} label="For review" value={review.data ? String(anomalies.length) : '–'} hint="pattern flags" tone={anomalies.length > 0 ? 'warning' : 'neutral'} />
      </View>

      {/* Side-by-Side Analytics Bento Row 1 */}
      <View style={s.bentoRow}>
        <View style={s.bentoCol}>
          <Section first title="Visit proof quality" right={`${visits.length} visits`}>
            <ProofDonut proven={proven} single={single} weak={weak} />
          </Section>
        </View>
        <View style={s.bentoCol}>
          <Section first title="Territory completion" right={`${teamItems.length} reps`}>
            <TerritoryBars items={teamItems} />
          </Section>
        </View>
      </View>

      {/* Side-by-Side Analytics Bento Row 2 */}
      <View style={s.bentoRow}>
        <View style={s.bentoCol}>
          <Section first title="Ordering barriers" right={totalBarriers ? `${totalBarriers} total` : undefined}>
            {barrierItems.length === 0 ? (
              <Empty text="No barriers recorded yet." />
            ) : (
              barrierItems.map((b: any) => {
                const pct = totalBarriers ? Math.round((Number(b.count) / totalBarriers) * 100) : 0;
                return (
                  <View key={b.category} style={{ marginBottom: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <T v="smallStrong">{CATEGORY[b.category] ?? b.category}</T>
                      <T v="monoStrong" c={color.brandDark}>{b.count} · {pct}%</T>
                    </View>
                    <Bar part={Number(b.count)} of={Math.max(totalBarriers, 1)} c={b === topBarrier ? color.brand : color.brandMuted} />
                    <More label={`View ${plural(b.outlets?.length ?? 0, 'outlet')}`}>
                      {(b.outlets ?? []).map((o: any) => <Row key={o.id} title={o.name} sub={o.latest_text} onPress={to(`/outlet/${o.id}`)} />)}
                    </More>
                  </View>
                );
              })
            )}
          </Section>
        </View>

        <View style={s.bentoCol}>
          {digestHeadlines.length > 0 && (
            <View style={[s.insightCard, { backgroundColor: color.brandSoft, borderColor: color.brandMuted }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <View style={s.sparkBadge}><Icon as={Sparkles} size={15} c={color.brandInk} /></View>
                <T v="heading" c={color.brandInk} style={{ flex: 1 }}>Daily digest</T>
                {isAiDigest && <Tag label="AI" tone="brand" />}
                <Pressable accessibilityRole="button" accessibilityLabel="Refresh digest" onPress={digest.reload} style={({ pressed }) => ({ padding: 4, opacity: pressed ? 0.5 : 1 })}>
                  <Icon as={RefreshCw} size={15} c={color.brandDark} />
                </Pressable>
              </View>
              {digestHeadlines.map((line) => (
                <View key={line} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 6 }}>
                  <View style={s.bullet} />
                  <T v="smallStrong" c={color.ink} style={{ flex: 1 }}>{line}</T>
                </View>
              ))}
              {digestActions.length > 0 && (
                <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(63,98,18,0.18)', gap: 5 }}>
                  <T v="monoStrong" c={color.brandDark}>RECOMMENDED ACTIONS</T>
                  {digestActions.map((act) => (
                    <T key={act} v="small" c={color.ink}>→ {act}</T>
                  ))}
                </View>
              )}
            </View>
          )}

          {neglected.data && (
            <Section title="Neglected outlets" right="score 60+, 30+ days">
              {out.slice(0, 4).map((o: any, i: number) => (
                <Pressable key={o.id} accessibilityRole="button" onPress={to(`/outlet/${o.id}`)} style={[s.compactRow, { borderBottomColor: color.rule }, i === Math.min(out.length, 4) - 1 && { borderBottomWidth: 0 }]}>
                  <T v="smallStrong" numberOfLines={1} style={{ flex: 1 }}>{o.name}</T>
                  <T v="mono" c={color.slate}>{o.territory}</T>
                  <Tag label={String(o.score)} tone="warning" />
                </Pressable>
              ))}
              {!out.length && <Empty text="Every high-score outlet was visited recently." />}
            </Section>
          )}
        </View>
      </View>

      {/* Action Drilldowns */}
      {escalated.length > 0 && (
        <Section title="Escalated promises" right={<Tag label={String(escalated.length)} tone="danger" />}>
          {escalated.map((c) => {
            const d = dueText(c);
            return (
              <Row
                key={c.id}
                eyebrow={c.reschedule_count >= 2 && d.tone !== 'danger' ? `${d.text}, moved ${c.reschedule_count} times` : d.text}
                eyebrowTone={d.tone}
                title={c.description}
                sub={`${c.outlet.name}, ${c.responsible_name ?? 'nobody named'}`}
                onPress={to(`/promise/${c.id}`)}
              />
            );
          })}
        </Section>
      )}

      {anomalies.length > 0 && (
        <Section title="Patterns for review" right={<Tag label={String(anomalies.length)} tone="warning" />}>
          <More label={`Inspect ${plural(anomalies.length, 'flagged record')}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <Icon as={ShieldCheck} size={15} c={color.slate} />
              <T v="small" c={color.slate}>Data patterns for context, not findings of wrongdoing.</T>
            </View>
            {anomalies.map((r: any, i: number) => <Row key={i} title={REVIEW[r.type] ?? r.type} sub={r.text} />)}
          </More>
        </Section>
      )}
    </TabScreen>
  );
}

const s = StyleSheet.create({
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBody: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x2 },
  livePill: {
    backgroundColor: 'rgba(163,230,53,0.16)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pulseCard: {
    flexBasis: 160,
    flexGrow: 1,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    ...cardShadow,
  },
  pulseIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassIcon(),
  },
  bentoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start' },
  bentoCol: { flexBasis: 340, flexGrow: 1, gap: 12 },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  insightCard: {
    borderRadius: radius.lg,
    padding: space.x2,
    borderWidth: 1,
  },
  sparkBadge: { width: 28, height: 28, borderRadius: radius.pill, backgroundColor: '#A3E635', alignItems: 'center', justifyContent: 'center' },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#65A30D', marginTop: 7 },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
