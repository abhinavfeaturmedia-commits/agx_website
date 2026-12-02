import { CompanySettings, Currency, Project, ProjectMilestone } from '../types/crm';

export const SUPPORTED_CURRENCIES: Currency[] = ['INR', 'USD', 'EUR', 'GBP', 'AED'];

export const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
};

export const DEFAULT_FX_RATES: Record<Currency, number> = {
  INR: 1,
  USD: 85,
  EUR: 92,
  GBP: 108,
  AED: 23.1,
};

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  id: 'default',
  companyName: 'AGXPERIENCE',
  enterpriseName: 'AGXPERIENCE',
  legalEntity: 'AGXPERIENCE (Proprietorship)',
  tagline: 'AI Automation Services, Custom Software, CRM & ERP',
  website: 'https://agxperience.com',
  gstin: '27CKGPG8393E1ZW',
  pan: 'CKGPG8393E',
  hsnDefault: '998313',
  address: '2011 A Word, Rankala Tower, Near Lotus Yatri Niwas, Kolhapur, Maharashtra – 416012, India',
  bankName: 'slice Small Finance Bank',
  accountHolderName: 'AGXPERIENCE',
  accountNumber: '033311501092392',
  ifsc: 'NESF0000333',
  upiId: '8669197971@slc',
  signatoryName: 'ABHINAV ASHOK GAIKWAD',
  designation: 'Proprietor & Founder',
  invoicePrefix: 'INV-AGX',
  quotationPrefix: 'QT-AGX',
  defaultTaxRate: 18,
  fxRates: { ...DEFAULT_FX_RATES },
};

export function getCurrencySymbol(currency?: string): string {
  const code = String(currency || 'INR').trim().toUpperCase();
  return CURRENCY_SYMBOLS[code] || '₹';
}

export function convertToBaseInr(
  amount: number,
  currency?: string,
  fxRates?: Partial<Record<Currency, number>>
): number {
  const numeric = Number(amount) || 0;
  const code = (String(currency || 'INR').trim().toUpperCase() || 'INR') as Currency;
  if (code === 'INR') return Math.round(numeric * 100) / 100;
  const rate = Number(fxRates?.[code] ?? DEFAULT_FX_RATES[code] ?? 1);
  return Math.round(numeric * (rate > 0 ? rate : 1));
}

export function formatCurrencyAmount(amount: number, currency?: string): string {
  const code = String(currency || 'INR').trim().toUpperCase();
  const sym = getCurrencySymbol(code);
  const val = Number(amount) || 0;
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  return `${sym}${val.toLocaleString(locale, { maximumFractionDigits: 2 })}`;
}

export interface CurrencyBreakdownResult {
  baseInrTotal: number;
  byCurrency: Partial<Record<Currency, number>>;
  activeCurrencies: Currency[];
  hasMixedCurrencies: boolean;
  breakdownLabel: string;
}

export function computeCurrencyBreakdown<T>(
  items: T[],
  getCurrency: (item: T) => Currency | string | undefined,
  getAmount: (item: T) => number,
  fxRates?: Partial<Record<Currency, number>>
): CurrencyBreakdownResult {
  const byCurrency: Partial<Record<Currency, number>> = {};
  let baseInrTotal = 0;

  for (const item of items) {
    const rawCode = String(getCurrency(item) || 'INR').trim().toUpperCase() as Currency;
    const code: Currency = SUPPORTED_CURRENCIES.includes(rawCode) ? rawCode : 'INR';
    const amt = Number(getAmount(item)) || 0;
    if (!Number.isFinite(amt)) continue;
    byCurrency[code] = (byCurrency[code] || 0) + amt;
    baseInrTotal += convertToBaseInr(amt, code, fxRates);
  }

  const activeCurrencies = (Object.keys(byCurrency) as Currency[]).filter(
    (c) => Math.abs(byCurrency[c] || 0) > 0
  );
  const hasMixedCurrencies =
    activeCurrencies.length > 1 || (activeCurrencies.length === 1 && activeCurrencies[0] !== 'INR');

  const breakdownLabel = activeCurrencies
    .map((c) => `${c}: ${formatCurrencyAmount(byCurrency[c] || 0, c)}`)
    .join(' · ');

  return {
    baseInrTotal: Math.round(baseInrTotal),
    byCurrency,
    activeCurrencies,
    hasMixedCurrencies,
    breakdownLabel,
  };
}

export interface PlainDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

