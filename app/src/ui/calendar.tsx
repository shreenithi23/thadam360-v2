import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { addDays, longDay, MONTHS } from '@/lib/format';
import { IconButton, T } from './kit';
import { color } from './theme';

/** One month at a time, Monday first, with 48dp days. */
export function Calendar({ value, min, max, onPick }: { value: string | null; min?: string; max?: string; onPick: (d: string) => void }) {
  const start = value && (!min || value >= min) && (!max || value <= max) ? value : min ?? max ?? new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(start.slice(0, 7));
  const first = month + '-01', lead = (new Date(first).getUTCDay() + 6) % 7, y = +month.slice(0, 4), m = +month.slice(5);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const go = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  const canPrev = !min || month > min.slice(0, 7);
  const canNext = !max || month < max.slice(0, 7);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T v="bodyStrong" style={{ flex: 1 }}>{MONTHS[m - 1]} {y}</T>
        {canPrev ? <IconButton as={ChevronLeft} label="Previous month" onPress={() => go(-1)} /> : <View style={{ width: 42 }} />}
        {canNext ? <IconButton as={ChevronRight} label="Next month" onPress={() => go(1)} /> : <View style={{ width: 42 }} />}
      </View>
      <View style={{ flexDirection: 'row', marginHorizontal: -5 }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <T key={i} v="mono" c={color.slate} style={{ flex: 1, textAlign: 'center' }}>{d}</T>)}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 }}>
        {Array.from({ length: lead }, (_, i) => <View key={'x' + i} style={{ width: `${100 / 7}%`, height: 48 }} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = addDays(first, i), on = d === value, off = (!!min && d < min) || (!!max && d > max);
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityLabel={longDay(d)} accessibilityState={{ selected: on, disabled: off }} disabled={off} onPress={() => onPick(d)}
              style={{ width: `${100 / 7}%`, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: on ? color.brand : 'transparent' }}>
              <T v="body" c={on ? color.brandInk : off ? color.control : color.ink}>{i + 1}</T>
            </Pressable>);
        })}
      </View>
    </View>
  );
}
