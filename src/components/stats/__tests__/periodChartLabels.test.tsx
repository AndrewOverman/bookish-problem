import { fireEvent, render, screen } from '@testing-library/react-native';

import { PeriodChart } from '../PeriodChart';

type Bar = { value: number; topLabelComponent?: () => React.ReactNode };

// Stand-in chart that draws only each bar's top label, the part this test is about.
jest.mock('react-native-gifted-charts', () => {
  const { View } = jest.requireActual('react-native');
  return {
    BarChart: ({ data }: { data: Bar[] }) => (
      <View>
        {data.map((bar, i) => (
          <View key={i}>{bar.topLabelComponent?.()}</View>
        ))}
      </View>
    ),
  };
});

const periods = [
  { label: '2024', books: 3, pages: 1234 },
  { label: '2025', books: 0, pages: 0 },
  { label: '2026', books: 12, pages: 4800 },
];

async function layout(width: number) {
  await fireEvent(screen.getByText('Books read').parent!, 'layout', { nativeEvent: { layout: { width } } });
}

describe('numbers above the bars', () => {
  it('labels every bar with a value and leaves empty periods blank', async () => {
    await render(<PeriodChart title="Books read" periods={periods} measure="books" />);
    await layout(360);
    expect(screen.getAllByTestId('bar-number').map((n) => n.props.children)).toEqual(['3', '12']);
  });

  it('shows full page counts when bars are wide', async () => {
    await render(<PeriodChart title="Books read" periods={periods} measure="pages" />);
    await layout(600);
    expect(screen.getAllByTestId('bar-number').map((n) => n.props.children)).toEqual(['1,234', '4,800']);
  });

  it('shortens page counts when bars are narrow', async () => {
    const months = Array.from({ length: 12 }, (_, i) => ({ label: `M${i}`, books: 1, pages: 12_345 }));
    await render(<PeriodChart title="Books read" periods={months} measure="pages" />);
    await layout(320);
    expect(screen.getAllByTestId('bar-number')[0].props.children).toBe('12k');
  });
});
