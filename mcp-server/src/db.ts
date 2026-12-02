import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createMySqlQueryClient } from './mysqlAdapter.js';

// Load environment variables from mcp-server/.env or root .env
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const dbHost = process.env.DB_HOST || 'localhost';
const dbUser = process.env.DB_USER || 'root';
const dbPassword = process.env.DB_PASSWORD || '';
const dbName = process.env.DB_NAME || 'agx_crm';
const dbPort = Number(process.env.DB_PORT) || 3306;

let pool: mysql.Pool | null = null;
try {
  pool = mysql.createPool({
    host: dbHost,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    port: dbPort,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 5,
    queueLimit: 0,
    enableKeepAlive: true,
    timezone: '+00:00',
    dateStrings: true,
  });
} catch (err: any) {
  console.error('[AGX MCP] MySQL pool initialization warning:', err?.message || err);
}

// MySQL query builder interface preserving existing MCP tool call signatures
export const mysqlDb = createMySqlQueryClient(pool);
export const supabase = mysqlDb;
export { pool };

/**
 * Standard response wrapper for MCP tools
 */
export interface ToolResult {
  success: boolean;
  message: string;
  data?: any;
  error?: string;
}

export function formatSuccess(message: string, data?: any): ToolResult {
  return { success: true, message, data };
}

export function formatError(message: string, error?: any): ToolResult {
  const errMsg = error instanceof Error ? error.message : (error?.message || String(error || 'Unknown error'));
  return { success: false, message, error: errMsg };
}

/**
 * Safely parse numbers from currency strings like "₹2,00,000", "$50,000", "200k", "1.5L"
 */
export function parseNumeric(val: any, defaultVal = 0): number {
  if (typeof val === 'number') return isNaN(val) ? defaultVal : val;
  if (!val) return defaultVal;
  if (typeof val === 'string') {
    const raw = val.trim();
    const cleaned = raw.replace(/[^0-9.-]/g, '');
    let num = parseFloat(cleaned);
    if (isNaN(num)) return defaultVal;

    if (/\b(k|thousand)\b/i.test(raw) || /^\d+(\.\d+)?k$/i.test(raw)) {
      num *= 1000;
    } else if (/\b(l|lac|lakh|lakhs)\b/i.test(raw) || /^\d+(\.\d+)?l$/i.test(raw)) {
      num *= 100000;
    } else if (/\b(m|million|cr|crore)\b/i.test(raw) || /^\d+(\.\d+)?m$/i.test(raw)) {
      num *= 1000000;
    }
    return num;
  }
  return defaultVal;
}
