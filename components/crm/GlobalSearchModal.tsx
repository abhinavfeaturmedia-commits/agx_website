import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Search, X, Users, Briefcase, CheckSquare, IndianRupee, Key, FileText,
  UserCheck, Shield, Globe, AlertTriangle, Tag, Trash2, Plus, ArrowRight, CornerDownLeft
} from 'lucide-react';
import { BorderBeam } from 'border-beam';
import { ThinkingOrb } from 'thinking-orbs';
import {
  Lead, Client, Project, Task, Invoice, CredentialVaultItem, Agreement,
  DocumentItem, UserProfile, Partner, ProjectIssue, Quotation,
  CrmModuleKey, hasActionPermission
} from '../../types/crm';
import { NativeModal } from '../ui/NativeModal';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  leads: Lead[];
  clients: Client[];
  projects: Project[];
  tasks: Task[];
  invoices: Invoice[];
  credentials: CredentialVaultItem[];
  agreements?: Agreement[];
  documents?: DocumentItem[];
  teamMembers?: UserProfile[];
  partners?: Partner[];
  issues?: ProjectIssue[];
  quotations?: Quotation[];
  currentUser?: UserProfile | null;
  onNavigate: (route: string, entityId?: string) => void;
}

interface PaletteEntry {
  uid: string;
  group: string;
  route: string;
  entityId?: string;
  title: string;
  subtitle: string;
  badge?: string;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  leads,
  clients,
  projects,
  tasks,
  invoices,
  credentials,
  agreements = [],
  documents = [],
  teamMembers = [],
  partners = [],
  issues = [],
  quotations = [],
  currentUser,
  onNavigate
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  // Reset search query & keyboard cursor whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onClose();
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const canView = (mod: CrmModuleKey): boolean => {
    if (!currentUser) return false;
    return hasActionPermission(currentUser.permissions, currentUser.role, mod, 'view');
  };

  const canCreate = (mod: CrmModuleKey): boolean => {
    if (!currentUser) return false;
    return hasActionPermission(currentUser.permissions, currentUser.role, mod, 'create');
  };

  const quickCommands: PaletteEntry[] = useMemo(() => {
    const cmds: PaletteEntry[] = [];
    if (canCreate('leads')) cmds.push({ uid: 'cmd:lead', group: 'Quick Commands', route: 'leads', entityId: 'new', title: '/new-lead — Create New Lead', subtitle: 'Open lead intake form', badge: '+ Lead' });
    if (canCreate('clients')) cmds.push({ uid: 'cmd:client', group: 'Quick Commands', route: 'clients', entityId: 'new', title: '/new-client — Add Client 360', subtitle: 'Provision client company account', badge: '+ Client' });
    if (canCreate('projects')) cmds.push({ uid: 'cmd:project', group: 'Quick Commands', route: 'projects', entityId: 'new', title: '/new-project — Start New Project', subtitle: 'Create project & client portal', badge: '+ Project' });
    if (canCreate('tasks')) cmds.push({ uid: 'cmd:task', group: 'Quick Commands', route: 'tasks', entityId: 'new', title: '/new-task — Create Sprint Task', subtitle: 'Add deliverable to Sprints board', badge: '+ Task' });
    if (canCreate('finance')) cmds.push({ uid: 'cmd:invoice', group: 'Quick Commands', route: 'finance', entityId: 'new', title: '/new-invoice — Issue Tax Invoice', subtitle: 'Launch GST / multi-currency invoice builder', badge: '+ Invoice' });
    if (canView('finance')) cmds.push({ uid: 'cmd:quote', group: 'Quick Commands', route: 'finance', entityId: 'new-quotation', title: '/new-quote — Create Quotation', subtitle: 'Draft commercial proposal', badge: '+ Quote' });
    cmds.push({ uid: 'cmd:trash', group: 'Quick Commands', route: 'trash', title: '/trash — Open Trash & Recycle Bin', subtitle: 'Restore soft-deleted CRM items', badge: 'Trash' });
    if (canView('settings')) cmds.push({ uid: 'cmd:settings', group: 'Quick Commands', route: 'settings', title: '/settings — Team RBAC & 2FA Security', subtitle: 'Manage permissions, 2FA & Company billing', badge: 'Settings' });
    return cmds;
  }, [currentUser]);

