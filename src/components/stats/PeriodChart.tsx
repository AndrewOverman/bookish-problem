import { useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { BarChart } from 'react-native-gifted-charts';

import { formatCount, formatShortCount, type Period } from '../../lib/stats';
import { colors, typeScale, ui } from '../theme';

type Props = {
  title: string;
  periods: Period[];
  measure: 'books' | 'pages';
  /** Turns a period label into words for the tapped-bar caption, e.g. "Mar" → "March 2026". */
  describe?: (label: string) => string;
  /** What's being counted, when it isn't books or pages, e.g. ['sign-up', 'sign-ups']. */
  noun?: [one: string, many: string];
};

const Y_AXIS_WIDTH = 44;
const MIN_SLOT = 20;
/** Room above the plot so the tallest bar's number isn't cut off. */
const TOP_LABEL_ROOM = 24;

/** One measure over time as a bar chart. Tapping a bar names its period and value above the chart. */
export function PeriodChart({ title, periods, measure, describe = (l) => l, noun }: Props) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const values = periods.map((p) => p[measure]);
  const max = Math.max(...values, 0);
  const [one, many] = noun ?? (measure === 'books' ? ['book', 'books'] : ['page', 'pages']);
  const unit = (n: number) => `${formatCount(n)} ${n === 1 ? one : many}`;

  // Fit every bar in the card when there's room; long histories scroll sideways instead.
  const plotWidth = Math.max(0, width - Y_AXIS_WIDTH - 32);
  // Half a gap before the first bar and after the last, plus the library's own trailing gap.
  const slot = periods.length ? Math.max(MIN_SLOT, plotWidth / (periods.length + 0.5)) : MIN_SLOT;
  const barWidth = Math.min(32, Math.round(slot * 0.62));
  const spacing = slot - barWidth;
  const shortLabels = slot < 34;
  const label = (l: string) =>
    !shortLabels ? l : /^\d{4}$/.test(l) ? `’${l.slice(2)}` : slot < 28 ? l.charAt(0) : l;

  // Bar numbers get the whole slot; shorten them (1,234 → 1.2k) when the full number won't fit.
  const barNumber = (n: number) => {
    const full = formatCount(n);
    return full.length * 7 <= slot ? full : formatShortCount(n);
  };

  const chosen = selected !== null && periods[selected] ? periods[selected] : null;
  // Each bar already shows its number, so there's no standing hint; a tapped bar spells out its period.
  const caption = chosen ? `${describe(chosen.label)}: ${unit(chosen[measure])}` : '';

  return (
    <View style={[ui.card, styles.card]} onLayout={onLayout}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.caption} accessibilityLiveRegion="polite">
        {caption}
      </Text>
      {width > 0 && (
        <View
          accessible
          accessibilityLabel={`${title}. ${periods.map((p) => `${describe(p.label)}: ${unit(p[measure])}`).join('. ')}`}
        >
          <BarChart
            data={periods.map((p, i) => ({
              value: p[measure],
              label: label(p.label),
              frontColor: i === selected ? colors.ink : colors.primary,
              // Empty periods stay unlabelled so the axis doesn't fill with zeros.
              topLabelComponent:
                p[measure] > 0
                  ? () => (
                      <Text
                        numberOfLines={1}
                        style={styles.barNumber}
                        testID="bar-number"
                      >
                        {barNumber(p[measure])}
                      </Text>
                    )
                  : undefined,
            }))}
            overflowTop={TOP_LABEL_ROOM}
            // The label box is bar-wide by default; widen it to the whole slot so numbers don't truncate.
            topLabelContainerStyle={{ width: slot, marginLeft: -spacing / 2 }}
            height={180}
            width={plotWidth}
            barWidth={barWidth}
            spacing={spacing}
            initialSpacing={spacing / 2}
            endSpacing={spacing / 2}
            // The library widens each label by `spacing` and centres it under its bar.
            labelWidth={barWidth}
            barBorderTopLeftRadius={4}
            barBorderTopRightRadius={4}
            // A few even steps up to a round number, so the axis never reads 0.5 books.
            maxValue={niceMax(max)}
            noOfSections={niceSections(max)}
            yAxisLabelWidth={Y_AXIS_WIDTH}
            formatYLabel={(v: string) => formatCount(Number(v))}
            yAxisThickness={0}
            xAxisThickness={1}
            xAxisColor={colors.border}
            rulesColor={colors.border}
            rulesType="solid"
            yAxisTextStyle={styles.axisText}
            xAxisLabelTextStyle={[styles.axisText, { textAlign: 'center' }]}
            onPress={(_: unknown, index: number) => setSelected(index === selected ? null : index)}
            disablePress={false}
            isAnimated
          />
        </View>
      )}
    </View>
  );
}

/** The top of the axis: the max rounded up so 4 or fewer sections land on whole numbers. */
export function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = niceStep(max);
  return Math.ceil(max / step) * step;
}

export function niceSections(max: number): number {
  if (max <= 4) return 4;
  return Math.round(niceMax(max) / niceStep(max));
}

function niceStep(max: number): number {
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const steps = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).filter((s) => Number.isInteger(s));
  return steps.find((s) => s >= rough) ?? 10 * magnitude;
}

const styles = StyleSheet.create({
  card: { gap: 4, paddingRight: 4, overflow: 'hidden' },
  title: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  // Keeps its line while empty, so tapping a bar doesn't push the chart down.
  caption: { fontSize: typeScale.body, lineHeight: 20, minHeight: 20, color: colors.text, marginBottom: 12 },
  axisText: { fontSize: typeScale.tiny, color: colors.muted },
  barNumber: { fontSize: typeScale.tiny, fontWeight: '600', color: colors.text, textAlign: 'center', marginBottom: 2 },
});
