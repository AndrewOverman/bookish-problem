import { parseCsv, parseCsvRecords, toCsv } from '../csv';

describe('parseCsv', () => {
  it('reads quoted fields with commas, doubled quotes and line breaks', () => {
    const text = 'Title,Notes\r\n"Dune, Part One","She said ""hi""\nthen left"\r\n';
    expect(parseCsv(text)).toEqual([
      ['Title', 'Notes'],
      ['Dune, Part One', 'She said "hi"\nthen left'],
    ]);
  });

  it('drops a byte-order mark and blank lines, and keeps a last row without a line break', () => {
    expect(parseCsv('﻿a,b\n\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('parseCsvRecords', () => {
  it('keys rows by the trimmed headers and fills missing cells', () => {
    expect(parseCsvRecords(' Title ,Author\nEmma\n')).toEqual({
      headers: ['Title', 'Author'],
      records: [{ Title: 'Emma', Author: '' }],
    });
  });
});

describe('toCsv', () => {
  it('quotes when needed, writes CRLF and leaves empty values blank', () => {
    expect(toCsv([['a', 'b, c', 'say "x"'], [1, null, undefined]])).toBe('a,"b, c","say ""x"""\r\n1,,\r\n');
  });

  it('stops spreadsheets running a cell as a formula', () => {
    expect(toCsv([['=SUM(A1)', '-2', '@me']])).toBe("'=SUM(A1),'-2,'@me\r\n");
  });

  it('reads back what it writes', () => {
    const rows = [['Title', 'Notes'], ['A "quoted", title', 'line one\r\nline two']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});
