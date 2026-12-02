import React, { useState, useEffect } from 'react';
import { Building2, IndianRupee, Landmark, Globe, Check, RotateCcw } from 'lucide-react';
import { CompanySettings, Currency } from '../../types/crm';
import { DEFAULT_COMPANY_SETTINGS } from '../../lib/crmHelpers';
import { toast } from '../../lib/toastStore';

interface CompanySettingsSectionProps {
  companySettings: CompanySettings;
  onSave: (updates: Partial<CompanySettings>) => void;
  canEdit?: boolean;
}

export const CompanySettingsSection: React.FC<CompanySettingsSectionProps> = ({
  companySettings,
  onSave,
  canEdit = true
}) => {
  const [form, setForm] = useState<CompanySettings>({ ...companySettings });

  useEffect(() => {
    setForm({
      ...companySettings,
      fxRates: { ...DEFAULT_COMPANY_SETTINGS.fxRates, ...(companySettings.fxRates || {}) }
    });
  }, [companySettings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      toast.error('Read-Only Access', 'Only administrators can update organization billing settings.');
      return;
    }
    onSave(form);
    toast.success('Company & Billing Saved', 'Organization details, prefixes, and FX rates persisted to MySQL.');
  };

  const handleResetDefaults = () => {
    setForm({ ...DEFAULT_COMPANY_SETTINGS });
    if (canEdit) {
      onSave(DEFAULT_COMPANY_SETTINGS);
      toast.info('Defaults Restored', 'Company settings reverted to default AGX legal/billing configuration.');
    }
  };

  const setFxRate = (cur: Currency, val: string) => {
    const num = Math.max(0.01, Number(val) || 1);
    setForm((prev) => ({
      ...prev,
      fxRates: { ...(prev.fxRates || DEFAULT_COMPANY_SETTINGS.fxRates), [cur]: num }
    }));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Legal & Tax Identity */}
      <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Building2 size={18} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-gray-900">Legal Identity &amp; Tax Registration</h3>
              <p className="text-[11px] text-gray-500">Printed dynamically on invoices, quotations, and commercial PDFs</p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer"
            >
              <RotateCcw size={12} /> Reset Defaults
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Registered Legal Entity</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={form.legalEntity}
              onChange={(e) => setForm({ ...form, legalEntity: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Display Brand Name</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value, enterpriseName: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tagline / Subtitle</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">GSTIN</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">PAN Number</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.pan}
              onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Default HSN / SAC Code</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.hsnDefault}
              onChange={(e) => setForm({ ...form, hsnDefault: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-bold text-gray-700 mb-1">Registered Office Address</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Website</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none focus:ring-2 focus:ring-black/15"
            />
          </div>
        </div>
      </div>

      {/* Bank Settlement & Document Prefixes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 border-b border-gray-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Landmark size={18} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-gray-900">Bank Account &amp; UPI Remittance</h3>
              <p className="text-[11px] text-gray-500">Shown on invoices &amp; copyable payment instructions</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Bank Name</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Account Holder Name</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.accountHolderName}
                onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Account Number</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">IFSC Code</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.ifsc}
                onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">UPI ID (VPA)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.upiId}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Authorized Signatory</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.signatoryName}
                onChange={(e) => setForm({ ...form, signatoryName: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Billing Defaults & Multi-Currency FX */}
        <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 border-b border-gray-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <IndianRupee size={18} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-gray-900">Prefixes, GST &amp; Currency FX Rates</h3>
              <p className="text-[11px] text-gray-500">Controls KPI base-INR rollups across multi-currency invoices</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Invoice Prefix</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.invoicePrefix}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Quotation Prefix</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.quotationPrefix}
                onChange={(e) => setForm({ ...form, quotationPrefix: e.target.value.toUpperCase() })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-mono outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Default GST Rate (%)</label>
              <select
                disabled={!canEdit}
                value={form.defaultTaxRate}
                onChange={(e) => setForm({ ...form, defaultTaxRate: Number(e.target.value) })}
                className="w-full p-2.5 rounded-xl bg-gray-50 border border-gray-200 font-bold outline-none"
              >
                <option value={0}>0% (Exempt)</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100">
            <span className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-2">
              <Globe size={13} className="text-indigo-600" /> Exchange Rates to Base Currency (1 unit &rarr; INR)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {(['USD', 'EUR', 'GBP', 'AED'] as Currency[]).map((cur) => (
                <div key={cur}>
                  <label className="block font-mono text-[10px] font-bold text-gray-500 mb-1">1 {cur} in INR</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    disabled={!canEdit}
                    value={form.fxRates?.[cur] ?? DEFAULT_COMPANY_SETTINGS.fxRates[cur]}
                    onChange={(e) => setFxRate(cur, e.target.value)}
                    className="w-full p-2 rounded-xl bg-gray-50 border border-gray-200 font-mono font-bold outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-black text-[#CCFF00] font-bold text-xs hover:bg-gray-900 shadow-lg cursor-pointer"
          >
            <Check size={14} /> Save Organization Settings to MySQL
          </button>
        </div>
      )}
    </form>
  );
};
