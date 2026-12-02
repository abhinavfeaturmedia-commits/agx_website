import React, { useState, useMemo } from 'react';
import { UploadCloud, X, CheckCircle2, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { exportService } from '../../lib/exportService';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';

export type CsvImportEntity = 'leads' | 'clients' | 'expenses';

interface CsvFieldSpec {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
}

const ENTITY_FIELDS: Record<CsvImportEntity, CsvFieldSpec[]> = {
  leads: [
    { key: 'name', label: 'Contact Name', required: true, aliases: ['name', 'full name', 'contact', 'lead name'] },
    { key: 'company', label: 'Company', aliases: ['company', 'business', 'organization', 'account'] },
    { key: 'email', label: 'Email', aliases: ['email', 'email address', 'work email'] },
    { key: 'phone', label: 'Phone', aliases: ['phone', 'mobile', 'phone number', 'whatsapp'] },
    { key: 'interestedService', label: 'Service', aliases: ['service', 'interested service', 'product', 'category'] },
    { key: 'estimatedDealValue', label: 'Deal Value', aliases: ['deal value', 'value', 'amount', 'budget', 'estimated deal value'] },
    { key: 'location', label: 'Location / City', aliases: ['location', 'city', 'address'] },
    { key: 'source', label: 'Source', aliases: ['source', 'lead source', 'channel'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description', 'comments'] }
  ],
  clients: [
    { key: 'company', label: 'Company Name', required: true, aliases: ['company', 'company name', 'business', 'organization'] },
    { key: 'name', label: 'Primary Contact', aliases: ['name', 'contact', 'full name', 'client name'] },
    { key: 'email', label: 'Email', aliases: ['email', 'email address'] },
    { key: 'phone', label: 'Phone', aliases: ['phone', 'mobile', 'phone number'] },
    { key: 'industry', label: 'Industry', aliases: ['industry', 'sector', 'category'] },
    { key: 'gstTaxId', label: 'GSTIN / Tax ID', aliases: ['gstin', 'gst', 'tax id', 'gsttaxid'] },
    { key: 'totalValue', label: 'Contract Value', aliases: ['contract value', 'total value', 'value', 'amount'] },
    { key: 'address', label: 'Address', aliases: ['address', 'city', 'location'] }
  ],
  expenses: [
    { key: 'description', label: 'Description', required: true, aliases: ['description', 'expense', 'item', 'title'] },
    { key: 'category', label: 'Category', aliases: ['category', 'type'] },
    { key: 'vendor', label: 'Vendor', aliases: ['vendor', 'merchant', 'payee'] },
    { key: 'amount', label: 'Amount (INR)', required: true, aliases: ['amount', 'total', 'cost', 'price'] },
    { key: 'expenseDate', label: 'Expense Date (YYYY-MM-DD)', aliases: ['date', 'expense date', 'expensedate'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] }
  ]
};

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: CsvImportEntity;
  existingRecords: Array<{ email?: string; phone?: string; description?: string; company?: string; name?: string; amount?: number; expenseDate?: string }>;
  onImportRows: (rows: Record<string, string>[]) => Promise<void> | void;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  entityType,
  existingRecords,
  onImportRows
}) => {
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [fileName, setFileName] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  const fieldSpecs = ENTITY_FIELDS[entityType];

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const parsed = exportService.parseCsv(text);
    if (!parsed || parsed.length === 0) {
      toast.warning('Empty CSV', 'No rows detected in the uploaded CSV file.');
      setRawRows([]);
      setHeaders([]);
      return;
    }
    const cols = Object.keys(parsed[0] || {});
    setHeaders(cols);
    setRawRows(parsed);

    const autoMap: Record<string, string> = {};
    for (const spec of fieldSpecs) {
      const match = cols.find((h) => {
        const lower = h.trim().toLowerCase();
        return spec.key.toLowerCase() === lower || spec.aliases.includes(lower);
      });
      if (match) autoMap[spec.key] = match;
    }
    setMapping(autoMap);
  };

  const existingFingerprints = useMemo(() => {
    const emails = new Set<string>();
    const phones = new Set<string>();
    const expKeys = new Set<string>();
    for (const r of existingRecords || []) {
      if (r.email) emails.add(r.email.trim().toLowerCase());
      if (r.phone) {
        const digits = r.phone.replace(/\D/g, '');
        if (digits.length >= 7) phones.add(digits.slice(-10));
      }
      if (entityType === 'expenses' && r.description) {
        expKeys.add(`${r.description.trim().toLowerCase()}|${Number(r.amount) || 0}|${r.expenseDate || ''}`);
      }
    }
    return { emails, phones, expKeys };
  }, [existingRecords, entityType]);

  const mappedPreview = useMemo(() => {
    return rawRows.map((row, idx) => {
      const record: Record<string, string> = {};
      for (const spec of fieldSpecs) {
        const col = mapping[spec.key];
        if (col && row[col] !== undefined) {
          record[spec.key] = String(row[col]).trim();
        }
      }
      const emailLower = (record.email || '').toLowerCase();
      const phoneDigits = (record.phone || '').replace(/\D/g, '').slice(-10);
      const expKey = entityType === 'expenses'
        ? `${(record.description || '').toLowerCase()}|${Number(record.amount) || 0}|${record.expenseDate || ''}`
        : '';

      const isDuplicate =
        (Boolean(emailLower) && existingFingerprints.emails.has(emailLower)) ||
        (phoneDigits.length >= 7 && existingFingerprints.phones.has(phoneDigits)) ||
        (Boolean(expKey) && existingFingerprints.expKeys.has(expKey));

      return { idx, record, isDuplicate };
    });
  }, [rawRows, mapping, fieldSpecs, existingFingerprints, entityType]);

  const duplicateCount = mappedPreview.filter((r) => r.isDuplicate).length;
  const readyRows = mappedPreview.filter((r) => !skipDuplicates || !r.isDuplicate).map((r) => r.record);

  const handleConfirmImport = async () => {
    if (readyRows.length === 0) {
      toast.warning('Nothing to Import', 'All rows were skipped or empty.');
      return;
    }
    setBusy(true);
    try {
      await onImportRows(readyRows);
      toast.success('CSV Import Complete', `Imported ${readyRows.length} ${entityType} record(s).`);
      setRawRows([]);
      setHeaders([]);
      setFileName('');
      onClose();
    } catch (err: any) {
      toast.error('Import Failed', err?.message || 'Could not import CSV rows.');
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="csv-import-title"
      className="bg-white rounded-3xl p-6 max-w-3xl w-full shadow-2xl border border-gray-100 max-h-[88dvh] overflow-y-auto space-y-5"
    >
      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#CCFF00] text-black flex items-center justify-center">
            <FileSpreadsheet size={18} />
          </div>
          <div>
            <h3 id="csv-import-title" className="font-extrabold text-base text-gray-900 capitalize">
              Import {entityType} from CSV
            </h3>
            <p className="text-[11px] text-gray-500">Auto-maps columns &amp; detects duplicate emails, phones, or entries before saving</p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close CSV importer" className="p-1.5 rounded-full hover:bg-gray-100 cursor-pointer">
          <X size={16} />
        </button>
      </div>

      <label className="block border-2 border-dashed border-gray-200 hover:border-black rounded-2xl p-6 text-center cursor-pointer bg-gray-50/70 transition-colors">
        <UploadCloud size={26} className="mx-auto text-gray-400 mb-2" />
        <span className="text-xs font-bold text-gray-800 block">
          {fileName ? `Loaded: ${fileName} (${rawRows.length} rows)` : 'Click to choose a .csv file to import'}
        </span>
        <span className="text-[10px] text-gray-400 block mt-0.5">Standard UTF-8 CSV with header row</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
          className="sr-only"
        />
      </label>

      {headers.length > 0 && (
        <>
          <div className="space-y-2">
            <h4 className="text-xs font-extrabold text-gray-800 uppercase tracking-wider">Column Mapping</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {fieldSpecs.map((spec) => (
                <div key={spec.key} className="bg-gray-50 p-2.5 rounded-xl border border-gray-100">
                  <label className="block font-bold text-gray-700 mb-1 text-[11px]">
                    {spec.label} {spec.required && <span className="text-rose-600">*</span>}
                  </label>
                  <select
                    value={mapping[spec.key] || ''}
                    onChange={(e) => setMapping((prev) => ({ ...prev, [spec.key]: e.target.value }))}
                    className="w-full p-1.5 rounded-lg bg-white border border-gray-200 text-xs outline-none"
                  >
                    <option value="">-- Skip field --</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
            <div className="flex items-center gap-2 text-amber-900 font-semibold">
              {duplicateCount > 0 ? <AlertTriangle size={14} className="text-amber-600" /> : <CheckCircle2 size={14} className="text-emerald-600" />}
              <span>
                {duplicateCount > 0
                  ? `${duplicateCount} duplicate row(s) detected matching existing CRM records.`
                  : 'Zero duplicates detected against existing CRM records.'}
              </span>
            </div>
            <label className="inline-flex items-center gap-1.5 font-bold text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
                className="accent-black cursor-pointer"
              />
              <span>Skip duplicates automatically</span>
            </label>
          </div>

          <div className="responsive-table overflow-x-auto max-h-48 border border-gray-100 rounded-2xl">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-gray-50 text-gray-500 font-bold uppercase sticky top-0">
                <tr>
                  <th className="py-2 px-3">Row</th>
                  <th className="py-2 px-3">Status</th>
                  {fieldSpecs.slice(0, 4).map((s) => (
                    <th key={s.key} className="py-2 px-3">{s.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {mappedPreview.slice(0, 15).map((item) => (
                  <tr key={item.idx} className={item.isDuplicate ? 'bg-amber-50/50 text-gray-400' : ''}>
                    <td className="py-1.5 px-3 font-mono">{item.idx + 1}</td>
                    <td className="py-1.5 px-3 font-bold">
                      {item.isDuplicate ? (
                        <span className="text-amber-700">{skipDuplicates ? 'Skip (Dup)' : 'Import (Dup)'}</span>
                      ) : (
                        <span className="text-emerald-700">Ready</span>
                      )}
                    </td>
                    {fieldSpecs.slice(0, 4).map((s) => (
                      <td key={s.key} className="py-1.5 px-3 truncate max-w-[140px]">{item.record[s.key] || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer">
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || readyRows.length === 0}
          onClick={handleConfirmImport}
          className="px-5 py-2 rounded-xl bg-black text-[#CCFF00] text-xs font-bold hover:bg-gray-900 disabled:opacity-40 cursor-pointer"
        >
          {busy ? 'Importing...' : `Import ${readyRows.length} Record(s)`}
        </button>
      </div>
    </NativeModal>
  );
};
