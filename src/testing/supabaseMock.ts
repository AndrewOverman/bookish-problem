/**
 * A stand-in for the Supabase client in unit tests. Every query records the calls made
 * on it (`.from('books').select('*').eq(...)`) and resolves to the next result queued
 * for that table, or `{ data: null, error: null }`.
 */
type Result = { data?: unknown; error?: unknown };
export type Call = [method: string, ...args: unknown[]];
export type Query = { table: string; calls: Call[] };

const CHAIN = ['select', 'insert', 'upsert', 'update', 'delete', 'eq', 'neq', 'in', 'ilike', 'or', 'gt', 'gte', 'lt', 'lte', 'order', 'limit', 'maybeSingle', 'single'];

export function createSupabaseMock() {
  const queued = new Map<string, Result[]>();
  const queries: Query[] = [];

  function from(table: string) {
    const query: Query = { table, calls: [] };
    queries.push(query);
    const builder: Record<string, unknown> = {};
    for (const method of CHAIN) {
      builder[method] = (...args: unknown[]) => {
        query.calls.push([method, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => {
      const next = queued.get(table)?.shift() ?? {};
      return Promise.resolve({ data: next.data ?? null, error: next.error ?? null }).then(resolve, reject);
    };
    return builder;
  }

  /** Database functions resolve like tables, queued under `rpc:<name>`. */
  function rpc(name: string, args?: unknown) {
    const query: Query = { table: `rpc:${name}`, calls: [['rpc', name, args]] };
    queries.push(query);
    const next = queued.get(query.table)?.shift() ?? {};
    return Promise.resolve({ data: next.data ?? null, error: next.error ?? null });
  }

  return {
    client: { from: jest.fn(from), rpc: jest.fn(rpc) },
    /** Queues what the next query on `table` resolves to. */
    respond(table: string, result: Result) {
      queued.set(table, [...(queued.get(table) ?? []), result]);
    },
    /** Queries made so far, optionally only those on one table. */
    queries(table?: string) {
      return table ? queries.filter((q) => q.table === table) : queries;
    },
    /** The arguments of the first call to `method` in a query. */
    arg(query: Query | undefined, method: string, index = 0) {
      return query?.calls.find((c) => c[0] === method)?.[index + 1];
    },
    reset() {
      queued.clear();
      queries.length = 0;
    },
  };
}
