// ============================================================================
// AGX Node.js Server - MySQL Database Connection Pool
// Compatible with Hostinger MySQL / phpMyAdmin
// ============================================================================
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'agx_crm',
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  timezone: '+00:00',
  dateStrings: true
};

let pool = null;
let isConnected = false;
let lastError = null;

try {
  pool = mysql.createPool(dbConfig);
} catch (err) {
  lastError = err.message;
  console.warn('[DB] Notice: MySQL pool initialization deferred:', err.message);
}

/**
 * Test connectivity to the MySQL database
 */
export async function checkDbConnection() {
  if (!pool) {
    return { connected: false, error: 'Database pool not initialized' };
  }
  try {
    const connection = await pool.getConnection();
    await connection.ping();
    connection.release();
    isConnected = true;
    lastError = null;
    return { connected: true, database: dbConfig.database, host: dbConfig.host, mode: 'MySQL' };
  } catch (err) {
    isConnected = false;
    lastError = err.message;
    return { connected: false, error: err.message, host: dbConfig.host, database: dbConfig.database };
  }
}

const DATETIME_STRING_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/;

export function normalizeMysqlTimestamps(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeMysqlTimestamps(item));
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && DATETIME_STRING_RE.test(v)) {
        out[k] = `${v.slice(0, 10)}T${v.slice(11)}Z`;
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return value;
}

/**
 * Execute a SQL query using the connection pool
 */
export async function query(sql, params = []) {
  if (!pool) {
    throw new Error('Database pool not initialized');
  }
  const [rows] = await pool.query(sql, params);
  return normalizeMysqlTimestamps(rows);
}

/**
 * Execute a parameterized statement (INSERT, UPDATE, DELETE)
 */
export async function execute(sql, params = []) {
  if (!pool) {
    throw new Error('Database pool not initialized');
  }
  const [result] = await pool.execute(sql, params);
  return result;
}

/**
 * Run operations atomically inside an InnoDB transaction (BEGIN / COMMIT / ROLLBACK)
 */
export async function withTransaction(work) {
  if (!pool) {
    throw new Error('Database pool not initialized');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const txQuery = async (sql, params = []) => {
      const [rows] = await conn.query(sql, params);
      return normalizeMysqlTimestamps(rows);
    };
    const txExecute = async (sql, params = []) => {
      const [result] = await conn.execute(sql, params);
      return result;
    };
    const result = await work({ query: txQuery, execute: txExecute, connection: conn });
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export function getDbStatus() {
  return {
    connected: isConnected,
    host: dbConfig.host,
    database: dbConfig.database,
    user: dbConfig.user ? `${dbConfig.user.substring(0, 4)}***` : 'unspecified',
    lastError
  };
}

export default {
  pool,
  query,
  execute,
  withTransaction,
  normalizeMysqlTimestamps,
  checkDbConnection,
  getDbStatus
};
