import { niceMax, niceSections } from '../PeriodChart';

jest.mock('react-native-gifted-charts', () => ({ BarChart: () => null }));

describe('chart axis', () => {
  it.each([
    [0, 4, 4],
    [3, 4, 4],
    [7, 8, 4],
    [9, 10, 2],
    [480, 600, 3],
    [4800, 6000, 3],
  ])('a tallest bar of %p tops out at %p in %p even steps', (max, top, sections) => {
    expect(niceMax(max)).toBe(top);
    expect(niceSections(max)).toBe(sections);
    expect(Number.isInteger(top / sections)).toBe(true);
  });
});
