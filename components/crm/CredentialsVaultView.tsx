import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Key, Shield, Plus, Search, Eye, EyeOff, Copy, Check, Lock, Unlock,
  AlertTriangle, ExternalLink, X, Sparkles, Edit3, Trash2, Download,
  Layers, Users, Briefcase, Clock, FileText, CheckCircle2, ArrowRight, RefreshCw
} from 'lucide-react';
import { CredentialVaultItem, UserRole } from '../../types/crm';

function generateStrongSecret(length = 20): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_+=';
  const buf = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i += 1) buf[i] = Math.floor(Math.random() * charset.length);
  }
  return Array.from(buf, (n) => charset[n % charset.length]).join('');
}

function getRotationStatus(cred: CredentialVaultItem): { ageDays: number; thresholdDays: number; isDue: boolean } {
  const thresholdDays = cred.rotationReminderDays || 90;
  const ref = cred.lastRotatedAt || cred.updatedAt || cred.createdAt;
  const d = ref ? new Date(ref) : null;
  const ageDays = d && !Number.isNaN(d.getTime()) ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000)) : 0;
  return { ageDays, thresholdDays, isDue: ageDays >= thresholdDays };
}
import { useCrmStore } from '../../lib/crmStore';
import { exportService } from '../../lib/exportService';
import { toast } from '../../lib/toastStore';
import { cryptoService } from '../../lib/cryptoService';
import { apiClient } from '../../lib/apiClient';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';

interface CredentialsVaultViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate: (route: string, entityId?: string) => void;
  initialSelectedId?: string;
}

const ALL_ROLES: UserRole[] = [
  'Super Admin',
  'Admin',
  'Project Manager',
  'Developer',
  'Sales Manager',
  'Sales Executive',
  'Accountant'
];

