// Just enough CSV (RFC 4180) for library exports and imports: quoted fields, doubled quotes,
// commas and line breaks inside quotes, CRLF or LF line endings and a leading byte-order mark.

/** Splits CSV text into rows of fields. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

/** Rows as objects keyed by the header row. Missing cells are empty strings. */
export function parseCsvRecords(text: string): { headers: string[]; records: Record<string, string>[] } {
  const [headers = [], ...rows] = parseCsv(text);
  const names = headers.map((h) => h.trim());
  return {
    headers: names,
    records: rows.map((cells) => Object.fromEntries(names.map((h, i) => [h, cells[i] ?? '']))),
  };
}

function quote(value: string): string {
  // Spreadsheet apps run cells starting with these as formulas; a leading apostrophe stops that.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Writes rows as CSV with CRLF line endings, which every spreadsheet app opens cleanly. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map((v) => quote(v == null ? '' : String(v))).join(',')).join('\r\n') + '\r\n';
}