  const rawTrimmed = query.trim();
  const isSlashMode = rawTrimmed.startsWith('/');
  const q = (isSlashMode ? rawTrimmed.slice(1) : rawTrimmed).toLowerCase();

  const matchesText = (...fields: Array<string | number | undefined | null>) =>
    Boolean(q) && fields.some((f) => f !== undefined && f !== null && String(f).toLowerCase().includes(q));

  const flatResults = useMemo<PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [];

    if (!rawTrimmed || isSlashMode) {
      const cmdMatches = quickCommands.filter((c) => !q || c.title.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q));
      entries.push(...cmdMatches);
      if (isSlashMode || !rawTrimmed) return entries;
    }

    if (canView('leads')) {
      leads
        .filter((l) => matchesText(l.name, l.company, l.email, l.phone, l.interestedService, l.notes, l.location))
        .slice(0, 4)
        .forEach((l) => entries.push({
          uid: `lead:${l.id}`,
          group: 'Leads',
          route: 'leads',
          entityId: l.id,
          title: `${l.name} • ${l.company || 'Prospect'}`,
          subtitle: `${l.interestedService}${l.email ? ` • ${l.email}` : ''}${l.phone ? ` • ${l.phone}` : ''}`,
          badge: l.status
        }));
    }

    if (canView('clients')) {
      clients
        .filter((c) => matchesText(c.company, c.name, c.email, c.phone, c.gstTaxId, c.industry, c.notes))
        .slice(0, 4)
        .forEach((c) => entries.push({
          uid: `client:${c.id}`,
          group: 'Clients',
          route: 'clients',
          entityId: c.id,
          title: c.company || c.name,
          subtitle: `${c.name}${c.gstTaxId ? ` • GSTIN: ${c.gstTaxId}` : ''}${c.email ? ` • ${c.email}` : ''}`,
          badge: c.status
        }));
    }

    if (canView('projects')) {
      projects
        .filter((p) => matchesText(p.name, p.clientName, p.serviceType, p.description, p.portalToken))
        .slice(0, 4)
        .forEach((p) => entries.push({
          uid: `project:${p.id}`,
          group: 'Projects',
          route: 'projects',
          entityId: p.id,
          title: p.name,
          subtitle: `${p.clientName} • ${p.serviceType}`,
          badge: p.status
        }));
    }

    if (canView('tasks')) {
      tasks
        .filter((t) => matchesText(t.title, t.projectName, t.assignedTo, t.description))
        .slice(0, 4)
        .forEach((t) => entries.push({
          uid: `task:${t.id}`,
          group: 'Tasks',
          route: 'tasks',
          entityId: t.id,
          title: t.title,
          subtitle: `${t.projectName || 'Sprint'} • Assigned: ${t.assignedTo}`,
          badge: t.status
        }));
    }

    if (canView('finance')) {
      invoices
        .filter((inv) => matchesText(inv.invoiceNumber, inv.clientName, inv.clientGstin, inv.clientEmail, inv.notes))
        .slice(0, 4)
        .forEach((inv) => entries.push({
          uid: `invoice:${inv.id}`,
          group: 'Invoices',
          route: 'finance',
          entityId: inv.id,
          title: `${inv.invoiceNumber} • ${inv.clientName}`,
          subtitle: `${inv.currency || 'INR'} ${inv.total.toLocaleString()} • Due ${inv.dueDate}`,
          badge: inv.status
        }));

      quotations
        .filter((qt) => matchesText(qt.quotationNumber, qt.clientName, qt.recipientName, qt.companyName, qt.serviceTitle, qt.clientEmail))
        .slice(0, 3)
        .forEach((qt) => entries.push({
          uid: `quote:${qt.id}`,
          group: 'Quotations',
          route: 'finance',
          entityId: `quote:${qt.id}`,
          title: `${qt.quotationNumber} • ${qt.companyName || qt.recipientName || qt.clientName}`,
          subtitle: `${qt.serviceTitle || 'Proposal'} • ${qt.currency || 'INR'} ${qt.total.toLocaleString()}`,
          badge: qt.status
        }));
    }

    if (canView('issues')) {
      issues
        .filter((iss) => matchesText(iss.ticketNumber, iss.title, iss.reporterName, iss.reporterEmail, iss.projectName, iss.description))
        .slice(0, 3)
        .forEach((iss) => entries.push({
          uid: `issue:${iss.id}`,
          group: 'QA Tickets',
          route: 'issues',
          entityId: iss.id,
          title: `[${iss.ticketNumber}] ${iss.title}`,
          subtitle: `${iss.projectName} • ${iss.reporterName}`,
          badge: iss.status
        }));
    }

    if (canView('documents')) {
      agreements
        .filter((a) => matchesText(a.name, a.clientName, a.agreementType))
        .slice(0, 3)
        .forEach((a) => entries.push({
          uid: `agr:${a.id}`,
          group: 'Agreements & Docs',
          route: 'documents',
          entityId: a.id,
          title: a.name,
          subtitle: `${a.clientName} • ${a.agreementType}`,
          badge: a.status
        }));
      documents
        .filter((d) => matchesText(d.title, d.clientName, d.docType))
        .slice(0, 3)
        .forEach((d) => entries.push({
          uid: `doc:${d.id}`,
          group: 'Agreements & Docs',
          route: 'documents',
          entityId: d.id,
          title: d.title,
          subtitle: `${d.docType}${d.clientName ? ` • ${d.clientName}` : ''}`,
          badge: 'Doc'
        }));
    }

    if (canView('partners')) {
      partners
        .filter((p) => matchesText(p.name, p.company, p.email, p.phone, p.referralCode))
        .slice(0, 3)
        .forEach((p) => entries.push({
          uid: `partner:${p.id}`,
          group: 'Partners',
          route: 'partners',
          entityId: p.id,
          title: `${p.name} • ${p.company || 'Partner'}`,
          subtitle: `Code: ${p.referralCode}${p.email ? ` • ${p.email}` : ''}`,
          badge: p.status
        }));
    }

    if (canView('vault')) {
      credentials
        .filter((c) => matchesText(c.platformName, c.clientName, c.username, c.environment, c.notes))
        .slice(0, 3)
        .forEach((c) => entries.push({
          uid: `vault:${c.id}`,
          group: 'Vault',
          route: 'vault',
          entityId: c.id,
          title: c.platformName,
          subtitle: `${c.clientName || 'Workspace'}${c.username ? ` • ${c.username}` : ''}`,
          badge: c.environment || 'Vault'
        }));
    }

    if (canView('settings')) {
      teamMembers
        .filter((m) => matchesText(m.fullName, m.email, m.role, m.department, m.phone))
        .slice(0, 3)
        .forEach((m) => entries.push({
          uid: `staff:${m.id}`,
          group: 'Staff',
          route: 'settings',
          entityId: m.id,
          title: m.fullName,
          subtitle: `${m.email} • ${m.department || 'General'}`,
          badge: m.role
        }));
    }

    return entries;
  }, [rawTrimmed, isSlashMode, q, quickCommands, leads, clients, projects, tasks, invoices, quotations, issues, agreements, documents, partners, credentials, teamMembers, currentUser]);

  useEffect(() => {
    if (activeIndex >= flatResults.length) {
      setActiveIndex(0);
    }
  }, [flatResults.length, activeIndex]);

  if (!isOpen) return null;

  const handleSelect = (route: string, entityId?: string) => {
    onNavigate(route, entityId);
    onClose();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatResults[activeIndex] || flatResults[0];
      if (target) handleSelect(target.route, target.entityId);
    }
  };

  const grouped = flatResults.reduce<Record<string, Array<PaletteEntry & { flatIdx: number }>>>((acc, entry, idx) => {
    if (!acc[entry.group]) acc[entry.group] = [];
    acc[entry.group].push({ ...entry, flatIdx: idx });
    return acc;
  }, {});

  const groupIcon = (group: string) => {
    switch (group) {
      case 'Quick Commands': return <Plus size={13} className="text-[#CCFF00]" />;
      case 'Leads': return <UserCheck size={13} className="text-amber-400" />;
      case 'Clients': return <Users size={13} className="text-blue-400" />;
      case 'Projects': return <Briefcase size={13} className="text-indigo-400" />;
      case 'Tasks': return <CheckSquare size={13} className="text-emerald-400" />;
      case 'Invoices': return <IndianRupee size={13} className="text-[#CCFF00]" />;
      case 'Quotations': return <Tag size={13} className="text-sky-400" />;
      case 'QA Tickets': return <AlertTriangle size={13} className="text-rose-400" />;
      case 'Agreements & Docs': return <FileText size={13} className="text-purple-400" />;
      case 'Partners': return <Globe size={13} className="text-pink-400" />;
      case 'Vault': return <Key size={13} className="text-orange-400" />;
      case 'Staff': return <Shield size={13} className="text-teal-400" />;
      default: return <Search size={13} className="text-gray-400" />;
    }
  };

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      align="top"
      ariaLabel="Global CRM Command Palette"
      backdropClassName="backdrop:bg-black/70 backdrop:backdrop-blur-md"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: -12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -12 }}
        transition={{ type: 'spring', damping: 26, stiffness: 360 }}
        className="crm-theme w-full max-w-2xl bg-[#121620]/95 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl overflow-hidden relative mt-8 sm:mt-14"
      >
        {/* Command Input Header */}
        <BorderBeam size="line" active={Boolean(query)} colorVariant="mono" strength={0.8}>
          <div className="relative flex items-center border-b border-white/10 px-4 sm:px-5 py-3.5 sm:py-4">
            <Search size={20} className="text-[#CCFF00] mr-3 shrink-0" />
            <input
              autoFocus
              type="text"
              aria-label="Search records or type / for quick commands"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Search name, email, phone, GSTIN, invoice #, or type / for actions..."
              className="w-full bg-transparent text-white placeholder-white/40 text-sm sm:text-base outline-none"
            />
            {query && (
              <div className="flex items-center gap-2 mr-2">
                <ThinkingOrb state="searching" size={20} theme="dark" aria-label="Scanning CRM indices" />
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => setQuery('')}
                  className="p-1 text-white/40 hover:text-white btn-press cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            )}
            <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono text-white/40 bg-white/5 border border-white/10 rounded">ESC</kbd>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="sm:hidden p-1.5 text-white/50 hover:text-white rounded-lg hover:bg-white/10 ml-1 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </BorderBeam>

        {/* Results / Commands List */}
        <div className="max-h-[60dvh] overflow-y-auto crm-scrollbar p-4 space-y-4">
          {flatResults.length === 0 ? (
            <div className="py-12 text-center text-white/40">
              <p className="text-sm font-medium">No results found for &ldquo;{query}&rdquo;</p>
              <p className="text-xs mt-1 text-white/30">Search emails, phone numbers, GSTINs, invoice #s, or type `/` for quick commands.</p>
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, items]) => (
              <div key={groupName}>
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-white/45 mb-2 px-2">
                  <span className="flex items-center gap-1.5">
                    {groupIcon(groupName)} {groupName}
                  </span>
                  {items[0] && groupName !== 'Quick Commands' && (
                    <button
                      type="button"
                      onClick={() => handleSelect(items[0].route)}
                      className="text-[10px] text-[#CCFF00] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      See all <ArrowRight size={10} />
                    </button>
                  )}
                </div>
                <div className="space-y-1" role="listbox" aria-label={groupName}>
                  {items.map((item) => {
                    const selected = item.flatIdx === activeIndex;
                    return (
                      <button
                        key={item.uid}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onMouseEnter={() => setActiveIndex(item.flatIdx)}
                        onClick={() => handleSelect(item.route, item.entityId)}
                        className={`w-full text-left flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-all border ${
                          selected
                            ? 'bg-white/10 border-[#CCFF00]/60 shadow-sm'
                            : 'bg-transparent border-transparent hover:bg-white/5'
                        }`}
                      >
                        <div className="min-w-0 pr-3">
                          <div className={`text-sm font-medium truncate ${selected ? 'text-[#CCFF00]' : 'text-white'}`}>
                            {item.title}
                          </div>
                          <div className="text-xs text-white/50 truncate">{item.subtitle}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.badge && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-white/80">
                              {item.badge}
                            </span>
                          )}
                          {selected && <CornerDownLeft size={12} className="text-[#CCFF00]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="border-t border-white/10 px-5 py-3 bg-black/30 flex items-center justify-between text-[11px] text-white/45">
          <span>Use &uarr; / &darr; and Enter &bull; Type / for quick actions</span>
          <button
            type="button"
            onClick={() => handleSelect('trash')}
            className="inline-flex items-center gap-1 text-white/60 hover:text-[#CCFF00] font-semibold cursor-pointer"
          >
            <Trash2 size={12} /> Trash &amp; Recovery
          </button>
        </div>
      </motion.div>
    </NativeModal>
  );
};
