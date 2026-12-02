// Data Export & Dynamic Invoice & Quotation PDF Generator Service
import { Invoice, Quotation, Partner, PartnerPayout } from '../types/crm';
import { renderInvoiceHtml, renderQuotationHtml, renderPartnerPayoutVoucherHtml } from './pdfTemplates';

/**
 * Universal print handler that handles both popups and blocked-popup iframe fallbacks
 */
function printHtmlDocument(htmlContent: string): void {
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
    return;
  }

  // Fallback: If browser popup blocker intercepts window.open, print via background iframe
  const printFrame = document.createElement('iframe');
  printFrame.style.position = 'fixed';
  printFrame.style.right = '0';
  printFrame.style.bottom = '0';
  printFrame.style.width = '0';
  printFrame.style.height = '0';
  printFrame.style.border = '0';
  document.body.appendChild(printFrame);

  const doc = printFrame.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(htmlContent);
    doc.close();
    setTimeout(() => {
      printFrame.contentWindow?.focus();
      if (!htmlContent.includes('window.print(')) {
        printFrame.contentWindow?.print();
      }
      setTimeout(() => {
        if (printFrame.parentNode) {
          document.body.removeChild(printFrame);
        }
      }, 2000);
    }, 500);
  }
}

export const exportService = {
  // Generate & Print/Download Professional AGX Invoice PDF (GST Tax Invoice or Non-GST Commercial Invoice)
  generateInvoicePdf(invoice: Invoice, clientGstin?: string) {
    const html = renderInvoiceHtml(invoice, clientGstin);
    printHtmlDocument(html);
  },

  // Generate & Print/Download Professional AGX Quotation / Commercial Proposal PDF
  generateQuotationPdf(quotation: Quotation) {
    const html = renderQuotationHtml(quotation);
    printHtmlDocument(html);
  },

  // Generate & Print/Download Official AGX Partner Commission Payout Voucher & Tax Receipt PDF
  generatePartnerPayoutVoucherPdf(payout: PartnerPayout, partner: Partner) {
    const html = renderPartnerPayoutVoucherHtml(payout, partner);
    printHtmlDocument(html);
  },

  // Export array to CSV (supports both (filename, rows) and (rows, filename))
  exportToCsv(arg1: string | object[], arg2?: object[] | string) {
    let filename = 'agx-crm-export.csv';
    let rows: object[] = [];

    if (typeof arg1 === 'string' && Array.isArray(arg2)) {
      filename = arg1;
      rows = arg2;
    } else if (Array.isArray(arg1)) {
      rows = arg1;
      if (typeof arg2 === 'string') filename = arg2;
    }

    if (!rows || rows.length === 0) return;
    const headers = Object.keys(rows[0]);
    const csvContent = [
      headers.join(','),
      ...rows.map(row => 
        headers.map(header => {
          const val = (row as any)[header];
          if (val === null || val === undefined) return '""';
          const escaped = String(val).replace(/"/g, '""');
          return `"${escaped}"`;
        }).join(',')
      )
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
    link.click();
  },

  // Parse CSV string into array of objects (RFC-4180 compliant quoted field handling)
  parseCsv(text: string): Record<string, string>[] {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let inQuotes = false;
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!normalized) return [];

    for (let i = 0; i < normalized.length; i++) {
      const char = normalized[i];
      if (inQuotes) {
        if (char === '"') {
          if (normalized[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          currentField += char;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
        } else if (char === ',') {
          currentRow.push(currentField.trim());
          currentField = '';
        } else if (char === '\n') {
          currentRow.push(currentField.trim());
          if (currentRow.some(cell => cell.length > 0)) rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else {
          currentField += char;
        }
      }
    }
    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField.trim());
      if (currentRow.some(cell => cell.length > 0)) rows.push(currentRow);
    }

    if (rows.length < 2) return [];
    const headers = rows[0].map(h => h.trim());
    return rows.slice(1).map(values => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = (values[i] || '').trim();
      });
      return obj;
    });
  },

  exportGstr1Csv(
    invoices: Array<{
      invoiceNumber: string;
      issueDate: string;
      clientName: string;
      clientGstin?: string;
      hsnSacCode?: string;
      currency?: string;
      subtotal: number;
      taxRate?: number;
      tax: number;
      cgst?: number;
      sgst?: number;
      igst?: number;
      total: number;
      isGst?: boolean;
      status: string;
    }>,
    filename = 'agx_gstr1_sales_register'
  ) {
    const gstInvoices = (invoices || []).filter((inv) => inv.status !== 'Draft' && inv.status !== 'Cancelled');
    this.exportToCsv(filename, gstInvoices.map((inv) => ({
      InvoiceNumber: inv.invoiceNumber,
      InvoiceDate: inv.issueDate,
      CustomerName: inv.clientName,
      CustomerGSTIN: inv.clientGstin || 'UNREGISTERED',
      SupplyType: inv.clientGstin ? 'B2B' : 'B2C',
      HSN_SAC: inv.hsnSacCode || '998313',
      Currency: inv.currency || 'INR',
      TaxableValue: Number(inv.subtotal || 0).toFixed(2),
      TaxRatePercent: inv.isGst !== false ? (inv.taxRate ?? 18) : 0,
      CGST: Number(inv.cgst || 0).toFixed(2),
      SGST: Number(inv.sgst || 0).toFixed(2),
      IGST: Number(inv.igst || 0).toFixed(2),
      TotalTax: Number(inv.tax || 0).toFixed(2),
      InvoiceTotal: Number(inv.total || 0).toFixed(2),
      Status: inv.status
    })));
  },

  exportTds194hCsv(
    payouts: Array<{
      id: string;
      voucherNumber?: string;
      partnerName: string;
      panTaxId?: string;
      payoutDate: string;
      amount: number;
      tdsRate?: number;
      tdsAmount?: number;
      netDisbursed?: number;
      payoutMethod: string;
      utrNumber?: string;
      transactionId?: string;
      status: string;
    }>,
    filename = 'agx_tds_194h_register'
  ) {
    this.exportToCsv(filename, (payouts || []).map((p) => {
      const gross = Number(p.amount || 0);
      const rate = p.tdsRate !== undefined ? Number(p.tdsRate) : 0.05;
      const tds = p.tdsAmount !== undefined ? Number(p.tdsAmount) : Math.round(gross * rate);
      const net = p.netDisbursed !== undefined ? Number(p.netDisbursed) : Math.max(0, gross - tds);
      return {
        Section: '194H (Commission/Brokerage)',
        VoucherNo: p.voucherNumber || p.id.slice(0, 8),
        PayoutDate: p.payoutDate,
        PartnerName: p.partnerName,
        PAN: p.panTaxId || 'MISSING_PAN',
        GrossCommissionINR: gross.toFixed(2),
        TDSRatePercent: `${Math.round(rate * 100)}%`,
        TDSDeductedINR: tds.toFixed(2),
        NetPaidINR: net.toFixed(2),
        Method: p.payoutMethod,
        UTR_Ref: p.utrNumber || p.transactionId || 'PENDING',
        Status: p.status
      };
    }));
  },

  exportCalendarIcs(
    events: Array<{
      id: string;
      title: string;
      eventType?: string;
      startTime: string;
      endTime?: string;
      location?: string;
      notes?: string;
    }>,
    filename = 'agx_operations_calendar'
  ) {
    const formatUtc = (iso: string) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '20260101T090000Z';
      return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    };
    const esc = (s: string) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AGX Business OS//CRM Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    for (const ev of events || []) {
      const start = formatUtc(ev.startTime);
      const end = ev.endTime ? formatUtc(ev.endTime) : formatUtc(new Date(new Date(ev.startTime).getTime() + 45 * 60 * 1000).toISOString());
      lines.push(
        'BEGIN:VEVENT',
        `UID:${ev.id}@agxperience.com`,
        `DTSTAMP:${formatUtc(new Date().toISOString())}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        `SUMMARY:${esc(`[${ev.eventType || 'Event'}] ${ev.title}`)}`,
        ev.location ? `LOCATION:${esc(ev.location)}` : '',
        ev.notes ? `DESCRIPTION:${esc(ev.notes)}` : '',
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.filter(Boolean).join('\r\n')], { type: 'text/calendar;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
    link.click();
  }
};
