import crypto from 'crypto';
import type { Pool } from 'mysql2/promise';

const SAFE_IDENT = /^[a-zA-Z0-9_]+$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/;

const SOFT_DELETE_TABLES = new Set([
  'profiles',
  'leads',
  'lead_activities',
  'clients',
  'projects',
  'invoices',
  'project_milestones',
  'tasks',
  'payments',
  'expenses',
  'agreements',
  'documents',
  'credentials_vault',
  'calendar_events',
  'notifications',
  'audit_logs',
  'project_issues',
  'partners',
  'partner_referrals',
  'partner_payouts',
  'quotations',
  'partner_eod_reports',
  'demo_booking_requests',
  'partner_gametape_reviews',
]);

function safeIdent(name: string): string {
  const clean = name.trim();
  if (!SAFE_IDENT.test(clean)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return `\`${clean}\``;
}

function normalizeSqlValue(val: any): any {
  if (val === undefined) return null;
  if (val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string' && ISO_DATETIME_RE.test(val)) {
    return val.slice(0, 19).replace('T', ' ');
  }
  if (Array.isArray(val) || (typeof val === 'object' && !(val instanceof Date))) {
    return JSON.stringify(val);
  }
  return val;
}

function hydrateRow(row: any): any {
  if (!row || typeof row !== 'object') return row;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'string' && ((v.startsWith('{') && v.endsWith('}')) || (v.startsWith('[') && v.endsWith(']')))) {
      try {
        out[k] = JSON.parse(v);
        continue;
      } catch {
        // leave raw string
      }
    }
    out[k] = v;
  }
  return out;
}