/**
 * Location-agnostic calendar date parser using Temporal.PlainDate when available
 * with a deterministic regex fallback so YYYY-MM-DD strings never drift across UTC timezones.
 */
export function parsePlainDateParts(dateStr?: string | Date | null): PlainDateParts | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) {
    if (Number.isNaN(dateStr.getTime())) return null;
    return {
      year: dateStr.getFullYear(),
      month: dateStr.getMonth() + 1,
      day: dateStr.getDate(),
    };
  }

  const raw = String(dateStr).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const maybeTemporal = (globalThis as { Temporal?: { PlainDate?: { from: (s: string) => PlainDateParts } } }).Temporal?.PlainDate;
    if (maybeTemporal) {
      try {
        const plain = maybeTemporal.from(`${match[1]}-${match[2]}-${match[3]}`);
        return { year: plain.year, month: plain.month, day: plain.day };
      } catch {
        // Fallback below
      }
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth() + 1,
    day: parsed.getDate(),
  };
}

export function formatPlainDateKey(parts: PlainDateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function getTodayLocalKey(refDate = new Date()): string {
  const parts = parsePlainDateParts(refDate);
  return parts ? formatPlainDateKey(parts) : new Date().toISOString().slice(0, 10);
}

export function toLocalDateKey(dateInput?: string | Date | null): string {
  const parts = parsePlainDateParts(dateInput);
  return parts ? formatPlainDateKey(parts) : '';
}

export function diffCalendarDays(targetDateStr?: string | null, refDate = new Date()): number | null {
  const target = parsePlainDateParts(targetDateStr);
  const today = parsePlainDateParts(refDate);
  if (!target || !today) return null;
  const targetUtc = Date.UTC(target.year, target.month - 1, target.day);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  return Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function getCalendarQuarterBounds(refDate = new Date()): {
  quarter: number;
  startKey: string;
  endKey: string;
  label: string;
} {
  const today = parsePlainDateParts(refDate) || { year: refDate.getFullYear(), month: refDate.getMonth() + 1, day: refDate.getDate() };
  const quarter = Math.floor((today.month - 1) / 3) + 1;
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const endDay = new Date(today.year, endMonth, 0).getDate();
  return {
    quarter,
    startKey: formatPlainDateKey({ year: today.year, month: startMonth, day: 1 }),
    endKey: formatPlainDateKey({ year: today.year, month: endMonth, day: endDay }),
    label: `Q${quarter} ${today.year}`,
  };
}

/**
 * Unified Project Progress Calculator used identically across Projects, Dashboard, Clients & Analytics.
 */
export function computeProjectProgress(
  project: Pick<Project, 'status' | 'progress'> & { milestones?: Pick<ProjectMilestone, 'status' | 'progress'>[] }
): number {
  if (!project) return 0;
  if (project.status === 'COMPLETED') return 100;
  const milestones = Array.isArray(project.milestones) ? project.milestones : [];
  if (milestones.length > 0) {
    const sum = milestones.reduce((acc, m) => {
      if (m.status === 'Completed') return acc + 100;
      const pct = Number(m.progress ?? 0);
      return acc + Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
    }, 0);
    return Math.round(sum / milestones.length);
  }
  const manual = Number(project.progress ?? 0);
  return Math.max(0, Math.min(100, Math.round(Number.isFinite(manual) ? manual : 0)));
}

export function isCollectibleInvoice(invoice: { status?: string; documentKind?: string }): boolean {
  if (!invoice) return false;
  if (invoice.documentKind === 'Credit Note') return false;
  return invoice.status !== 'Draft' && invoice.status !== 'Cancelled';
}

export function getAttachmentKind(urlOrName?: string | null): 'image' | 'pdf' | 'document' {
  const val = String(urlOrName || '').trim().toLowerCase();
  if (!val) return 'document';
  if (val.startsWith('data:image/') && !val.startsWith('data:image/svg')) return 'image';
  if (val.startsWith('data:application/pdf')) return 'pdf';
  const cleanPath = val.split('?')[0].split('#')[0];
  if (/\.(png|jpe?g|webp|gif|avif)$/i.test(cleanPath)) return 'image';
  if (/\.pdf$/i.test(cleanPath)) return 'pdf';
  return 'document';
}

export function sanitizeSafeUrl(url?: string | null): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '#';
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html') || lower.startsWith('data:image/svg')) {
    return '#';
  }
  return trimmed;
}
