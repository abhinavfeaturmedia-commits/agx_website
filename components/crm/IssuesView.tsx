import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle, CheckCircle2, Clock, Filter, Search, Plus,
  Download, ArrowRight, X, Sparkles, Edit3, Trash2, CheckSquare,
  Eye, User, MessageSquare, ExternalLink, ShieldAlert,
  ChevronRight, ArrowUpRight, Share2, Layers, Check, FileText
} from 'lucide-react';
import { useCrmStore } from '../../lib/crmStore';
import { getAttachmentKind, sanitizeSafeUrl } from '../../lib/crmHelpers';
import { ProjectIssue, IssueStatus, IssuePriority, IssueType } from '../../types/crm';
import { exportService } from '../../lib/exportService';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { BatchActionBar } from './BatchActionBar';

interface IssuesViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate: (route: string, entityId?: string) => void;
  initialSelectedId?: string;
}

const ISSUE_STAGES: { status: IssueStatus; label: string; badge: string }[] = [
  { status: 'REPORTED', label: 'Reported', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  { status: 'IN REVIEW', label: 'In Review', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  { status: 'IN PROGRESS', label: 'In Progress', badge: 'bg-purple-100 text-purple-800 border-purple-200' },
  { status: 'RESOLVED', label: 'Resolved', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { status: 'CLOSED', label: 'Closed', badge: 'bg-gray-100 text-gray-700 border-gray-200' }
];

export const IssuesView: React.FC<IssuesViewProps> = ({ store, onNavigate, initialSelectedId }) => {
  const {
    issues, tasks, addIssue, updateIssue, updateIssueStatus, deleteIssue, convertIssueToTask,
    projects, teamMembers, currentUser, getProjectPortalUrl,
    canPerformAction, batchMutateRecords
  } = store;

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState<string>('All');
  const [selectedPriority, setSelectedPriority] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<string>('All');
  const [selectedIssueIds, setSelectedIssueIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);

  // Detail Modal State
  const [activeIssue, setActiveIssue] = useState<ProjectIssue | null>(() => {
    if (initialSelectedId) {
      return issues.find(i => i.id === initialSelectedId || i.ticketNumber === initialSelectedId) || null;
    }
    return null;
  });

  const [resolutionInput, setResolutionInput] = useState(() => activeIssue?.resolutionNotes || '');
  const [adminNoteInput, setAdminNoteInput] = useState(() => activeIssue?.adminNotes || '');
  const [assigneeInput, setAssigneeInput] = useState(() => activeIssue?.assignedTo || '');
  const [activeScreenshot, setActiveScreenshot] = useState<string | null>(null);
  const [issueToDelete, setIssueToDelete] = useState<ProjectIssue | null>(null);
  const [isAddIssueModalOpen, setIsAddIssueModalOpen] = useState(false);
  const [newIssueForm, setNewIssueForm] = useState({
    projectId: projects[0]?.id || '',
    title: '',
    description: '',
    issueType: 'Bug' as IssueType,
    priority: 'Medium' as IssuePriority,
    assignedTo: currentUser?.fullName || ''
  });

  useEffect(() => {
    if (!initialSelectedId) return;
    const matched = issues.find(i => i.id === initialSelectedId || i.ticketNumber === initialSelectedId);
    if (matched) {
      setActiveIssue(matched);
      setResolutionInput(matched.resolutionNotes || '');
      setAdminNoteInput(matched.adminNotes || '');
      setAssigneeInput(matched.assignedTo || '');
      onNavigate('issues', undefined);
    }
  }, [initialSelectedId, issues, onNavigate]);

  // Sync inputs when active issue opens
  const handleOpenIssue = (issue: ProjectIssue) => {
    setActiveIssue(issue);
    setResolutionInput(issue.resolutionNotes || '');
    setAdminNoteInput(issue.adminNotes || '');
    setAssigneeInput(issue.assignedTo || '');
  };

  const handleSaveResolution = () => {
    if (!activeIssue) return;
    updateIssue(activeIssue.id, {
      resolutionNotes: resolutionInput.trim() || undefined,
      adminNotes: adminNoteInput.trim() || undefined,
      assignedTo: assigneeInput || undefined
    });
    toast.success('Notes Saved', `Issue #${activeIssue.ticketNumber} updated.`);
    setActiveIssue(prev => prev ? {
      ...prev,
      resolutionNotes: resolutionInput.trim() || undefined,
      adminNotes: adminNoteInput.trim() || undefined,
      assignedTo: assigneeInput || undefined
    } : null);
  };

  // Filtered issues
  const filteredIssues = useMemo(() => {
    return issues.filter(issue => {
      const matchSearch =
        issue.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        issue.ticketNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        issue.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        issue.reporterName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        issue.projectName.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchSearch) return false;
      if (selectedProject !== 'All' && issue.projectId !== selectedProject) return false;
      if (selectedPriority !== 'All' && issue.priority !== selectedPriority) return false;
      if (selectedStatus !== 'All' && issue.status !== selectedStatus) return false;
      if (selectedType !== 'All' && issue.issueType !== selectedType) return false;

      return true;
    });
  }, [issues, searchQuery, selectedProject, selectedPriority, selectedStatus, selectedType]);

  // Metrics
  const totalIssues = issues.length;
  const reportedCount = issues.filter(i => i.status === 'REPORTED').length;
  const inProgressCount = issues.filter(i => i.status === 'IN PROGRESS' || i.status === 'IN REVIEW').length;
  const resolvedCount = issues.filter(i => i.status === 'RESOLVED' || i.status === 'CLOSED').length;
  const resolutionRate = totalIssues > 0 ? Math.round((resolvedCount / totalIssues) * 100) : 0;

  // Export CSV
  const handleExportCsv = () => {
    exportService.exportToCsv('agx_client_issues', filteredIssues.map(i => ({
      TicketNumber: i.ticketNumber,
      Project: i.projectName,
      Client: i.clientName,
      Title: i.title,
      Category: i.issueType,
      Priority: i.priority,
      Status: i.status,
      Reporter: `${i.reporterName} (${i.reporterEmail})`,
      AssignedEngineer: i.assignedTo || 'Unassigned',
      ResolutionNotes: i.resolutionNotes || '',
      CreatedDate: i.createdAt,
      ResolvedDate: i.resolvedAt || ''
    })));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
              Client Issues & QA Operations
            </h2>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
              {reportedCount} Pending
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Issues uploaded directly by project owners through their secure client links. Track, triage, and convert to sprint tasks.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {canPerformAction('issues', 'create') && (
            <button
              type="button"
              onClick={() => {
                setNewIssueForm({
                  projectId: projects[0]?.id || '',
                  title: '',
                  description: '',
                  issueType: 'Bug',
                  priority: 'Medium',
                  assignedTo: currentUser?.fullName || ''
                });
                setIsAddIssueModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold text-xs shadow-sm transition-colors cursor-pointer"
            >
              <Plus size={14} /> Log Internal QA Issue
            </button>
          )}
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 font-bold text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <Download size={14} /> Export CSV
          </button>

          <div className="flex items-center bg-gray-100 p-1 rounded-xl">
            <button
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'kanban' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
              }`}
            >
              Kanban
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
              }`}
            >
              Table
            </button>
          </div>
        </div>
      </div>

      {/* KPI Metrics Header with Double-Bezel Architecture */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Total Logged</span>
              <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums">{totalIssues} Tickets</span>
              <span className="text-xs text-gray-500 mt-1 block font-medium">Across all client projects</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center font-bold shadow-xs">
              <Layers size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Reported & Under Review</span>
              <span className="text-2xl font-black text-amber-600 mt-1 block tabular-nums">{reportedCount} Urgent</span>
              <span className="text-xs text-amber-700 font-bold mt-1 block">Awaiting engineering triage</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold shadow-xs">
              <AlertCircle size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">In Production Sprint</span>
              <span className="text-2xl font-black text-purple-600 mt-1 block tabular-nums">{inProgressCount} Active</span>
              <span className="text-xs text-purple-700 font-bold mt-1 block">Assigned to engineering</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold shadow-xs">
              <Clock size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Resolution Velocity</span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums">{resolutionRate}% Solved</span>
              <span className="text-xs text-emerald-700 font-bold mt-1 block tabular-nums">{resolvedCount} Completed & verified</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
              <CheckCircle2 size={18} />
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200/80 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3 justify-between">
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
            <input
              type="text"
              placeholder="Search by ticket #, title, project, reporter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-black transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto flex-wrap text-xs">
            {/* Project Filter */}
            <div className="w-40">
              <CustomSelect
                ariaLabel="Filter by project"
                value={selectedProject}
                onChange={(val) => setSelectedProject(val)}
                options={[
                  { value: 'All', label: 'All Projects' },
                  ...projects.map(p => ({ value: p.id, label: p.name }))
                ]}
              />
            </div>

            {/* Priority Filter */}
            <div className="w-36">
              <CustomSelect
                ariaLabel="Filter by priority"
                value={selectedPriority}
                onChange={(val) => setSelectedPriority(val)}
                options={[
                  { value: 'All', label: 'All Priorities' },
                  { value: 'Critical', label: 'Critical' },
                  { value: 'High', label: 'High' },
                  { value: 'Medium', label: 'Medium' },
                  { value: 'Low', label: 'Low' }
                ]}
              />
            </div>

            {/* Status Filter */}
            <div className="w-36">
              <CustomSelect
                ariaLabel="Filter by status"
                value={selectedStatus}
                onChange={(val) => setSelectedStatus(val)}
                options={[
                  { value: 'All', label: 'All Statuses' },
                  { value: 'REPORTED', label: 'Reported' },
                  { value: 'IN REVIEW', label: 'In Review' },
                  { value: 'IN PROGRESS', label: 'In Progress' },
                  { value: 'RESOLVED', label: 'Resolved' },
                  { value: 'CLOSED', label: 'Closed' }
                ]}
              />
            </div>

            {/* Type Filter */}
            <div className="w-40">
              <CustomSelect
                ariaLabel="Filter by issue type"
                value={selectedType}
                onChange={(val) => setSelectedType(val)}
                options={[
                  { value: 'All', label: 'All Categories' },
                  { value: 'Bug', label: 'Defect / Bug' },
                  { value: 'UI/UX Polish', label: 'UI/UX Polish' },
                  { value: 'Feature Revision', label: 'Feature Revision' },
                  { value: 'Content Change', label: 'Content Change' },
                  { value: 'Performance', label: 'Performance' },
                  { value: 'Access/Config', label: 'Access / Config' },
                  { value: 'Other', label: 'Other' }
                ]}
              />
            </div>

            {(searchQuery || selectedProject !== 'All' || selectedPriority !== 'All' || selectedStatus !== 'All' || selectedType !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedProject('All');
                  setSelectedPriority('All');
                  setSelectedStatus('All');
                  setSelectedType('All');
                }}
                className="text-xs text-indigo-600 font-bold hover:underline whitespace-nowrap cursor-pointer px-2"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* View 1: Kanban Board */}
      {viewMode === 'kanban' && (
        <div className="flex flex-col md:flex-row gap-4 md:overflow-x-auto pb-6 crm-scrollbar">
          {ISSUE_STAGES.map(stage => {
            const stageIssues = filteredIssues.filter(i => i.status === stage.status);

            return (
              <div
                key={stage.status}
                className="bg-gray-50/80 rounded-2xl p-3.5 border border-gray-200/70 flex flex-col w-full md:w-72 md:shrink-0"
              >
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="font-extrabold text-xs text-gray-800 tracking-wide">{stage.label}</span>
                  <span className="text-[10px] font-bold bg-white border border-gray-200 px-2 py-0.5 rounded-full text-gray-600">
                    {stageIssues.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1 min-h-[120px]">
                  {stageIssues.length === 0 ? (
                    <div className="py-8 text-center text-gray-400 text-xs border border-dashed border-gray-200 rounded-xl">
                      No issues in this stage
                    </div>
                  ) : (
                    stageIssues.map(issue => (
                      <div
                        key={issue.id}
                        onClick={() => handleOpenIssue(issue)}
                        className="bg-white rounded-2xl p-4 border border-gray-200/80 shadow-2xs hover:shadow-md hover:border-black/30 transition-all cursor-pointer group space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                            #{issue.ticketNumber}
                          </span>
                          <div className="flex items-center gap-1">
                            {(() => {
                              if (issue.status === 'RESOLVED' || issue.status === 'CLOSED') return null;
                              const ageHours = (Date.now() - new Date(issue.createdAt).getTime()) / (1000 * 60 * 60);
                              const isBreach = (issue.priority === 'Critical' && ageHours > 4) || (issue.priority === 'High' && ageHours > 24);
                              if (isBreach) {
                                return (
                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200" title={`SLA Breach: ${Math.round(ageHours)}h elapsed`}>
                                    <ShieldAlert size={10} className="animate-pulse" /> SLA
                                  </span>
                                );
                              }
                              return null;
                            })()}
                            <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded ${
                              issue.priority === 'Critical' ? 'bg-rose-100 text-rose-800' :
                              issue.priority === 'High' ? 'bg-amber-100 text-amber-800' :
                              'bg-gray-100 text-gray-600'
                            }`}>
                              {issue.priority}
                            </span>
                          </div>
                        </div>

                        <h4 className="font-bold text-xs text-gray-900 group-hover:text-indigo-600 transition-colors line-clamp-2">
                          {issue.title}
                        </h4>

                        <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-100">
                          <span className="truncate max-w-[120px] font-medium text-gray-700">
                            {issue.projectName}
                          </span>
                          <span className="text-[10px] text-gray-400">
                            {new Date(issue.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                          </span>
                        </div>

                        {issue.assignedTo && (
                          <div className="text-[10px] text-indigo-600 font-semibold flex items-center gap-1">
                            <User size={11} /> {issue.assignedTo}
                          </div>
                        )}
                        {canPerformAction('issues', 'edit') && (
                          <div className="flex items-center justify-between pt-1.5 border-t border-gray-100" onClick={(e) => e.stopPropagation()}>
                            {(() => {
                              const idx = ISSUE_STAGES.findIndex(s => s.status === issue.status);
                              const prevStage = idx > 0 ? ISSUE_STAGES[idx - 1] : null;
                              const nextStage = idx >= 0 && idx < ISSUE_STAGES.length - 1 ? ISSUE_STAGES[idx + 1] : null;
                              return (
                                <>
                                  <button
                                    type="button"
                                    disabled={!prevStage}
                                    onClick={() => prevStage && updateIssueStatus(issue.id, prevStage.status)}
                                    aria-label={prevStage ? `Move #${issue.ticketNumber} back to ${prevStage.label}` : 'At first stage'}
                                    className="px-1.5 py-0.5 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-30 text-[10px] font-bold text-gray-700 cursor-pointer"
                                  >
                                    &larr; {prevStage ? prevStage.label : ''}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!nextStage}
                                    onClick={() => nextStage && updateIssueStatus(issue.id, nextStage.status)}
                                    aria-label={nextStage ? `Move #${issue.ticketNumber} forward to ${nextStage.label}` : 'At final stage'}
                                    className="px-1.5 py-0.5 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-30 text-[10px] font-bold text-gray-700 cursor-pointer"
                                  >
                                    {nextStage ? `${nextStage.label} \u2192` : 'Done'}
                                  </button>
                                </>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View 2: Table */}
      {viewMode === 'table' && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
          <div className="responsive-table overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/70 text-gray-500 uppercase font-extrabold text-[10px] tracking-wider">
                  <th className="py-3 pl-4 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all issues"
                      checked={filteredIssues.length > 0 && selectedIssueIds.length === filteredIssues.length}
                      onChange={(e) => setSelectedIssueIds(e.target.checked ? filteredIssues.map(i => i.id) : [])}
                      className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Ticket</th>
                  <th className="py-3 px-3">Project & Client</th>
                  <th className="py-3 px-3">Issue Summary</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Reporter</th>
                  <th className="py-3 px-3">Assigned</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredIssues.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-gray-400">
                      No issues match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredIssues.map(issue => (
                    <tr
                      key={issue.id}
                      onClick={() => handleOpenIssue(issue)}
                      className="hover:bg-gray-50/80 transition-colors cursor-pointer group"
                    >
                      <td className="py-3 pl-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select ticket #${issue.ticketNumber}`}
                          checked={selectedIssueIds.includes(issue.id)}
                          onChange={(e) => setSelectedIssueIds(prev => e.target.checked ? [...prev, issue.id] : prev.filter(id => id !== issue.id))}
                          className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-gray-900 flex items-center gap-2">
                        <span>#{issue.ticketNumber}</span>
                        {(() => {
                          if (issue.status === 'RESOLVED' || issue.status === 'CLOSED') return null;
                          const ageHours = (Date.now() - new Date(issue.createdAt).getTime()) / (1000 * 60 * 60);
                          const isBreach = (issue.priority === 'Critical' && ageHours > 4) || (issue.priority === 'High' && ageHours > 24);
                          if (isBreach) {
                            return (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                <ShieldAlert size={10} className="animate-pulse" /> SLA
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </td>
                      <td className="py-3 px-3">
                        <strong className="font-bold text-gray-900 block">{issue.projectName}</strong>
                        <span className="text-[11px] text-gray-500">{issue.clientName}</span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-gray-900 max-w-xs truncate">
                        {issue.title}
                      </td>
                      <td className="py-3 px-3 text-gray-600">
                        <span className="px-2 py-0.5 bg-gray-100 rounded text-[10px] font-bold">
                          {issue.issueType}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          issue.priority === 'Critical' ? 'bg-rose-100 text-rose-800' :
                          issue.priority === 'High' ? 'bg-amber-100 text-amber-800' :
                          'bg-gray-100 text-gray-700'
                        }`}>
                          {issue.priority}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          issue.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-800' :
                          issue.status === 'IN PROGRESS' ? 'bg-purple-100 text-purple-800' :
                          issue.status === 'IN REVIEW' ? 'bg-blue-100 text-blue-800' :
                          'bg-amber-100 text-amber-800'
                        }`}>
                          {issue.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-gray-700">
                        {issue.reporterName}
                      </td>
                      <td className="py-3 px-3 text-indigo-600 font-medium">
                        {issue.assignedTo || 'Unassigned'}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleOpenIssue(issue)}
                          className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-black hover:text-white font-bold text-[11px] transition-colors cursor-pointer"
                        >
                          Triage
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Issue Detail & Triage Drawer */}
      {activeIssue && (
        <NativeModal
          isOpen={Boolean(activeIssue)}
          onClose={() => setActiveIssue(null)}
          variant="drawer"
          titleId="issue-triage-drawer-title"
          backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, x: 400 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-white w-full max-w-2xl h-full shadow-2xl overflow-y-auto crm-scrollbar flex flex-col p-5 sm:p-8 justify-between"
          >
            <div className="space-y-6">
              {/* Header */}
              <div className="flex items-start justify-between pb-4 border-b border-gray-100">
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-800">
                      #{activeIssue.ticketNumber}
                    </span>
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                      activeIssue.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-800' :
                      activeIssue.status === 'IN PROGRESS' ? 'bg-purple-100 text-purple-800' :
                      'bg-amber-100 text-amber-800'
                    }`}>
                      {activeIssue.status}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                      {activeIssue.priority} Priority
                    </span>
                  </div>

                  <h2 id="issue-triage-drawer-title" className="text-xl font-black text-gray-900">{activeIssue.title}</h2>
                  <p className="text-xs text-gray-500 mt-1">
                    Project: <strong className="text-gray-800">{activeIssue.projectName}</strong> • Client: {activeIssue.clientName}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Close issue drawer"
                  onClick={() => setActiveIssue(null)}
                  className="p-2 rounded-full hover:bg-gray-100 text-gray-400 hover:text-black cursor-pointer transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Fast Status Action Bar */}
              <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100 flex items-center justify-between flex-wrap gap-2 text-xs">
                <span className="font-bold text-gray-600">Quick Stage Workflow:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {ISSUE_STAGES.map(s => (
                    <button
                      key={s.status}
                      type="button"
                      onClick={() => {
                        updateIssueStatus(activeIssue.id, s.status);
                        setActiveIssue(prev => prev ? { ...prev, status: s.status } : null);
                      }}
                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                        activeIssue.status === s.status
                          ? 'bg-black text-white shadow-sm'
                          : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reporter & Contact Details */}
              <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Reporter Name</span>
                  <strong className="text-gray-900 block font-extrabold">{activeIssue.reporterName}</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Reporter Email</span>
                  <a href={`mailto:${activeIssue.reporterEmail}`} className="text-indigo-600 font-semibold hover:underline block truncate">
                    {activeIssue.reporterEmail}
                  </a>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Date Logged</span>
                  <span className="text-gray-700 block">
                    {new Date(activeIssue.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              {/* Description Body */}
              <div className="space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">Client Description &amp; Reproduction Steps</span>
                <div className="bg-white p-4 rounded-2xl border border-gray-200 text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
                  {activeIssue.description}
                </div>
              </div>

              {/* Attachments (Images + PDFs + Documents handled safely) */}
              {activeIssue.attachments && activeIssue.attachments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">Client Uploaded Attachments ({activeIssue.attachments.length})</span>
                  <div className="flex items-center gap-3 flex-wrap">
                    {activeIssue.attachments.map((att, idx) => {
                      const kind = getAttachmentKind(att);
                      const safeUrl = sanitizeSafeUrl(att);
                      if (kind === 'image') {
                        return (
                          <button
                            key={idx}
                            type="button"
                            aria-label={`Preview attachment ${idx + 1}`}
                            onClick={() => setActiveScreenshot(safeUrl)}
                            className="w-24 h-24 rounded-xl overflow-hidden border border-gray-200 hover:scale-105 transition-transform cursor-pointer shadow-sm bg-gray-50"
                          >
                            <img src={safeUrl} alt={`Issue attachment ${idx + 1}`} className="w-full h-full object-cover" />
                          </button>
                        );
                      }
                      const fileLabel = att.startsWith('data:') ? `${kind.toUpperCase()} Attachment ${idx + 1}` : (att.split('/').pop() || `File ${idx + 1}`);
                      return (
                        <a
                          key={idx}
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className="px-3 py-2.5 rounded-xl border border-gray-200 hover:border-black bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-800 flex items-center gap-2 transition-colors max-w-xs"
                        >
                          <FileText size={15} className="text-indigo-600 shrink-0" />
                          <span className="truncate">{fileLabel}</span>
                          <ExternalLink size={12} className="text-gray-400 shrink-0" />
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Triage & Developer Assignment Form */}
              <div className="space-y-4 pt-4 border-t border-gray-100">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-gray-900">Engineering Assignment &amp; Resolution</span>
                  {(() => {
                    const existingLinkedTask = tasks.find(t => t.originIssueId === activeIssue.id);
                    if (existingLinkedTask) {
                      return (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs flex items-center gap-1.5">
                          <CheckCircle2 size={14} /> Linked Task: {existingLinkedTask.title.slice(0, 32)}{existingLinkedTask.title.length > 32 ? '…' : ''}
                        </span>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={async () => {
                          await convertIssueToTask(activeIssue.id, assigneeInput);
                          setActiveIssue(prev => prev ? {
                            ...prev,
                            status: 'IN PROGRESS',
                            assignedTo: assigneeInput || prev.assignedTo || 'Assigned Developer'
                          } : null);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <CheckSquare size={14} /> Push to Sprints &amp; Tasks
                      </button>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-gray-500 font-bold mb-1 text-[11px]">Assigned Engineer</label>
                    <CustomSelect
                      ariaLabel="Assigned Engineer"
                      value={assigneeInput}
                      onChange={(val) => setAssigneeInput(val)}
                      options={[
                        { value: '', label: 'Unassigned' },
                        ...teamMembers.map(tm => ({ value: tm.fullName, label: `${tm.fullName} (${tm.role})` }))
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-gray-500 font-bold mb-1 text-[11px]">Issue Priority</label>
                    <CustomSelect
                      ariaLabel="Issue Priority"
                      value={activeIssue.priority}
                      onChange={(val) => {
                        const p = val as IssuePriority;
                        updateIssue(activeIssue.id, { priority: p });
                        setActiveIssue(prev => prev ? { ...prev, priority: p } : null);
                      }}
                      options={['Low', 'Medium', 'High', 'Critical']}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-gray-500 font-bold mb-1 text-[11px]">
                    Client-Facing Resolution Notes (Visible to Client on Portal Link)
                  </label>
                  <textarea
                    rows={3}
                    value={resolutionInput}
                    onChange={(e) => setResolutionInput(e.target.value)}
                    placeholder="e.g. Fixed in latest release v1.4. Root cause was an unhandled promise on reconnect..."
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs text-gray-900 focus:outline-none focus:border-black resize-y"
                  />
                </div>

                <div>
                  <label className="block text-gray-500 font-bold mb-1 text-[11px]">
                    Internal Engineering Notes (Private to Team)
                  </label>
                  <textarea
                    rows={2}
                    value={adminNoteInput}
                    onChange={(e) => setAdminNoteInput(e.target.value)}
                    placeholder="Internal architectural notes, PR links, deployment commit SHA..."
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs text-gray-900 focus:outline-none focus:border-black resize-y"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setIssueToDelete(activeIssue)}
                    className="p-2 text-rose-500 hover:text-rose-700 font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={14} /> Delete
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveResolution}
                    className="px-5 py-2.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-extrabold text-xs shadow-md transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Check size={14} /> Save Triage Updates
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </NativeModal>
      )}

      {/* Delete Issue Confirmation Modal */}
      <ConfirmDialog
        isOpen={Boolean(issueToDelete)}
        onClose={() => setIssueToDelete(null)}
        onConfirm={() => {
          if (issueToDelete) {
            deleteIssue(issueToDelete.id);
            toast.warning('Ticket Deleted', `Removed #${issueToDelete.ticketNumber} from QA queue.`);
            setIssueToDelete(null);
            setActiveIssue(null);
          }
        }}
        tone="danger"
        title={issueToDelete ? `Delete Ticket #${issueToDelete.ticketNumber}?` : 'Delete Ticket?'}
        description={issueToDelete ? `Are you sure you want to permanently remove "${issueToDelete.title}"?` : undefined}
        confirmLabel="Delete Ticket"
      />

      {/* Screenshot Lightbox */}
      {activeScreenshot && (
        <NativeModal
          isOpen={Boolean(activeScreenshot)}
          onClose={() => setActiveScreenshot(null)}
          ariaLabel="Screenshot preview"
          backdropClassName="backdrop:bg-black/90 backdrop:backdrop-blur-md"
        >
          <div className="relative max-w-4xl max-h-[85dvh] rounded-2xl overflow-hidden border border-white/20 bg-black">
            <img src={activeScreenshot} alt="Preview" className="w-full h-full max-h-[82dvh] object-contain" />
            <button
              type="button"
              aria-label="Close screenshot preview"
              onClick={() => setActiveScreenshot(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-black/80 text-white hover:text-rose-400 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </NativeModal>
      )}
      <BatchActionBar
        selectedCount={selectedIssueIds.length}
        entityLabel="ticket(s)"
        busy={batchBusy}
        statusOptions={canPerformAction('issues', 'edit') ? ISSUE_STAGES.map(s => ({ label: s.label, value: s.status })) : undefined}
        onApplyStatus={async (st) => {
          setBatchBusy(true);
          await batchMutateRecords('issues', selectedIssueIds, 'update', { status: st });
          setSelectedIssueIds([]);
          setBatchBusy(false);
        }}
        onDeleteSelected={canPerformAction('issues', 'delete') ? async () => {
          setBatchBusy(true);
          await batchMutateRecords('issues', selectedIssueIds, 'delete');
          setSelectedIssueIds([]);
          setBatchBusy(false);
        } : undefined}
        onClearSelection={() => setSelectedIssueIds([])}
      />

      {/* Log Internal QA Issue Modal */}
      <NativeModal
        isOpen={isAddIssueModalOpen}
        onClose={() => setIsAddIssueModalOpen(false)}
        titleId="log-internal-qa-issue-title"
        backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto crm-scrollbar">
          <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
            <div>
              <h3 id="log-internal-qa-issue-title" className="font-extrabold text-lg text-gray-900">Log Internal QA / Bug Issue</h3>
              <p className="text-xs text-gray-400">Record internal bugs, regression findings, or urgent client change requests</p>
            </div>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => setIsAddIssueModalOpen(false)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newIssueForm.title.trim()) return;
              const proj = projects.find(p => p.id === newIssueForm.projectId);
              addIssue({
                projectId: proj?.id || '',
                projectName: proj?.name || 'Internal QA',
                clientId: proj?.clientId || '',
                clientName: proj?.clientName || 'AGX Internal',
                title: newIssueForm.title.trim(),
                description: newIssueForm.description.trim() || 'Logged internally by AGX QA team.',
                issueType: newIssueForm.issueType,
                priority: newIssueForm.priority,
                status: 'REPORTED',
                reporterName: currentUser?.fullName || 'AGX QA Team',
                reporterEmail: currentUser?.email || 'qa@internal.local',
                assignedTo: newIssueForm.assignedTo || undefined
              });
              setIsAddIssueModalOpen(false);
              toast.success('QA Issue Logged', `${newIssueForm.title.trim()} added to triage queue.`);
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block font-bold text-gray-700 mb-1">Issue Title *</label>
              <input
                type="text"
                required
                value={newIssueForm.title}
                onChange={(e) => setNewIssueForm({ ...newIssueForm, title: e.target.value })}
                placeholder="e.g. Webhook payload fails on special characters"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Linked Project</label>
                <CustomSelect
                  ariaLabel="Issue Project"
                  value={newIssueForm.projectId}
                  onChange={(val) => setNewIssueForm({ ...newIssueForm, projectId: val })}
                  options={[
                    { value: '', label: 'AGX Internal / Cross-Project' },
                    ...projects.map(p => ({ value: p.id, label: p.name }))
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Assign Engineer</label>
                <CustomSelect
                  ariaLabel="Assign Engineer"
                  value={newIssueForm.assignedTo}
                  onChange={(val) => setNewIssueForm({ ...newIssueForm, assignedTo: val })}
                  options={[
                    { value: '', label: 'Unassigned' },
                    ...teamMembers.map(m => ({ value: m.fullName, label: m.fullName }))
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Category</label>
                <CustomSelect
                  ariaLabel="Issue Type"
                  value={newIssueForm.issueType}
                  onChange={(val) => setNewIssueForm({ ...newIssueForm, issueType: val as IssueType })}
                  options={[
                    { value: 'Bug', label: 'Bug' },
                    { value: 'UI/UX Polish', label: 'UI/UX Polish' },
                    { value: 'Content Change', label: 'Content Change' },
                    { value: 'Feature Revision', label: 'Feature Revision' },
                    { value: 'Performance', label: 'Performance' },
                    { value: 'Access/Config', label: 'Access / Config' },
                    { value: 'Other', label: 'Other' }
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Priority</label>
                <CustomSelect
                  ariaLabel="Issue Priority"
                  value={newIssueForm.priority}
                  onChange={(val) => setNewIssueForm({ ...newIssueForm, priority: val as IssuePriority })}
                  options={[
                    { value: 'Critical', label: 'Critical' },
                    { value: 'High', label: 'High' },
                    { value: 'Medium', label: 'Medium' },
                    { value: 'Low', label: 'Low' }
                  ]}
                />
              </div>
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Steps to Reproduce / Notes</label>
              <textarea
                rows={3}
                value={newIssueForm.description}
                onChange={(e) => setNewIssueForm({ ...newIssueForm, description: e.target.value })}
                placeholder="Expected vs actual behavior, console logs, or QA checklist findings..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
              />
            </div>
            <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
              <button type="button" onClick={() => setIsAddIssueModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer">Create QA Issue</button>
            </div>
          </form>
        </div>
      </NativeModal>
    </div>
  );
};