export const CredentialsVaultView: React.FC<CredentialsVaultViewProps> = ({ store, onNavigate, initialSelectedId }) => {
  const {
    credentials, addCredential, updateCredential, deleteCredential,
    revealCredentialSecret, clients, projects,
    currentUser, canAccessCredentials
  } = store;

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientFilter, setSelectedClientFilter] = useState<string>('All');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'recent' | 'platform' | 'client'>('recent');

  const [revealedIds, setRevealedIds] = useState<{ [key: string]: boolean }>({});
  const [revealTimers, setRevealTimers] = useState<{ [key: string]: number }>({});
  const [decryptedValues, setDecryptedValues] = useState<{ [key: string]: { password?: string; apiKey?: string } }>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [showAddApiKey, setShowAddApiKey] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [showEditApiKey, setShowEditApiKey] = useState(false);

  // Master PIN Challenge & Server-Signed Vault Session (5 minutes validity)
  const [vaultUnlockedUntil, setVaultUnlockedUntil] = useState<number>(0);
  const [vaultRemainingSec, setVaultRemainingSec] = useState<number>(0);
  const [vaultToken, setVaultToken] = useState<string>('');
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinCode, setPinCode] = useState('');
  const [pinError, setPinError] = useState('');
  const [pendingAction, setPendingAction] = useState<
    | { type: 'reveal'; id: string }
    | { type: 'copy'; text: string; id: string; label: string; field?: 'password' | 'apiKey'; credId?: string }
    | { type: 'edit'; cred: CredentialVaultItem }
    | null
  >(null);

  // Edit & Delete states
  const [editingCred, setEditingCred] = useState<CredentialVaultItem | null>(null);
  const [editOriginalCred, setEditOriginalCred] = useState<CredentialVaultItem | null>(null);
  const [editRevealLoaded, setEditRevealLoaded] = useState(true);
  const [credToDelete, setCredToDelete] = useState<CredentialVaultItem | null>(null);

  const [newCred, setNewCred] = useState({
    platformName: '',
    serviceUrl: '',
    username: '',
    passwordEncrypted: '',
    apiKeyEncrypted: '',
    clientId: '',
    clientName: '',
    projectId: '',
    projectName: '',
    environment: 'Production' as 'Production' | 'Staging' | 'Development',
    rotationReminderDays: 90,
    notes: '',
    accessRoles: ['Super Admin', 'Admin', 'Developer'] as UserRole[]
  });

  // Handle Open Add Modal with clean defaults
  const handleOpenAddModal = () => {
    const defaultClient = clients[0];
    const defaultProjects = defaultClient ? projects.filter(p => p.clientId === defaultClient.id) : projects;
    setNewCred({
      platformName: '',
      serviceUrl: '',
      username: '',
      passwordEncrypted: '',
      apiKeyEncrypted: '',
      clientId: defaultClient?.id || '',
      clientName: defaultClient?.company || '',
      projectId: defaultProjects[0]?.id || '',
      projectName: defaultProjects[0]?.name || '',
      environment: 'Production',
      rotationReminderDays: 90,
      notes: '',
      accessRoles: ['Super Admin', 'Admin', 'Developer'] as UserRole[]
    });
    setShowAddPassword(false);
    setShowAddApiKey(false);
    setIsAddModalOpen(true);
  };

  // Auto-filter or open create modal if navigated with entity ID
  useEffect(() => {
    if (initialSelectedId === 'new') {
      handleOpenAddModal();
      onNavigate('vault', undefined);
    } else if (initialSelectedId) {
      const match = credentials.find(c => c.id === initialSelectedId);
      if (match) {
        setSearchQuery(match.platformName);
        onNavigate('vault', undefined);
      }
    }
  }, [initialSelectedId, credentials, clients, projects, onNavigate]);

  // Countdown timer for automatic mask + live 5-min Vault unlock countdown
  useEffect(() => {
    const interval = setInterval(() => {
      if (vaultUnlockedUntil > 0) {
        const rem = Math.max(0, Math.ceil((vaultUnlockedUntil - Date.now()) / 1000));
        setVaultRemainingSec(rem);
        if (rem <= 0) {
          setVaultUnlockedUntil(0);
          setVaultToken('');
          setRevealedIds({});
          setRevealTimers({});
          setDecryptedValues({});
        }
      } else {
        setVaultRemainingSec(0);
      }

      setRevealTimers(prev => {
        const updated = { ...prev };
        let hasChanges = false;
        Object.keys(updated).forEach(id => {
          if (updated[id] > 0) {
            updated[id] -= 1;
            hasChanges = true;
          } else if (updated[id] === 0) {
            delete updated[id];
            setRevealedIds(r => ({ ...r, [id]: false }));
            hasChanges = true;
          }
        });
        return hasChanges ? updated : prev;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [vaultUnlockedUntil]);

  // Vault KPI Metrics
  const vaultMetrics = useMemo(() => {
    const totalSecrets = credentials.length;
    const uniqueClientsCovered = new Set(credentials.map(c => c.clientName).filter(Boolean)).size;
    const apiKeysCount = credentials.filter(c => c.apiKeyEncrypted).length;
    const totalRevealsLogged = Object.keys(revealedIds).filter(k => revealedIds[k]).length;
    const rotationDueCount = credentials.filter(c => getRotationStatus(c).isDue).length;

    return {
      totalSecrets,
      uniqueClientsCovered,
      apiKeysCount,
      totalRevealsLogged,
      rotationDueCount
    };
  }, [credentials, revealedIds]);

  // Dynamic client list for filtering
  const dynamicClients = useMemo(() => {
    const set = new Set<string>();
    clients.forEach(c => set.add(c.company));
    credentials.forEach(c => { if (c.clientName) set.add(c.clientName); });
    return Array.from(set);
  }, [clients, credentials]);

  // Filtered and sorted credentials
  const filteredCredentials = useMemo(() => {
    let result = credentials.filter(c => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        c.platformName.toLowerCase().includes(q) ||
        (c.clientName && c.clientName.toLowerCase().includes(q)) ||
        (c.projectName && c.projectName.toLowerCase().includes(q)) ||
        c.username.toLowerCase().includes(q) ||
        (c.notes && c.notes.toLowerCase().includes(q));

      const matchesClient = selectedClientFilter === 'All' || c.clientName === selectedClientFilter || c.clientId === selectedClientFilter;
      const matchesProject = selectedProjectFilter === 'All' || c.projectId === selectedProjectFilter;

      return matchesSearch && matchesClient && matchesProject;
    });

    return result.sort((a, b) => {
      if (sortBy === 'platform') return a.platformName.localeCompare(b.platformName);
      if (sortBy === 'client') return (a.clientName || '').localeCompare(b.clientName || '');
      return new Date(b.createdAt || '').getTime() - new Date(a.createdAt || '').getTime();
    });
  }, [credentials, searchQuery, selectedClientFilter, selectedProjectFilter, sortBy]);

  if (!canAccessCredentials) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20 bg-white rounded-3xl p-8 border border-gray-100 shadow-sm">
        <Lock size={48} className="text-rose-500 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-gray-900">Secure Vault Restricted</h3>
        <p className="text-xs text-gray-500 mt-2">
          Your role (<strong>{currentUser?.role}</strong>) does not have authorization to access customer infrastructure credentials.
        </p>
      </div>
    );
  }

  const isVaultAuthorized = () => {
    return vaultUnlockedUntil > Date.now() && Boolean(vaultToken);
  };

  const fetchServerRevealedSecret = async (credId: string, tokenOverride?: string): Promise<{ password: string; apiKey: string } | null> => {
    const activeToken = tokenOverride || vaultToken;
    if (!activeToken) return null;
    const res = await apiClient.post<any>(`/crm/credentials/${encodeURIComponent(credId)}/reveal`, {}, {
      'x-vault-token': activeToken
    });
    if (res && res.success) {
      return {
        password: (res as any).password || '',
        apiKey: (res as any).apiKey || ''
      };
    }
    return null;
  };

  const executeReveal = async (id: string, tokenOverride?: string) => {
    const isCurrentlyRevealed = revealedIds[id];
    if (isCurrentlyRevealed) {
      setRevealedIds(prev => ({ ...prev, [id]: false }));
      setRevealTimers(prev => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    } else {
      const cred = credentials.find(c => c.id === id);
      if (cred) {
        const revealed = await fetchServerRevealedSecret(id, tokenOverride);
        if (!revealed) {
          toast.error('Decryption Failed', 'Vault session expired or permission denied.');
          setVaultUnlockedUntil(0);
          setVaultToken('');
          return;
        }
        setDecryptedValues(prev => ({ ...prev, [id]: revealed }));
      }
      setRevealedIds(prev => ({ ...prev, [id]: true }));
      setRevealTimers(prev => ({ ...prev, [id]: 15 }));
      revealCredentialSecret(id);
      toast.info('Vault Secret Revealed', 'Server-decrypted AES-256 secret. Auto-masks in 15 seconds.');
    }
  };

  const executeCopy = async (text: string, id: string, label: string, field?: 'password' | 'apiKey', credId?: string, tokenOverride?: string) => {
    let plain = text;
    if (field && credId) {
      const cached = decryptedValues[credId]?.[field];
      if (cached) {
        plain = cached;
      } else {
        const revealed = await fetchServerRevealedSecret(credId, tokenOverride);
        if (!revealed) {
          toast.error('Copy Failed', 'Could not decrypt secret from server vault.');
          return;
        }
        setDecryptedValues(prev => ({ ...prev, [credId]: revealed }));
        plain = revealed[field] || '';
      }
    }
    navigator.clipboard.writeText(plain);
    setCopiedId(id);
    revealCredentialSecret(credId || id.split('-')[0]);
    toast.success('Copied to Clipboard', `${label} decrypted & copied.`);
    setTimeout(() => setCopiedId(null), 2000);

    setTimeout(() => {
      try {
        navigator.clipboard.writeText('');
      } catch (_) {}
    }, 30000);
  };

  const toggleReveal = async (id: string) => {
    if (revealedIds[id]) {
      executeReveal(id);
      return;
    }
    if (!isVaultAuthorized()) {
      setPendingAction({ type: 'reveal', id });
      setPinCode('');
      setPinError('');
      setShowPinModal(true);
      return;
    }
    executeReveal(id);
  };

  const handleCopy = async (text: string, id: string, label: string, field?: 'password' | 'apiKey', credId?: string) => {
    if (!field && !cryptoService.isEncrypted(text)) {
      executeCopy(text, id, label);
      return;
    }
    if (!isVaultAuthorized()) {
      setPendingAction({ type: 'copy', text, id, label, field, credId });
      setPinCode('');
      setPinError('');
      setShowPinModal(true);
      return;
    }
    executeCopy(text, id, label, field, credId);
  };

  const handleVerifyPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const entered = pinCode.trim();
    if (!entered) {
      setPinError('Please enter your authorization password or Vault PIN.');
      return;
    }

    const res = await apiClient.post<any>('/crm/vault/verify', { passcode: entered });
    if (res && res.success && (res as any).vaultToken) {
      const freshToken = (res as any).vaultToken as string;
      const unlockExpires = Date.now() + (((res as any).expiresInSeconds || 300) * 1000);
      setVaultToken(freshToken);
      setVaultUnlockedUntil(unlockExpires);
      setShowPinModal(false);
      setPinError('');
      toast.success('Vault Session Authorized', 'Master access granted for 5 minutes. Decryption active.');

      if (pendingAction) {
        const action = pendingAction;
        setPendingAction(null);
        if (action.type === 'reveal') {
          await executeReveal(action.id, freshToken);
        } else if (action.type === 'copy') {
          await executeCopy(action.text, action.id, action.label, action.field, action.credId, freshToken);
        } else if (action.type === 'edit') {
          await openEditModalWithToken(action.cred, freshToken);
        }
      }
    } else {
      setPinError(res?.error || 'Incorrect authorization password or Vault PIN.');
    }
  };

  const handleLockVaultNow = () => {
    setVaultUnlockedUntil(0);
    setVaultToken('');
    setRevealedIds({});
    setRevealTimers({});
    setDecryptedValues({});
    toast.info('Vault Locked', 'Master session cleared. All secrets masked.');
  };

  const handleCreateCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCred.platformName.trim()) {
      toast.error('Validation Error', 'Please enter a platform name.');
      return;
    }
    if (!newCred.passwordEncrypted.trim() && !newCred.apiKeyEncrypted.trim()) {
      toast.error('Validation Error', 'Please provide a Secret Password or an API Key.');
      return;
    }
    const cl = clients.find(c => c.id === newCred.clientId);
    const pr = projects.find(p => p.id === newCred.projectId);

    const encryptedPassword = newCred.passwordEncrypted.trim()
      ? await cryptoService.encrypt(newCred.passwordEncrypted.trim())
      : '';
    const encryptedApiKey = newCred.apiKeyEncrypted.trim()
      ? await cryptoService.encrypt(newCred.apiKeyEncrypted.trim())
      : '';

    await addCredential({
      platformName: newCred.platformName.trim(),
      serviceUrl: newCred.serviceUrl.trim() || undefined,
      username: newCred.username.trim(),
      passwordEncrypted: encryptedPassword,
      apiKeyEncrypted: encryptedApiKey || undefined,
      clientId: newCred.clientId || undefined,
      clientName: cl ? cl.company : (newCred.clientId ? newCred.clientName : undefined),
      projectId: newCred.projectId || undefined,
      projectName: pr ? pr.name : (newCred.projectId ? newCred.projectName : undefined),
      notes: newCred.notes.trim() || undefined,
      accessRoles: newCred.accessRoles,
      environment: newCred.environment,
      rotationReminderDays: newCred.rotationReminderDays,
      lastRotatedAt: new Date().toISOString(),
      status: 'Active'
    });
    setIsAddModalOpen(false);
  };

  const openEditModalWithToken = async (cred: CredentialVaultItem, tokenOverride?: string) => {
    const revealed = await fetchServerRevealedSecret(cred.id, tokenOverride);
    const plainPassword = revealed?.password || '';
    const plainApiKey = revealed?.apiKey || '';

    setEditRevealLoaded(Boolean(revealed));
    setEditOriginalCred(cred);
    setShowEditPassword(false);
    setShowEditApiKey(false);
    setEditingCred({
      ...cred,
      passwordEncrypted: plainPassword,
      apiKeyEncrypted: plainApiKey,
    });
    if (!revealed && (cred.passwordEncrypted || cred.apiKeyEncrypted)) {
      toast.info('Encrypted Secrets Preserved', 'Existing secrets could not be decrypted offline. Leave blank to keep stored values unchanged.');
    }
  };

  const handleOpenEditModal = async (cred: CredentialVaultItem) => {
    if (!isVaultAuthorized()) {
      setPendingAction({ type: 'edit', cred });
      setPinCode('');
      setPinError('');
      setShowPinModal(true);
      return;
    }
    await openEditModalWithToken(cred);
  };

  const handleSaveEditCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCred) return;

    const typedPassword = editingCred.passwordEncrypted.trim();
    const typedApiKey = editingCred.apiKeyEncrypted?.trim() || '';
    const encryptedPassword = typedPassword
      ? await cryptoService.encrypt(typedPassword)
      : (!editRevealLoaded ? (editOriginalCred?.passwordEncrypted || '') : '');
    const encryptedApiKey = typedApiKey
      ? await cryptoService.encrypt(typedApiKey)
      : (!editRevealLoaded ? editOriginalCred?.apiKeyEncrypted : undefined);

    const cl = editingCred.clientId ? clients.find(c => c.id === editingCred.clientId) : undefined;
    const pr = editingCred.projectId ? projects.find(p => p.id === editingCred.projectId) : undefined;

    await updateCredential(editingCred.id, {
      ...editingCred,
      clientName: cl ? cl.company : (editingCred.clientId ? editingCred.clientName : undefined),
      projectName: pr ? pr.name : (editingCred.projectId ? editingCred.projectName : undefined),
      passwordEncrypted: encryptedPassword,
      apiKeyEncrypted: encryptedApiKey || undefined
    });
    setEditingCred(null);
    setEditOriginalCred(null);
  };

  const handleConfirmDelete = async () => {
    if (!credToDelete) return;
    const cred = credToDelete;
    setCredToDelete(null);
    await deleteCredential(cred.id);
  };

  const handleExportCsv = () => {
    exportService.exportToCsv('agx_credentials_vault_index', filteredCredentials.map(c => ({
      ID: c.id,
      Platform: c.platformName,
      ServiceURL: c.serviceUrl || 'N/A',
      Username: c.username,
      Client: c.clientName || 'Internal',
      Project: c.projectName || 'Internal',
      HasApiKey: c.apiKeyEncrypted ? 'Yes' : 'No',
      AuthorizedRoles: c.accessRoles.join('; ')
    })));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
            Secure Infrastructure Vault
          </h2>
          <p className="text-xs text-gray-500">
            Encrypted client platform passwords, API keys & cloud tokens with auto-masking and audit tracing.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isVaultAuthorized() ? (
            <button
              onClick={handleLockVaultNow}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 font-bold text-xs shadow-2xs transition-colors cursor-pointer"
              title="Click to immediately lock the vault and hide all secrets"
            >
              <Unlock size={14} className="text-emerald-600" />
              <span className="tabular-nums">
                Vault Unlocked ({String(Math.floor(vaultRemainingSec / 60)).padStart(2, '0')}:{String(vaultRemainingSec % 60).padStart(2, '0')} • Lock Now)
              </span>
            </button>
          ) : (
            <button
              onClick={() => {
                setPendingAction(null);
                setPinCode('');
                setPinError('');
                setShowPinModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-100 border border-gray-200 text-gray-700 hover:bg-gray-200 font-bold text-xs shadow-2xs transition-colors cursor-pointer"
            >
              <Lock size={14} className="text-gray-500" />
              <span>Unlock Master Vault</span>
            </button>
          )}

          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 font-bold text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <Download size={14} /> Export Index CSV
          </button>

          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black text-white hover:bg-gray-800 font-bold text-xs shadow-md transition-colors cursor-pointer"
          >
            <Plus size={15} className="text-[#CCFF00]" /> Store Credential
          </button>
        </div>
      </div>

      {/* Row 1: Vault KPI Metrics Banner with Double-Bezel Architecture */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Stored Secrets</span>
              <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums">
                {vaultMetrics.totalSecrets} Vault Records
              </span>
              <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Key size={13} /> {vaultMetrics.apiKeysCount} API Keys & Tokens
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-xs">
              <Key size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Clients Protected</span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums">
                {vaultMetrics.uniqueClientsCovered} Customer Environments
              </span>
              <span className="text-xs text-emerald-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Shield size={13} /> Segregated Access
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
              <Users size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Zero-Exposure Policy</span>
              <span className="text-2xl font-black text-purple-600 mt-1 block tabular-nums">
                AES-256 Encrypted
              </span>
              <span className="text-xs text-purple-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Clock size={13} /> 15s Auto-Masking Timer
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold shadow-xs">
              <Lock size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Rotation Hygiene</span>
              <span className={`text-2xl font-black mt-1 block tabular-nums ${vaultMetrics.rotationDueCount > 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                {vaultMetrics.rotationDueCount > 0 ? `${vaultMetrics.rotationDueCount} Rotation Due` : 'All Rotated'}
              </span>
              <span className="text-xs text-amber-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <CheckCircle2 size={13} /> 90d Rotation Policy &amp; Audit
              </span>
            </div>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold shadow-xs ${vaultMetrics.rotationDueCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'}`}>
              <RefreshCw size={18} />
            </div>
          </div>
        </div>
      </div>

      {/* Security Warning Notice */}
      <div className="p-4 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-center gap-3 text-xs text-amber-900">
        <AlertTriangle size={18} className="text-amber-600 flex-shrink-0" />
        <div>
          <strong>Zero-Exposure Security Policy:</strong> Every reveal or copy event is logged directly to the immutable AGX audit trail. Secrets automatically re-mask after 15 seconds.
        </div>
      </div>

      {/* Row 2: Search, View Switcher & Filters */}
      <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-gray-100 p-1 rounded-xl">
              <button
                onClick={() => setViewMode('grid')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'grid' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
                }`}
              >
                Grid Cards
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
                }`}
              >
                Directory Table
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap flex-1 justify-end">
            <div className="relative w-full sm:w-64">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search platform, client, username..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs text-gray-800 outline-none focus:border-black"
              />
            </div>

            {/* Client Filter */}
            <CustomSelect
              value={selectedClientFilter}
              onChange={(val) => setSelectedClientFilter(val)}
              ariaLabel="Filter credentials by client"
              className="w-full sm:w-auto min-w-[140px] max-w-full sm:max-w-[180px]"
              triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
              options={[
                { value: 'All', label: `All Clients (${dynamicClients.length})` },
                ...dynamicClients.map(c => ({ value: c, label: c })),
              ]}
            />

            {/* Project Filter */}
            <CustomSelect
              value={selectedProjectFilter}
              onChange={(val) => setSelectedProjectFilter(val)}
              ariaLabel="Filter credentials by project"
              className="w-full sm:w-auto min-w-[140px] max-w-full sm:max-w-[180px]"
              triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
              options={[
                { value: 'All', label: 'All Projects' },
                ...projects.map(p => ({ value: p.id, label: p.name })),
              ]}
            />

            {/* Sorting */}
            <CustomSelect
              value={sortBy}
              onChange={(val) => setSortBy(val as any)}
              ariaLabel="Sort credentials"
              className="w-full sm:w-auto min-w-[165px]"
              triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
              options={[
                { value: 'recent', label: 'Sort: Recently Added' },
                { value: 'platform', label: 'Sort: Platform Name' },
                { value: 'client', label: 'Sort: Client Name' },
              ]}
            />
          </div>
        </div>

        {/* Active Filter Badges */}
        {(searchQuery || selectedClientFilter !== 'All' || selectedProjectFilter !== 'All') && (
          <div className="flex items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-500 flex-wrap">
            <span className="font-semibold">Active Filters:</span>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-2 py-0.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-md font-medium flex items-center gap-1 cursor-pointer"
              >
                "{searchQuery}" <X size={11} />
              </button>
            )}
            {selectedClientFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedClientFilter('All')}
                className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md font-medium flex items-center gap-1 cursor-pointer"
              >
                Client: {selectedClientFilter} <X size={11} />
              </button>
            )}
            {selectedProjectFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedProjectFilter('All')}
                className="px-2 py-0.5 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-md font-medium flex items-center gap-1 cursor-pointer"
              >
                Project: {projects.find(p => p.id === selectedProjectFilter)?.name || selectedProjectFilter} <X size={11} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedClientFilter('All');
                setSelectedProjectFilter('All');
              }}
              className="text-indigo-600 font-bold hover:underline ml-auto cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Row 3: Credentials Presentation */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredCredentials.length === 0 ? (
            <div className="col-span-full bg-white rounded-3xl p-12 text-center text-gray-400 border border-dashed border-gray-200">
              <Key size={36} className="mx-auto mb-2 opacity-30" />
              <p className="text-xs">No credentials found matching the search criteria.</p>
            </div>
          ) : (
            filteredCredentials.map((cred) => {
              const isRevealed = revealedIds[cred.id];
              const remainingTime = revealTimers[cred.id] || 0;

              return (
                <div
                  key={cred.id}
                  className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between relative group card-tactile"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 font-bold shadow-xs shrink-0">
                          <Key size={20} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-extrabold text-sm text-gray-900 truncate">{cred.platformName}</h4>
                          <span className="text-[11px] text-gray-400 block truncate">
                            Client: <strong className="text-gray-700">{cred.clientName || 'AGX Internal'}</strong>
                            {cred.projectName ? ` • ${cred.projectName}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isRevealed && (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-mono font-bold shadow-2xs">
                            <svg className="w-3.5 h-3.5 -rotate-90 text-amber-600" viewBox="0 0 24 24">
                              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" className="opacity-20 fill-none" />
                              <circle
                                cx="12"
                                cy="12"
                                r="9"
                                stroke="currentColor"
                                strokeWidth="2.5"
                                className="fill-none transition-all duration-1000 ease-linear"
                                strokeDasharray={2 * Math.PI * 9}
                                strokeDashoffset={2 * Math.PI * 9 * (1 - (remainingTime / 15))}
                                strokeLinecap="round"
                              />
                            </svg>
                            <span className="tabular-nums">{remainingTime}s</span>
                          </div>
                        )}
                        {(() => {
                          const rot = getRotationStatus(cred);
                          return (
                            <>
                              <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                                {cred.environment || 'Production'}
                              </span>
                              {rot.isDue && (
                                <span
                                  className="text-[9px] font-extrabold px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200"
                                  title={`Last rotated ${rot.ageDays} days ago (policy: ${rot.thresholdDays}d)`}
                                >
                                  Rotate ({rot.ageDays}d)
                                </span>
                              )}
                            </>
                          );
                        })()}
                        <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                          AES-256
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(cred)}
                          aria-label={`Edit ${cred.platformName} credential`}
                          className="p-1 text-gray-400 hover:text-indigo-600 rounded cursor-pointer"
                          title="Edit Credential"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCredToDelete(cred)}
                          aria-label={`Delete ${cred.platformName} credential`}
                          className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                          title="Delete Credential"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3 bg-gray-50/80 p-4 rounded-2xl border border-gray-100 text-xs mt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400 font-medium shrink-0">Username / Email:</span>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-semibold text-gray-800 break-all text-right">{cred.username}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(cred.username, `${cred.id}-user`, 'Username')}
                            aria-label="Copy username"
                            className="p-1 rounded hover:bg-gray-200 text-gray-500 cursor-pointer shrink-0"
                            title="Copy Username"
                          >
                            {copiedId === `${cred.id}-user` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400 font-medium shrink-0">Password:</span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`font-mono font-bold px-2.5 py-1 rounded-lg border transition-all break-all ${
                            isRevealed
                              ? 'bg-indigo-50 text-indigo-900 border-indigo-200 select-all font-semibold'
                              : 'bg-white text-gray-900 border-gray-200'
                          }`}>
                            {isRevealed ? (decryptedValues[cred.id]?.password || cred.passwordEncrypted) : '••••••••••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleReveal(cred.id)}
                            aria-label={isRevealed ? 'Mask password' : 'Reveal password for 15 seconds'}
                            aria-pressed={Boolean(isRevealed)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                              isRevealed ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-gray-200 text-gray-600'
                            }`}
                            title={isRevealed ? 'Mask Password' : 'Reveal Password (15s)'}
                          >
                            {isRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(decryptedValues[cred.id]?.password || cred.passwordEncrypted, `${cred.id}-pwd`, 'Password', 'password', cred.id)}
                            aria-label="Copy password"
                            className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600 cursor-pointer shrink-0"
                            title="Copy Password"
                          >
                            {copiedId === `${cred.id}-pwd` ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>

                      {cred.apiKeyEncrypted && (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-200/60">
                          <span className="text-gray-400 font-medium shrink-0">API Token:</span>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all break-all ${
                              isRevealed
                                ? 'bg-indigo-50 text-indigo-900 border-indigo-200 select-all max-w-[220px]'
                                : 'bg-white text-indigo-700 border-gray-200 max-w-[180px] truncate'
                            }`}>
                              {isRevealed ? (decryptedValues[cred.id]?.apiKey || cred.apiKeyEncrypted) : '••••••••••••••••••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(decryptedValues[cred.id]?.apiKey || cred.apiKeyEncrypted || '', `${cred.id}-api`, 'API Key', 'apiKey', cred.id)}
                              aria-label="Copy API key"
                              className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600 cursor-pointer shrink-0"
                              title="Copy API Key"
                            >
                              {copiedId === `${cred.id}-api` ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-xs text-gray-500">
                    <div className="flex items-center gap-2">
                      {cred.clientId && (
                        <button
                          type="button"
                          onClick={() => onNavigate('clients', cred.clientId)}
                          className="font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                        >
                          <Users size={11} /> Client 360°
                        </button>
                      )}
                      {cred.projectId && (
                        <button
                          type="button"
                          onClick={() => onNavigate('projects', cred.projectId)}
                          className="font-bold text-purple-600 hover:underline flex items-center gap-0.5 cursor-pointer ml-2"
                        >
                          <Briefcase size={11} /> Project Hub
                        </button>
                      )}
                    </div>
                    {cred.serviceUrl && (
                      <a
                        href={cred.serviceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-black font-bold hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        Open Console <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {viewMode === 'table' && (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Platform & Service</th>
                  <th className="py-3.5 px-3">Client / Project</th>
                  <th className="py-3.5 px-3">Username / Account</th>
                  <th className="py-3.5 px-3">Password / Secret</th>
                  <th className="py-3.5 px-3">Authorized Roles</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredCredentials.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-400 text-xs">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <span>No credentials found in vault.</span>
                        <button
                          type="button"
                          onClick={handleOpenAddModal}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-black text-white text-xs font-bold hover:bg-gray-800 cursor-pointer"
                        >
                          <Plus size={13} className="text-[#CCFF00]" /> Store New Secret
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredCredentials.map((cred) => {
                    const isRevealed = revealedIds[cred.id];

                    return (
                      <tr key={cred.id} className="hover:bg-gray-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-gray-900">
                          <div className="flex items-center gap-2">
                            <Key size={14} className="text-rose-500 shrink-0" />
                            <span>{cred.platformName}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-semibold text-gray-800">{cred.clientName || 'Internal AGX'}</div>
                          <div className="text-[10px] text-gray-400">{cred.projectName || 'General Environment'}</div>
                        </td>
                        <td className="py-3.5 px-3 font-medium text-gray-800 break-all">{cred.username}</td>
                        <td className="py-3.5 px-3 font-mono">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-bold transition-all break-all ${
                              isRevealed
                                ? 'text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 select-all font-mono font-semibold'
                                : 'text-gray-900'
                            }`}>
                              {isRevealed ? (decryptedValues[cred.id]?.password || cred.passwordEncrypted) : '••••••••••••'}
                            </span>
                            {isRevealed && (
                              <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-mono font-bold shadow-2xs shrink-0">
                                <svg className="w-3 h-3 -rotate-90 text-amber-600" viewBox="0 0 24 24">
                                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" className="opacity-20 fill-none" />
                                  <circle
                                    cx="12"
                                    cy="12"
                                    r="9"
                                    stroke="currentColor"
                                    strokeWidth="2.5"
                                    className="fill-none transition-all duration-1000 ease-linear"
                                    strokeDasharray={2 * Math.PI * 9}
                                    strokeDashoffset={2 * Math.PI * 9 * (1 - ((revealTimers[cred.id] ?? 15) / 15))}
                                    strokeLinecap="round"
                                  />
                                </svg>
                                <span className="tabular-nums">{revealTimers[cred.id] || 15}s</span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleReveal(cred.id)}
                              aria-label={isRevealed ? 'Mask password' : 'Reveal password for 15 seconds'}
                              aria-pressed={Boolean(isRevealed)}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer btn-press ${
                                isRevealed ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-gray-200 text-gray-600'
                              }`}
                              title={isRevealed ? 'Mask Password' : 'View Password (15s)'}
                            >
                              {isRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(decryptedValues[cred.id]?.password || cred.passwordEncrypted, `${cred.id}-pwd-tbl`, 'Password', 'password', cred.id)}
                              aria-label="Copy password"
                              className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600 cursor-pointer"
                              title="Copy Password"
                            >
                              {copiedId === `${cred.id}-pwd-tbl` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-gray-500">{cred.accessRoles.join(', ')}</td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {cred.serviceUrl && (
                              <a
                                href={cred.serviceUrl}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Open ${cred.platformName} console`}
                                className="p-1 text-gray-400 hover:text-black rounded"
                                title="Open Console"
                              >
                                <ExternalLink size={13} />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(cred)}
                              aria-label={`Edit ${cred.platformName} credential`}
                              className="p-1 text-gray-400 hover:text-black rounded cursor-pointer"
                              title="Edit Credential"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCredToDelete(cred)}
                              aria-label={`Delete ${cred.platformName} credential`}
                              className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                              title="Delete Credential"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Store Credential Modal */}
      <NativeModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        titleId="add-vault-cred-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <h3 id="add-vault-cred-title" className="font-extrabold text-lg text-gray-900">Store Secret Credential in Vault</h3>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleCreateCredential} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Platform / Service Name *</label>
              <input
                type="text"
                required
                value={newCred.platformName}
                onChange={(e) => setNewCred({ ...newCred, platformName: e.target.value })}
                placeholder="e.g. MySQL DB Prod"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Console URL</label>
              <input
                type="url"
                value={newCred.serviceUrl}
                onChange={(e) => setNewCred({ ...newCred, serviceUrl: e.target.value })}
                placeholder="https://hostinger.com/cpanel"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Username / Account *</label>
              <input
                type="text"
                required
                value={newCred.username}
                onChange={(e) => setNewCred({ ...newCred, username: e.target.value })}
                placeholder="admin_agx"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-bold text-gray-700">Secret Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setNewCred({ ...newCred, passwordEncrypted: generateStrongSecret(20) });
                    setShowAddPassword(true);
                  }}
                  className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer flex items-center gap-1"
                >
                  <Sparkles size={11} /> Generate Strong
                </button>
              </div>
              <div className="relative">
                <input
                  type={showAddPassword ? 'text' : 'password'}
                  value={newCred.passwordEncrypted}
                  onChange={(e) => setNewCred({ ...newCred, passwordEncrypted: e.target.value })}
                  placeholder="Secure password value"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 pr-10 outline-none font-mono focus:border-black"
                />
                <button
                  type="button"
                  onClick={() => setShowAddPassword(!showAddPassword)}
                  aria-label={showAddPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showAddPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-black cursor-pointer"
                  title={showAddPassword ? 'Hide password' : 'View password'}
                >
                  {showAddPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">API Key / Secret Token (Optional)</label>
            <div className="relative">
              <input
                type={showAddApiKey ? 'text' : 'password'}
                value={newCred.apiKeyEncrypted}
                onChange={(e) => setNewCred({ ...newCred, apiKeyEncrypted: e.target.value })}
                placeholder="sk_live_..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 pr-10 outline-none font-mono focus:border-black"
              />
              <button
                type="button"
                onClick={() => setShowAddApiKey(!showAddApiKey)}
                aria-label={showAddApiKey ? 'Hide token' : 'Show token'}
                aria-pressed={showAddApiKey}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-black cursor-pointer"
                title={showAddApiKey ? 'Hide token' : 'View token'}
              >
                {showAddApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Client Link</label>
              <CustomSelect
                value={newCred.clientId}
                onChange={(val) => {
                  const c = clients.find(cl => cl.id === val);
                  const clientProjects = projects.filter(p => p.clientId === val);
                  setNewCred({
                    ...newCred,
                    clientId: val,
                    clientName: c ? c.company : '',
                    projectId: clientProjects[0]?.id || '',
                    projectName: clientProjects[0]?.name || ''
                  });
                }}
                ariaLabel="Credential Client Link"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: 'General Environment / Internal AGX' },
                  ...clients.map(c => ({ value: c.id, label: c.company })),
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Project Link</label>
              <CustomSelect
                value={newCred.projectId}
                onChange={(val) => {
                  const p = projects.find(pr => pr.id === val);
                  setNewCred({ ...newCred, projectId: val, projectName: p ? p.name : '' });
                }}
                ariaLabel="Credential Project Link"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: 'General / All Projects' },
                  ...(newCred.clientId ? projects.filter(p => p.clientId === newCred.clientId) : projects)
                    .map(p => ({ value: p.id, label: p.name })),
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Environment</label>
              <CustomSelect
                ariaLabel="Credential Environment"
                value={newCred.environment}
                onChange={(val) => setNewCred({ ...newCred, environment: val as 'Production' | 'Staging' | 'Development' })}
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: 'Production', label: 'Production' },
                  { value: 'Staging', label: 'Staging' },
                  { value: 'Development', label: 'Development' }
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Rotation Reminder (Days)</label>
              <CustomSelect
                ariaLabel="Rotation Reminder Days"
                value={String(newCred.rotationReminderDays)}
                onChange={(val) => setNewCred({ ...newCred, rotationReminderDays: Number(val) || 90 })}
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '30', label: 'Every 30 Days' },
                  { value: '60', label: 'Every 60 Days' },
                  { value: '90', label: 'Every 90 Days (Default)' },
                  { value: '180', label: 'Every 180 Days' },
                  { value: '365', label: 'Every 365 Days' }
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Authorized Roles</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ROLES.map(role => {
                const active = newCred.accessRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? newCred.accessRoles.filter(r => r !== role)
                        : [...newCred.accessRoles, role];
                      if (next.length > 0) setNewCred({ ...newCred, accessRoles: next });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                      active ? 'bg-black text-[#CCFF00] border-black' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Vault Notes</label>
            <textarea
              rows={2}
              value={newCred.notes}
              onChange={(e) => setNewCred({ ...newCred, notes: e.target.value })}
              placeholder="Environment instructions, recovery backup hint, or IAM scope..."
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black resize-none"
            />
          </div>

          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Lock size={13} className="text-[#CCFF00]" /> Encrypt & Store
            </button>
          </div>
        </form>
      </NativeModal>

      {/* Edit Credential Modal */}
      <NativeModal
        isOpen={!!editingCred}
        onClose={() => setEditingCred(null)}
        titleId="edit-vault-cred-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        {editingCred && (
          <>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 id="edit-vault-cred-title" className="font-extrabold text-lg text-gray-900">Edit Vault Credential</h3>
              <button
                type="button"
                onClick={() => setEditingCred(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditCredential} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Platform Name</label>
                  <input
                    type="text"
                    required
                    value={editingCred.platformName}
                    onChange={(e) => setEditingCred({ ...editingCred, platformName: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Console URL</label>
                  <input
                    type="url"
                    value={editingCred.serviceUrl || ''}
                    onChange={(e) => setEditingCred({ ...editingCred, serviceUrl: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Username / Email</label>
                  <input
                    type="text"
                    required
                    value={editingCred.username}
                    onChange={(e) => setEditingCred({ ...editingCred, username: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-gray-700">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCred({
                          ...editingCred,
                          passwordEncrypted: generateStrongSecret(20),
                          lastRotatedAt: new Date().toISOString()
                        });
                        setShowEditPassword(true);
                      }}
                      className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer flex items-center gap-1"
                    >
                      <Sparkles size={11} /> Rotate &amp; Generate
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showEditPassword ? 'text' : 'password'}
                      value={editingCred.passwordEncrypted}
                      onChange={(e) => setEditingCred({ ...editingCred, passwordEncrypted: e.target.value })}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 pr-10 outline-none font-mono focus:border-black"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword(!showEditPassword)}
                      aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showEditPassword}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-black cursor-pointer"
                      title={showEditPassword ? 'Hide password' : 'View password'}
                    >
                      {showEditPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">API Key / Token</label>
                <div className="relative">
                  <input
                    type={showEditApiKey ? 'text' : 'password'}
                    value={editingCred.apiKeyEncrypted || ''}
                    onChange={(e) => setEditingCred({ ...editingCred, apiKeyEncrypted: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 pr-10 outline-none font-mono focus:border-black"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditApiKey(!showEditApiKey)}
                    aria-label={showEditApiKey ? 'Hide token' : 'Show token'}
                    aria-pressed={showEditApiKey}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-black cursor-pointer"
                    title={showEditApiKey ? 'Hide token' : 'View token'}
                  >
                    {showEditApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Client Account</label>
                  <CustomSelect
                    ariaLabel="Edit Client Account"
                    value={editingCred.clientId || ''}
                    onChange={(val) => {
                      const c = clients.find(cl => cl.id === val);
                      const clientProjs = projects.filter(p => p.clientId === val);
                      setEditingCred({
                        ...editingCred,
                        clientId: val || undefined,
                        clientName: c ? c.company : undefined,
                        projectId: clientProjs[0]?.id || undefined,
                        projectName: clientProjs[0]?.name || undefined
                      });
                    }}
                    options={[
                      { value: '', label: 'Internal Agency Resource' },
                      ...clients.map(c => ({ value: c.id, label: c.company }))
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Linked Project</label>
                  <CustomSelect
                    ariaLabel="Edit Linked Project"
                    value={editingCred.projectId || ''}
                    onChange={(val) => {
                      const p = projects.find(pr => pr.id === val);
                      setEditingCred({
                        ...editingCred,
                        projectId: val || undefined,
                        projectName: p ? p.name : undefined
                      });
                    }}
                    options={[
                      { value: '', label: '-- No Linked Project --' },
                      ...(editingCred.clientId ? projects.filter(p => p.clientId === editingCred.clientId) : projects).map(p => ({ value: p.id, label: p.name }))
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Authorized Roles</label>
                <div className="flex flex-wrap gap-1.5">
                  {(['Super Admin', 'Admin', 'Developer', 'Project Manager', 'Finance Manager'] as UserRole[]).map(role => {
                    const active = editingCred.accessRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? editingCred.accessRoles.filter(r => r !== role)
                            : [...editingCred.accessRoles, role];
                          if (next.length > 0) setEditingCred({ ...editingCred, accessRoles: next });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                          active ? 'bg-black text-[#CCFF00] border-black' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Environment</label>
                  <CustomSelect
                    ariaLabel="Edit Environment"
                    value={editingCred.environment || 'Production'}
                    onChange={(val) => setEditingCred({ ...editingCred, environment: val as 'Production' | 'Staging' | 'Development' })}
                    options={[
                      { value: 'Production', label: 'Production' },
                      { value: 'Staging', label: 'Staging' },
                      { value: 'Development', label: 'Development' }
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Rotation Reminder Policy</label>
                  <div className="flex items-center gap-2">
                    <CustomSelect
                      ariaLabel="Edit Rotation Policy"
                      value={String(editingCred.rotationReminderDays || 90)}
                      onChange={(val) => setEditingCred({ ...editingCred, rotationReminderDays: Number(val) || 90 })}
                      className="flex-1"
                      options={[
                        { value: '30', label: 'Every 30 Days' },
                        { value: '60', label: 'Every 60 Days' },
                        { value: '90', label: 'Every 90 Days' },
                        { value: '180', label: 'Every 180 Days' },
                        { value: '365', label: 'Every 365 Days' }
                      ]}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCred({ ...editingCred, lastRotatedAt: new Date().toISOString() });
                        toast.info('Rotation Timestamp Set', 'Click Save Changes to persist the new rotation date.');
                      }}
                      className="px-2.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px] cursor-pointer shrink-0"
                    >
                      Mark Rotated
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Vault Notes</label>
                <textarea
                  rows={2}
                  value={editingCred.notes || ''}
                  onChange={(e) => setEditingCred({ ...editingCred, notes: e.target.value })}
                  placeholder="Environment details, recovery codes location, SSH user..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black resize-none"
                />
              </div>

              <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCred(null)}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </>
        )}
      </NativeModal>

      {/* Delete Credential Confirmation */}
      <NativeModal
        isOpen={!!credToDelete}
        onClose={() => setCredToDelete(null)}
        titleId="delete-vault-cred-title"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {credToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 id="delete-vault-cred-title" className="font-extrabold text-base text-gray-900 mb-1">Delete Vault Secret?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to permanently erase credentials for <strong>{credToDelete.platformName}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setCredToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmDelete} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer">Delete Secret</button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Master PIN Challenge Modal */}
      <NativeModal
        isOpen={showPinModal}
        onClose={() => {
          setShowPinModal(false);
          setPendingAction(null);
        }}
        titleId="vault-pin-modal-title"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200/80 flex items-center justify-center mx-auto mb-3">
          <Shield size={24} />
        </div>
        <h3 id="vault-pin-modal-title" className="font-extrabold text-base text-gray-900 mb-1">Master Vault Security PIN</h3>
        <p className="text-xs text-gray-500 mb-4">
          Enter your account password or vault security passcode to decrypt production client secrets. Authorized sessions remain valid for 5 minutes.
        </p>

        <form onSubmit={handleVerifyPin} className="space-y-4">
          <div>
            <input
              type="password"
              autoFocus
              aria-label="Master Vault Security Passcode"
              value={pinCode}
              onChange={(e) => {
                setPinCode(e.target.value);
                if (pinError) setPinError('');
              }}
              placeholder="Password or PIN"
              className="w-full max-w-[220px] mx-auto block text-center font-mono text-sm py-2.5 px-4 bg-gray-50 border border-gray-300 rounded-xl outline-none focus:border-black focus:ring-2 focus:ring-black/5"
            />
            {pinError ? (
              <p role="alert" className="text-[11px] text-rose-600 font-bold mt-2">{pinError}</p>
            ) : (
              <p className="text-[10px] text-gray-400 mt-2">Enter account password or custom vault passcode</p>
            )}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowPinModal(false);
                setPendingAction(null);
              }}
              className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-black hover:bg-gray-800 text-[#CCFF00] font-extrabold text-xs shadow-md transition-colors cursor-pointer"
            >
              Authorize
            </button>
          </div>
        </form>
      </NativeModal>
    </div>
  );
};
