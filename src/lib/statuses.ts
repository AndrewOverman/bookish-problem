import { useEffect, useState } from 'react';

import { getCustomStatuses, setCustomStatus, setReadingStatus } from './collection';
import { READING_STATUS_LABELS, type CustomStatus, type ReadingStatus, type UserBook } from './types';

export const MAX_STATUS_LENGTH = 25;
/** The most chips the status bar shows: All, the built-in statuses and the collector's own. */
export const MAX_STATUS_CHIPS = 6;
/** What's left for the collector's own statuses once All and the built-in ones are counted. */
export const MAX_CUSTOM_STATUSES = Math.max(0, MAX_STATUS_CHIPS - 1 - Object.keys(READING_STATUS_LABELS).length);

/** Shown when the status bar is full. */
export const STATUS_LIMIT_MESSAGE =
  `Your library can show up to ${MAX_STATUS_CHIPS} statuses, including All and the built-in ones, ` +
  `so you can have ${MAX_CUSTOM_STATUSES === 1 ? '1 status' : `${MAX_CUSTOM_STATUSES} statuses`} of your own.`;

/** 'all', a built-in status, or the id of one of the collector's own statuses. */
export type StatusFilterValue = 'all' | ReadingStatus | (string & {});

type HasStatus = Pick<UserBook, 'reading_status' | 'custom_status_id' | 'custom_status'>;

/** The status a copy shows: its custom status when it has one, otherwise its built-in one. */
export function statusKey(item: HasStatus): ReadingStatus | string {
  return item.custom_status_id ?? item.reading_status;
}

export function statusLabel(item: HasStatus): string {
  return item.custom_status?.label ?? READING_STATUS_LABELS[item.reading_status];
}

/**
 * Whether a library copy has been read to the end. Looks at the built-in status, so a finished
 * book keeps its checkmark when it's also put on one of the collector's own statuses ("Lent out").
 */
export function isFinished(item: Pick<UserBook, 'shelf' | 'reading_status'>): boolean {
  return item.shelf === 'library' && item.reading_status === 'read';
}

export function matchesStatus(item: HasStatus, filter: StatusFilterValue): boolean {
  return filter === 'all' || statusKey(item) === filter;
}

/** How many copies show each status, plus 'all'. Statuses no copy has are left out, so read them with `?? 0`. */
export function countByStatus(items: HasStatus[]): Record<string, number> {
  const counts: Record<string, number> = { all: items.length };
  for (const item of items) {
    const key = statusKey(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export type StatusOption = { key: ReadingStatus | string; label: string; custom: boolean };

/** Every status a copy can be given: the built-in ones, then the collector's own. */
export function statusOptions(custom: Pick<CustomStatus, 'id' | 'label'>[]): StatusOption[] {
  return [
    ...(Object.keys(READING_STATUS_LABELS) as ReadingStatus[]).map((s) => ({ key: s, label: READING_STATUS_LABELS[s], custom: false })),
    ...custom.map((s) => ({ key: s.id, label: s.label, custom: true })),
  ];
}

/** Puts a copy on a status from statusOptions. */
export function pickStatus(item: UserBook, option: StatusOption): Promise<void> {
  return option.custom ? setCustomStatus(item, option.key) : setReadingStatus(item, option.key as ReadingStatus);
}

/** Tidies a typed status name: trims it and squashes runs of spaces. */
export function tidyStatusName(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

/**
 * What's wrong with a typed status name, checked as it's typed: too long, or the
 * same as a built-in status or one of the collector's own. Null when it's fine or blank.
 */
export function statusNameProblem(input: string, existing: Pick<CustomStatus, 'label'>[]): string | null {
  const label = tidyStatusName(input);
  if (!label) return null;
  if (label.length > MAX_STATUS_LENGTH) return `Status names can be up to ${MAX_STATUS_LENGTH} characters.`;
  const key = label.toLowerCase();
  const taken = [...Object.values(READING_STATUS_LABELS), ...existing.map((s) => s.label)];
  const same = taken.find((t) => t.toLowerCase() === key);
  return same ? `“${same}” is already a status.` : null;
}

/**
 * Checks a typed status name against the built-in statuses and the collector's own.
 * Returns the name to save, or throws with a message to show.
 */
export function checkStatusName(input: string, existing: Pick<CustomStatus, 'label'>[]): string {
  const label = tidyStatusName(input);
  if (!label) throw new Error('Give the status a name.');
  const problem = statusNameProblem(label, existing);
  if (problem) throw new Error(problem);
  if (existing.length >= MAX_CUSTOM_STATUSES) throw new Error(STATUS_LIMIT_MESSAGE);
  return label;
}

/** A collector's own statuses. Empty while loading, or when they can't be loaded. */
export function useCustomStatuses(userId: string | null | undefined) {
  const [statuses, setStatuses] = useState<CustomStatus[]>([]);

  useEffect(() => {
    let live = true;
    (userId ? getCustomStatuses(userId) : Promise.resolve([]))
      .then((list) => live && setStatuses(list))
      // The built-in statuses still work without them.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);

  return { statuses, setStatuses };
}

/** What a screen reader says about a rating. */
export const ratingLabel = (rating: number | null | undefined) => (rating ? `Rated ${rating} of 5` : 'Not rated');
