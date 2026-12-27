import { useRouter } from 'expo-router';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldCheck, Sparkles, TrendingDown } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { useApi } from '@/lib/api';
import { CATEGORY, dayMonth, dueText, istDate, longDay, plural, today } from '@/lib/format';
import { Bar, Empty, Icon, Loading, More, Notice, Row, Section, T, TabScreen, Tag } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { cardShadow, color, glassIcon, MARGIN, radius, space } from '@/ui/theme';

const REVIEW: Record<string, string> = {
  territory_mismatch: 'Outside own territory',
  shared_location: 'Shared location',
  incomplete_record: 'Incomplete record',
};

/** Compact radial donut ring used for the Visit Trust Score. */
function TrustRing({ pct }: { pct: number }) {
  const size = 76, stroke = 8, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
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
        </View>
      </View>
    </View>
  );
}

/** Mini metric tile for the 2x2 manager pulse grid. */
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
    <View style={s.pulseCard}>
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
  const router = useRouter(), inset = useSafeAreaInsets(), to = (p: string) => () => router.push(p as any);
  const team = useApi('/dashboard/today');
  const proof = useApi('/dashboard/evidence');
  const neglected = useApi('/dashboard/neglected');
  const barriers = useApi('/dashboard/barriers');
  const promises = useApi('/dashboard/commitments');
  const review = useApi('/dashboard/anomalies');
  const all = [team, proof, neglected, barriers, promises, review];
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

  // Auto-generated executive insights from real data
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
      insights.push(`${lagging.bdm.territory} is at ${pct}% route completion (${lagging.submitted} of ${lagging.planned} done).`);
    }
  }
  if (escalated.length > 0 || out.length > 0) {
    insights.push(`${plural(escalated.length, 'escalated promise')} and ${plural(out.length, 'neglected high-score outlet')} need attention.`);
  }

  const outlet = (o: any) => (
    <Row
      key={o.id}
      title={o.name}
      sub={`${o.territory}, ${o.last_visit_at ? `last visit ${dayMonth(istDate(o.last_visit_at))}` : 'never visited'}`}
      right={o.score}
      onPress={to(`/outlet/${o.id}`)}
    />
  );

  return (
    <TabScreen
      refreshing={all.some((x) => x.loading && x.data)}
      onRefresh={refresh}
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T v="small" c={color.nightMuted}>{longDay(team.data?.date ?? today())} · All territories</T>
            <View style={s.livePill}>
              <T v="monoStrong" c={color.brandInverse}>INSIGHTS</T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x2 }}>
            <View style={{ flex: 1 }}>
              <T v="titleL" c={color.white} accessibilityRole="header">Field pulse</T>
              <T v="small" c={color.nightMuted} style={{ marginTop: 4 }}>
                {visits.length ? `${proven} of ${visits.length} visits fully corroborated today.` : 'Waiting for today’s submitted visits.'}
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

      {/* Key Takeaways */}
      {insights.length > 0 && (
        <View style={s.insightCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <View style={{ width: 28, height: 28, borderRadius: radius.pill, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' }}>
              <Icon as={Sparkles} size={15} c={color.brandInk} />
            </View>
            <T v="heading" c={color.brandInk}>Key takeaways</T>
          </View>
          {insights.map((line) => (
            <View key={line} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 6 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color.brandDark, marginTop: 7 }} />
              <T v="smallStrong" c={color.ink} style={{ flex: 1 }}>{line}</T>
            </View>
          ))}
        </View>
      )}

      {/* 2x2 Signal Grid */}
      <View style={s.grid}>
        <PulseCard
          icon={CheckCircle2}
          label="Completion"
          value={team.data ? `${totalSubmitted}/${totalPlanned}` : '–'}
          hint={team.data ? `${execPct}% submitted` : 'loading'}
          tone={execPct >= 70 ? 'positive' : execPct >= 40 ? 'warning' : 'neutral'}
        />
        <PulseCard
          icon={Clock}
          label="Promise risk"
          value={promises.data ? String(late.length) : '–'}
          hint={`${rescheduled.length} moved 2+ times`}
          tone={late.length > 0 ? 'danger' : 'positive'}
        />
        <PulseCard
          icon={TrendingDown}
          label="Undated items"
          value={promises.data ? String(undated.length) : '–'}
          hint="need a due date"
          tone={undated.length > 0 ? 'warning' : 'positive'}
        />
        <PulseCard
          icon={AlertTriangle}
          label="For review"
          value={review.data ? String(anomalies.length) : '–'}
          hint="pattern flags"
          tone={anomalies.length > 0 ? 'warning' : 'neutral'}
        />
      </View>

      {/* Visit Proof Composition */}
      {proof.data && visits.length > 0 && (
        <Section title="Visit proof quality" right={`${visits.length} visits`}>
          <View style={s.stackedBar}>
            {proven > 0 && <View style={{ flex: proven, backgroundColor: color.brand }} />}
            {single > 0 && <View style={{ flex: single, backgroundColor: '#F59E0B' }} />}
            {weak > 0 && <View style={{ flex: weak, backgroundColor: '#EF4444' }} />}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
            <View style={s.legendItem}><View style={[s.dot, { backgroundColor: color.brand }]} /><T v="small">Proven ({proven})</T></View>
            <View style={s.legendItem}><View style={[s.dot, { backgroundColor: '#F59E0B' }]} /><T v="small">Partial ({single})</T></View>
            <View style={s.legendItem}><View style={[s.dot, { backgroundColor: '#EF4444' }]} /><T v="small">Unverified ({weak})</T></View>
          </View>
        </Section>
      )}

      {/* Root Causes Chart */}
      {barriers.data && (
        <Section title="Why outlets aren’t ordering" right={totalBarriers ? `${totalBarriers} total` : undefined}>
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
      )}

      {/* Territory & Rep Performance */}
      {team.data && (
        <Section title="Territory execution" right={`${teamItems.length} reps`}>
          {teamItems.map((r: any, idx: number) => {
            const pct = r.planned ? Math.round((r.submitted / r.planned) * 100) : 0;
            const repVisits = visits.filter((v) => r.visit_ids.includes(v.visit_id));
            const repProven = repVisits.filter((v) => v.label === 'corroborated').length;
            const repTrust = repVisits.length ? Math.round((repProven / repVisits.length) * 100) : null;
            return (
              <View key={r.bdm.id} style={[s.repCard, idx === teamItems.length - 1 && { marginBottom: 0 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <T v="bodyStrong">{r.bdm.territory}</T>
                    <T v="small" c={color.slate}>{r.bdm.name} · {r.bdm.code}</T>
                  </View>
                  <Tag label={`${pct}%`} tone={pct >= 70 ? 'positive' : pct >= 40 ? 'warning' : 'neutral'} />
                </View>
                <Bar part={r.submitted} of={Math.max(r.planned, 1)} c={pct >= 70 ? color.brand : '#F59E0B'} />
                <View style={{ flexDirection: 'row', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                  <T v="mono" c={color.slate}>{r.submitted}/{r.planned} done</T>
                  <T v="mono" c={color.slate}>{r.checked_in} active</T>
                  {repTrust !== null && <T v="monoStrong" c={color.brandDark}>{repTrust}% trusted</T>}
                  {r.auto_closed > 0 && <T v="monoStrong" c={color.red}>{r.auto_closed} auto-closed</T>}
                </View>
              </View>
            );
          })}
        </Section>
      )}

      {/* Priority Action Drilldowns */}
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

      {neglected.data && (
        <Section title="Neglected outlets" right="score 60+, 30+ days">
          {out.slice(0, 3).map(outlet)}
          {!out.length && <Empty text="None. Every high-score outlet was visited in the last 30 days." />}
          {out.length > 3 && <More label={`${out.length - 3} more`}>{out.slice(3).map(outlet)}</More>}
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
  livePill: {
    backgroundColor: 'rgba(163,230,53,0.16)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
  },
  insightCard: {
    backgroundColor: color.brandSoft,
    borderRadius: radius.lg,
    padding: space.x2,
    borderWidth: 1,
    borderColor: color.brandMuted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pulseCard: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(15,24,19,0.05)',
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
  stackedBar: {
    height: 12,
    borderRadius: radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: color.rule,
    gap: 2,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  repCard: {
    backgroundColor: color.canvas,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: color.rule,
    marginBottom: 10,
  },
});
