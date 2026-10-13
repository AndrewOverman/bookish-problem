import { userBook } from '../../testing/fixtures';
import { checkStatusName, countByStatus, matchesStatus, statusLabel, statusNameProblem, statusOptions } from '../statuses';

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
      'Finished',
      'Did not finish',
      'Lent out',
    ]);
  });

  it('checks new status names', () => {
    expect(checkStatusName('  On   hold ', [])).toBe('On hold');
    expect(() => checkStatusName('   ', [])).toThrow('Give the status a name.');
    expect(checkStatusName('x'.repeat(25), [])).toBe('x'.repeat(25));
    expect(() => checkStatusName('x'.repeat(26), [])).toThrow('up to 25 characters');
    expect(() => checkStatusName('FINISHED', [])).toThrow('“Finished” is already a status.');
    expect(() => checkStatusName('lent out', [lentOut])).toThrow('“Lent out” is already a status.');
    const five = Array.from({ length: 5 }, (_, i) => ({ label: `s${i}` }));
    expect(checkStatusName('Sixth', five)).toBe('Sixth');
    const six = Array.from({ length: 6 }, (_, i) => ({ label: `s${i}` }));
    expect(() => checkStatusName('One more', six)).toThrow('up to 6 statuses');
  });

  it('spots problems with a status name as it is typed', () => {
    expect(statusNameProblem('', [])).toBeNull();
    expect(statusNameProblem('On hold', [lentOut])).toBeNull();
    expect(statusNameProblem('x'.repeat(26), [])).toBe('Status names can be up to 25 characters.');
    expect(statusNameProblem(' lent  OUT ', [lentOut])).toBe('“Lent out” is already a status.');
  });
});