function splitTopLevelCommas(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function compileSingleClause(clause: string, params: any[]): string {
  const trimmed = clause.trim();
  if (trimmed.startsWith('and(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(4, -1);
    const subclauses = splitTopLevelCommas(inner).map((s) => compileSingleClause(s, params));
    return `(${subclauses.join(' AND ')})`;
  }
  if (trimmed.startsWith('or(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(3, -1);
    const subclauses = splitTopLevelCommas(inner).map((s) => compileSingleClause(s, params));
    return `(${subclauses.join(' OR ')})`;
  }

  if (trimmed.toLowerCase().startsWith('and(') && trimmed.endsWith(')')) {
    const branches = splitTopLevelCommas(trimmed.slice(4, -1));
    if (branches.length === 0) return '1=1';
    const subclauses = branches.map((b) => compileSingleClause(b, params));
    return `(${subclauses.join(' AND ')})`;
  }

  const firstDot = trimmed.indexOf('.');
  if (firstDot <= 0) throw new Error(`Malformed filter clause: ${clause}`);
  const col = safeIdent(trimmed.slice(0, firstDot));
  const rest = trimmed.slice(firstDot + 1);
  const secondDot = rest.indexOf('.');
  if (secondDot <= 0) throw new Error(`Malformed filter operator in clause: ${clause}`);
  const op = rest.slice(0, secondDot).toLowerCase();
  const rawVal = rest.slice(secondDot + 1);

  switch (op) {
    case 'eq':
      if (rawVal === 'null') return `${col} IS NULL`;
      params.push(rawVal);
      return `${col} = ?`;
    case 'neq':
      if (rawVal === 'null') return `${col} IS NOT NULL`;
      params.push(rawVal);
      return `${col} != ?`;
    case 'gt':
      params.push(rawVal);
      return `${col} > ?`;
    case 'gte':
      params.push(rawVal);
      return `${col} >= ?`;
    case 'lt':
      params.push(rawVal);
      return `${col} < ?`;
    case 'lte':
      params.push(rawVal);
      return `${col} <= ?`;
    case 'ilike':
      params.push(rawVal);
      return `LOWER(COALESCE(${col}, '')) LIKE LOWER(?)`;
    case 'like':
      params.push(rawVal);
      return `COALESCE(${col}, '') LIKE ?`;
    default:
      throw new Error(`Unsupported PostgREST filter operator: ${op}`);
  }
}

export interface QueryResult<T = any> {
  data: T;
  error: { message: string } | null;
}

class MySqlTableBuilder implements PromiseLike<QueryResult> {
  private pool: Pool | null;
  private table: string;
  private mode: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private selectCols = '*';
  private wantsSelectReturn = false;
  private insertRows: Record<string, any>[] = [];
  private updateData: Record<string, any> | null = null;
  private whereClauses: string[] = [];
  private whereParams: any[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private limitCount: number | null = null;
  private singleRow = false;

  constructor(pool: Pool | null, table: string) {
    safeIdent(table);
    this.pool = pool;
    this.table = table;
    if (SOFT_DELETE_TABLES.has(table)) {
      this.whereClauses.push('`deleted_at` IS NULL');
    }
  }

  select(columns = '*'): this {
    if (this.mode === 'insert' || this.mode === 'update') {
      this.wantsSelectReturn = true;
    } else {
      this.mode = 'select';
    }
    if (columns && columns.trim() !== '*') {
      const cols = columns
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .map(safeIdent);
      this.selectCols = cols.length > 0 ? cols.join(', ') : '*';
    } else {
      this.selectCols = '*';
    }
    return this;
  }

  insert(rows: Record<string, any> | Record<string, any>[]): this {
    this.mode = 'insert';
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch: Record<string, any>): this {
    this.mode = 'update';
    this.updateData = patch;
    return this;
  }

  delete(): this {
    this.mode = 'delete';
    return this;
  }

  eq(col: string, val: any): this {
    const idCol = safeIdent(col);
    if (val === null) {
      this.whereClauses.push(`${idCol} IS NULL`);
    } else {
      this.whereClauses.push(`${idCol} = ?`);
      this.whereParams.push(normalizeSqlValue(val));
    }
    return this;
  }

  neq(col: string, val: any): this {
    const idCol = safeIdent(col);
    if (val === null) {
      this.whereClauses.push(`${idCol} IS NOT NULL`);
    } else {
      this.whereClauses.push(`${idCol} != ?`);
      this.whereParams.push(normalizeSqlValue(val));
    }
    return this;
  }

  gt(col: string, val: any): this {
    this.whereClauses.push(`${safeIdent(col)} > ?`);
    this.whereParams.push(normalizeSqlValue(val));
    return this;
  }

  gte(col: string, val: any): this {
    this.whereClauses.push(`${safeIdent(col)} >= ?`);
    this.whereParams.push(normalizeSqlValue(val));
    return this;
  }

  lt(col: string, val: any): this {
    this.whereClauses.push(`${safeIdent(col)} < ?`);
    this.whereParams.push(normalizeSqlValue(val));
    return this;
  }

  lte(col: string, val: any): this {
    this.whereClauses.push(`${safeIdent(col)} <= ?`);
    this.whereParams.push(normalizeSqlValue(val));
    return this;
  }

  ilike(col: string, pattern: string): this {
    this.whereClauses.push(`LOWER(COALESCE(${safeIdent(col)}, '')) LIKE LOWER(?)`);
    this.whereParams.push(pattern);
    return this;
  }

  in(col: string, values: any[]): this {
    const idCol = safeIdent(col);
    if (!Array.isArray(values) || values.length === 0) {
      this.whereClauses.push('1 = 0');
      return this;
    }
    this.whereClauses.push(`${idCol} IN (${values.map(() => '?').join(', ')})`);
    this.whereParams.push(...values.map(normalizeSqlValue));
    return this;
  }

  not(col: string, op: string, val: any): this {
    const idCol = safeIdent(col);
    const normOp = op.toLowerCase();
    if (normOp === 'is' && val === null) {
      this.whereClauses.push(`${idCol} IS NOT NULL`);
      return this;
    }
    if (normOp === 'in') {
      let arr: any[] = [];
      if (Array.isArray(val)) {
        arr = val;
      } else if (typeof val === 'string') {
        const cleaned = val.trim().replace(/^\(/, '').replace(/\)$/, '');
        arr = cleaned
          .split(',')
          .map((item) => item.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
      }
      if (arr.length === 0) return this;
      this.whereClauses.push(`(${idCol} IS NULL OR ${idCol} NOT IN (${arr.map(() => '?').join(', ')}))`);
      this.whereParams.push(...arr);
      return this;
    }
    if (normOp === 'eq') {
      this.whereClauses.push(`${idCol} != ?`);
      this.whereParams.push(normalizeSqlValue(val));
      return this;
    }
    throw new Error(`Unsupported .not() operator: ${op}`);
  }

  or(expr: string): this {
    const branches = splitTopLevelCommas(expr);
    if (branches.length === 0) return this;
    const localParams: any[] = [];
    const compiled = branches.map((b) => compileSingleClause(b, localParams));
    this.whereClauses.push(`(${compiled.join(' OR ')})`);
    this.whereParams.push(...localParams);
    return this;
  }

  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }): this {
    this.orderBy = { col: col.trim(), asc: opts?.ascending !== false, nullsFirst: opts?.nullsFirst };
    return this;
  }

  limit(n: number): this {
    this.limitCount = Math.max(0, Math.floor(Number(n) || 0));
    return this;
  }

  single(): this {
    this.singleRow = true;
    return this;
  }

  private async execute(): Promise<QueryResult> {
    if (!this.pool) {
      return { data: null, error: { message: 'Hostinger MySQL connection pool is not configured.' } };
    }
    const tableSql = safeIdent(this.table);

    try {
      if (this.mode === 'select') {
        const whereSql = this.whereClauses.length ? `WHERE ${this.whereClauses.join(' AND ')}` : '';
        const orderSql = this.orderBy ? `ORDER BY ${safeIdent(this.orderBy.col)} ${this.orderBy.asc ? 'ASC' : 'DESC'}` : '';
        const limitSql = this.limitCount !== null ? `LIMIT ${this.limitCount}` : (this.singleRow ? 'LIMIT 1' : '');
        const sql = `SELECT ${this.selectCols} FROM ${tableSql} ${whereSql} ${orderSql} ${limitSql}`;
        const [rows] = await this.pool.execute(sql, this.whereParams);
        const list = (Array.isArray(rows) ? rows : []).map(hydrateRow);
        if (this.singleRow) {
          if (list.length === 0) {
            return { data: null, error: { message: 'No rows found' } };
          }
          return { data: list[0], error: null };
        }
        return { data: list, error: null };
      }

      if (this.mode === 'insert') {
        if (this.insertRows.length === 0) {
          return { data: this.singleRow ? null : [], error: null };
        }
        const insertedIds: string[] = [];
        for (const rawRow of this.insertRows) {
          const row = { ...rawRow };
          if (!row.id) row.id = crypto.randomUUID();
          insertedIds.push(String(row.id));

          const keys = Object.keys(row).filter((k) => row[k] !== undefined);
          const colsSql = keys.map(safeIdent).join(', ');
          const placeholders = keys.map(() => '?').join(', ');
          const vals = keys.map((k) => normalizeSqlValue(row[k]));
          const sql = `INSERT INTO ${tableSql} (${colsSql}) VALUES (${placeholders})`;
          await this.pool.execute(sql, vals);
        }

        if (!this.wantsSelectReturn && !this.singleRow) {
          return { data: null, error: null };
        }
        const inPlaceholders = insertedIds.map(() => '?').join(', ');
        const [rows] = await this.pool.execute(
          `SELECT ${this.selectCols} FROM ${tableSql} WHERE \`id\` IN (${inPlaceholders})`,
          insertedIds
        );
        const list = (Array.isArray(rows) ? rows : []).map(hydrateRow);
        if (this.singleRow) {
          return { data: list[0] || null, error: list[0] ? null : { message: 'Inserted row lookup failed' } };
        }
        return { data: list, error: null };
      }

      if (this.mode === 'update') {
        const patch = this.updateData || {};
        const keys = Object.keys(patch).filter((k) => patch[k] !== undefined && k !== 'id');
        if (keys.length === 0) {
          return { data: this.singleRow ? null : [], error: null };
        }
        const setSql = keys.map((k) => `${safeIdent(k)} = ?`).join(', ');
        const setVals = keys.map((k) => normalizeSqlValue(patch[k]));
        const whereSql = this.whereClauses.length ? `WHERE ${this.whereClauses.join(' AND ')}` : '';
        const sql = `UPDATE ${tableSql} SET ${setSql} ${whereSql}`;
        await this.pool.execute(sql, [...setVals, ...this.whereParams]);

        if (!this.wantsSelectReturn && !this.singleRow) {
          return { data: null, error: null };
        }
        const [rows] = await this.pool.execute(
          `SELECT ${this.selectCols} FROM ${tableSql} ${whereSql} ${this.singleRow ? 'LIMIT 1' : ''}`,
          this.whereParams
        );
        const list = (Array.isArray(rows) ? rows : []).map(hydrateRow);
        if (this.singleRow) {
          return { data: list[0] || null, error: list[0] ? null : { message: 'Updated row not found' } };
        }
        return { data: list, error: null };
      }

      if (this.mode === 'delete') {
        const whereSql = this.whereClauses.length ? `WHERE ${this.whereClauses.join(' AND ')}` : '';
        if (!whereSql) {
          return { data: null, error: { message: 'Unsafe unbounded DELETE rejected.' } };
        }
        const sql = `DELETE FROM ${tableSql} ${whereSql}`;
        await this.pool.execute(sql, this.whereParams);
        return { data: null, error: null };
      }

      return { data: null, error: { message: `Unsupported query mode: ${this.mode}` } };
    } catch (err: any) {
      return { data: null, error: { message: err?.message || String(err) } };
    }
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export async function withMysqlTransaction<T>(
  pool: Pool | null,
  fn: (ctx: {
    query: (sql: string, params?: any[]) => Promise<any[]>;
    execute: (sql: string, params?: any[]) => Promise<any>;
  }) => Promise<T>
): Promise<T> {
  if (!pool) {
    throw new Error('Hostinger MySQL connection pool is not configured.');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const txQuery = async (sql: string, params: any[] = []) => {
      const [rows] = await conn.query(sql, params);
      return (Array.isArray(rows) ? rows : []).map(hydrateRow);
    };
    const txExec = async (sql: string, params: any[] = []) => {
      const [res] = await conn.execute(sql, params);
      return res;
    };
    const result = await fn({ query: txQuery, execute: txExec });
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // ignore rollback errors
    }
    throw err;
  } finally {
    conn.release();
  }
}

export function createMySqlQueryClient(pool: Pool | null) {
  return {
    from(table: string) {
      return new MySqlTableBuilder(pool, table);
    },
  };
}
