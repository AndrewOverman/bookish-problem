import { userBook } from '../../testing/fixtures';
import { checkStatusName, countByStatus, matchesStatus, statusLabel, statusOptions } from '../statuses';

const lentOut = { id: 'status-lent', label: 'Lent out' };
const lent = userBook({ reading_status: 'read', custom_status_id: lentOut.id, custom_status: lentOut });

describe('statuses', () => {
  it('shows a custom status instead of the built-in one', () => {
    expect(statusLabel(lent)).toBe('Lent out');
    expect(statusLabel(userBook({ reading_status: 'reading' }))).toBe('Reading');
    expect(matchesStatus(lent, lentOut.id)).toBe(true);
    expect(matchesStatus(lent, 'read')).toBe(false);
    expect(matchesStatus(lent, 'all')).toBe(true);
  });

  it('counts books by the status they show', () => {
    expect(countByStatus([lent, userBook({ reading_status: 'read' })])).toEqual({ all: 2, read: 1, [lentOut.id]: 1 });
  });

  it('lists built-in statuses first, then your own', () => {
    expect(statusOptions([lentOut]).map((o) => o.label)).toEqual([
      'Want to read',
      'Reading',
      'Read',
      'Did not finish',
      'Lent out',
    ]);
  });

  it('checks new status names', () => {
    expect(checkStatusName('  On   hold ', [])).toBe('On hold');
    expect(() => checkStatusName('   ', [])).toThrow('Give the status a name.');
    expect(() => checkStatusName('x'.repeat(31), [])).toThrow('up to 30 characters');
    expect(() => checkStatusName('READ', [])).toThrow('“Read” is already a status.');
    expect(() => checkStatusName('lent out', [lentOut])).toThrow('“Lent out” is already a status.');
    const twenty = Array.from({ length: 20 }, (_, i) => ({ label: `s${i}` }));
    expect(() => checkStatusName('One more', twenty)).toThrow('up to 20 statuses');
  });
});
