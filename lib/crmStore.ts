// AGX CRM & Business Operating System Store & Data Provider
// Enterprise MySQL & Express REST Integration with Optimistic UI, Full CRUD, Realtime Sync, and Toast Alerts
import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { apiClient } from './apiClient';
import { crmService } from './crmService';
import { authService } from './authService';
import { toast } from './toastStore';
import { DEFAULT_COMPANY_SETTINGS, computeCurrencyBreakdown, convertToBaseInr, isCollectibleInvoice } from './crmHelpers';
import { setActiveBrandConfig } from './pdfTemplates';
import {
  UserProfile, UserRole, Lead, LeadStatus, LeadActivity, LeadActivityType, Client, Project, ProjectMilestone,
  ProjectStatus, Task, TaskStatus, Invoice, Payment, Expense, Agreement, DocumentItem,
  CredentialVaultItem, CalendarEvent, NotificationItem, AuditLog, Priority,
  InvoiceStatus, ExpenseCategory, AgreementStatus, CrmModuleKey, ModuleAction, ModulePermissions, ROLE_DEFAULT_PERMISSIONS, hasActionPermission,
  ProjectIssue, IssueStatus, IssueType, IssuePriority,
  Partner, PartnerReferral, PartnerPayout, ClientDocument,
  Quotation, QuotationItem, QuotationStatus, CompanySettings,
  PartnerEodReport, DemoBookingRequest, PartnerGametapeReview,
  AgxProductCategory, LeadStageSop, QualificationChecklist,
  AgreementTemplate, AgreementFieldSchema, AgreementTemplateBody
} from '../types/crm';

export function isSettledPaymentStatus(status?: string): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s !== 'pending' && s !== 'overdue' && s !== 'refunded';
}

export const DEFAULT_ADMIN_USER: UserProfile = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'admin@agxperience.com',
  fullName: 'Abhinav (Super Admin)',
  role: 'Super Admin',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  department: 'Leadership',
  isActive: true,
  permissions: ROLE_DEFAULT_PERMISSIONS['Super Admin']
};

const LEGACY_STORAGE_KEYS = [
  'team_members', 'leads', 'clients', 'projects', 'tasks', 'invoices', 'quotations',
  'payments', 'expenses', 'agreements', 'documents', 'credentials', 'events',
  'notifications', 'audit_logs', 'issues', 'partners', 'partner_referrals',
  'partner_payouts', 'partner_eod_reports', 'demo_booking_requests', 'gametape_reviews',
  'tombstones'
];

