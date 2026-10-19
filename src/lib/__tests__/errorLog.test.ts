import { createSupabaseMock } from '../../testing/supabaseMock';

import { errorText, reportError, setErrorReportingEnabled, setErrorScreen, shownError } from '../errorLog';

const mock = createSupabaseMock();
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.2.3' } } }));

beforeEach(() => {
  mock.reset();
  setErrorReportingEnabled(true);
});
afterAll(() => setErrorReportingEnabled(false));

const reported = () => mock.queries('app_errors').map((q) => mock.arg(q, 'insert') as Record<string, unknown>);

describe('error log', () => {
  it('reports an error with where it happened', () => {
    setErrorScreen('/book/9780141439518');
    const error = new Error('Couldn’t add the book');
    reportError(error, 'shown', { action: 'add' });
    expect(reported()).toEqual([
      {
        kind: 'shown',
        message: 'Couldn’t add the book',
        stack: error.stack,
        screen: '/book/9780141439518',
        platform: 'ios',
        app_version: '1.2.3',
        context: { action: 'add' },
      },
    ]);
  });

  it('reports the same error on the same page once in a while, not on every retry', () => {
    setErrorScreen('/friends');
    reportError(new Error('Network request failed'));
    reportError(new Error('Network request failed'));
    reportError(new Error('Something else'));
    expect(reported().map((r) => r.message)).toEqual(['Network request failed', 'Something else']);
  });

  it('keeps long messages and odd values within the table’s limits', () => {
    setErrorScreen('/long');
    reportError('x'.repeat(5000), 'uncaught');
    reportError({ message: 'from Supabase', code: '42501' });
    reportError(null);
    const rows = reported();
    expect((rows[0].message as string).length).toBe(1000);
    expect(rows[0].stack).toBeNull();
    expect(rows[1].message).toBe('from Supabase');
    expect(rows[2].message).toBe('null');
  });

  it('never throws, even when the report can’t be sent', () => {
    mock.client.from.mockImplementationOnce(() => {
      throw new Error('offline');
    });
    setErrorScreen('/offline');
    expect(() => reportError(new Error('boom'))).not.toThrow();
  });

  it('reports and returns the text for errors shown on screen', () => {
    setErrorScreen('/settings');
    expect(shownError(new Error('Couldn’t save'))).toBe('Couldn’t save');
    expect(reported()[0]).toMatchObject({ kind: 'shown', message: 'Couldn’t save', screen: '/settings' });
  });

  it('stays quiet when turned off', () => {
    setErrorReportingEnabled(false);
    setErrorScreen('/quiet');
    expect(shownError(new Error('Not sent'))).toBe('Not sent');
    expect(reported()).toEqual([]);
  });

  it('reads messages from anything thrown', () => {
    expect(errorText(new Error('a'))).toBe('a');
    expect(errorText({ message: 'b' })).toBe('b');
    expect(errorText('c')).toBe('c');
  });
});
