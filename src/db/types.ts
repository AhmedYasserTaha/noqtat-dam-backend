import type { QueryResult, QueryResultRow } from 'pg';
export type Query = <R extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params?: readonly unknown[]
) => Promise<QueryResult<R>>;
export interface Database {
  query: Query;
  connect(): Promise<Client>;
}
export interface Client {
  query: Query;
  release(): void;
}
export type Transaction = <T>(work: (query: Query) => Promise<T>) => Promise<T>;
