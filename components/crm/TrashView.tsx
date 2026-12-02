import React, { useState, useEffect, useCallback } from 'react';
import { Trash2, RotateCcw, Search, RefreshCw, AlertTriangle, ShieldAlert } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { toast } from '../../lib/toastStore';
import { useCrmStore } from '../../lib/crmStore';
import { CustomSelect } from '../ui/CustomSelect';
import { NativeModal } from '../ui/NativeModal';

interface TrashItem {
  id: string;
  module: string;
  tableName: string;
  title: string;
  subtitle: string;
  deletedAt: string;
  createdAt?: string | null;
}

interface TrashViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate?: (route: string, entityId?: string) => void;
}

export const TrashView: React.FC<TrashViewProps> = ({ store }) => {
  const { currentUser, refreshFromCloud } = store;
  const isSuperAdmin = currentUser?.role === 'Super Admin';

  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<TrashItem | null>(null);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (moduleFilter && moduleFilter !== 'all') params.set('module', moduleFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      const qs = params.toString();
      const res = await apiClient.get<any>(`/crm/trash${qs ? `?${qs}` : ''}`);
      const list = (res as any)?.items || res?.data?.items || [];
      setItems(Array.isArray(list) ? list : []);
    } catch (err: any) {
      toast.error('Trash Load Failed', err?.message || 'Could not load soft-deleted records.');
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, searchQuery]);

  useEffect(() => {
    loadTrash();
  }, [loadTrash]);

  const handleRestore = async (item: TrashItem) => {
    setBusyId(item.id);
    try {
      const res = await apiClient.post<any>(`/crm/${item.module}/restore/${encodeURIComponent(item.id)}`, {});
      if (!res?.success) {
        toast.error('Restore Failed', (res as any)?.error || 'Could not restore record.');
        return;
      }
      setItems((prev) => prev.filter((x) => !(x.id === item.id && x.tableName === item.tableName)));
      toast.success('Record Restored', `"${item.title}" has been restored from Trash.`);
      refreshFromCloud(false);
    } catch (err: any) {
      toast.error('Restore Error', err?.message || 'Unable to restore item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPurge = async () => {
    if (!purgeTarget) return;
    setBusyId(purgeTarget.id);
    try {
      const res = await apiClient.delete<any>(`/crm/${purgeTarget.module}/purge/${encodeURIComponent(purgeTarget.id)}`);
      if (!res?.success) {
        toast.error('Purge Failed', (res as any)?.error || 'Could not permanently delete record.');
        return;
      }
      setItems((prev) => prev.filter((x) => !(x.id === purgeTarget.id && x.tableName === purgeTarget.tableName)));
      toast.warning('Permanently Purged', `"${purgeTarget.title}" removed permanently from MySQL.`);
      setPurgeTarget(null);
    } catch (err: any) {
      toast.error('Purge Error', err?.message || 'Unable to purge item.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2.5 tracking-tight">
            <Trash2 size={22} className="text-rose-600" />
            Trash &amp; Recycle Bin
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Recover accidentally deleted leads, clients, projects, tasks, invoices, documents, and portal records.
          </p>
        </div>
        <button
          type="button"
          onClick={loadTrash}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black text-[#CCFF00] text-xs font-bold hover:bg-gray-900 transition-colors cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh Trash ({items.length})
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-3 text-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search deleted items by name, invoice #, or module..."
            aria-label="Search trashed items"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-gray-50 border border-gray-200 outline-none focus:ring-2 focus:ring-black/15"
          />
        </div>
        <CustomSelect
          value={moduleFilter}
          onChange={setModuleFilter}
          ariaLabel="Filter trash by module"
          className="min-w-[180px]"
          triggerClassName="bg-gray-50 border-gray-200 text-xs py-2"
          options={[
            { value: 'all', label: 'All CRM Modules' },
            { value: 'leads', label: 'Leads' },
            { value: 'clients', label: 'Clients' },
            { value: 'projects', label: 'Projects' },
            { value: 'tasks', label: 'Tasks' },
            { value: 'invoices', label: 'Invoices' },
            { value: 'quotations', label: 'Quotations' },
            { value: 'expenses', label: 'Expenses' },
            { value: 'agreements', label: 'Agreements' },
            { value: 'documents', label: 'Documents' },
            { value: 'issues', label: 'QA Issues' },
            { value: 'partners', label: 'Partners' },
            { value: 'events', label: 'Calendar Events' },
            { value: 'credentials', label: 'Vault Keys' }
          ]}
        />
      </div>

      {/* Responsive Table */}
      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="responsive-table overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-5">Record</th>
                <th className="py-3.5 px-4">Module</th>
                <th className="py-3.5 px-4">Details</th>
                <th className="py-3.5 px-4">Deleted At</th>
                <th className="py-3.5 px-5 text-right">Recovery Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-gray-400">
                    Scanning Trash across MySQL tables...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-14 text-center text-gray-400">
                    <Trash2 size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="font-semibold text-gray-600">Recycle Bin is empty</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">Soft-deleted CRM records will appear here for safe restoration.</p>
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={`${item.tableName}:${item.id}`} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-3.5 px-5 font-bold text-gray-900">
                      {item.title}
                      <span className="block text-[10px] font-mono text-gray-400">{item.id}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-bold uppercase text-[10px]">
                        {item.module}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-gray-600">{item.subtitle || '—'}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-gray-500">
                      {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleRestore(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw size={12} /> Restore
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => setPurgeTarget(item)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 size={12} /> Purge
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Permanent Purge Confirmation */}
      {purgeTarget && (
        <NativeModal
          isOpen={Boolean(purgeTarget)}
          onClose={() => setPurgeTarget(null)}
          titleId="purge-trash-title"
          backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
        >
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert size={22} />
            </div>
            <div>
              <h3 id="purge-trash-title" className="font-extrabold text-base text-gray-900">Permanently Purge Record?</h3>
              <p className="text-xs text-gray-500 mt-1">
                This will permanently erase <strong>{purgeTarget.title}</strong> ({purgeTarget.module}) from MySQL. This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === purgeTarget.id}
                onClick={handleConfirmPurge}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <AlertTriangle size={13} /> Purge Forever
              </button>
            </div>
          </div>
        </NativeModal>
      )}
    </div>
  );
};