function purgeLegacyEntityLocalStorage() {
  if (typeof window === 'undefined') return;
  try {
    LEGACY_STORAGE_KEYS.forEach((k) => localStorage.removeItem(`agx_crm_${k}`));
    localStorage.removeItem('agx_offline_leads');
  } catch (_) {}
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch (_) {}
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateUniqueInvoiceNumber(existing: { invoiceNumber?: string }[] = []): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  for (const item of existing) {
    const match = item.invoiceNumber?.match(/INV-\d{4}-(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  }
  const nextSeq = Math.max(maxSeq + 1, existing.length + 1);
  return `INV-${year}-${String(nextSeq).padStart(4, '0')}`;
}

export function generateUniqueQuotationNumber(existing: { quotationNumber?: string }[] = []): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  for (const item of existing) {
    const match = item.quotationNumber?.match(/QT-\d{4}-(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  }
  const nextSeq = Math.max(maxSeq + 1, existing.length + 1);
  return `QT-${year}-${String(nextSeq).padStart(4, '0')}`;
}

// Global hook & store state
function useCrmStoreInternal() {
  const convertingLeadIdsRef = useRef<Set<string>>(new Set());
  const inMemoryTombstonesRef = useRef<Set<string>>(new Set());
  const recordTombstone = useCallback((id: string) => {
    if (id) inMemoryTombstonesRef.current.add(id);
  }, []);

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() =>
    authService.getStaffSession() || null
  );
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() =>
    Boolean(authService.getStaffSession())
  );
  const [teamMembers, setTeamMembers] = useState<UserProfile[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [agreementTemplates, setAgreementTemplates] = useState<AgreementTemplate[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [credentials, setCredentials] = useState<CredentialVaultItem[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [issues, setIssues] = useState<ProjectIssue[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partnerReferrals, setPartnerReferrals] = useState<PartnerReferral[]>([]);
  const [partnerPayouts, setPartnerPayouts] = useState<PartnerPayout[]>([]);
  const [companySettings, setCompanySettingsState] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);

  const updateCompanySettings = useCallback((updates: Partial<CompanySettings>) => {
    setCompanySettingsState(prev => {
      const next: CompanySettings = {
        ...prev,
        ...updates,
        fxRates: { ...(prev.fxRates || DEFAULT_COMPANY_SETTINGS.fxRates), ...(updates.fxRates || {}) },
        updatedAt: new Date().toISOString(),
      };
      setActiveBrandConfig(next);
      crmService.saveCompanySettings(next).catch((err) => {
        console.warn('[CompanySettings Sync Notice]', err?.message);
      });
      return next;
    });
  }, []);
  const [partnerEodReports, setPartnerEodReports] = useState<PartnerEodReport[]>([]);
  const [demoBookingRequests, setDemoBookingRequests] = useState<DemoBookingRequest[]>([]);
  const [gametapeReviews, setGametapeReviews] = useState<PartnerGametapeReview[]>([]);

  // Connection & sync state
  const [isMySQLConnected, setIsMySQLConnected] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    purgeLegacyEntityLocalStorage();
  }, []);

  // Cloud Data Loader (100% Authoritative MySQL)
  const refreshFromCloud = useCallback(async (silent = false) => {
    try {
      if (!silent) setIsSyncing(true);
      const data = await crmService.fetchAllData();

      const mergeWithOptimistic = <T extends { id: string; createdAt?: string }>(cloudItems: T[] | undefined, prev: T[]): T[] => {
        if (!cloudItems) return prev;
        const tombstones = inMemoryTombstonesRef.current;
        const validCloudItems = cloudItems.filter(item => !tombstones.has(item.id));
        const cloudIds = new Set(validCloudItems.map(item => item.id));
        const now = Date.now();
        // Preserve in-flight optimistic items created within the last 10 seconds until confirmed in MySQL
        const inFlight = prev.filter(item => {
          if (cloudIds.has(item.id) || tombstones.has(item.id)) return false;
          if (item.id.startsWith('temp_') || (item as any)._isOptimistic) return true;
          if (item.createdAt) {
            const ageMs = now - new Date(item.createdAt).getTime();
            return ageMs >= 0 && ageMs < 10000;
          }
          return false;
        });
        return [...validCloudItems, ...inFlight];
      };

      if (data.profiles !== undefined) setTeamMembers(data.profiles);
      if (data.leads !== undefined) setLeads(prev => mergeWithOptimistic(data.leads, prev));
      if (data.clients !== undefined) setClients(prev => mergeWithOptimistic(data.clients, prev));
      if (data.projects !== undefined) setProjects(prev => mergeWithOptimistic(data.projects, prev));
      if (data.tasks !== undefined) setTasks(prev => mergeWithOptimistic(data.tasks, prev));
      if (data.invoices !== undefined) setInvoices(prev => mergeWithOptimistic(data.invoices, prev));
      if ((data as any).quotations !== undefined) setQuotations(prev => mergeWithOptimistic((data as any).quotations, prev));
      if (data.payments !== undefined) setPayments(prev => mergeWithOptimistic(data.payments, prev));
      if (data.expenses !== undefined) setExpenses(prev => mergeWithOptimistic(data.expenses, prev));
      if (data.agreements !== undefined) setAgreements(prev => mergeWithOptimistic(data.agreements, prev));
      if ((data as any).agreementTemplates !== undefined) setAgreementTemplates(prev => mergeWithOptimistic((data as any).agreementTemplates, prev));
      if (data.documents !== undefined) setDocuments(prev => mergeWithOptimistic(data.documents, prev));
      if (data.credentials !== undefined) setCredentials(prev => mergeWithOptimistic(data.credentials, prev));
      if (data.events !== undefined) setEvents(prev => mergeWithOptimistic(data.events, prev));
      if (data.notifications !== undefined) setNotifications(prev => mergeWithOptimistic(data.notifications, prev));
      if (data.auditLogs !== undefined) setAuditLogs(prev => mergeWithOptimistic(data.auditLogs, prev));
      if ((data as any).partners !== undefined) setPartners(prev => mergeWithOptimistic((data as any).partners, prev));
      if ((data as any).partnerReferrals !== undefined) setPartnerReferrals(prev => mergeWithOptimistic((data as any).partnerReferrals, prev));
      if ((data as any).partnerPayouts !== undefined) setPartnerPayouts(prev => mergeWithOptimistic((data as any).partnerPayouts, prev));
      if ((data as any).partnerEodReports !== undefined) setPartnerEodReports(prev => mergeWithOptimistic((data as any).partnerEodReports, prev));
      if ((data as any).demoBookingRequests !== undefined) setDemoBookingRequests(prev => mergeWithOptimistic((data as any).demoBookingRequests, prev));
      if ((data as any).gametapeReviews !== undefined) setGametapeReviews(prev => mergeWithOptimistic((data as any).gametapeReviews, prev));

      if ((data as any).issues !== undefined) {
        setIssues(prev => mergeWithOptimistic((data as any).issues, prev));
      } else {
        const cloudIssues = await crmService.fetchAllIssues();
        if (cloudIssues !== undefined) {
          setIssues(prev => mergeWithOptimistic(cloudIssues, prev));
        }
      }

      crmService.getCompanySettings().then((remoteSettings) => {
        if (remoteSettings && typeof remoteSettings === 'object') {
          setCompanySettingsState(prev => {
            const merged: CompanySettings = {
              ...DEFAULT_COMPANY_SETTINGS,
              ...prev,
              ...remoteSettings,
              fxRates: {
                ...DEFAULT_COMPANY_SETTINGS.fxRates,
                ...(prev.fxRates || {}),
                ...(remoteSettings.fxRates || {})
              }
            };
            setActiveBrandConfig(merged);
            return merged;
          });
        }
      }).catch(() => {});

      const isLiveDb = Boolean((data as any).mysqlConnected);
      setIsMySQLConnected(isLiveDb);
      setLastSyncedAt(new Date());
      setSyncError(null);
      if (!silent && isLiveDb) {
        toast.success('Synced with MySQL Database', 'All CRM tables are up to date.');
      }
    } catch (err: any) {
      console.error('MySQL fetch error:', err);
      setIsMySQLConnected(false);
      setSyncError(err?.message || 'Failed to sync with MySQL database');
      if (!silent) toast.error('MySQL Sync Failed', err?.message || 'Unable to load records from MySQL.');
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  }, []);

  const handleSyncFailure = useCallback((actionLabel: string, err: any) => {
    console.error(`[MySQL Sync Error] ${actionLabel}:`, err);
    toast.error(`${actionLabel} Failed`, err?.message || 'Changes could not be saved to MySQL database.');
    refreshFromCloud(true);
  }, [refreshFromCloud]);

  const batchMutateRecords = useCallback(async (
    moduleName: 'clients' | 'projects' | 'tasks' | 'invoices' | 'expenses' | 'issues' | 'documents' | 'leads',
    ids: string[],
    action: 'update' | 'delete',
    patch?: Record<string, any>
  ) => {
    const cleanIds = Array.from(new Set(ids.filter(Boolean)));
    if (cleanIds.length === 0) return { success: false, count: 0 };
    const idSet = new Set(cleanIds);

    if (action === 'delete') {
      cleanIds.forEach(id => inMemoryTombstonesRef.current.add(id));
    }

    const applyLocal = <T extends { id: string }>(setter: React.Dispatch<React.SetStateAction<T[]>>) => {
      setter(prev => action === 'delete'
        ? prev.filter(item => !idSet.has(item.id))
        : prev.map(item => (idSet.has(item.id) ? { ...item, ...(patch || {}) } : item))
      );
    };

    if (moduleName === 'clients') applyLocal(setClients);
    else if (moduleName === 'projects') applyLocal(setProjects);
    else if (moduleName === 'tasks') applyLocal(setTasks);
    else if (moduleName === 'invoices') applyLocal(setInvoices);
    else if (moduleName === 'expenses') applyLocal(setExpenses);
    else if (moduleName === 'issues') applyLocal(setIssues);
    else if (moduleName === 'documents') applyLocal(setDocuments);
    else if (moduleName === 'leads') applyLocal(setLeads);

    try {
      const result = await crmService.batchMutate(moduleName, { ids: cleanIds, action, patch });
      if (!result.success) {
        throw new Error(result.error || 'Batch operation failed');
      }
      const auditEntityMap: Record<string, AuditLog['entityType']> = {
        clients: 'Client', projects: 'Project', tasks: 'Task', invoices: 'Invoice',
        expenses: 'Expense', issues: 'Issue', documents: 'Document', leads: 'Lead'
      };
      logAudit(action === 'delete' ? 'DELETE' : 'UPDATE', auditEntityMap[moduleName] || 'System', cleanIds[0], `Batch ${action} applied to ${result.count} ${moduleName}`);
      toast.success(action === 'delete' ? 'Moved to Trash' : 'Batch Updated', `${result.count} ${moduleName} updated atomically in MySQL.`);
      return { success: true, count: result.count };
    } catch (err: any) {
      cleanIds.forEach(id => inMemoryTombstonesRef.current.delete(id));
      handleSyncFailure(`Batch ${moduleName}`, err);
      return { success: false, count: 0 };
    }
  }, [handleSyncFailure]);

  // Initial mount & auth sync: load data ONLY on authenticated workspace routes
  useEffect(() => {
    const hasWorkspaceSessionForCurrentRoute = () => {
      if (typeof window === 'undefined') return false;
      const path = window.location.pathname || '';
      const hash = window.location.hash || '';
      const hasStaff = Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token'));
      const hasPartner = Boolean(localStorage.getItem('agx_crm_partner_token') || sessionStorage.getItem('agx_crm_partner_token'));
      if (path.startsWith('/partner') || hash.startsWith('#partner')) {
        return hasPartner;
      }
      if (path.startsWith('/admin') || hash === '#crm' || hash === '#admin') {
        return hasStaff;
      }
      return false;
    };

    if (hasWorkspaceSessionForCurrentRoute()) {
      refreshFromCloud(true);
    } else {
      setIsLoading(false);
    }

    const clearInMemoryRecords = () => {
      setLeads([]);
      setClients([]);
      setProjects([]);
      setTasks([]);
      setInvoices([]);
      setQuotations([]);
      setPayments([]);
      setExpenses([]);
      setAgreements([]);
      setAgreementTemplates([]);
      setDocuments([]);
      setCredentials([]);
      setEvents([]);
      setNotifications([]);
      setAuditLogs([]);
      setIssues([]);
      setPartners([]);
      setPartnerReferrals([]);
      setPartnerPayouts([]);
      setPartnerEodReports([]);
      setDemoBookingRequests([]);
      setGametapeReviews([]);
    };

    const unsubAuth = authService.onAuthStateChange((event, data) => {
      if (event === 'SIGNED_IN' && data) {
        setCurrentUser(data);
        setIsAuthenticated(true);
        refreshFromCloud(true);
      } else if (event === 'SIGNED_OUT') {
        setCurrentUser(null);
        setIsAuthenticated(false);
        clearInMemoryRecords();
      } else if (event === 'PARTNER_SIGNED_OUT') {
        clearInMemoryRecords();
      }
    });

    const handlePartnerEvent = () => {
      refreshFromCloud(true);
    };
    const handleRouteSync = () => {
      if (hasWorkspaceSessionForCurrentRoute()) {
        refreshFromCloud(true);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('agx_crm_partner_updated', handlePartnerEvent);
      window.addEventListener('popstate', handleRouteSync);
      window.addEventListener('hashchange', handleRouteSync);
    }

    const unsubscribe = crmService.subscribeToChanges((table, payload) => {
      console.log(`[Realtime MySQL] ${table} change:`, payload.eventType);
      refreshFromCloud(true);
    });

    return () => {
      if (typeof unsubAuth === 'function') unsubAuth();
      if (typeof window !== 'undefined') {
        window.removeEventListener('agx_crm_partner_updated', handlePartnerEvent);
        window.removeEventListener('popstate', handleRouteSync);
        window.removeEventListener('hashchange', handleRouteSync);
      }
      unsubscribe();
    };
  }, [refreshFromCloud]);

  // Role switch & Auth helper
  const switchRole = (role: UserRole) => {
    const rawMatched = teamMembers.find(u => u.role === role);
    const matched: UserProfile = rawMatched ? {
      ...rawMatched,
      permissions: rawMatched.permissions || ROLE_DEFAULT_PERMISSIONS[role]
    } : {
      id: `role-${role.toLowerCase().replace(/\s+/g, '-')}`,
      email: `${role.toLowerCase().replace(/\s+/g, '.')}@agxperience.com`,
      fullName: `${role} User`,
      role,
      department: role === 'Partnership' ? 'Partnerships' : 'Operations',
      avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(role)}`,
      permissions: ROLE_DEFAULT_PERMISSIONS[role]
    };
    setCurrentUser(matched);
    logAudit('STATUS_CHANGE', 'User', matched.id, `Switched session active role to ${role}`);
    toast.info('Role Switched', `Logged in as ${matched.fullName} (${role})`);
  };

  const loginUser = (user: UserProfile) => {
    authService.setStaffSession(user);
    setCurrentUser(user);
    setIsAuthenticated(true);
    refreshFromCloud(true);
    toast.success('Authentication Successful', `Welcome back, ${user.fullName}`);
  };

  const logoutUser = () => {
    authService.clearStaffSession();
    setCurrentUser(DEFAULT_ADMIN_USER);
    setIsAuthenticated(false);
    purgeLegacyEntityLocalStorage();
    toast.info('Signed Out', 'Active session ended.');
  };

  // Audit log creator
  const logAudit = (
    actionType: AuditLog['actionType'],
    entityType: AuditLog['entityType'],
    entityId: string | undefined,
    description: string,
    beforeState?: any,
    afterState?: any
  ) => {
    const actorName = currentUser?.fullName?.split(' ')[0] || 'System';
    const actorRole: UserRole = currentUser?.role || 'Developer';
    const newLog: AuditLog = {
      id: generateUUID(),
      userName: actorName,
      userRole: actorRole,
      actionType,
      entityType,
      entityId,
      description,
      beforeState,
      afterState,
      createdAt: new Date().toISOString()
    };
    setAuditLogs(prev => [newLog, ...prev]);

    crmService.createAuditLog({
      id: newLog.id,
      userName: newLog.userName,
      userRole: newLog.userRole,
      actionType: newLog.actionType,
      entityType: newLog.entityType,
      entityId: newLog.entityId,
      description: newLog.description,
      beforeState: newLog.beforeState,
      afterState: newLog.afterState
    }).catch(err => console.warn('MySQL audit log persist failed:', err));
  };

  // --- Lead Actions ---
  const addLead = (lead: Omit<Lead, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): string => {
    const tempId = lead.id || generateUUID();
    const newLead: Lead = {
      ...lead,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setLeads(prev => [newLead, ...prev]);
    logAudit('CREATE', 'Lead', newLead.id, `Created new lead: ${newLead.name} (${newLead.company})`);
    toast.success('Lead Created', `${newLead.name} added to deal pipeline.`);

    crmService.createLead({ ...lead, id: tempId }).then(savedLead => {
      setLeads(prev => prev.map(l => l.id === tempId ? savedLead : l));
      setPartnerReferrals(prev => prev.map(r => r.leadId === tempId ? { ...r, leadId: savedLead.id } : r));
    }).catch(err => handleSyncFailure('Lead Creation', err));

    return tempId;
  };

  const updateLead = (leadId: string, updates: Partial<Lead>) => {
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, ...updates, updatedAt: new Date().toISOString() } : l));
    logAudit('STATUS_CHANGE', 'Lead', leadId, `Updated details for lead ID ${leadId}`, null, updates);
    toast.success('Lead Updated', 'Changes saved successfully.');

    const refUpdates: Partial<PartnerReferral> = {};
    if (updates.status !== undefined) refUpdates.dealStatus = updates.status as any;
    if (updates.sopStage !== undefined) refUpdates.sopStage = updates.sopStage;
    if (updates.estimatedDealValue !== undefined) refUpdates.dealValue = updates.estimatedDealValue;
    if (Object.keys(refUpdates).length > 0) {
      const linked = partnerReferrals.filter(r => r.leadId === leadId);
      setPartnerReferrals(prev => prev.map(r => r.leadId === leadId ? { ...r, ...refUpdates, updatedAt: new Date().toISOString() } : r));
      for (const r of linked) {
        crmService.updatePartnerReferral(r.id, refUpdates).catch(err => handleSyncFailure('Partner Referral Sync', err));
      }
    }

    crmService.updateLead(leadId, updates).catch(err => handleSyncFailure('Lead Update', err));
  };

  const STAGE_DEFAULT_PROBABILITIES: Record<LeadStatus, number> = {
    'NEW': 10,
    'CONTACTED': 25,
    'QUALIFIED': 50,
    'PROPOSAL SENT': 75,
    'NEGOTIATION': 90,
    'WON': 100,
    'LOST': 0
  };

  const updateLeadStatus = (leadId: string, newStatus: LeadStatus, lossReason?: string) => {
    const lead = leads.find(l => l.id === leadId);
    if (!lead) return;
    const oldStatus = lead.status;
    const newProbability = STAGE_DEFAULT_PROBABILITIES[newStatus] ?? lead.probability;
    const effectiveLossReason = newStatus === 'LOST' ? (lossReason || lead.lossReason || 'Closed Lost') : undefined;

    setLeads(prev => prev.map(l => l.id === leadId ? {
      ...l,
      status: newStatus,
      probability: newProbability,
      lossReason: effectiveLossReason,
      updatedAt: new Date().toISOString()
    } : l));

    logAudit(
      'STATUS_CHANGE',
      'Lead',
      leadId,
      `Updated lead status for ${lead.name} from ${oldStatus} to ${newStatus} (${newProbability}% probability)${effectiveLossReason ? ` - Reason: ${effectiveLossReason}` : ''}`,
      { status: oldStatus },
      { status: newStatus, probability: newProbability, lossReason: effectiveLossReason }
    );
    toast.info('Deal Stage Updated', `${lead.name} moved to ${newStatus} (${newProbability}%)${effectiveLossReason ? ` · ${effectiveLossReason}` : ''}`);

    // Persist status to linked partner referrals in state & MySQL
    const linkedReferrals = partnerReferrals.filter(r => r.leadId === leadId);
    setPartnerReferrals(prev => prev.map(r => {
      if (r.leadId === leadId) {
        return { ...r, dealStatus: newStatus as any, updatedAt: new Date().toISOString() };
      }
      return r;
    }));
    for (const ref of linkedReferrals) {
      crmService.updatePartnerReferral(ref.id, { dealStatus: newStatus as any }).catch(err => handleSyncFailure('Partner Referral Stage Sync', err));
    }

    crmService.updateLead(leadId, {
      status: newStatus,
      probability: newProbability,
      lossReason: effectiveLossReason
    }).catch(err => handleSyncFailure('Lead Stage Update', err));
  };

  const deleteLead = (leadId: string) => {
    recordTombstone(leadId);
    const lead = leads.find(l => l.id === leadId);
    setLeads(prev => prev.filter(l => l.id !== leadId));
    logAudit('DELETE', 'Lead', leadId, `Deleted lead: ${lead?.name || leadId}`);
    toast.warning('Lead Removed', `${lead?.name || 'Lead'} has been deleted.`);

    crmService.deleteLead(leadId).catch(err => handleSyncFailure('Lead Deletion', err));
  };

  const convertLeadToClient = async (leadId: string, options?: {
    accountManager?: string;
    serviceType?: string;
    projectDueDate?: string;
    createAgreement?: boolean;
    createInitialInvoice?: boolean;
    milestoneSplit?: '50/50' | '40/30/30' | '30/70' | '100';
  }) => {
    const lead = leads.find(l => l.id === leadId);
    if (!lead) return;

    if (convertingLeadIdsRef.current.has(leadId)) {
      console.warn(`[Lead Conversion] Lead ${leadId} conversion is already in progress.`);
      return;
    }

    if (lead.convertedClientId) {
      const existingClient = clients.find(c => c.id === lead.convertedClientId);
      const existingProject = projects.find(p => p.id === lead.convertedProjectId);
      return { client: existingClient, project: existingProject };
    }

    convertingLeadIdsRef.current.add(leadId);

    const tempClientId = generateUUID();
    const tempProjectId = generateUUID();
    const agreementId = options?.createAgreement ? generateUUID() : undefined;
    const invoiceId = options?.createInitialInvoice ? generateUUID() : undefined;
    const referralId = generateUUID();
    const dealVal = lead.estimatedDealValue || 0;
    const dueDate = options?.projectDueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const accountMgr = options?.accountManager || lead.assignedTo || currentUser?.fullName || 'AGX Team';
    const serviceType = options?.serviceType || lead.interestedService || 'Custom AI Agent';
    const split = options?.milestoneSplit || '50/50';

    const newClientData: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> = {
      name: lead.name,
      company: lead.company || lead.name,
      phone: lead.phone,
      email: lead.email,
      website: '',
      address: lead.location || '',
      industry: 'AI & Digital Operations',
      accountManager: accountMgr,
      totalValue: dealVal,
      totalPaid: 0,
      outstandingAmount: dealVal,
      source: lead.source,
      partnerId: lead.partnerId,
      partnerName: lead.partnerName || (currentUser?.role === 'Partnership' ? currentUser.fullName : undefined),
      partnerCode: lead.partnerCode,
      createdById: currentUser?.id,
      createdByName: currentUser?.fullName || 'AGX Team',
      notes: `Converted from won lead. Initial deal size: ₹${dealVal.toLocaleString('en-IN')}`,
      status: 'Active'
    };

    const initialClient: Client = {
      ...newClientData,
      id: tempClientId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Calculate dynamic milestone deliverables based on selected split
    let splitConfigs: Array<{ title: string; daysOffset: number; status: 'In Progress' | 'Pending'; progress: number; pct: number }> = [];

    if (split === '40/30/30') {
      splitConfigs = [
        { title: 'Project Architecture & Technical Blueprint', daysOffset: 7, status: 'In Progress', progress: 20, pct: 0.4 },
        { title: 'Core Implementation & Alpha Release', daysOffset: 20, status: 'Pending', progress: 0, pct: 0.3 },
        { title: 'Final Handover, QA Sign-off & Production Go-Live', daysOffset: 30, status: 'Pending', progress: 0, pct: 0.3 }
      ];
    } else if (split === '30/70') {
      splitConfigs = [
        { title: 'Advance Inception & Architecture Setup', daysOffset: 7, status: 'In Progress', progress: 20, pct: 0.3 },
        { title: 'Full Delivery, Client Verification & Handoff', daysOffset: 30, status: 'Pending', progress: 0, pct: 0.7 }
      ];
    } else if (split === '100') {
      splitConfigs = [
        { title: 'Complete Solution Delivery & Production Sign-off', daysOffset: 30, status: 'In Progress', progress: 10, pct: 1.0 }
      ];
    } else {
      splitConfigs = [
        { title: 'Project Kickoff & Architecture', daysOffset: 7, status: 'In Progress', progress: 20, pct: 0.5 },
        { title: 'Final Handover & Delivery', daysOffset: 30, status: 'Pending', progress: 0, pct: 0.5 }
      ];
    }

    const optimisticMilestones: ProjectMilestone[] = splitConfigs.map(cfg => ({
      id: generateUUID(),
      projectId: tempProjectId,
      title: cfg.title,
      dueDate: new Date(Date.now() + cfg.daysOffset * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: cfg.status,
      progress: cfg.progress,
      amount: Math.round(dealVal * cfg.pct)
    }));

    const starterTaskIds = [generateUUID(), generateUUID(), generateUUID()];

    const initialProject: Project = {
      id: tempProjectId,
      name: `${lead.company || lead.name} - ${serviceType}`,
      clientId: tempClientId,
      clientName: initialClient.company,
      serviceType: serviceType,
      projectManager: accountMgr,
      assignedTeam: [accountMgr],
      startDate: new Date().toISOString().split('T')[0],
      dueDate: dueDate,
      projectValue: dealVal,
      receivedAmount: 0,
      pendingAmount: dealVal,
      status: 'PLANNING',
      priority: lead.priority || 'High',
      progress: 10,
      description: `Implementation for ${lead.company}. Scope: ${serviceType}`,
      milestones: optimisticMilestones,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const prevLeadSnapshot = { ...lead };

    // Optimistic local state update using canonical client-generated UUIDs
    setClients(prev => [initialClient, ...prev]);
    setProjects(prev => [initialProject, ...prev]);
    setLeads(prev => prev.map(l => l.id === leadId ? {
      ...l,
      status: 'WON',
      probability: 100,
      convertedClientId: tempClientId,
      convertedProjectId: tempProjectId,
      updatedAt: new Date().toISOString()
    } : l));

    // Persist atomically in a single MySQL transaction (client + project + milestones + tasks + optional agreement/invoice + partner referral)
    try {
      const invoiceNumber = options?.createInitialInvoice ? generateUniqueInvoiceNumber(invoices) : undefined;
      const result = await crmService.convertLeadAtomic(leadId, {
        clientId: tempClientId,
        projectId: tempProjectId,
        agreementId,
        invoiceId,
        invoiceNumber,
        referralId,
        accountManager: accountMgr,
        serviceType,
        projectDueDate: dueDate,
        milestoneSplit: split,
        createAgreement: Boolean(options?.createAgreement),
        createInitialInvoice: Boolean(options?.createInitialInvoice),
        milestones: optimisticMilestones,
        starterTasks: starterTaskIds.map((id) => ({ id }))
      });

      const persistedProject: Project = result.project
        ? { ...result.project, milestones: result.milestones }
        : { ...initialProject, id: result.client.id, milestones: result.milestones };

      setClients(prev => {
        const exists = prev.some(c => c.id === result.client.id || c.id === tempClientId);
        return exists
          ? prev.map(c => (c.id === tempClientId || c.id === result.client.id) ? result.client : c)
          : [result.client, ...prev];
      });
      setProjects(prev => {
        const exists = prev.some(p => p.id === persistedProject.id || p.id === tempProjectId);
        return exists
          ? prev.map(p => (p.id === tempProjectId || p.id === persistedProject.id) ? persistedProject : p)
          : [persistedProject, ...prev];
      });
      setLeads(prev => prev.map(l => l.id === leadId ? result.lead : l));

      if (result.tasks.length > 0) {
        setTasks(prev => {
          const existingIds = new Set(prev.map(t => t.id));
          return [...result.tasks.filter(t => !existingIds.has(t.id)), ...prev];
        });
      }
      if (result.agreement) {
        setAgreements(prev => prev.some(a => a.id === result.agreement!.id) ? prev : [result.agreement!, ...prev]);
      }
      if (result.invoice) {
        setInvoices(prev => prev.some(i => i.id === result.invoice!.id) ? prev : [result.invoice!, ...prev]);
      }
      if (result.partnerReferrals.length > 0) {
        setPartnerReferrals(prev => {
          const byId = new Map(result.partnerReferrals.map(r => [r.id, r]));
          const merged = prev.map(r => byId.get(r.id) || r);
          const existingIds = new Set(prev.map(r => r.id));
          const added = result.partnerReferrals.filter(r => !existingIds.has(r.id));
          return [...added, ...merged];
        });
      }

      toast.success('Lead Converted! 🎉', `${lead.company || lead.name} is now an active client with ${result.milestones.length} milestones generated.`);
      return { client: result.client, project: persistedProject };
    } catch (err) {
      setClients(prev => prev.filter(c => c.id !== tempClientId));
      setProjects(prev => prev.filter(p => p.id !== tempProjectId));
      setLeads(prev => prev.map(l => l.id === leadId ? prevLeadSnapshot : l));
      handleSyncFailure('Lead Conversion', err);
      return undefined;
    } finally {
      convertingLeadIdsRef.current.delete(leadId);
    }
  };

  const addLeadActivity = (leadId: string, activityType: LeadActivityType, notes: string) => {
    const tempId = generateUUID();
    const actorName = currentUser?.fullName || 'AGX Team';
    const newActivity: LeadActivity = {
      id: tempId,
      leadId,
      userName: actorName,
      activityType,
      notes,
      createdAt: new Date().toISOString()
    };

    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        return {
          ...l,
          activities: [newActivity, ...(l.activities || [])],
          lastContacted: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
      }
      return l;
    }));

    toast.success('Activity Logged', `${activityType} recorded.`);

    crmService.createLeadActivity({
      id: tempId,
      leadId,
      userName: actorName,
      activityType,
      notes
    }).then(savedAct => {
      setLeads(prev => prev.map(l => {
        if (l.id === leadId) {
          return {
            ...l,
            activities: (l.activities || []).map(a => a.id === tempId ? savedAct : a)
          };
        }
        return l;
      }));
    }).catch(err => handleSyncFailure('Lead Activity Log', err));
  };

  const updateLeadActivity = (leadId: string, activityId: string, updates: Partial<Pick<LeadActivity, 'activityType' | 'notes'>>) => {
    setLeads(prev => prev.map(l => {
      if (l.id !== leadId) return l;
      return {
        ...l,
        activities: (l.activities || []).map(a => a.id === activityId ? { ...a, ...updates } : a)
      };
    }));
    toast.success('Activity Updated', 'Lead activity note updated.');
    crmService.updateLeadActivity(activityId, updates).catch(err => handleSyncFailure('Lead Activity Update', err));
  };

  const deleteLeadActivity = (leadId: string, activityId: string) => {
    recordTombstone(activityId);
    setLeads(prev => prev.map(l => {
      if (l.id !== leadId) return l;
      return {
        ...l,
        activities: (l.activities || []).filter(a => a.id !== activityId)
      };
    }));
    toast.warning('Activity Deleted', 'Removed activity entry from timeline.');
    crmService.deleteLeadActivity(activityId).catch(err => handleSyncFailure('Lead Activity Delete', err));
  };

  // --- Client Actions ---
  const addClient = (client: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => {
    const tempId = generateUUID();
    const isPartnershipUser = currentUser?.role === 'Partnership';
    const clientPayload: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> = {
      ...client,
      createdById: client.createdById || currentUser?.id,
      createdByName: client.createdByName || currentUser?.fullName || 'AGX Team',
      partnerId: client.partnerId || (isPartnershipUser ? currentUser?.id : undefined),
      partnerName: client.partnerName || (isPartnershipUser ? currentUser?.fullName : undefined)
    };
    const newClient: Client = {
      ...clientPayload,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setClients(prev => [newClient, ...prev]);
    logAudit('CREATE', 'Client', newClient.id, `Added client: ${newClient.company}`);
    toast.success('Client Added', `${newClient.company} profile established.`);

    crmService.createClient({ ...clientPayload, id: tempId }).then(savedClient => {
      setClients(prev => prev.map(c => c.id === tempId ? savedClient : c));
    }).catch(err => handleSyncFailure('Client Creation', err));
  };

  const updateClient = (clientId: string, updates: Partial<Client>) => {
    setClients(prev => prev.map(c => c.id === clientId ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c));
    logAudit('STATUS_CHANGE', 'Client', clientId, `Updated client ID ${clientId}`, null, updates);
    toast.success('Client Updated', 'Client 360° details saved.');

    crmService.updateClient(clientId, updates).catch(err => handleSyncFailure('Client Update', err));
  };

  const deleteClient = (clientId: string) => {
    recordTombstone(clientId);
    const client = clients.find(c => c.id === clientId);
    setClients(prev => prev.filter(c => c.id !== clientId));
    logAudit('DELETE', 'Client', clientId, `Deleted client: ${client?.company || clientId}`);
    toast.warning('Client Removed', `${client?.company || 'Client'} has been deleted.`);

    crmService.deleteClient(clientId).catch(err => handleSyncFailure('Client Deletion', err));
  };

  // --- Project Actions ---
  const addProject = (project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>) => {
    const tempId = generateUUID();
    const portalToken = project.portalToken || `prj_${generateUUID().replace(/-/g, '').slice(0, 16)}`;
    const portalEnabled = project.portalEnabled ?? true;
    const newProject: Project = {
      ...project,
      id: tempId,
      portalToken,
      portalEnabled,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setProjects(prev => [newProject, ...prev]);
    logAudit('CREATE', 'Project', newProject.id, `Created project: ${newProject.name}`);
    toast.success('Project Created', `${newProject.name} added to active operations.`);

    crmService.createProject({ ...project, portalToken, portalEnabled, id: tempId }).then(savedProject => {
      const finalized: Project = {
        ...savedProject,
        clientName: savedProject.clientName || project.clientName,
        portalToken: savedProject.portalToken || portalToken,
        portalEnabled: savedProject.portalEnabled ?? portalEnabled
      };
      setProjects(prev => prev.map(p => p.id === tempId ? finalized : p));
    }).catch(err => handleSyncFailure('Project Creation', err));
  };

  const updateProject = (projectId: string, updates: Partial<Project>) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p));
    logAudit('STATUS_CHANGE', 'Project', projectId, `Updated project ID ${projectId}`, null, updates);
    toast.success('Project Updated', 'Project details saved.');

    crmService.updateProject(projectId, updates).catch(err => handleSyncFailure('Project Update', err));
  };

  const updateProjectStatus = (projectId: string, status: ProjectStatus, progress?: number) => {
    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        const updated = { ...p, status, progress: progress !== undefined ? progress : p.progress, updatedAt: new Date().toISOString() };
        logAudit('STATUS_CHANGE', 'Project', projectId, `Updated project status for "${p.name}" to ${status}`);
        return updated;
      }
      return p;
    }));
    toast.info('Project Status Changed', `Status updated to ${status}`);

    crmService.updateProjectStatus(projectId, status, progress).catch(err => handleSyncFailure('Project Status Update', err));
  };

  const deleteProject = (projectId: string) => {
    recordTombstone(projectId);
    const project = projects.find(p => p.id === projectId);
    setProjects(prev => prev.filter(p => p.id !== projectId));
    logAudit('DELETE', 'Project', projectId, `Deleted project: ${project?.name || projectId}`);
    toast.warning('Project Removed', `${project?.name || 'Project'} deleted.`);

    crmService.deleteProject(projectId).catch(err => handleSyncFailure('Project Deletion', err));
  };

  const calcProjectProgress = (projectId: string, milestonesList: ProjectMilestone[], currentTasks: Task[] = tasks): number => {
    let milestoneProgress = 0;
    if (milestonesList && milestonesList.length > 0) {
      const totalAmount = milestonesList.reduce((sum, m) => sum + (m.amount || 0), 0);
      if (totalAmount > 0) {
        const weighted = milestonesList.reduce((sum, m) => sum + ((m.progress || 0) * (m.amount || 0)), 0);
        milestoneProgress = Math.min(100, Math.max(0, Math.round(weighted / totalAmount)));
      } else {
        const simpleAvg = milestonesList.reduce((sum, m) => sum + (m.progress || 0), 0) / milestonesList.length;
        milestoneProgress = Math.min(100, Math.max(0, Math.round(simpleAvg)));
      }
    }

    const projectTasks = currentTasks.filter(t => t.projectId === projectId);
    if (projectTasks.length > 0) {
      const completedTasks = projectTasks.filter(t => t.status === 'COMPLETED').length;
      const taskProgress = Math.round((completedTasks / projectTasks.length) * 100);
      if (milestonesList && milestonesList.length > 0) {
        return Math.min(100, Math.max(0, Math.round(milestoneProgress * 0.7 + taskProgress * 0.3)));
      }
      return taskProgress;
    }
    return milestoneProgress;
  };

  const addMilestone = (projectId: string, milestone: Omit<ProjectMilestone, 'id'>) => {
    const tempId = generateUUID();
    const newM: ProjectMilestone = { ...milestone, id: tempId };

    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        const nextMilestones = [...(p.milestones || []), newM];
        const nextProgress = calcProjectProgress(p.id, nextMilestones);
        return { ...p, milestones: nextMilestones, progress: nextProgress };
      }
      return p;
    }));
    toast.success('Milestone Added', `${milestone.title} scheduled.`);

    crmService.createMilestone({ ...milestone, id: tempId }).then(savedM => {
      setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
          const nextMilestones = p.milestones.map(m => m.id === tempId ? savedM : m);
          const nextProgress = calcProjectProgress(p.id, nextMilestones);
          crmService.updateProject(p.id, { progress: nextProgress }).catch(err => handleSyncFailure('Project Progress Sync', err));
          return { ...p, milestones: nextMilestones, progress: nextProgress };
        }
        return p;
      }));
    }).catch(err => handleSyncFailure('Milestone Creation', err));
  };

  const updateMilestone = async (projectId: string, milestoneId: string, updates: Partial<ProjectMilestone>) => {
    const proj = projects.find(p => p.id === projectId);
    const targetMilestone = proj?.milestones?.find(m => m.id === milestoneId);

    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        const nextMilestones = p.milestones.map(m => m.id === milestoneId ? { ...m, ...updates } : m);
        const nextProgress = calcProjectProgress(p.id, nextMilestones);
        crmService.updateProject(p.id, { progress: nextProgress }).catch(err => handleSyncFailure('Project Progress Sync', err));
        return { ...p, milestones: nextMilestones, progress: nextProgress };
      }
      return p;
    }));
    toast.success('Milestone Updated', 'Progress saved.');

    try {
      await crmService.updateMilestone(milestoneId, updates);
      // Deterministic Automation: Auto-invoice atomically upon Milestone Completion (no setTimeout race)
      if (updates.status === 'Completed' && proj && targetMilestone && !targetMilestone.isBilled && !targetMilestone.invoiceId) {
        await createInvoiceFromMilestone(projectId, milestoneId, true, {
          project: proj,
          milestone: { ...targetMilestone, ...updates }
        });
      }
    } catch (err) {
      handleSyncFailure('Milestone Update', err);
    }
  };

  const deleteMilestone = (projectId: string, milestoneId: string) => {
    recordTombstone(milestoneId);
    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        const nextMilestones = p.milestones.filter(m => m.id !== milestoneId);
        const nextProgress = calcProjectProgress(p.id, nextMilestones);
        crmService.updateProject(p.id, { progress: nextProgress }).catch(err => handleSyncFailure('Project Progress Sync', err));
        return { ...p, milestones: nextMilestones, progress: nextProgress };
      }
      return p;
    }));
    toast.warning('Milestone Deleted', 'Removed from project.');

    crmService.deleteMilestone(milestoneId).catch(err => handleSyncFailure('Milestone Deletion', err));
  };

  // --- Task Actions ---
  const addTask = (task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => {
    const tempId = generateUUID();
    const newTask: Task = {
      ...task,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setTasks(prev => [newTask, ...prev]);
    logAudit('CREATE', 'Task', newTask.id, `Created task: ${newTask.title}`);
    toast.success('Task Assigned', `${newTask.title} created.`);

    crmService.createTask({ ...task, id: tempId }).then(savedTask => {
      const finalized: Task = {
        ...savedTask,
        clientName: savedTask.clientName || task.clientName,
        projectName: savedTask.projectName || task.projectName,
        leadName: savedTask.leadName || task.leadName
      };
      setTasks(prev => prev.map(t => t.id === tempId ? finalized : t));
    }).catch(err => handleSyncFailure('Task Creation', err));
  };

  const updateTask = (taskId: string, updates: Partial<Task>) => {
    let targetProjectId: string | undefined;
    setTasks(prev => {
      const nextTasks = prev.map(t => {
        if (t.id === taskId) {
          targetProjectId = updates.projectId || t.projectId || undefined;
          return { ...t, ...updates, updatedAt: new Date().toISOString() };
        }
        return t;
      });

      if (targetProjectId) {
        setProjects(projPrev => projPrev.map(p => {
          if (p.id === targetProjectId) {
            const nextProgress = calcProjectProgress(p.id, p.milestones || [], nextTasks);
            crmService.updateProject(p.id, { progress: nextProgress }).catch(err => handleSyncFailure('Project Progress Sync', err));
            return { ...p, progress: nextProgress };
          }
          return p;
        }));
      }

      return nextTasks;
    });

    toast.success('Task Updated', 'Sprint item updated.');
    crmService.updateTask(taskId, updates).catch(err => handleSyncFailure('Task Update', err));
  };

  const updateTaskStatus = (taskId: string, status: TaskStatus) => {
    let targetProjectId: string | undefined;
    const task = tasks.find(t => t.id === taskId);
    if (task) {
      targetProjectId = task.projectId || undefined;
      // Auto-resolve linked issue if ticket was completed
      if (status === 'COMPLETED') {
        const ticketMatch = task.title.match(/\[Ticket #(ISSUE-[^\]]+)\]/);
        const ticketNum = ticketMatch ? ticketMatch[1] : undefined;
        const linkedIssue = (task.originIssueId ? issues.find(i => i.id === task.originIssueId) : undefined)
          || (ticketNum ? issues.find(i => i.ticketNumber === ticketNum) : undefined);

        if (linkedIssue && linkedIssue.status !== 'RESOLVED' && linkedIssue.status !== 'CLOSED') {
          updateIssue(linkedIssue.id, {
            status: 'RESOLVED',
            resolvedAt: new Date().toISOString(),
            resolutionNotes: `Automatically marked RESOLVED upon completion of sprint task "${task.title}".`
          });
          toast.success('Linked Issue Resolved ✅', `Ticket #${linkedIssue.ticketNumber} marked Resolved via sprint completion.`);
        }
      }
    }

    setTasks(prev => {
      const nextTasks = prev.map(t => {
        if (t.id === taskId) {
          logAudit('STATUS_CHANGE', 'Task', taskId, `Updated task "${t.title}" status to ${status}`);
          return { ...t, status, updatedAt: new Date().toISOString() };
        }
        return t;
      });

      if (targetProjectId) {
        setProjects(projPrev => projPrev.map(p => {
          if (p.id === targetProjectId) {
            const nextProgress = calcProjectProgress(p.id, p.milestones || [], nextTasks);
            crmService.updateProject(p.id, { progress: nextProgress }).catch(() => {});
            return { ...p, progress: nextProgress };
          }
          return p;
        }));
      }

      return nextTasks;
    });

    toast.info('Task Status', `Moved to ${status}`);
    crmService.updateTaskStatus(taskId, status).catch(err => handleSyncFailure('Task Status Update', err));
  };

  const deleteTask = (taskId: string) => {
    recordTombstone(taskId);
    const task = tasks.find(t => t.id === taskId);
    setTasks(prev => prev.filter(t => t.id !== taskId));
    logAudit('DELETE', 'Task', taskId, `Deleted task: ${task?.title || taskId}`);
    toast.warning('Task Removed', `${task?.title || 'Task'} deleted.`);

    crmService.deleteTask(taskId).catch(err => handleSyncFailure('Task Deletion', err));
  };

  // --- Quotation Actions ---
  const addQuotation = (quotation: Omit<Quotation, 'id' | 'createdAt' | 'updatedAt'>) => {
    const tempId = generateUUID();
    const newQuote: Quotation = {
      ...quotation,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setQuotations(prev => [newQuote, ...prev]);
    logAudit('CREATE', 'Quotation', newQuote.id, `Created quotation ${newQuote.quotationNumber} for ${newQuote.clientName} (₹${newQuote.total.toLocaleString('en-IN')})`);
    toast.success('Quotation Created', `${newQuote.quotationNumber} generated for ${newQuote.clientName}`);

    crmService.createQuotation({ ...quotation, id: tempId }).then(savedQuote => {
      setQuotations(prev => prev.map(q => (q.id === tempId || q.quotationNumber === savedQuote.quotationNumber) ? savedQuote : q));
    }).catch(err => handleSyncFailure('Quotation Creation', err));
  };

  const updateQuotation = (quotationId: string, updates: Partial<Quotation>) => {
    setQuotations(prev => prev.map(q => q.id === quotationId ? { ...q, ...updates, updatedAt: new Date().toISOString() } : q));
    toast.success('Quotation Updated', 'Quotation changes saved.');
    crmService.updateQuotation(quotationId, updates).catch(err => handleSyncFailure('Quotation Update', err));
  };

  const deleteQuotation = (quotationId: string) => {
    recordTombstone(quotationId);
    const quote = quotations.find(q => q.id === quotationId);
    setQuotations(prev => prev.filter(q => q.id !== quotationId));
    logAudit('DELETE', 'Quotation', quotationId, `Deleted quotation: ${quote?.quotationNumber || quotationId}`);
    toast.warning('Quotation Deleted', `${quote?.quotationNumber || 'Quotation'} removed.`);
    crmService.deleteQuotation(quotationId).catch(err => handleSyncFailure('Quotation Deletion', err));
  };

  const convertQuotationToInvoice = (quotationId: string): Invoice | null => {
    const quote = quotations.find(q => q.id === quotationId);
    if (!quote) return null;

    if (quote.status === 'Converted' && quote.convertedInvoiceId) {
      const existing = invoices.find(i => i.id === quote.convertedInvoiceId);
      if (existing) {
        toast.info('Already Converted', `Quotation is already linked to invoice ${existing.invoiceNumber}`);
        return existing;
      }
    }

    const invTempId = generateUUID();
    const invoiceNumber = generateUniqueInvoiceNumber(invoices);

    const newInvoice: Invoice = {
      id: invTempId,
      invoiceNumber,
      clientId: quote.clientId || '',
      clientName: quote.clientName,
      projectId: quote.projectId,
      projectName: quote.projectName,
      quotationId: quote.id,
      quotationNumber: quote.quotationNumber,
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      items: quote.items.map(it => ({ ...it })),
      subtotal: quote.subtotal,
      discountAmount: quote.discountAmount || 0,
      isGst: quote.isGst !== false,
      gstType: quote.gstType || 'IGST',
      taxRate: quote.taxRate ?? 18,
      tax: quote.tax,
      cgst: quote.cgst || 0,
      sgst: quote.sgst || 0,
      igst: quote.igst || 0,
      clientGstin: quote.clientGstin,
      hsnSacCode: quote.hsnSacCode || '998313',
      total: quote.total,
      paidAmount: 0,
      status: 'Sent',
      notes: quote.notes ? `${quote.notes}\n[Converted from Quotation ${quote.quotationNumber}]` : `Converted from Quotation ${quote.quotationNumber}`,
      termsConditions: quote.termsConditions,
      createdAt: new Date().toISOString()
    };

    setInvoices(prev => [newInvoice, ...prev]);

    const nowIso = new Date().toISOString();
    setQuotations(prev => prev.map(q => q.id === quotationId ? {
      ...q,
      status: 'Converted',
      convertedInvoiceId: invTempId,
      convertedAt: nowIso,
      updatedAt: nowIso
    } : q));

    if (newInvoice.clientId && !newInvoice.projectId) {
      setClients(prev => prev.map(c => {
        if (c.id === newInvoice.clientId) {
          const newTotal = c.totalValue + newInvoice.total;
          const newOutstanding = c.outstandingAmount + newInvoice.total;
          return { ...c, totalValue: newTotal, outstandingAmount: newOutstanding, updatedAt: nowIso };
        }
        return c;
      }));
    }

    logAudit('CONVERT_TO_INVOICE', 'Quotation', quotationId, `Converted quote ${quote.quotationNumber} to invoice ${invoiceNumber} (₹${quote.total.toLocaleString('en-IN')})`);
    toast.success('Converted to Invoice! 🚀', `Invoice ${invoiceNumber} generated from Quote ${quote.quotationNumber}`);

    crmService.createInvoice(newInvoice).then(savedInvoice => {
      setInvoices(prev => prev.map(i => (i.id === invTempId || i.invoiceNumber === savedInvoice.invoiceNumber) ? savedInvoice : i));
      crmService.updateQuotation(quotationId, {
        status: 'Converted',
        convertedInvoiceId: savedInvoice.id,
        convertedAt: nowIso
      }).catch(err => handleSyncFailure('Quotation Status Sync', err));
    }).catch(err => handleSyncFailure('Invoice Creation from Quote', err));

    return newInvoice;
  };

  // --- Finance Actions ---
  const addInvoice = (invoice: Omit<Invoice, 'id' | 'createdAt'>) => {
    const tempId = generateUUID();
    const newInvoice: Invoice = {
      ...invoice,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setInvoices(prev => [newInvoice, ...prev]);

    // If client exists and invoice is independent (not linked to a project), update client totalValue & outstandingAmount
    if (newInvoice.clientId && !newInvoice.projectId) {
      setClients(prev => prev.map(c => {
        if (c.id === newInvoice.clientId) {
          const newTotal = c.totalValue + newInvoice.total;
          const newOutstanding = c.outstandingAmount + (newInvoice.total - (newInvoice.paidAmount || 0));
          return { ...c, totalValue: newTotal, outstandingAmount: newOutstanding, updatedAt: new Date().toISOString() };
        }
        return c;
      }));
    }

    if (newInvoice.quotationId) {
      const nowIso = new Date().toISOString();
      setQuotations(prev => prev.map(q => q.id === newInvoice.quotationId ? {
        ...q,
        status: 'Converted',
        convertedInvoiceId: tempId,
        convertedAt: nowIso,
        updatedAt: nowIso
      } : q));
    }

    logAudit('CREATE', 'Invoice', newInvoice.id, `Generated invoice ${newInvoice.invoiceNumber} for ${newInvoice.clientName} (₹${newInvoice.total.toLocaleString('en-IN')})`);
    toast.success('Invoice Generated', `${newInvoice.invoiceNumber} created for ₹${newInvoice.total.toLocaleString('en-IN')}`);

    crmService.createInvoice({ ...invoice, id: tempId }).then(savedInvoice => {
      const finalized: Invoice = {
        ...savedInvoice,
        projectName: savedInvoice.projectName || invoice.projectName
      };
      setInvoices(prev => prev.map(i => (i.id === tempId || i.invoiceNumber === savedInvoice.invoiceNumber) ? finalized : i));
      if (newInvoice.quotationId) {
        const nowIso = new Date().toISOString();
        setQuotations(prev => prev.map(q => q.id === newInvoice.quotationId ? {
          ...q,
          status: 'Converted',
          convertedInvoiceId: savedInvoice.id,
          convertedAt: nowIso,
          updatedAt: nowIso
        } : q));
        crmService.updateQuotation(newInvoice.quotationId, {
          status: 'Converted',
          convertedInvoiceId: savedInvoice.id,
          convertedAt: nowIso
        }).catch(err => handleSyncFailure('Quotation Link Sync', err));
      }
    }).catch(err => handleSyncFailure('Invoice Creation', err));
  };

  const updateInvoice = async (invoiceId: string, updates: Partial<Invoice>) => {
    const existingInv = invoices.find(i => i.id === invoiceId);
    const shouldMarkPaid = updates.status === 'Paid' && existingInv && existingInv.status !== 'Paid' && (existingInv.paidAmount || 0) < existingInv.total;

    setInvoices(prev => prev.map(i => i.id === invoiceId ? { ...i, ...updates } : i));
    toast.success('Invoice Updated', 'Invoice changes saved.');

    if (shouldMarkPaid) {
      try {
        const res = await crmService.markInvoicePaidAtomic(invoiceId, {
          paymentId: generateUUID(),
          paymentDate: new Date().toISOString().split('T')[0],
          paymentMethod: 'Bank Transfer',
          transactionId: `AUTO-REMIT-${Date.now().toString().slice(-6)}`,
          notes: `[Workflow Automation] Auto-reconciled when invoice #${existingInv.invoiceNumber} was marked Paid.`,
          updates
        });
        setInvoices(prev => prev.map(i => i.id === invoiceId ? res.invoice : i));
        if (res.payment) {
          setPayments(prev => prev.some(p => p.id === res.payment!.id) ? prev : [res.payment!, ...prev]);
        }
        toast.success('⚡ Automation: Payment Reconciled', 'Project budget & partner commission automatically credited!');
        refreshFromCloud(true);
      } catch (err) {
        if (existingInv) {
          setInvoices(prev => prev.map(i => i.id === invoiceId ? existingInv : i));
        }
        handleSyncFailure('Invoice Payment Reconciliation', err);
      }
      return;
    }

    crmService.updateInvoice(invoiceId, updates).catch(err => handleSyncFailure('Invoice Update', err));
  };

  const deleteInvoice = (invoiceId: string) => {
    recordTombstone(invoiceId);
    const invoice = invoices.find(i => i.id === invoiceId);
    setInvoices(prev => prev.filter(i => i.id !== invoiceId));

    // Unlock linked project milestones & revert converted quotation optimistically
    setProjects(prev => prev.map(p => ({
      ...p,
      milestones: (p.milestones || []).map(m =>
        m.invoiceId === invoiceId ? { ...m, isBilled: false, invoiceId: undefined } : m
      )
    })));
    setQuotations(prev => prev.map(q =>
      (q.convertedInvoiceId === invoiceId || q.id === invoice?.quotationId)
        ? { ...q, status: q.status === 'Converted' ? 'Accepted' : q.status, convertedInvoiceId: undefined, convertedAt: undefined }
        : q
    ));

    if (invoice?.clientId && !invoice.projectId) {
      setClients(prev => prev.map(c => {
        if (c.id === invoice.clientId) {
          const newTotal = Math.max(0, c.totalValue - invoice.total);
          const newOutstanding = Math.max(0, c.outstandingAmount - (invoice.total - (invoice.paidAmount || 0)));
          return { ...c, totalValue: newTotal, outstandingAmount: newOutstanding, updatedAt: new Date().toISOString() };
        }
        return c;
      }));
    }

    logAudit('DELETE', 'Invoice', invoiceId, `Deleted invoice: ${invoice?.invoiceNumber || invoiceId}`);
    toast.warning('Invoice Deleted', `${invoice?.invoiceNumber || 'Invoice'} removed.`);

    crmService.deleteInvoice(invoiceId)
      .then(() => refreshFromCloud(true))
      .catch(err => handleSyncFailure('Invoice Deletion', err));
  };

  const recordPayment = (payment: Omit<Payment, 'id' | 'createdAt'>) => {
    const tempId = generateUUID();
    const newPayment: Payment = {
      ...payment,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setPayments(prev => [newPayment, ...prev]);
    
    if (payment.invoiceId) {
      setInvoices(prev => prev.map(inv => {
        if (inv.id === payment.invoiceId) {
          const newPaid = (inv.paidAmount || 0) + payment.amount;
          const status: InvoiceStatus = newPaid >= inv.total ? 'Paid' : 'Partially Paid';
          return { ...inv, paidAmount: newPaid, status };
        }
        return inv;
      }));
    }

    if (payment.clientId) {
      setClients(prev => prev.map(c => {
        if (c.id === payment.clientId) {
          const newPaid = c.totalPaid + payment.amount;
          const newOutstanding = Math.max(0, c.totalValue - newPaid);
          return { ...c, totalPaid: newPaid, outstandingAmount: newOutstanding, updatedAt: new Date().toISOString() };
        }
        return c;
      }));
    }

    // Reconcile Project in local state
    const targetProjId = payment.projectId || invoices.find(i => i.id === payment.invoiceId)?.projectId;
    if (targetProjId) {
      setProjects(prev => prev.map(p => {
        if (p.id === targetProjId) {
          const newReceived = (p.receivedAmount || 0) + payment.amount;
          const newPending = Math.max(0, p.projectValue - newReceived);
          return { ...p, receivedAmount: newReceived, pendingAmount: newPending, updatedAt: new Date().toISOString() };
        }
        return p;
      }));
    }

    // Optimistically reconcile Partner Commission & Milestone tracking (backend handles authoritative SUM() math)
    const matchedRefs = partnerReferrals.filter(ref => ref.clientId === payment.clientId || (targetProjId && ref.projectId === targetProjId));
    if (matchedRefs.length > 0) {
      setPartnerReferrals(prev => prev.map(ref => {
        if (ref.clientId === payment.clientId || (targetProjId && ref.projectId === targetProjId)) {
          const newTotalPaid = ref.totalPaid + payment.amount;
          const newPendingPayment = Math.max(0, ref.dealValue - newTotalPaid);
          const newPaymentStatus = newTotalPaid >= ref.dealValue ? 'Fully Paid' : 'Partially Paid';
          const rawRate = ref.commissionRate || 0.10;
          const commRate = rawRate >= 1 ? rawRate / 100 : rawRate;
          const newCommissionEarned = Math.round(newTotalPaid * commRate);
          return {
            ...ref,
            totalPaid: newTotalPaid,
            cashCollectedAmount: newTotalPaid,
            pendingPayment: newPendingPayment,
            paymentStatus: newPaymentStatus,
            commissionEarned: newCommissionEarned,
            updatedAt: new Date().toISOString()
          };
        }
        return ref;
      }));

      for (const ref of matchedRefs) {
        const newTotalPaid = ref.totalPaid + payment.amount;
        const rawRate = ref.commissionRate || 0.10;
        const commRate = rawRate >= 1 ? rawRate / 100 : rawRate;
        const newCommissionEarned = Math.round(newTotalPaid * commRate);
        const commissionDelta = newCommissionEarned - ref.commissionEarned;
        setPartners(pPrev => pPrev.map(p => {
          if (p.id === ref.partnerId) {
            const updatedTotalEarnings = Math.max(0, p.totalEarnings + commissionDelta);
            const updatedPendingEarnings = Math.max(0, updatedTotalEarnings - p.paidEarnings);
            return {
              ...p,
              totalEarnings: updatedTotalEarnings,
              pendingEarnings: updatedPendingEarnings,
              updatedAt: new Date().toISOString()
            };
          }
          return p;
        }));
      }
    }

    logAudit('PAYMENT_RECORDED', 'Payment', newPayment.id, `Recorded payment of ₹${newPayment.amount.toLocaleString('en-IN')} from ${newPayment.clientName}`);
    toast.success('Payment Received 💰', `₹${newPayment.amount.toLocaleString('en-IN')} logged via ${newPayment.paymentMethod}`);

    crmService.recordPayment({ ...payment, id: tempId }).then(savedPayment => {
      const finalized: Payment = {
        ...savedPayment,
        clientName: savedPayment.clientName || payment.clientName,
        projectName: savedPayment.projectName || payment.projectName,
        invoiceNumber: savedPayment.invoiceNumber || payment.invoiceNumber
      };
      setPayments(prev => prev.map(p => p.id === tempId ? finalized : p));
    }).catch(err => handleSyncFailure('Payment Recording', err));
  };

  const deletePayment = (paymentId: string) => {
    recordTombstone(paymentId);
    const payment = payments.find(p => p.id === paymentId);
    if (payment) {
      if (payment.invoiceId) {
        setInvoices(prev => prev.map(inv => {
          if (inv.id === payment.invoiceId) {
            const newPaid = Math.max(0, (inv.paidAmount || 0) - payment.amount);
            const status: InvoiceStatus = newPaid <= 0 ? 'Sent' : (newPaid >= inv.total ? 'Paid' : 'Partially Paid');
            return { ...inv, paidAmount: newPaid, status };
          }
          return inv;
        }));
      }

      if (payment.clientId) {
        setClients(prev => prev.map(c => {
          if (c.id === payment.clientId) {
            const newPaid = Math.max(0, c.totalPaid - payment.amount);
            const newOutstanding = Math.max(0, c.totalValue - newPaid);
            return { ...c, totalPaid: newPaid, outstandingAmount: newOutstanding, updatedAt: new Date().toISOString() };
          }
          return c;
        }));
      }

      const targetProjId = payment.projectId || invoices.find(i => i.id === payment.invoiceId)?.projectId;
      if (targetProjId) {
        setProjects(prev => prev.map(p => {
          if (p.id === targetProjId) {
            const newReceived = Math.max(0, (p.receivedAmount || 0) - payment.amount);
            const newPending = Math.max(0, p.projectValue - newReceived);
            return { ...p, receivedAmount: newReceived, pendingAmount: newPending, updatedAt: new Date().toISOString() };
          }
          return p;
        }));
      }

      const matchedRefs = partnerReferrals.filter(ref => ref.clientId === payment.clientId || (targetProjId && ref.projectId === targetProjId));
      if (matchedRefs.length > 0) {
        setPartnerReferrals(prev => prev.map(ref => {
          if (ref.clientId === payment.clientId || (targetProjId && ref.projectId === targetProjId)) {
            const newTotalPaid = Math.max(0, ref.totalPaid - payment.amount);
            const newPendingPayment = Math.max(0, ref.dealValue - newTotalPaid);
            const rawRate = ref.commissionRate || 0.10;
            const commRate = rawRate >= 1 ? rawRate / 100 : rawRate;
            const newCommissionEarned = Math.round(newTotalPaid * commRate);
            return {
              ...ref,
              totalPaid: newTotalPaid,
              cashCollectedAmount: newTotalPaid,
              pendingPayment: newPendingPayment,
              paymentStatus: newTotalPaid <= 0 ? 'Pending' : (newPendingPayment === 0 ? 'Fully Paid' : 'Partially Paid'),
              commissionEarned: newCommissionEarned,
              updatedAt: new Date().toISOString()
            };
          }
          return ref;
        }));

        for (const ref of matchedRefs) {
          const newTotalPaid = Math.max(0, ref.totalPaid - payment.amount);
          const rawRate = ref.commissionRate || 0.10;
          const commRate = rawRate >= 1 ? rawRate / 100 : rawRate;
          const newCommissionEarned = Math.round(newTotalPaid * commRate);
          const commissionDelta = ref.commissionEarned - newCommissionEarned;
          setPartners(pPrev => pPrev.map(p => {
            if (p.id === ref.partnerId) {
              const updatedTotalEarnings = Math.max(0, p.totalEarnings - commissionDelta);
              const updatedPendingEarnings = Math.max(0, updatedTotalEarnings - p.paidEarnings);
              return {
                ...p,
                totalEarnings: updatedTotalEarnings,
                pendingEarnings: updatedPendingEarnings,
                updatedAt: new Date().toISOString()
              };
            }
            return p;
          }));
        }
      }

      logAudit('DELETE', 'Payment', paymentId, `Voided payment of ₹${payment.amount.toLocaleString('en-IN')}`);
    }

    setPayments(prev => prev.filter(p => p.id !== paymentId));
    toast.warning('Payment Voided', 'Payment record deleted and balances adjusted.');
    crmService.deletePayment(paymentId).catch(err => handleSyncFailure('Payment Deletion', err));
  };

  const createInvoiceFromMilestone = async (
    projectId: string,
    milestoneId: string,
    isGst: boolean = true,
    overrides?: { project?: Project; client?: Client; milestone?: ProjectMilestone }
  ) => {
    const project = overrides?.project || projects.find(p => p.id === projectId);
    const client = overrides?.client || clients.find(c => c.id === project?.clientId);
    const milestone = overrides?.milestone || project?.milestones?.find(m => m.id === milestoneId);
    if (!project || !milestone) return;

    if (milestone.isBilled) {
      toast.warning('Already Invoiced', 'This milestone has already been billed.');
      return;
    }

    const subtotal = milestone.amount || 5000;
    const taxRate = isGst ? 18 : 0;
    const tax = isGst ? Math.round(subtotal * 0.18) : 0;
    const total = subtotal + tax;
    const igst = isGst ? tax : 0;
    const invTempId = generateUUID();
    const invoiceNumber = generateUniqueInvoiceNumber(invoices);

    const newInvoice: Invoice = {
      id: invTempId,
      invoiceNumber,
      clientId: project.clientId,
      clientName: project.clientName,
      projectId: project.id,
      projectName: project.name,
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: milestone.dueDate || new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      items: [{
        description: `${project.name} - ${milestone.title}`,
        quantity: 1,
        unitPrice: subtotal,
        total: subtotal,
        hsnSac: isGst ? '998313' : undefined
      }],
      subtotal,
      isGst,
      gstType: isGst ? 'IGST' : undefined,
      taxRate,
      tax,
      igst,
      cgst: 0,
      sgst: 0,
      clientGstin: client?.gstTaxId || undefined,
      hsnSacCode: isGst ? '998313' : undefined,
      total,
      paidAmount: 0,
      status: 'Sent',
      notes: `Generated from milestone: ${milestone.title}${isGst ? ' (18% GST applied)' : ' (Non-GST)'}`,
      createdAt: new Date().toISOString()
    };

    setInvoices(prev => [newInvoice, ...prev]);

    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        const nextMilestones = (p.milestones || []).map(m =>
          m.id === milestoneId ? { ...m, isBilled: true, invoiceId: invTempId } : m
        );
        return { ...p, milestones: nextMilestones };
      }
      return p;
    }));

    toast.success('Invoice Generated', `${invoiceNumber} created for milestone "${milestone.title}"`);

    try {
      const outcome = await crmService.invoiceMilestoneAtomic(milestoneId, {
        isGst,
        invoiceId: invTempId,
        invoiceNumber,
        issueDate: newInvoice.issueDate,
        dueDate: newInvoice.dueDate,
        notes: newInvoice.notes
      });
      const finalized: Invoice = { ...outcome.invoice, projectName: outcome.invoice.projectName || project.name };
      setInvoices(prev => {
        const hasMatch = prev.some(i => i.id === invTempId || i.id === finalized.id || i.invoiceNumber === finalized.invoiceNumber);
        return hasMatch
          ? prev.map(i => (i.id === invTempId || i.id === finalized.id || i.invoiceNumber === finalized.invoiceNumber) ? finalized : i)
          : [finalized, ...prev];
      });
      setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
          const nextMilestones = (p.milestones || []).map(m =>
            m.id === milestoneId ? outcome.milestone : m
          );
          return { ...p, milestones: nextMilestones };
        }
        return p;
      }));
    } catch (err) {
      setInvoices(prev => prev.filter(i => i.id !== invTempId));
      setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
          const nextMilestones = (p.milestones || []).map(m =>
            m.id === milestoneId ? { ...m, isBilled: false, invoiceId: undefined } : m
          );
          return { ...p, milestones: nextMilestones };
        }
        return p;
      }));
      handleSyncFailure('Invoice Creation from Milestone', err);
    }
  };

  const addExpense = (expense: Omit<Expense, 'id' | 'createdAt'>) => {
    const tempId = generateUUID();
    const newExpense: Expense = {
      ...expense,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setExpenses(prev => [newExpense, ...prev]);
    logAudit('CREATE', 'Expense', newExpense.id, `Recorded expense: ${newExpense.description} (₹${newExpense.amount.toLocaleString('en-IN')})`);
    toast.success('Expense Logged', `₹${newExpense.amount.toLocaleString('en-IN')} recorded for ${newExpense.category}`);

    crmService.createExpense({ ...expense, id: tempId }).then(savedExpense => {
      setExpenses(prev => prev.map(e => e.id === tempId ? savedExpense : e));
    }).catch(err => handleSyncFailure('Expense Creation', err));
  };

  const updateExpense = (expenseId: string, updates: Partial<Expense>) => {
    setExpenses(prev => prev.map(e => (e.id === expenseId ? { ...e, ...updates } : e)));
    logAudit('UPDATE', 'Expense', expenseId, `Updated expense ${updates.description || expenseId}`);
    toast.success('Expense Updated', 'Expense record synchronized with MySQL.');
    crmService.updateExpense(expenseId, updates).catch(err => handleSyncFailure('Expense Update', err));
  };

  const deleteExpense = (expenseId: string) => {
    recordTombstone(expenseId);
    setExpenses(prev => prev.filter(e => e.id !== expenseId));
    toast.warning('Expense Removed', 'Expense item deleted.');
    crmService.deleteExpense(expenseId).catch(err => handleSyncFailure('Expense Deletion', err));
  };

  const updatePayment = (paymentId: string, updates: Partial<Payment>) => {
    const existing = payments.find(p => p.id === paymentId);
    setPayments(prev => prev.map(p => (p.id === paymentId ? { ...p, ...updates } : p)));
    if (existing?.invoiceId && updates.amount !== undefined && updates.amount !== existing.amount) {
      const delta = updates.amount - existing.amount;
      setInvoices(prev => prev.map(inv => {
        if (inv.id !== existing.invoiceId) return inv;
        const nextPaid = Math.max(0, (inv.paidAmount || 0) + delta);
        const status: InvoiceStatus = nextPaid <= 0 ? 'Sent' : (nextPaid >= inv.total ? 'Paid' : 'Partially Paid');
        return { ...inv, paidAmount: nextPaid, status };
      }));
    }
    logAudit('UPDATE', 'Payment', paymentId, `Updated payment receipt ${updates.transactionId || paymentId}`);
    toast.success('Payment Updated', 'Payment receipt updated and ledger reconciled.');
    crmService.updatePayment(paymentId, updates)
      .then(() => refreshFromCloud(true))
      .catch(err => handleSyncFailure('Payment Update', err));
  };

  // --- Agreements & Documents ---
  const addAgreement = (agreement: Omit<Agreement, 'id' | 'createdAt'>): Agreement => {
    const tempId = generateUUID();
    const newAgreement: Agreement = {
      ...agreement,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setAgreements(prev => [newAgreement, ...prev]);
    logAudit('CREATE', 'Agreement', newAgreement.id, `Created agreement: ${newAgreement.name}`);
    toast.success('Agreement Created', `${newAgreement.name} registered.`);

    crmService.createAgreement({ ...agreement, id: tempId }).then(savedAgreement => {
      const finalized: Agreement = {
        ...savedAgreement,
        clientName: savedAgreement.clientName || agreement.clientName,
        projectName: savedAgreement.projectName || agreement.projectName
      };
      setAgreements(prev => prev.map(a => a.id === tempId ? finalized : a));
    }).catch(err => handleSyncFailure('Agreement Creation', err));
    return newAgreement;
  };

  const addAgreementAsync = async (agreement: Omit<Agreement, 'id' | 'createdAt'>): Promise<Agreement> => {
    const tempId = generateUUID();
    const newAgreement: Agreement = {
      ...agreement,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setAgreements(prev => [newAgreement, ...prev]);
    logAudit('CREATE', 'Agreement', newAgreement.id, `Created agreement: ${newAgreement.name}`);
    try {
      const savedAgreement = await crmService.createAgreement({ ...agreement, id: tempId });
      const finalized: Agreement = {
        ...savedAgreement,
        clientName: savedAgreement.clientName || agreement.clientName,
        projectName: savedAgreement.projectName || agreement.projectName
      };
      setAgreements(prev => prev.map(a => a.id === tempId ? finalized : a));
      return finalized;
    } catch (err) {
      handleSyncFailure('Agreement Creation', err);
      throw err;
    }
  };

  const updateAgreement = (agreementId: string, updates: Partial<Agreement>) => {
    setAgreements(prev => prev.map(a => a.id === agreementId ? { ...a, ...updates } : a));
    toast.success('Agreement Updated', 'Contract status saved.');

    crmService.updateAgreement(agreementId, updates).catch(err => handleSyncFailure('Agreement Update', err));
  };

  const deleteAgreement = (agreementId: string) => {
    recordTombstone(agreementId);
    setAgreements(prev => prev.filter(a => a.id !== agreementId));
    toast.warning('Agreement Deleted', 'Agreement record removed.');
    crmService.deleteAgreement(agreementId).catch(err => handleSyncFailure('Agreement Deletion', err));
  };

  const addAgreementTemplate = async (tpl: Omit<AgreementTemplate, 'id' | 'createdAt'>): Promise<AgreementTemplate> => {
    const tempId = generateUUID();
    const optimistic: AgreementTemplate = {
      ...tpl,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setAgreementTemplates(prev => [optimistic, ...prev]);
    try {
      const saved = await crmService.createAgreementTemplate({ ...tpl, id: tempId });
      setAgreementTemplates(prev => prev.map(t => t.id === tempId ? saved : t));
      logAudit('CREATE', 'Agreement', saved.id, `Created agreement template: ${saved.name}`);
      toast.success('Template Saved', `${saved.name} is ready for instant reuse.`);
      return saved;
    } catch (err) {
      setAgreementTemplates(prev => prev.filter(t => t.id !== tempId));
      handleSyncFailure('Template Creation', err);
      throw err;
    }
  };

  const updateAgreementTemplate = async (templateId: string, updates: Partial<AgreementTemplate>): Promise<AgreementTemplate> => {
    setAgreementTemplates(prev => prev.map(t => t.id === templateId ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t));
    try {
      const saved = await crmService.updateAgreementTemplate(templateId, updates);
      setAgreementTemplates(prev => prev.map(t => t.id === templateId ? saved : t));
      toast.success('Template Updated', `${saved.name} saved.`);
      return saved;
    } catch (err) {
      handleSyncFailure('Template Update', err);
      throw err;
    }
  };

  const deleteAgreementTemplate = (templateId: string) => {
    recordTombstone(templateId);
    setAgreementTemplates(prev => prev.filter(t => t.id !== templateId));
    toast.warning('Template Removed', 'Agreement template deleted.');
    crmService.deleteAgreementTemplate(templateId).catch(err => handleSyncFailure('Template Deletion', err));
  };

  const sendAgreementForSigning = async (
    agreementId: string,
    payload: {
      signingOrder?: 'parallel' | 'sequential';
      autoStampAgx?: boolean;
      agxSignerName?: string;
      agxSignerEmail?: string;
      agxSignatureUrl?: string;
      renderedBody?: AgreementTemplateBody | null;
      fields?: AgreementFieldSchema[];
      fieldValues?: Record<string, string | boolean>;
      signers: Array<{
        roleId: string;
        roleName: string;
        signerOrder?: number;
        name: string;
        email: string;
        phone?: string;
        company?: string;
      }>;
    }
  ) => {
    const res = await crmService.sendAgreementForSigning(agreementId, payload);
    setAgreements(prev => prev.map(a => a.id === agreementId ? {
      ...a,
      ...res.agreement,
      clientName: res.agreement.clientName && res.agreement.clientName !== 'Client' ? res.agreement.clientName : a.clientName,
      projectName: res.agreement.projectName || a.projectName,
      signers: res.signers
    } : a));
    logAudit('UPDATE', 'Agreement', agreementId, `Dispatched signing links to ${res.signers.map(s => s.email).join(', ')}`);
    toast.success('Signing Links Ready', `${res.signers.length} signing invitation(s) generated.`);
    return res;
  };

  const voidAgreementSigning = async (agreementId: string, reason?: string) => {
    const updated = await crmService.voidAgreementSigning(agreementId, reason);
    setAgreements(prev => prev.map(a => a.id === agreementId ? {
      ...a,
      ...updated,
      clientName: updated.clientName && updated.clientName !== 'Client' ? updated.clientName : a.clientName,
      projectName: updated.projectName || a.projectName
    } : a));
    logAudit('UPDATE', 'Agreement', agreementId, `Voided signing request${reason ? `: ${reason}` : ''}`);
    toast.warning('Agreement Voided', 'Pending signing links have been revoked.');
    return updated;
  };

  const addDocument = (doc: Omit<DocumentItem, 'id' | 'createdAt'>) => {
    const tempId = generateUUID();
    const newDoc: DocumentItem = {
      ...doc,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setDocuments(prev => [newDoc, ...prev]);
    logAudit('CREATE', 'Agreement', newDoc.id, `Uploaded document: ${newDoc.title}`);
    toast.success('Document Uploaded', `${newDoc.title} saved to cloud.`);

    crmService.createDocument({ ...doc, id: tempId }).then(savedDoc => {
      const finalized: DocumentItem = {
        ...savedDoc,
        clientName: savedDoc.clientName || doc.clientName,
        projectName: savedDoc.projectName || doc.projectName
      };
      setDocuments(prev => prev.map(d => d.id === tempId ? finalized : d));
    }).catch(err => handleSyncFailure('Document Upload', err));
  };

  const deleteDocument = (docId: string) => {
    recordTombstone(docId);
    setDocuments(prev => prev.filter(d => d.id !== docId));
    toast.warning('Document Deleted', 'Document file removed.');
    crmService.deleteDocument(docId).catch(err => handleSyncFailure('Document Deletion', err));
  };

  // --- Credentials Vault ---
  const addCredential = async (cred: Omit<CredentialVaultItem, 'id' | 'createdAt' | 'updatedAt'>): Promise<CredentialVaultItem> => {
    const tempId = generateUUID();
    const newCred: CredentialVaultItem = {
      ...cred,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setCredentials(prev => [newCred, ...prev]);
    logAudit('CREATE', 'Credential', newCred.id, `Stored credential for platform: ${newCred.platformName}`);

    try {
      const savedCred = await crmService.createCredential({ ...cred, id: tempId });
      const finalized: CredentialVaultItem = {
        ...savedCred,
        clientName: cred.clientName || savedCred.clientName,
        projectName: cred.projectName || savedCred.projectName
      };
      setCredentials(prev => prev.map(c => c.id === tempId ? finalized : c));
      toast.success('Secret Vaulted', `${newCred.platformName} credential secured & encrypted.`);
      return finalized;
    } catch (err: any) {
      setCredentials(prev => prev.filter(c => c.id !== tempId));
      handleSyncFailure('Credential Save', err);
      throw err;
    }
  };

  const updateCredential = async (credId: string, updates: Partial<CredentialVaultItem>) => {
    setCredentials(prev => prev.map(c => c.id === credId ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c));
    try {
      await crmService.updateCredential(credId, updates);
      toast.success('Credential Updated', 'Secrets modified & encrypted in MySQL.');
    } catch (err) {
      handleSyncFailure('Credential Update', err);
    }
  };

  const deleteCredential = async (credId: string) => {
    recordTombstone(credId);
    setCredentials(prev => prev.filter(c => c.id !== credId));
    logAudit('DELETE', 'Credential', credId, `Deleted vault credential ID ${credId}`);
    toast.warning('Credential Deleted', 'Vault key permanently purged.');

    try {
      await crmService.deleteCredential(credId);
    } catch (err) {
      handleSyncFailure('Credential Deletion', err);
    }
  };

  const revealCredentialSecret = (credId: string) => {
    const cred = credentials.find(c => c.id === credId);
    if (cred) {
      logAudit('REVEAL_SECRET', 'Credential', credId, `Revealed secure password/API key for platform: ${cred.platformName}`);
      toast.info('Security Audit', `Decrypted key accessed for ${cred.platformName}`);
    }
  };

  // --- Project Onboarding & Portal Link Helpers ---
  const isProjectOnboarded = useCallback((projectId: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return { onboarded: false, hasAgreement: false, hasPayment: false, agreementStatus: 'None', paidAmount: 0 };

    const relatedAgreement = agreements.find(a => 
      a.projectId === projectId || (project.clientId && a.clientId === project.clientId)
    );
    const hasAgreement = relatedAgreement?.status === 'Signed';
    const directPayments = payments.filter(p => p.projectId === projectId || (project.clientId && p.clientId === project.clientId));
    const totalPaidSum = directPayments.reduce((s, p) => s + (isSettledPaymentStatus(p.status) ? p.amount : 0), 0);
    const paidAmount = Math.max(project.receivedAmount || 0, totalPaidSum);
    const hasPayment = paidAmount > 0;

    return {
      onboarded: hasAgreement && hasPayment,
      hasAgreement,
      hasPayment,
      agreementStatus: relatedAgreement ? relatedAgreement.status : 'None',
      paidAmount
    };
  }, [projects, agreements, payments]);

  const getProjectPortalUrl = useCallback((project: Project | string) => {
    const proj = typeof project === 'string' ? projects.find(p => p.id === project) : project;
    if (!proj) return '';
    const token = proj.portalToken || `prj_sec_${proj.id.slice(0, 8)}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/portal?token=${token}`;
  }, [projects]);

  const regenerateProjectPortalToken = (projectId: string) => {
    const newToken = `prj_sec_${Math.random().toString(36).substring(2, 8)}_${generateUUID().substring(0, 8)}`;
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, portalToken: newToken, updatedAt: new Date().toISOString() } : p));
    crmService.updateProject(projectId, { portalToken: newToken } as any).catch(() => {});
    logAudit('UPDATE', 'Project', projectId, `Regenerated client issue portal token`);
    toast.success('Portal Link Regenerated 🔗', 'The old link has been replaced with a new secure access link.');
    return newToken;
  };

  const toggleProjectPortal = (projectId: string, enabled: boolean) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, portalEnabled: enabled, updatedAt: new Date().toISOString() } : p));
    crmService.updateProject(projectId, { portalEnabled: enabled } as any).catch(() => {});
    toast.info(enabled ? 'Portal Enabled' : 'Portal Disabled', `Client issue upload portal is now ${enabled ? 'active' : 'suspended'}.`);
  };

  // --- Project Client Issues & QA Tickets Actions ---
  const addIssue = (issueData: Omit<ProjectIssue, 'id' | 'createdAt' | 'updatedAt' | 'ticketNumber'>) => {
    const tempId = generateUUID();
    const nextNum = issues.length + 1;
    const ticketNumber = `ISSUE-${new Date().getFullYear()}-${String(nextNum).padStart(3, '0')}`;

    const newIssue: ProjectIssue = {
      ...issueData,
      id: tempId,
      ticketNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setIssues(prev => [newIssue, ...prev]);

    // Dispatch instant real-time notification to CRM Admin
    const notifId = generateUUID();
    const newNotif: NotificationItem = {
      id: notifId,
      title: `🚨 New Issue: ${issueData.projectName}`,
      message: `Ticket #${ticketNumber} - "${issueData.title}" (${issueData.priority}) submitted by ${issueData.reporterName}`,
      type: (issueData.priority === 'Critical' || issueData.priority === 'High') ? 'urgent' : 'info',
      isRead: false,
      link: `/admin/projects?project=${issueData.projectId}&tab=issues`,
      createdAt: new Date().toISOString()
    };
    setNotifications(prev => [newNotif, ...prev]);

    logAudit('CREATE', 'Issue', tempId, `Client submitted issue #${ticketNumber}: "${issueData.title}" for project "${issueData.projectName}"`);
    toast.success('New Issue Logged 🚨', `Ticket #${ticketNumber} received for ${issueData.projectName}`);

    crmService.createIssue(newIssue).then(saved => {
      setIssues(prev => prev.map(i => i.id === tempId ? saved : i));
    }).catch(err => handleSyncFailure('Issue Creation', err));

    crmService.createNotification(newNotif).catch(() => {});

    return newIssue;
  };

  const updateIssue = (issueId: string, updates: Partial<ProjectIssue>) => {
    setIssues(prev => prev.map(i => i.id === issueId ? { ...i, ...updates, updatedAt: new Date().toISOString() } : i));
    toast.success('Issue Updated', 'Changes saved.');
    crmService.updateIssue(issueId, updates).catch(err => handleSyncFailure('Issue Update', err));
  };

  const updateIssueStatus = (issueId: string, status: IssueStatus, resolutionNotes?: string) => {
    const issue = issues.find(i => i.id === issueId);
    if (!issue) return;
    const oldStatus = issue.status;
    const updates: Partial<ProjectIssue> = {
      status,
      resolutionNotes: resolutionNotes !== undefined ? resolutionNotes : issue.resolutionNotes,
      resolvedAt: status === 'RESOLVED' || status === 'CLOSED' ? (issue.resolvedAt || new Date().toISOString()) : undefined,
      updatedAt: new Date().toISOString()
    };

    setIssues(prev => prev.map(i => i.id === issueId ? { ...i, ...updates } : i));
    logAudit('STATUS_CHANGE', 'Issue', issueId, `Changed issue #${issue.ticketNumber} status from ${oldStatus} to ${status}`);
    toast.info('Issue Stage Updated', `Ticket #${issue.ticketNumber} moved to ${status}`);

    crmService.updateIssue(issueId, updates).catch(err => handleSyncFailure('Issue Stage Update', err));
  };

  const deleteIssue = (issueId: string) => {
    recordTombstone(issueId);
    const issue = issues.find(i => i.id === issueId);
    setIssues(prev => prev.filter(i => i.id !== issueId));
    logAudit('DELETE', 'Issue', issueId, `Deleted issue ticket: ${issue?.ticketNumber || issueId}`);
    toast.warning('Issue Removed', `Ticket #${issue?.ticketNumber || 'Issue'} deleted.`);
    crmService.deleteIssue(issueId).catch(err => handleSyncFailure('Issue Deletion', err));
  };

  const convertIssueToTask = (issueId: string, assignedTo?: string) => {
    const issue = issues.find(i => i.id === issueId);
    if (!issue) return;

    const actorName = currentUser?.fullName || 'AGX Team';
    const devAssignee = assignedTo || issue.assignedTo || actorName || 'Natalia Varnan';

    addTask({
      title: `[Ticket #${issue.ticketNumber}] ${issue.title}`,
      description: `Origin: Client Portal Ticket #${issue.ticketNumber}\nReporter: ${issue.reporterName} (${issue.reporterEmail})\nIssue Type: ${issue.issueType}\nPriority: ${issue.priority}\n\nClient Notes:\n${issue.description}`,
      projectId: issue.projectId,
      projectName: issue.projectName,
      clientId: issue.clientId,
      clientName: issue.clientName,
      originIssueId: issue.id,
      assignedTo: devAssignee,
      priority: issue.priority === 'Critical' ? 'Urgent' : issue.priority,
      status: 'IN PROGRESS',
      dueDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      estimatedHours: 4,
      actualHours: 0
    });

    const updatedAdminNotes = `${issue.adminNotes ? issue.adminNotes + '\n' : ''}Converted to Sprint Task by ${actorName} on ${new Date().toLocaleDateString()}.`;
    updateIssue(issueId, {
      status: 'IN PROGRESS',
      assignedTo: devAssignee,
      adminNotes: updatedAdminNotes
    });

    logAudit('UPDATE', 'Issue', issueId, `Converted issue #${issue.ticketNumber} to engineering sprint task assigned to ${devAssignee}`);
    toast.success('Converted to Task 🎯', `Issue #${issue.ticketNumber} pushed to Sprints board assigned to ${devAssignee}`);
  };

  // --- Calendar ---
  const addCalendarEvent = (event: Omit<CalendarEvent, 'id' | 'createdAt'>) => {
    const tempId = generateUUID();
    const newEvent: CalendarEvent = {
      ...event,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setEvents(prev => [newEvent, ...prev]);
    logAudit('CREATE', 'Lead', newEvent.id, `Scheduled calendar event: ${newEvent.title}`);
    toast.success('Event Scheduled', `${newEvent.title} added to calendar.`);

    crmService.createCalendarEvent({ ...event, id: tempId }).then(savedEvent => {
      setEvents(prev => prev.map(e => e.id === tempId ? savedEvent : e));
    }).catch(err => handleSyncFailure('Calendar Event Creation', err));
  };

  const deleteCalendarEvent = (eventId: string) => {
    recordTombstone(eventId);
    setEvents(prev => prev.filter(e => e.id !== eventId));
    toast.warning('Event Removed', 'Calendar item removed.');
    crmService.deleteCalendarEvent(eventId).catch(err => handleSyncFailure('Calendar Event Deletion', err));
  };

  // --- Team Members ---
  const addTeamMember = (profile: Omit<UserProfile, 'id'>) => {
    const tempId = generateUUID();
    const newMember: UserProfile = { ...profile, id: tempId };
    setTeamMembers(prev => [...prev, newMember]);
    toast.success('Team Member Added', `${profile.fullName} added as ${profile.role}`);

    crmService.createProfile({ ...profile, id: tempId }).then(saved => {
      setTeamMembers(prev => prev.map(u => u.id === tempId ? saved : u));
    }).catch(err => handleSyncFailure('Staff Profile Creation', err));
  };

  const updateTeamMember = (userId: string, updates: Partial<UserProfile>) => {
    setTeamMembers(prev => prev.map(u => u.id === userId ? { ...u, ...updates } : u));
    toast.success('Staff Updated', 'Staff details saved successfully.');
    crmService.updateProfile(userId, updates).catch(err => handleSyncFailure('Staff Profile Update', err));
  };

  const resetStaffPassword = (userId: string, newPassword: string) => {
    setTeamMembers(prev => prev.map(u => u.id === userId ? { ...u, passwordHash: newPassword } : u));
    logAudit('UPDATE', 'User', userId, `Reset password for staff ID ${userId}`);
    toast.success('Password Changed', 'Staff credentials updated in MySQL.');
    crmService.resetStaffPassword(userId, newPassword).catch(err => handleSyncFailure('Staff Password Reset', err));
  };

  const toggleStaffStatus = (userId: string) => {
    const member = teamMembers.find(u => u.id === userId);
    if (!member) return;
    const newStatus = !member.isActive;
    setTeamMembers(prev => prev.map(u => u.id === userId ? { ...u, isActive: newStatus } : u));
    logAudit('UPDATE', 'User', userId, `${newStatus ? 'Activated' : 'Suspended'} staff account ${member.fullName}`);
    toast.info(newStatus ? 'Account Activated' : 'Account Suspended', `${member.fullName} is now ${newStatus ? 'Active' : 'Suspended'}.`);
    crmService.toggleStaffStatus(userId, newStatus).catch(err => handleSyncFailure('Staff Status Update', err));
  };

  const updateTeamRole = (userId: string, role: UserRole) => {
    setTeamMembers(prev => prev.map(u => u.id === userId ? { ...u, role } : u));
    toast.success('Role Updated', `Permissions updated to ${role}`);

    crmService.updateProfileRole(userId, role).catch(err => handleSyncFailure('Staff Role Update', err));
  };

  const deleteTeamMember = (userId: string) => {
    setTeamMembers(prev => prev.filter(u => u.id !== userId));
    toast.warning('Staff Removed', 'Staff account removed.');
    crmService.deleteProfile(userId).catch(err => handleSyncFailure('Staff Deletion', err));
  };

  // Notifications
  const markNotificationAsRead = (notifId: string) => {
    setNotifications(prev => prev.map(n => n.id === notifId ? { ...n, isRead: true } : n));
    crmService.markNotificationRead(notifId).catch(err => handleSyncFailure('Notification Update', err));
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    toast.info('Notifications Cleared', 'All notifications marked as read.');
    crmService.markAllNotificationsRead().catch(err => handleSyncFailure('Mark Notifications Read', err));
  };

  // --- Scoped Access Control for 'Partnership' Role ---
  // If the active user has the 'Partnership' role, they must ONLY see:
  // 1. Clients assigned to them (partnerId === user.id or partnerName === user.fullName or accountManager === user.fullName)
  // 2. Clients created by them (createdById === user.id or createdByName === user.fullName)
  // Downstream entities (projects, invoices, quotations, payments, tasks, agreements, documents, credentials, events, issues, leads, expenses)
  // are strictly filtered to those belonging to these visible clients or assigned to this partnership user.
  const isPartnership = currentUser?.role === 'Partnership';
  const currentUserId = currentUser?.id || '';
  const currentUserLowerName = (currentUser?.fullName || '').trim().toLowerCase();

  const visibleClients = isPartnership
    ? clients.filter(c =>
        (currentUserId && c.partnerId === currentUserId) ||
        (currentUserLowerName && c.partnerName && c.partnerName.toLowerCase() === currentUserLowerName) ||
        (currentUserLowerName && c.accountManager && c.accountManager.toLowerCase() === currentUserLowerName) ||
        (currentUserId && c.createdById === currentUserId) ||
        (currentUserLowerName && c.createdByName && c.createdByName.toLowerCase() === currentUserLowerName)
      )
    : clients;

  const visibleClientIds = new Set(visibleClients.map(c => c.id).filter(Boolean));
  const visibleClientNames = new Set(visibleClients.flatMap(c => [c.company, c.name]).filter(Boolean).map(n => n.toLowerCase()));

  const visibleProjects = isPartnership
    ? projects.filter(p =>
        (p.clientId && visibleClientIds.has(p.clientId)) ||
        (p.clientName && visibleClientNames.has(p.clientName.toLowerCase()))
      )
    : projects;

  const visibleProjectIds = new Set(visibleProjects.map(p => p.id).filter(Boolean));

  const visibleInvoices = isPartnership
    ? invoices.filter(i =>
        (i.clientId && visibleClientIds.has(i.clientId)) ||
        (i.clientName && visibleClientNames.has(i.clientName.toLowerCase())) ||
        (i.projectId && visibleProjectIds.has(i.projectId))
      )
    : invoices;

  const visibleInvoiceIds = new Set(visibleInvoices.map(i => i.id).filter(Boolean));

  const visibleQuotations = isPartnership
    ? quotations.filter(q =>
        (q.clientId && visibleClientIds.has(q.clientId)) ||
        (q.clientName && visibleClientNames.has(q.clientName.toLowerCase()))
      )
    : quotations;

  const visiblePayments = isPartnership
    ? payments.filter(p =>
        (p.clientId && visibleClientIds.has(p.clientId)) ||
        (p.clientName && visibleClientNames.has(p.clientName.toLowerCase())) ||
        (p.invoiceId && visibleInvoiceIds.has(p.invoiceId)) ||
        (p.projectId && visibleProjectIds.has(p.projectId))
      )
    : payments;

  const visibleTasks = isPartnership
    ? tasks.filter(t =>
        (t.clientId && visibleClientIds.has(t.clientId)) ||
        (t.clientName && visibleClientNames.has(t.clientName.toLowerCase())) ||
        (t.projectId && visibleProjectIds.has(t.projectId)) ||
        (currentUserLowerName && t.assignedTo && t.assignedTo.toLowerCase() === currentUserLowerName)
      )
    : tasks;

  const visibleAgreements = isPartnership
    ? agreements.filter(a =>
        (a.clientId && visibleClientIds.has(a.clientId)) ||
        (a.clientName && visibleClientNames.has(a.clientName.toLowerCase())) ||
        (a.projectId && visibleProjectIds.has(a.projectId))
      )
    : agreements;

  const visibleDocuments = isPartnership
    ? documents.filter(d =>
        (d.clientId && visibleClientIds.has(d.clientId)) ||
        (d.projectId && visibleProjectIds.has(d.projectId))
      )
    : documents;

  const visibleCredentials = isPartnership
    ? credentials.filter(c =>
        (c.clientId && visibleClientIds.has(c.clientId)) ||
        (c.clientName && visibleClientNames.has(c.clientName.toLowerCase())) ||
        (c.projectId && visibleProjectIds.has(c.projectId))
      )
    : credentials;

  const visibleEvents = isPartnership
    ? events.filter(e =>
        (e.relatedClientId && visibleClientIds.has(e.relatedClientId)) ||
        (e.relatedProjectId && visibleProjectIds.has(e.relatedProjectId)) ||
        (currentUserLowerName && e.participants && e.participants.some(pt => pt.toLowerCase() === currentUserLowerName))
      )
    : events;

  const visibleIssues = isPartnership
    ? issues.filter(iss =>
        (iss.clientId && visibleClientIds.has(iss.clientId)) ||
        (iss.projectId && visibleProjectIds.has(iss.projectId))
      )
    : issues;

  const visibleLeads = isPartnership
    ? leads.filter(l =>
        (currentUserId && l.partnerId === currentUserId) ||
        (currentUserLowerName && l.partnerName && l.partnerName.toLowerCase() === currentUserLowerName) ||
        (currentUserLowerName && l.assignedTo && l.assignedTo.toLowerCase() === currentUserLowerName)
      )
    : leads;

  const visibleExpenses = isPartnership
    ? expenses.filter(e =>
        (e.clientId && visibleClientIds.has(e.clientId)) ||
        (e.clientName && visibleClientNames.has(e.clientName.toLowerCase())) ||
        (e.projectId && visibleProjectIds.has(e.projectId))
      )
    : expenses;

  const visiblePartnerPayouts = isPartnership
    ? partnerPayouts.filter(p =>
        (currentUserId && p.partnerId === currentUserId) ||
        (currentUserLowerName && p.partnerName && p.partnerName.toLowerCase() === currentUserLowerName)
      )
    : partnerPayouts;

  // Computed Financials (Calculated dynamically over scoped arrays — FX converted to INR + Partner payouts counted once)
  const settledPaymentsList = visiblePayments.filter(p => isSettledPaymentStatus(p.status));
  const revenueCurrencyBreakdown = computeCurrencyBreakdown(
    settledPaymentsList,
    (p) => p.currency || invoices.find(inv => inv.id === p.invoiceId)?.currency || 'INR',
    (p) => p.amount || 0,
    companySettings.fxRates
  );
  const totalRevenue = revenueCurrencyBreakdown.baseInrTotal;

  const partnerPayoutsTotal = visiblePartnerPayouts
    .filter(p => p.status === 'Completed' || (p.status as string) === 'Paid')
    .reduce((acc, p) => acc + (p.amount || 0), 0);
  const directExpensesTotal = visibleExpenses
    .filter(e => !(e.description || '').startsWith('Partner Commission Payout'))
    .reduce((acc, e) => acc + e.amount, 0);
  const totalExpenses = directExpensesTotal + partnerPayoutsTotal;
  const netProfit = totalRevenue - totalExpenses;
  const profitMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : '0';

  const unpaidCollectibleInvoices = visibleInvoices.filter(i => i.status !== 'Paid' && isCollectibleInvoice(i));
  const outstandingCurrencyBreakdown = computeCurrencyBreakdown(
    unpaidCollectibleInvoices,
    (i) => i.currency || 'INR',
    (i) => Math.max(0, (i.total || 0) - (i.paidAmount || 0)),
    companySettings.fxRates
  );
  const outstandingInvoicesTotal = outstandingCurrencyBreakdown.baseInrTotal;

  // Computed Sales Funnel
  const wonLeads = visibleLeads.filter(l => l.status === 'WON').length;
  const totalLeadsCount = visibleLeads.length;
  const conversionRate = totalLeadsCount > 0 ? Math.round((wonLeads / totalLeadsCount) * 100) : 0;
  const pipelineValue = visibleLeads
    .filter(l => l.status !== 'LOST' && l.status !== 'WON')
    .reduce((acc, l) => acc + (l.estimatedDealValue || 0), 0);

  // Computed Productivity
  const completedTasks = visibleTasks.filter(t => t.status === 'COMPLETED').length;
  const totalTasks = visibleTasks.length;
  const taskCompletionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Dynamic Permissions Evaluator (supports both legacy boolean and granular V/C/E/D action grants)
  const hasPermission = useCallback((module: CrmModuleKey): boolean => {
    if (!currentUser) return false;
    return (
      hasActionPermission(currentUser.permissions, currentUser.role, module, 'view') ||
      hasActionPermission(currentUser.permissions, currentUser.role, module, 'create') ||
      hasActionPermission(currentUser.permissions, currentUser.role, module, 'edit') ||
      hasActionPermission(currentUser.permissions, currentUser.role, module, 'delete')
    );
  }, [currentUser]);

  const canPerformAction = useCallback((module: CrmModuleKey, action: ModuleAction): boolean => {
    if (!currentUser) return false;
    return hasActionPermission(currentUser.permissions, currentUser.role, module, action);
  }, [currentUser]);

  // Permissions Check Helpers
  const canAccessFinance = hasPermission('finance');
  const canAccessCredentials = hasPermission('vault');
  const canManageLeads = hasPermission('leads');
  const canManageProjects = hasPermission('projects');
  const canManageUsers = hasPermission('settings') || (Boolean(currentUser) && ['Super Admin', 'Admin'].includes(currentUser!.role));

  const resetToSampleData = () => {
    refreshFromCloud(false);
  };

  // --- Partner Program Handlers ---
  const createPartner = (partner: Omit<Partner, 'id' | 'createdAt' | 'updatedAt'>) => {
    const tempId = generateUUID();
    const newPartner: Partner = {
      ...partner,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setPartners(prev => [newPartner, ...prev]);
    logAudit('CREATE', 'Partner', tempId, `Created partner ${newPartner.name} (${newPartner.referralCode})`);
    toast.success('Partner Created', `Partner "${newPartner.name}" onboarded successfully.`);

    crmService.createPartner({ ...partner, id: tempId }).then(saved => {
      setPartners(prev => prev.map(p => p.id === tempId ? saved : p));
    }).catch(err => handleSyncFailure('Partner Creation', err));
  };

  const updatePartner = (id: string, updates: Partial<Partner>) => {
    setPartners(prev => prev.map(p => p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p));
    toast.success('Partner Updated', 'Partner profile and commission settings saved.');
    crmService.updatePartner(id, updates).catch(err => handleSyncFailure('Partner Update', err));
  };

  const deletePartner = (id: string) => {
    recordTombstone(id);
    const partner = partners.find(p => p.id === id);
    setPartners(prev => prev.filter(p => p.id !== id));
    setPartnerReferrals(prev => prev.filter(r => r.partnerId !== id));
    setLeads(prev => prev.map(l => l.partnerId === id ? { ...l, partnerId: undefined } : l));
    setClients(prev => prev.map(c => c.partnerId === id ? { ...c, partnerId: undefined } : c));
    logAudit('DELETE', 'Partner', id, `Removed partner ${partner?.name || id} (client & lead records preserved)`);
    toast.warning('Partner Deleted', 'Partner removed from active roster. Existing client/lead profiles were preserved.');
    crmService.deletePartner(id).catch(err => handleSyncFailure('Partner Deletion', err));
  };

  const addPartnerReferral = async (referral: Omit<PartnerReferral, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<PartnerReferral | null> => {
    const tempId = referral.id || generateUUID();
    const newReferral: PartnerReferral = {
      ...referral,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setPartnerReferrals(prev => [newReferral, ...prev]);
    toast.success('Referral Registered', `Referral client "${newReferral.clientName}" registered into pipeline.`);

    try {
      const saved = await crmService.createPartnerReferral({ ...referral, id: tempId });
      setPartnerReferrals(prev => prev.map(r => r.id === tempId ? saved : r));
      return saved;
    } catch (err) {
      setPartnerReferrals(prev => prev.filter(r => r.id !== tempId));
      handleSyncFailure('Partner Referral Creation', err);
      return null;
    }
  };

  // Atomic creation of Lead and Partner Referral (Role-Safe: Staff uses /crm/*, Partner uses /partner/referrals)
  const addPartnerLeadReferral = async (
    partner: Partner,
    payload: {
      clientName: string;
      company: string;
      clientEmail?: string;
      clientPhone?: string;
      projectType: string;
      dealValue: number;
      notes?: string;
      city?: string;
      productCategory?: AgxProductCategory;
      sopStage?: LeadStageSop;
      budgetRange?: string;
    }
  ): Promise<{ lead: Lead; referral: PartnerReferral }> => {
    const leadId = generateUUID();
    const referralId = generateUUID();
    const now = new Date().toISOString();

    const rate = partner.isCustomRate && partner.customCommissionRate
      ? partner.customCommissionRate
      : (partner.commissionRate && partner.commissionRate >= 1 ? partner.commissionRate / 100 : (partner.commissionRate || 0.10));

    const newLead: Lead = {
      id: leadId,
      name: payload.clientName,
      company: payload.company || payload.clientName,
      email: payload.clientEmail || '',
      phone: payload.clientPhone || '',
      interestedService: payload.projectType,
      estimatedDealValue: payload.dealValue,
      probability: 60,
      source: `Partner Referral (${partner.name} - ${partner.referralCode})`,
      priority: 'High',
      status: 'NEW',
      sopStage: payload.sopStage || 'Prospect Identified',
      productCategory: payload.productCategory,
      budgetRange: payload.budgetRange,
      location: payload.city,
      assignedTo: 'Unassigned',
      partnerId: partner.id,
      partnerName: partner.name,
      partnerCode: partner.referralCode,
      notes: payload.notes ? `Referred by AGX Partner: ${partner.name} (${partner.company || partner.email}). Notes: ${payload.notes}` : `Referred by AGX Partner: ${partner.name} (${partner.company || partner.email}).`,
      createdAt: now,
      updatedAt: now
    };

    const newReferral: PartnerReferral = {
      id: referralId,
      partnerId: partner.id,
      leadId: leadId,
      partnerName: partner.name,
      clientName: payload.clientName,
      company: payload.company || payload.clientName,
      clientEmail: payload.clientEmail || undefined,
      clientPhone: payload.clientPhone || undefined,
      city: payload.city || undefined,
      projectType: payload.projectType,
      productCategory: payload.productCategory,
      budgetRange: payload.budgetRange,
      sopStage: payload.sopStage || 'Prospect Identified',
      dealValue: payload.dealValue,
      totalPaid: 0,
      cashCollectedAmount: 0,
      pendingPayment: payload.dealValue,
      dealStatus: 'NEW',
      paymentStatus: 'Pending',
      commissionRate: rate,
      commissionEarned: 0,
      commissionPaid: 0,
      notes: payload.notes || undefined,
      createdAt: now,
      updatedAt: now
    };

    setLeads(prev => [newLead, ...prev]);
    setPartnerReferrals(prev => [newReferral, ...prev]);
    logAudit('CREATE', 'Lead', leadId, `Partner ${partner.name} registered lead: ${newLead.name} (${newLead.company})`);
    toast.success('Referral Registered! 🚀', `${newLead.name} added to pipeline.`);

    try {
      const isPartnerRoute = typeof window !== 'undefined' && (window.location.pathname.startsWith('/partner') || window.location.hash.startsWith('#partner'));
      const hasStaffJwt = typeof window !== 'undefined' && !isPartnerRoute && Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token'));
      if (hasStaffJwt) {
        const savedLead = await crmService.createLead(newLead);
        setLeads(prev => prev.map(l => l.id === leadId ? savedLead : l));
        const savedRef = await crmService.createPartnerReferral({ ...newReferral, leadId: savedLead.id });
        setPartnerReferrals(prev => prev.map(r => r.id === referralId ? savedRef : r));
        return { lead: savedLead, referral: savedRef };
      } else {
        // Partner session: POST /api/partner/referrals atomically creates both Lead and Referral on server
        const savedRef = await crmService.createPartnerReferral(newReferral);
        setPartnerReferrals(prev => prev.map(r => r.id === referralId ? savedRef : r));
        if (savedRef.leadId && savedRef.leadId !== leadId) {
          setLeads(prev => prev.map(l => l.id === leadId ? { ...l, id: savedRef.leadId! } : l));
        }
        return { lead: newLead, referral: savedRef };
      }
    } catch (err: any) {
      setLeads(prev => prev.filter(l => l.id !== leadId));
      setPartnerReferrals(prev => prev.filter(r => r.id !== referralId));
      handleSyncFailure('Partner Referral Registration', err);
      throw err;
    }
  };

  const updatePartnerReferral = (id: string, updates: Partial<PartnerReferral> & { utrSubmission?: any }) => {
    const now = new Date().toISOString();
    const existing = partnerReferrals.find(r => r.id === id);

    setPartnerReferrals(prev => prev.map(r => {
      if (r.id !== id) return r;
      const mergedUtrs = updates.utrSubmission
        ? [{ id: generateUUID(), ...updates.utrSubmission, reportedAt: now, status: 'Pending Verification' as const }, ...(r.utrSubmissions || [])]
        : (updates.utrSubmissions ?? r.utrSubmissions);
      return { ...r, ...updates, utrSubmissions: mergedUtrs, updatedAt: now };
    }));

    // Keep linked Lead synchronized in state & trigger Staff sync
    if (existing?.leadId) {
      setLeads(prev => prev.map(l => {
        if (l.id !== existing.leadId) return l;
        return {
          ...l,
          name: updates.clientName ?? l.name,
          company: updates.company ?? l.company,
          phone: updates.clientPhone ?? l.phone,
          email: updates.clientEmail ?? l.email,
          location: updates.city ?? l.location,
          sopStage: updates.sopStage ?? l.sopStage,
          productCategory: updates.productCategory ?? l.productCategory,
          budgetRange: updates.budgetRange ?? l.budgetRange,
          qualification: updates.qualification ?? l.qualification,
          problemIdentified: updates.problemIdentified ?? l.problemIdentified,
          currentProcess: updates.currentProcess ?? l.currentProcess,
          status: (updates.dealStatus && ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION', 'WON', 'LOST'].includes(updates.dealStatus))
            ? (updates.dealStatus as LeadStatus)
            : l.status,
          notes: updates.notes ?? l.notes,
          updatedAt: now
        };
      }));
    }

    crmService.updatePartnerReferral(id, updates).catch(err => handleSyncFailure('Partner Referral Update', err));
  };

  const deletePartnerReferral = (id: string) => {
    recordTombstone(id);
    setPartnerReferrals(prev => prev.filter(r => r.id !== id));
    toast.warning('Referral Removed', 'Referral link removed.');
    crmService.deletePartnerReferral(id).catch(err => handleSyncFailure('Partner Referral Deletion', err));
  };

  const addPartnerEodReport = (report: Omit<PartnerEodReport, 'id' | 'submittedAt'>) => {
    const newReport: PartnerEodReport = {
      ...report,
      id: generateUUID(),
      submittedAt: new Date().toISOString()
    };
    setPartnerEodReports(prev => [newReport, ...prev]);
    toast.success('EOD Report Submitted', 'Your daily prospecting scorecard & observations have been saved.');
    const isPartnerRoute = typeof window !== 'undefined' && (window.location.pathname.includes('partner') || window.location.hash.includes('partner'));
    const hasStaffJwt = typeof window !== 'undefined' && Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token')) && !isPartnerRoute;
    const endpoint = hasStaffJwt ? '/crm/partner-eod-reports' : '/partner/eod-reports';
    apiClient.post(endpoint, {
      id: newReport.id,
      partner_id: newReport.partnerId,
      partner_name: newReport.partnerName,
      date: newReport.date,
      city: newReport.city || null,
      primary_category: newReport.primaryCategory,
      secondary_category: newReport.secondaryCategory || null,
      metrics: newReport.metrics,
      observations: newReport.observations,
      submitted_at: newReport.submittedAt,
      reviewed_by_admin: 0
    }).then(res => {
      if (!res?.success) throw new Error(res?.error || 'Failed to save EOD report in MySQL');
    }).catch(err => handleSyncFailure('EOD Report Submission', err));
    return newReport;
  };

  const updatePartnerEodReport = async (id: string, updates: Partial<PartnerEodReport>) => {
    const now = new Date().toISOString();
    setPartnerEodReports(prev => prev.map(r => r.id === id ? {
      ...r,
      ...updates,
      submittedAt: now
    } : r));
    const isPartnerRoute = typeof window !== 'undefined' && (window.location.pathname.includes('partner') || window.location.hash.includes('partner'));
    const hasStaffJwt = typeof window !== 'undefined' && Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token')) && !isPartnerRoute;
    const endpoint = hasStaffJwt ? `/crm/partner-eod-reports/${id}` : `/partner/eod-reports/${id}`;
    try {
      const res = await apiClient.put(endpoint, {
        date: updates.date,
        city: updates.city,
        primary_category: updates.primaryCategory,
        secondary_category: updates.secondaryCategory,
        metrics: updates.metrics,
        observations: updates.observations,
        submitted_at: now
      });
      if (!res?.success) throw new Error(res?.error || 'Failed to update EOD report in MySQL');
      toast.success('EOD Report Updated', 'Your updated daily scorecard & notes have been saved.');
    } catch (err: any) {
      handleSyncFailure('EOD Report Update', err);
    }
  };

  const reviewPartnerEodReport = (id: string, adminFeedback: string, reviewedBy: string) => {
    const now = new Date().toISOString();
    setPartnerEodReports(prev => prev.map(r => r.id === id ? {
      ...r,
      reviewedByAdmin: true,
      adminFeedback,
      reviewedAt: now,
      reviewedBy
    } : r));
    toast.success('Report Reviewed', 'Feedback shared with partner.');
    apiClient.put(`/crm/partner-eod-reports/${id}`, {
      reviewed_by_admin: 1,
      admin_feedback: adminFeedback,
      reviewed_at: now,
      reviewed_by: reviewedBy
    }).then(res => {
      if (!res?.success) throw new Error(res?.error || 'Failed to save EOD review in MySQL');
    }).catch(err => handleSyncFailure('EOD Report Review', err));
  };

  const addDemoBookingRequest = async (req: Omit<DemoBookingRequest, 'id' | 'createdAt' | 'status'>): Promise<DemoBookingRequest> => {
    const tempId = generateUUID();
    const newReq: DemoBookingRequest = {
      ...req,
      id: tempId,
      status: 'Requested',
      createdAt: new Date().toISOString()
    };
    setDemoBookingRequests(prev => [newReq, ...prev]);
    if (req.referralId) {
      updatePartnerReferral(req.referralId, {
        demoRequestId: tempId,
        sopStage: 'Demo Scheduled',
        dealStatus: 'QUALIFIED'
      });
    }
    toast.success('Demo Requested', 'AGX Technical team notified for 30-min demonstration handoff.');
    try {
      const saved = await crmService.createDemoBookingRequest({ ...req, id: tempId, status: 'Requested' });
      setDemoBookingRequests(prev => prev.map(r => r.id === tempId ? saved : r));
      return saved;
    } catch (err) {
      handleSyncFailure('Demo Booking Request', err);
      return newReq;
    }
  };

  const updateDemoBookingRequest = async (id: string, updates: Partial<DemoBookingRequest>) => {
    setDemoBookingRequests(prev => prev.map(r => r.id === id ? { ...r, ...updates, updatedAt: new Date().toISOString() } : r));
    const current = demoBookingRequests.find(r => r.id === id);
    if (current && updates.referralId === undefined && current.referralId) {
      if (updates.status === 'Confirmed') {
        updatePartnerReferral(current.referralId, {
          sopStage: 'Demo Scheduled',
          dealStatus: 'QUALIFIED'
        });
      } else if (updates.status === 'Completed') {
        updatePartnerReferral(current.referralId, {
          sopStage: 'Demo Completed'
        });
      }
    }
    try {
      await crmService.updateDemoBookingRequest(id, updates);
      toast.success('Demo Status Updated', 'Demo scheduling, calendar event & partner alerts synced.');
      refreshFromCloud(true);
    } catch (err) {
      handleSyncFailure('Demo Request Update', err);
    }
  };

  const addGametapeReview = (review: Omit<PartnerGametapeReview, 'id' | 'createdAt'>) => {
    const tempId = generateUUID();
    const newReview: PartnerGametapeReview = {
      ...review,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setGametapeReviews(prev => [newReview, ...prev]);
    crmService.createGametapeReview({ ...review, id: tempId }).then(saved => {
      setGametapeReviews(prev => prev.map(g => g.id === tempId ? saved : g));
    }).catch(err => handleSyncFailure('Gametape Review Creation', err));
    toast.success('Gametape Review Logged', 'Partner sales call evaluation synced for partner coaching.');
    return newReview;
  };

  const uploadReferralDocument = async (
    referralId: string,
    file: File,
    clientName: string,
    company?: string,
    uploadedBy?: string
  ): Promise<ClientDocument> => {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token') || localStorage.getItem('agx_crm_partner_token') || sessionStorage.getItem('agx_crm_partner_token'))
      : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(`/api/partner/referrals/${encodeURIComponent(referralId)}/documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: file.name,
        fileData: base64,
        mimeType: file.type || 'application/octet-stream',
        clientName,
        company: company || '',
        uploadedBy: uploadedBy || 'Partner'
      })
    });

    const data = await response.json();
    if (!data.success) {
      throw new Error(data.error || 'Failed to upload document to Google Drive');
    }

    const newDoc: ClientDocument = data.document;

    setPartnerReferrals(prev => prev.map(r => {
      if (r.id === referralId || r.leadId === referralId) {
        const existingDocs = r.documents || [];
        return {
          ...r,
          driveFolderUrl: data.driveFolderUrl || r.driveFolderUrl,
          driveFolderId: newDoc.driveFolderId || r.driveFolderId,
          documents: [newDoc, ...existingDocs.filter(d => d.id !== newDoc.id)]
        };
      }
      return r;
    }));

    toast.success('Document Uploaded 📁', `"${file.name}" saved to Google Drive folder.`);
    return newDoc;
  };

  const fetchReferralDocuments = async (referralId: string): Promise<ClientDocument[]> => {
    try {
      const token = typeof window !== 'undefined'
        ? (localStorage.getItem('agx_crm_token') || localStorage.getItem('agx_crm_partner_token'))
        : null;
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/partner/referrals/${encodeURIComponent(referralId)}/documents`, { headers });
      const data = await res.json();
      if (data.success && Array.isArray(data.documents)) {
        setPartnerReferrals(prev => prev.map(r => {
          if (r.id === referralId || r.leadId === referralId) {
            return {
              ...r,
              documents: data.documents
            };
          }
          return r;
        }));
        return data.documents;
      }
      return [];
    } catch (err) {
      console.warn('[Fetch Referral Documents Error]', err);
      return [];
    }
  };

  const recordPartnerPayout = async (payout: Omit<PartnerPayout, 'id' | 'createdAt'>): Promise<boolean> => {
    const tempId = generateUUID();
    const tdsRate = payout.tdsRate ?? 0.05;
    const tdsAmount = payout.tdsAmount ?? Math.round((payout.amount || 0) * tdsRate);
    const netDisbursed = payout.netDisbursed ?? Math.max(0, (payout.amount || 0) - tdsAmount);
    const voucherNumber = payout.voucherNumber || `VCH-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

    const enrichedPayout = {
      ...payout,
      tdsRate,
      tdsAmount,
      netDisbursed,
      voucherNumber
    };

    const newPayout: PartnerPayout = {
      ...enrichedPayout,
      id: tempId,
      createdAt: new Date().toISOString()
    };
    setPartnerPayouts(prev => [newPayout, ...prev]);

    const prevPartnerSnapshot = partners.find(p => p.id === payout.partnerId);
    if (payout.status === 'Completed') {
      setPartners(prev => prev.map(p => {
        if (p.id === payout.partnerId) {
          const newPaid = p.paidEarnings + payout.amount;
          const newPending = Math.max(0, p.totalEarnings - newPaid);
          return {
            ...p,
            paidEarnings: newPaid,
            pendingEarnings: newPending,
            updatedAt: new Date().toISOString()
          };
        }
        return p;
      }));
    }

    try {
      const saved = await crmService.createPartnerPayout({ ...enrichedPayout, id: tempId });
      setPartnerPayouts(prev => prev.map(p => p.id === tempId ? {
        ...saved,
        partnerName: saved.partnerName || payout.partnerName
      } : p));
      logAudit('CREATE', 'Partner', saved.id || tempId, `${payout.status === 'Completed' ? 'Disbursed' : 'Requested'} partner payout of ₹${payout.amount.toLocaleString('en-IN')} via ${payout.paymentMethod} (Status: ${payout.status || 'Pending'})`);
      toast.success(
        payout.status === 'Completed' ? 'Commission Paid Out' : 'Payout Request Submitted',
        `₹${payout.amount.toLocaleString('en-IN')} ${payout.status === 'Completed' ? 'logged as paid to partner & reconciled in P&L.' : 'submitted for finance approval.'}`
      );
      return true;
    } catch (err: any) {
      // Roll back optimistic state on validation/server failure
      setPartnerPayouts(prev => prev.filter(p => p.id !== tempId));
      if (payout.status === 'Completed' && prevPartnerSnapshot) {
        setPartners(prev => prev.map(p => p.id === prevPartnerSnapshot.id ? prevPartnerSnapshot : p));
      }
      toast.error('Payout Request Failed', err?.message || 'Unable to process partner payout request.');
      return false;
    }
  };

  const updatePartnerPayout = async (payoutId: string, updates: Partial<PartnerPayout>) => {
    const existing = partnerPayouts.find(p => p.id === payoutId);
    if (!existing) return;

    setPartnerPayouts(prev => prev.map(p => p.id === payoutId ? { ...p, ...updates } : p));

    if (updates.status === 'Completed' && existing.status !== 'Completed') {
      const payoutAmount = updates.amount !== undefined ? updates.amount : existing.amount;
      const partnerId = existing.partnerId;

      setPartners(prev => prev.map(p => {
        if (p.id === partnerId) {
          const newPaid = p.paidEarnings + payoutAmount;
          const newPending = Math.max(0, p.totalEarnings - newPaid);
          return {
            ...p,
            paidEarnings: newPaid,
            pendingEarnings: newPending,
            updatedAt: new Date().toISOString()
          };
        }
        return p;
      }));

      logAudit('UPDATE', 'Partner', payoutId, `Approved partner payout of ₹${payoutAmount.toLocaleString('en-IN')} for ${existing.partnerName || 'Partner'}`);
      toast.success('Payout Approved & Disbursed', `₹${payoutAmount.toLocaleString('en-IN')} marked as Completed & reconciled in P&L.`);
    }

    try {
      await crmService.updatePartnerPayout(payoutId, updates);
      refreshFromCloud(true);
    } catch (err) {
      handleSyncFailure('Partner Payout Update', err);
    }
  };

  const rejectPartnerPayout = async (payoutId: string, reason = 'Rejected during finance verification') => {
    const existing = partnerPayouts.find(p => p.id === payoutId);
    if (!existing) return;

    try {
      const res = await apiClient.post<any>(`/crm/partner_payouts/${encodeURIComponent(payoutId)}/reject`, { reason });
      if (!res?.success) {
        throw new Error(res?.error || 'Failed to reject partner payout');
      }
      setPartnerPayouts(prev => prev.map(p => p.id === payoutId ? {
        ...p,
        status: 'Rejected',
        notes: res.data?.notes || reason
      } : p));
      toast.warning('Payout Request Rejected', `₹${existing.amount.toLocaleString('en-IN')} returned to partner available balance.`);
      refreshFromCloud(true);
    } catch (err) {
      handleSyncFailure('Partner Payout Rejection', err);
    }
  };

  const verifyUtrClaim = async (
    claim: { referralId: string; utrId: string; utrNumber: string; amount: number; paymentDate?: string; clientName?: string },
    approve: boolean
  ) => {
    try {
      const paymentId = generateUUID();
      const outcome = await crmService.verifyPartnerUtrClaim(claim.referralId, {
        utrId: claim.utrId,
        utrNumber: claim.utrNumber,
        amount: claim.amount,
        paymentDate: claim.paymentDate,
        approve,
        paymentId
      });
      setPartnerReferrals(prev => prev.map(r => r.id === claim.referralId ? outcome.referral : r));
      if (outcome.payment) {
        setPayments(prev => prev.some(p => p.id === outcome.payment!.id) ? prev : [outcome.payment!, ...prev]);
      }
      toast.success(
        approve ? 'UTR Claim Verified' : 'UTR Claim Rejected',
        approve
          ? `${claim.utrNumber} (₹${claim.amount.toLocaleString('en-IN')}) posted to Payments & reconciled for ${claim.clientName || 'Client'}.`
          : `${claim.utrNumber} marked rejected.`
      );
      refreshFromCloud(true);
    } catch (err) {
      handleSyncFailure('UTR Claim Verification', err);
      throw err;
    }
  };

  return {
    currentUser,
    isAuthenticated,
    teamMembers,
    resetToSampleData,
    switchRole,
    loginUser,
    logoutUser,
    leads: visibleLeads,
    addLead,
    updateLead,
    updateLeadStatus,
    deleteLead,
    addLeadActivity,
    updateLeadActivity,
    deleteLeadActivity,
    convertLeadToClient,
    clients: visibleClients,
    addClient,
    updateClient,
    deleteClient,
    projects: visibleProjects,
    addProject,
    updateProject,
    updateProjectStatus,
    deleteProject,
    addMilestone,
    updateMilestone,
    deleteMilestone,
    tasks: visibleTasks,
    addTask,
    updateTask,
    updateTaskStatus,
    deleteTask,
    invoices: visibleInvoices,
    addInvoice,
    updateInvoice,
    deleteInvoice,
    createInvoiceFromMilestone,
    payments: visiblePayments,
    recordPayment,
    updatePayment,
    addPayment: recordPayment,
    deletePayment,
    expenses: visibleExpenses,
    addExpense,
    updateExpense,
    deleteExpense,
    agreements: visibleAgreements,
    addAgreement,
    addAgreementAsync,
    updateAgreement,
    deleteAgreement,
    agreementTemplates,
    addAgreementTemplate,
    updateAgreementTemplate,
    deleteAgreementTemplate,
    sendAgreementForSigning,
    voidAgreementSigning,
    documents: visibleDocuments,
    addDocument,
    deleteDocument,
    credentials: visibleCredentials,
    addCredential,
    updateCredential,
    deleteCredential,
    revealCredentialSecret,
    events: visibleEvents,
    addCalendarEvent,
    deleteCalendarEvent,
    addTeamMember,
    createTeamMember: addTeamMember,
    updateTeamMember,
    resetStaffPassword,
    toggleStaffStatus,
    deleteTeamMember,
    updateTeamRole,
    updateTeamMemberRole: updateTeamRole,
    notifications,
    markNotificationAsRead,
    markAllNotificationsRead,
    auditLogs,
    logAudit,
    issues: visibleIssues,
    addIssue,
    updateIssue,
    updateIssueStatus,
    deleteIssue,
    convertIssueToTask,
    isProjectOnboarded,
    getProjectPortalUrl,
    regenerateProjectPortalToken,
    toggleProjectPortal,
    // Quotation Store & Handlers
    quotations: visibleQuotations,
    addQuotation,
    updateQuotation,
    deleteQuotation,
    convertQuotationToInvoice,
    totalQuotedValue: visibleQuotations.reduce((sum, q) => sum + (q.total || 0), 0),
    acceptedQuotationsCount: visibleQuotations.filter(q => q.status === 'Accepted' || q.status === 'Converted').length,
    pendingQuotationsCount: visibleQuotations.filter(q => q.status === 'Draft' || q.status === 'Sent').length,
    quotationConversionRate: visibleQuotations.length > 0 ? Math.round((visibleQuotations.filter(q => q.status === 'Accepted' || q.status === 'Converted').length / visibleQuotations.length) * 100) : 0,
    // Partner Program Store & Handlers
    partners,
    partnerReferrals,
    partnerPayouts: visiblePartnerPayouts,
    partnerEodReports,
    demoBookingRequests,
    gametapeReviews,
    // Raw arrays scoped consistently for active role
    allClients: visibleClients,
    allProjects: visibleProjects,
    createPartner,
    updatePartner,
    deletePartner,
    addPartnerReferral,
    addPartnerLeadReferral,
    updatePartnerReferral,
    deletePartnerReferral,
    uploadReferralDocument,
    fetchReferralDocuments,
    recordPartnerPayout,
    updatePartnerPayout,
    rejectPartnerPayout,
    verifyUtrClaim,
    addPartnerEodReport,
    updatePartnerEodReport,
    reviewPartnerEodReport,
    addDemoBookingRequest,
    updateDemoBookingRequest,
    addGametapeReview,
    isMySQLConnected,
    isLoading,
    isSyncing,
    lastSyncedAt,
    syncError,
    refreshFromCloud,
    totalRevenue,
    revenueCurrencyBreakdown,
    outstandingCurrencyBreakdown,
    companySettings,
    updateCompanySettings,
    directExpensesTotal,
    partnerPayoutsTotal,
    totalExpenses,
    netProfit,
    profitMargin,
    outstandingInvoicesTotal,
    conversionRate,
    pipelineValue,
    taskCompletionRate,
    batchMutateRecords,
    hasPermission,
    canPerformAction,
    canAccessFinance,
    canAccessCredentials,
    canManageLeads,
    canManageProjects,
    canManageUsers
  };
}

export type CrmStoreType = ReturnType<typeof useCrmStoreInternal>;
const CrmStoreContext = createContext<CrmStoreType | null>(null);

export const CrmStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const store = useCrmStoreInternal();
  return React.createElement(CrmStoreContext.Provider, { value: store }, children);
};

export function useCrmStore(): CrmStoreType {
  const context = useContext(CrmStoreContext);
  if (context) {
    return context;
  }
  return useCrmStoreInternal();
}

