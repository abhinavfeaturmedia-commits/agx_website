import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckSquare, Plus, Search, Filter, Clock, User, AlertCircle,
  Calendar, CheckCircle2, MoreVertical, X, Sparkles, AlertOctagon,
  Edit3, Trash2, Download, Layers, TrendingUp, CheckCircle,
  ArrowRight, Briefcase, Users, PlayCircle, ShieldAlert, ArrowUpRight, UserCheck
} from 'lucide-react';
import { Task, TaskStatus, Priority } from '../../types/crm';
import { useCrmStore } from '../../lib/crmStore';
import { diffCalendarDays, getTodayLocalKey, parsePlainDateParts } from '../../lib/crmHelpers';
import { exportService } from '../../lib/exportService';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { BatchActionBar } from './BatchActionBar';

interface TasksViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate: (route: string, entityId?: string) => void;
  initialSelectedId?: string;
}

const TASK_STATUSES: { status: TaskStatus; label: string; badge: string; color: string }[] = [
  { status: 'TO DO', label: 'To Do', badge: 'bg-gray-100 text-gray-700 border-gray-200', color: 'border-gray-300' },
  { status: 'IN PROGRESS', label: 'In Progress', badge: 'bg-indigo-100 text-indigo-700 border-indigo-200', color: 'border-indigo-400' },
  { status: 'IN REVIEW', label: 'In Review', badge: 'bg-purple-100 text-purple-700 border-purple-200', color: 'border-purple-400' },
  { status: 'COMPLETED', label: 'Completed', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200', color: 'border-emerald-400' },
  { status: 'BLOCKED', label: 'Blocked', badge: 'bg-rose-100 text-rose-700 border-rose-200', color: 'border-rose-400' }
];

const formatFriendlyDueDate = (dateStr?: string) => {
  if (!dateStr) return { text: 'Open', badgeClass: 'bg-gray-100 text-gray-500' };
  const parts = parsePlainDateParts(dateStr);
  const diffDays = diffCalendarDays(dateStr);
  if (!parts || diffDays === null) return { text: dateStr, badgeClass: 'bg-gray-100 text-gray-600' };

  if (diffDays < 0) {
    return {
      text: `${Math.abs(diffDays)}d overdue`,
      badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200/80 font-bold'
    };
  }
  if (diffDays === 0) {
    return {
      text: 'Due Today',
      badgeClass: 'bg-amber-50 text-amber-700 border border-amber-300 font-bold animate-pulse'
    };
  }
  if (diffDays === 1) {
    return {
      text: 'Due Tomorrow',
      badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200 font-semibold'
    };
  }
  if (diffDays <= 7) {
    return {
      text: `In ${diffDays} days`,
      badgeClass: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80 font-semibold'
    };
  }
  const localDisplay = new Date(parts.year, parts.month - 1, parts.day).toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric'
  });
  return {
    text: localDisplay,
    badgeClass: 'bg-gray-50 text-gray-700 border border-gray-200 font-medium'
  };
};

export const TasksView: React.FC<TasksViewProps> = ({ store, onNavigate, initialSelectedId }) => {
  const {
    tasks, addTask, updateTask, updateTaskStatus, deleteTask,
    projects, clients, leads, currentUser, teamMembers, taskCompletionRate,
    hasPermission, canPerformAction, batchMutateRecords
  } = store;

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'workload'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterProject, setFilterProject] = useState<string>('All');
  const [filterAssignee, setFilterAssignee] = useState<string>('All');
  const [filterPriority, setFilterPriority] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'dueDate' | 'priority' | 'hours' | 'recent'>('dueDate');
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);

  // Task 360 Detail Drawer & Modals State
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  // Quick column task creation
  const [quickAddColumn, setQuickAddColumn] = useState<TaskStatus | null>(null);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newTaskComment, setNewTaskComment] = useState('');

  // Auto-open task modal or filter by project if navigated with entity ID
  useEffect(() => {
    if (initialSelectedId === 'new') {
      setIsAddModalOpen(true);
      onNavigate('tasks', undefined);
    } else if (initialSelectedId?.startsWith('new:')) {
      const targetDue = initialSelectedId.slice(4);
      if (targetDue) {
        setNewTask(prev => ({ ...prev, dueDate: targetDue }));
      }
      setIsAddModalOpen(true);
      onNavigate('tasks', undefined);
    } else if (initialSelectedId) {
      const matchTask = tasks.find(t => t.id === initialSelectedId);
      if (matchTask) {
        setSelectedTask(matchTask);
        onNavigate('tasks', undefined);
      } else {
        const matchProject = projects.find(p => p.id === initialSelectedId);
        if (matchProject) {
          setFilterProject(matchProject.id);
          onNavigate('tasks', undefined);
        }
      }
    }
  }, [initialSelectedId, tasks, projects, onNavigate]);

  // Form state for creating a new task
  const [newTask, setNewTask] = useState({
    title: '',
    description: '',
    projectId: projects[0]?.id || '',
    projectName: projects[0]?.name || '',
    leadId: '',
    assignedTo: currentUser?.fullName || 'Abhinav',
    priority: 'High' as Priority,
    status: 'TO DO' as TaskStatus,
    startDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    estimatedHours: 8,
    actualHours: 0
  });

  const hydratedDefaultProjectRef = React.useRef(Boolean(projects[0]?.id));
  useEffect(() => {
    if (!hydratedDefaultProjectRef.current && projects.length > 0) {
      hydratedDefaultProjectRef.current = true;
      setNewTask(prev => prev.projectId ? prev : {
        ...prev,
        projectId: projects[0].id,
        projectName: projects[0].name
      });
    }
  }, [projects]);

  // Productivity KPI Metrics
  const taskMetrics = useMemo(() => {
    const totalCount = tasks.length;
    const completedCount = tasks.filter(t => t.status === 'COMPLETED').length;
    const inProgressCount = tasks.filter(t => t.status === 'IN PROGRESS' || t.status === 'IN REVIEW').length;
    const blockedCount = tasks.filter(t => t.status === 'BLOCKED').length;
    const urgentCount = tasks.filter(t => t.priority === 'Urgent' && t.status !== 'COMPLETED').length;

    const totalEstHours = tasks.reduce((sum, t) => sum + (t.estimatedHours || 0), 0);
    const totalActHours = tasks.reduce((sum, t) => sum + (t.actualHours || 0), 0);

    const completionVelocity = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      totalCount,
      completedCount,
      inProgressCount,
      blockedCount,
      urgentCount,
      totalEstHours,
      totalActHours,
      completionVelocity
    };
  }, [tasks]);

  // Dynamic filter options
  const dynamicProjects = useMemo(() => {
    return projects.map(p => ({ id: p.id, name: p.name }));
  }, [projects]);

  const dynamicAssignees = useMemo(() => {
    const set = new Set<string>();
    teamMembers.forEach(m => set.add(m.fullName));
    tasks.forEach(t => { if (t.assignedTo) set.add(t.assignedTo); });
    return Array.from(set);
  }, [teamMembers, tasks]);

  // Filtered and Sorted Tasks
  const filteredTasks = useMemo(() => {
    let result = tasks.filter(t => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        t.title.toLowerCase().includes(q) ||
        (t.projectName && t.projectName.toLowerCase().includes(q)) ||
        (t.description && t.description.toLowerCase().includes(q)) ||
        (t.assignedTo && t.assignedTo.toLowerCase().includes(q));

      const matchesProject = filterProject === 'All' || t.projectId === filterProject;
      const currentFirstName = (currentUser?.fullName || 'User').split(' ')[0];
      const matchesAssignee = filterAssignee === 'All' ||
        (filterAssignee === 'My Tasks' ? (t.assignedTo || '').includes(currentFirstName) : t.assignedTo === filterAssignee);
      const matchesPriority = filterPriority === 'All' || t.priority === filterPriority;
      const matchesStatus = filterStatus === 'All' || t.status === filterStatus;

      return matchesSearch && matchesProject && matchesAssignee && matchesPriority && matchesStatus;
    });

    const priorityWeight: Record<Priority, number> = { Urgent: 4, High: 3, Medium: 2, Low: 1 };

    return result.sort((a, b) => {
      if (sortBy === 'priority') return priorityWeight[b.priority] - priorityWeight[a.priority];
      if (sortBy === 'hours') return (b.estimatedHours || 0) - (a.estimatedHours || 0);
      if (sortBy === 'recent') return new Date(b.createdAt || '').getTime() - new Date(a.createdAt || '').getTime();
      return new Date(a.dueDate || '').getTime() - new Date(b.dueDate || '').getTime();
    });
  }, [tasks, searchQuery, filterProject, filterAssignee, filterPriority, filterStatus, sortBy, currentUser]);

  // Action Handlers
  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.title.trim()) {
      toast.error('Validation Error', 'Please enter a task title.');
      return;
    }
    const p = projects.find(pr => pr.id === newTask.projectId);
    const l = leads.find(le => le.id === newTask.leadId);
    addTask({
      ...newTask,
      projectName: p ? p.name : newTask.projectName,
      clientId: p ? p.clientId : undefined,
      clientName: p ? p.clientName : undefined,
      leadId: l ? l.id : undefined,
      leadName: l ? (l.company || l.name) : undefined
    });
    setIsAddModalOpen(false);
    setNewTask({
      title: '',
      description: '',
      projectId: projects[0]?.id || '',
      projectName: projects[0]?.name || '',
      leadId: '',
      assignedTo: currentUser?.fullName || 'Abhinav',
      priority: 'High',
      status: 'TO DO',
      startDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      estimatedHours: 8,
      actualHours: 0
    });
  };

  const handleCreateQuickColumnTask = (e: React.FormEvent, status: TaskStatus) => {
    e.preventDefault();
    if (!quickTaskTitle.trim()) {
      toast.warning('Task Title Required', 'Please enter a sprint task title.');
      return;
    }
    const defaultProject =
      (filterProject !== 'All' ? projects.find(p => p.id === filterProject) : undefined) || projects[0];
    addTask({
      title: quickTaskTitle,
      description: `Task added directly to sprint column: ${status}`,
      projectId: defaultProject?.id || '',
      projectName: defaultProject?.name || 'Internal AGX',
      clientId: defaultProject?.clientId,
      clientName: defaultProject?.clientName,
      assignedTo: currentUser?.fullName || 'Abhinav',
      priority: 'High',
      status: status,
      startDate: getTodayLocalKey(),
      dueDate: getTodayLocalKey(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
      estimatedHours: 4,
      actualHours: 0
    });
    setQuickTaskTitle('');
    setQuickAddColumn(null);
    toast.success('Task Added', `Deliverable added to ${status}`);
  };

  const handleSaveEditTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    const p = editingTask.projectId ? projects.find(pr => pr.id === editingTask.projectId) : undefined;
    const l = editingTask.leadId ? leads.find(le => le.id === editingTask.leadId) : undefined;
    const updated: Task = {
      ...editingTask,
      projectId: p ? p.id : '',
      projectName: p ? p.name : '',
      clientId: p ? p.clientId : undefined,
      clientName: p ? p.clientName : undefined,
      leadId: l ? l.id : undefined,
      leadName: l ? (l.company || l.name) : undefined
    };
    updateTask(editingTask.id, updated);
    if (selectedTask?.id === editingTask.id) {
      setSelectedTask(updated);
    }
    setEditingTask(null);
  };

  const handleConfirmDelete = () => {
    if (!taskToDelete) return;
    deleteTask(taskToDelete.id);
    if (selectedTask?.id === taskToDelete.id) {
      setSelectedTask(null);
    }
    setTaskToDelete(null);
  };

  const handleLogHours = (taskId: string, additionalHours: number) => {
    const target = tasks.find(t => t.id === taskId);
    if (!target) return;
    const newActual = Math.max(0, (target.actualHours || 0) + additionalHours);
    updateTask(target.id, { ...target, actualHours: newActual });
    if (selectedTask?.id === target.id) {
      setSelectedTask({ ...selectedTask, actualHours: newActual });
    }
    toast.success('Hours Logged', `Logged +${additionalHours}h on ${target.title}`);
  };

  const handleExportCsv = () => {
    exportService.exportToCsv('agx_tasks_sprint', filteredTasks.map(t => ({
      ID: t.id,
      TaskTitle: t.title,
      Project: t.projectName || 'Internal',
      Client: t.clientName || 'N/A',
      AssignedTo: t.assignedTo,
      Priority: t.priority,
      Status: t.status,
      DueDate: t.dueDate,
      EstHours: t.estimatedHours,
      ActHours: t.actualHours
    })));
  };

  // Drag and Drop Handlers
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (e: React.DragEvent, status: TaskStatus) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    if (taskId) {
      updateTaskStatus(taskId, status);
      if (selectedTask?.id === taskId) {
        setSelectedTask(prev => prev ? { ...prev, status } : null);
      }
    }
  };
  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData('text/plain', taskId);
  };

  // Current selected task reactive lookup
  const currentSelectedTask = selectedTask
    ? (tasks.find(t => t.id === selectedTask.id) || selectedTask)
    : null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
            Task & Productivity Engine
          </h2>
          <p className="text-xs text-gray-500">
            Output-focused task management with hour estimation, review stages, and blocker tracking.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 font-bold text-xs shadow-2xs transition-colors cursor-pointer btn-press"
          >
            <Download size={14} /> Export CSV
          </button>

          <div className="flex items-center bg-gray-100 p-1 rounded-xl">
            <button
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer btn-press ${
                viewMode === 'kanban' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
              }`}
            >
              Kanban Board
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer btn-press ${
                viewMode === 'list' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
              }`}
            >
              Table List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('workload')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer btn-press ${
                viewMode === 'workload' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
              }`}
            >
              Workload
            </button>
          </div>

          {canPerformAction('tasks', 'create') && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold text-xs shadow-md transition-colors cursor-pointer btn-press"
            >
              <Plus size={15} /> Create Task
            </button>
          )}
        </div>
      </div>

      {/* Row 1: KPI Metrics Header with Double-Bezel Architecture */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Sprint Deliverables</span>
              <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums">
                {taskMetrics.totalCount} Active Tasks
              </span>
              <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Layers size={13} /> {taskMetrics.inProgressCount} in Development
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-xs">
              <CheckSquare size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Sprint Velocity</span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums">
                {taskMetrics.completionVelocity}% Done
              </span>
              <span className="text-xs text-emerald-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <CheckCircle2 size={13} /> {taskMetrics.completedCount} of {taskMetrics.totalCount} Delivered
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
              <CheckCircle size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Engineering Hours</span>
              <span className="text-2xl font-black text-purple-600 mt-1 block tabular-nums">
                {taskMetrics.totalActHours}h Logged
              </span>
              <span className="text-xs text-purple-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Clock size={13} /> {taskMetrics.totalEstHours}h Total Allocated
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold shadow-xs">
              <Clock size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Attention Required</span>
              <span className="text-2xl font-black text-rose-600 mt-1 block tabular-nums">
                {taskMetrics.blockedCount + taskMetrics.urgentCount} High Priority
              </span>
              <span className="text-xs text-rose-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <AlertOctagon size={13} /> {taskMetrics.blockedCount} Blocked, {taskMetrics.urgentCount} Urgent
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold shadow-xs">
              <AlertCircle size={18} />
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, descriptions, assignees..."
              className="w-full bg-gray-50 hover:bg-gray-100/60 focus:bg-white border border-gray-200 rounded-xl pl-9 pr-8 py-2 text-xs text-gray-800 outline-none focus:border-black transition-all"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer">
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* My Tasks Quick Toggle */}
            <button
              onClick={() => setFilterAssignee(filterAssignee === 'My Tasks' ? 'All' : 'My Tasks')}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 btn-press ${
                filterAssignee === 'My Tasks'
                  ? 'bg-black text-white shadow-xs'
                  : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200'
              }`}
            >
              <UserCheck size={14} className={filterAssignee === 'My Tasks' ? 'text-[#CCFF00]' : 'text-gray-400'} />
              <span>My Tasks</span>
            </button>

            {/* Project Filter */}
            <div className="w-40">
              <CustomSelect
                ariaLabel="Filter by project"
                value={filterProject}
                onChange={(val) => setFilterProject(val)}
                options={[
                  { value: 'All', label: `All Projects (${projects.length})` },
                  ...projects.map(p => ({ value: p.id, label: p.name }))
                ]}
              />
            </div>

            {/* Assignee Filter */}
            <div className="w-40">
              <CustomSelect
                ariaLabel="Filter by assignee"
                value={filterAssignee}
                onChange={(val) => setFilterAssignee(val)}
                options={[
                  { value: 'All', label: 'All Assignees' },
                  { value: 'My Tasks', label: 'Assigned to Me' },
                  ...dynamicAssignees.map(u => ({ value: u, label: u }))
                ]}
              />
            </div>

            {/* Priority Filter */}
            <div className="w-36">
              <CustomSelect
                ariaLabel="Filter by priority"
                value={filterPriority}
                onChange={(val) => setFilterPriority(val)}
                options={[
                  { value: 'All', label: 'All Priorities' },
                  { value: 'Urgent', label: 'Urgent' },
                  { value: 'High', label: 'High' },
                  { value: 'Medium', label: 'Medium' },
                  { value: 'Low', label: 'Low' }
                ]}
              />
            </div>

            {/* Status Filter (visible in both Kanban & List modes) */}
            <div className="w-36">
              <CustomSelect
                ariaLabel="Filter by task status"
                value={filterStatus}
                onChange={(val) => setFilterStatus(val)}
                options={[
                  { value: 'All', label: 'All Statuses' },
                  ...TASK_STATUSES.map(s => ({ value: s.status, label: s.label }))
                ]}
              />
            </div>

            {/* Sorting */}
            <div className="w-44">
              <CustomSelect
                ariaLabel="Sort tasks"
                value={sortBy}
                onChange={(val) => setSortBy(val as any)}
                options={[
                  { value: 'dueDate', label: 'Sort: Nearest Due Date' },
                  { value: 'priority', label: 'Sort: Highest Priority' },
                  { value: 'hours', label: 'Sort: Estimated Hours' },
                  { value: 'recent', label: 'Sort: Recently Added' }
                ]}
              />
            </div>
          </div>
        </div>

        {/* Active Filter Badges */}
        {(searchQuery || filterProject !== 'All' || filterAssignee !== 'All' || filterPriority !== 'All' || filterStatus !== 'All') && (
          <div className="flex items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-500 flex-wrap">
            <span className="font-semibold">Active Filters ({filteredTasks.length} tasks):</span>
            {searchQuery && (
              <span className="px-2 py-0.5 bg-gray-100 text-gray-800 rounded-md font-medium flex items-center gap-1">
                "{searchQuery}" <X size={11} className="cursor-pointer" onClick={() => setSearchQuery('')} />
              </span>
            )}
            {filterProject !== 'All' && (
              <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md font-medium flex items-center gap-1">
                Project: {projects.find(p => p.id === filterProject)?.name || filterProject} <X size={11} className="cursor-pointer" onClick={() => setFilterProject('All')} />
              </span>
            )}
            {filterAssignee !== 'All' && (
              <span className="px-2 py-0.5 bg-purple-50 text-purple-700 rounded-md font-medium flex items-center gap-1">
                Assignee: {filterAssignee} <X size={11} className="cursor-pointer" onClick={() => setFilterAssignee('All')} />
              </span>
            )}
            {filterPriority !== 'All' && (
              <span className="px-2 py-0.5 bg-amber-50 text-amber-700 rounded-md font-medium flex items-center gap-1">
                Priority: {filterPriority} <X size={11} className="cursor-pointer" onClick={() => setFilterPriority('All')} />
              </span>
            )}
            {filterStatus !== 'All' && (
              <span className="px-2 py-0.5 bg-lime-100 text-lime-800 rounded-md font-medium flex items-center gap-1">
                Status: {filterStatus} <X size={11} className="cursor-pointer" onClick={() => setFilterStatus('All')} />
              </span>
            )}
            <button
              onClick={() => {
                setSearchQuery('');
                setFilterProject('All');
                setFilterAssignee('All');
                setFilterPriority('All');
                setFilterStatus('All');
              }}
              className="text-indigo-600 font-bold hover:underline ml-auto cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Row 3: Kanban Board View */}
      {viewMode === 'kanban' && (
        <div className="flex flex-col md:flex-row gap-4 md:overflow-x-auto pb-4 crm-scrollbar">
          {TASK_STATUSES.map((col) => {
            const columnTasks = filteredTasks.filter(t => t.status === col.status);

            return (
              <div
                key={col.status}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, col.status)}
                className="bg-gray-50/80 border border-gray-200/70 rounded-2xl p-3 w-full md:w-72 md:shrink-0 flex flex-col justify-between min-h-[180px] md:min-h-[520px]"
              >
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-200 px-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-extrabold text-gray-800">{col.label}</h4>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-gray-700 border border-gray-200">
                        {columnTasks.length}
                      </span>
                    </div>

                    {canPerformAction('tasks', 'create') && (
                      <button
                        type="button"
                        aria-label={`Add task to ${col.label}`}
                        onClick={() => {
                          setQuickAddColumn(col.status);
                          setQuickTaskTitle('');
                        }}
                        className="p-1 rounded-lg text-gray-400 hover:text-black hover:bg-gray-200/60 cursor-pointer"
                        title={`Add task to ${col.label}`}
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>

                  {/* Inline Quick Add Input */}
                  {quickAddColumn === col.status && (
                    <form onSubmit={(e) => handleCreateQuickColumnTask(e, col.status)} className="mb-3 space-y-2">
                      <input
                        type="text"
                        autoFocus
                        placeholder="Task title..."
                        value={quickTaskTitle}
                        onChange={(e) => setQuickTaskTitle(e.target.value)}
                        className="w-full bg-white border border-gray-300 rounded-xl p-2 text-xs outline-none focus:border-black"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuickAddColumn(null)}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold text-gray-500 hover:bg-gray-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded-lg bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold text-[10px] cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-3">
                    {columnTasks.length === 0 ? (
                      <div className="py-12 text-center text-gray-400 text-xs border border-dashed border-gray-200 rounded-2xl">
                        No tasks in {col.label}
                      </div>
                    ) : (
                      columnTasks.map((task) => (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, task.id)}
                          onClick={() => setSelectedTask(task)}
                          className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-2xs hover:shadow-md transition-all cursor-grab active:cursor-grabbing group relative flex flex-col justify-between card-tactile"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-1">
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className={`inline-flex items-center gap-1 text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                                  task.priority === 'Urgent' ? 'bg-rose-50 text-rose-700 border-rose-200/80' :
                                  task.priority === 'High' ? 'bg-amber-50 text-amber-700 border-amber-200/80' :
                                  'bg-gray-50 text-gray-600 border-gray-200'
                                }`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${
                                    task.priority === 'Urgent' ? 'bg-rose-500' :
                                    task.priority === 'High' ? 'bg-amber-500' :
                                    'bg-gray-400'
                                  }`} />
                                  {task.priority}
                                </span>
                                {task.dueDate && (() => {
                                  const dueInfo = formatFriendlyDueDate(task.dueDate);
                                  return (
                                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${dueInfo.badgeClass}`}>
                                      {dueInfo.text}
                                    </span>
                                  );
                                })()}
                              </div>

                              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                {canPerformAction('tasks', 'edit') && (
                                  <button
                                    onClick={() => setEditingTask(task)}
                                    className="p-1 text-gray-400 hover:text-indigo-600 rounded cursor-pointer btn-press"
                                    title="Edit Task"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                )}
                                {canPerformAction('tasks', 'delete') && (
                                  <button
                                    onClick={() => setTaskToDelete(task)}
                                    className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer btn-press"
                                    title="Delete Task"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </div>

                            <h4 className="font-extrabold text-xs text-gray-900 mt-2 line-clamp-2 leading-snug group-hover:text-indigo-600 transition-colors">
                              {task.title}
                            </h4>

                            {task.projectName && (
                              <div className="text-[10px] font-semibold text-indigo-600 mt-1 line-clamp-1">
                                {task.projectName}
                              </div>
                            )}

                            {task.leadName && (
                              <div className="text-[10px] font-semibold text-purple-700 mt-0.5 line-clamp-1 flex items-center gap-1 bg-purple-50 px-1.5 py-0.5 rounded-md w-fit">
                                <span className="w-1.5 h-1.5 rounded-full bg-purple-500 shrink-0"></span>
                                Lead: {task.leadName}
                              </div>
                            )}
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-gray-100 space-y-2 text-[11px] text-gray-500">
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1 font-semibold text-gray-700 truncate max-w-[100px]">
                                <User size={12} className="text-gray-400 shrink-0" />
                                {(task.assignedTo || 'Unassigned').split(' ')[0]}
                              </span>
                              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <span className="flex items-center gap-1 font-mono text-[10px] text-gray-600 bg-gray-50 px-1.5 py-0.5 rounded tabular-nums">
                                  <Clock size={11} className="text-gray-400" />
                                  {task.actualHours}h / {task.estimatedHours}h
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Subtract 1 hour from ${task.title}`}
                                  disabled={(task.actualHours || 0) <= 0}
                                  onClick={() => updateTask(task.id, { actualHours: Math.max(0, (task.actualHours || 0) - 1) })}
                                  className="px-1.5 py-0.5 text-[9px] font-bold bg-gray-100 hover:bg-gray-200 disabled:opacity-40 text-gray-700 rounded cursor-pointer btn-press"
                                  title="Subtract 1 logged hour"
                                >
                                  -1h
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Log +1 hour on ${task.title}`}
                                  onClick={() => {
                                    const next = (task.actualHours || 0) + 1;
                                    updateTask(task.id, { actualHours: next });
                                    toast.info('Time Logged', `${next}h logged on ${task.title}`);
                                  }}
                                  className="px-1.5 py-0.5 text-[9px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded cursor-pointer btn-press"
                                  title="Log +1 hour"
                                >
                                  +1h
                                </button>
                              </div>
                            </div>
                            {canPerformAction('tasks', 'edit') && (() => {
                              const idx = TASK_STATUSES.findIndex(s => s.status === task.status);
                              const prevStage = idx > 0 ? TASK_STATUSES[idx - 1] : null;
                              const nextStage = idx >= 0 && idx < TASK_STATUSES.length - 1 ? TASK_STATUSES[idx + 1] : null;
                              return (
                                <div className="flex items-center justify-between pt-1 border-t border-gray-100" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    disabled={!prevStage}
                                    onClick={() => prevStage && updateTaskStatus(task.id, prevStage.status)}
                                    aria-label={prevStage ? `Move "${task.title}" back to ${prevStage.label}` : 'At first column'}
                                    className="px-1.5 py-0.5 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-30 text-[10px] font-bold text-gray-700 cursor-pointer"
                                  >
                                    &larr; {prevStage ? prevStage.label : ''}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!nextStage}
                                    onClick={() => nextStage && updateTaskStatus(task.id, nextStage.status)}
                                    aria-label={nextStage ? `Move "${task.title}" forward to ${nextStage.label}` : 'At final column'}
                                    className="px-1.5 py-0.5 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-30 text-[10px] font-bold text-gray-700 cursor-pointer"
                                  >
                                    {nextStage ? `${nextStage.label} \u2192` : 'Done'}
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-2 text-center text-[10px] text-gray-400 border-t border-gray-200/50">
                  Drag, drop, or use stage arrows to move
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Row 4: Table List View */}
      {viewMode === 'list' && (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="responsive-table overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3.5 pl-4 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all tasks"
                      checked={filteredTasks.length > 0 && selectedTaskIds.length === filteredTasks.length}
                      onChange={(e) => setSelectedTaskIds(e.target.checked ? filteredTasks.map(t => t.id) : [])}
                      className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-5">Task Title</th>
                  <th className="py-3.5 px-4">Project & Client</th>
                  <th className="py-3.5 px-4">Assigned Engineer</th>
                  <th className="py-3.5 px-4">Priority</th>
                  <th className="py-3.5 px-4">Stage</th>
                  <th className="py-3.5 px-4">Due Date</th>
                  <th className="py-3.5 px-4">Hours (Act/Est)</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-gray-400 text-xs">
                      No tasks found matching the search and filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => (
                    <tr
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className={`transition-colors cursor-pointer group border-l-4 ${
                        selectedTask?.id === task.id
                          ? 'bg-indigo-50/70 border-indigo-600'
                          : 'hover:bg-gray-50/80 border-transparent'
                      }`}
                    >
                      <td className="py-3.5 pl-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select task ${task.title}`}
                          checked={selectedTaskIds.includes(task.id)}
                          onChange={(e) => setSelectedTaskIds(prev => e.target.checked ? [...prev, task.id] : prev.filter(id => id !== task.id))}
                          className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                        />
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="font-extrabold text-gray-900 text-xs group-hover:text-indigo-600 transition-colors">{task.title}</div>
                        {task.description && (
                          <div className="text-[10px] text-gray-400 font-normal line-clamp-1">{task.description}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-indigo-600">{task.projectName || 'Internal AGX'}</div>
                        <div className="text-[10px] text-gray-400">{task.clientName || ''}</div>
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-gray-800">
                        {task.assignedTo}
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1.5 text-[9px] font-bold px-2.5 py-0.5 rounded-full border ${
                          task.priority === 'Urgent' ? 'bg-rose-50 text-rose-700 border-rose-200/80' :
                          task.priority === 'High' ? 'bg-amber-50 text-amber-700 border-amber-200/80' :
                          task.priority === 'Medium' ? 'bg-blue-50 text-blue-700 border-blue-200/80' :
                          'bg-gray-100 text-gray-700 border-gray-200/60'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            task.priority === 'Urgent' ? 'bg-rose-500' :
                            task.priority === 'High' ? 'bg-amber-500' :
                            task.priority === 'Medium' ? 'bg-blue-500' :
                            'bg-gray-400'
                          }`} />
                          {task.priority}
                        </span>
                      </td>

                      <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                        <div className="w-32">
                          <CustomSelect
                            ariaLabel={`Status for ${task.title}`}
                            value={task.status}
                            onChange={(val) => updateTaskStatus(task.id, val as TaskStatus)}
                            buttonClassName="py-1 px-2.5 text-xs bg-gray-100 border-gray-200/60"
                            options={TASK_STATUSES.map(s => ({ value: s.status, label: s.label }))}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {task.dueDate ? (
                          (() => {
                            const dueInfo = formatFriendlyDueDate(task.dueDate);
                            return (
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${dueInfo.badgeClass}`}>
                                {dueInfo.text}
                              </span>
                            );
                          })()
                        ) : (
                          <span className="text-gray-400 text-[10px]">No date</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono font-bold text-gray-800 tabular-nums">
                        {task.actualHours}h / {task.estimatedHours}h
                      </td>

                      <td className="py-3.5 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {canPerformAction('tasks', 'edit') && (
                            <button
                              onClick={() => setEditingTask(task)}
                              className="p-1 text-gray-400 hover:text-black rounded cursor-pointer btn-press"
                              title="Edit Task"
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          {canPerformAction('tasks', 'delete') && (
                            <button
                              onClick={() => setTaskToDelete(task)}
                              className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer btn-press"
                              title="Delete Task"
                            >
                              <Trash2 size={13} />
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
      )}

      {/* Row 4B: Team Workload & Capacity Matrix */}
      {viewMode === 'workload' && (() => {
        const assigneeNames = Array.from(new Set([
          ...teamMembers.map(m => m.fullName),
          ...filteredTasks.map(t => t.assignedTo || 'Unassigned')
        ])).filter(Boolean);

        const workloadRows = assigneeNames.map(name => {
          const personTasks = filteredTasks.filter(t => (t.assignedTo || 'Unassigned') === name);
          const active = personTasks.filter(t => t.status !== 'COMPLETED');
          const completed = personTasks.filter(t => t.status === 'COMPLETED');
          const blocked = active.filter(t => t.status === 'BLOCKED');
          const overdue = active.filter(t => {
            if (!t.dueDate) return false;
            const d = diffCalendarDays(t.dueDate);
            return d !== null && d < 0;
          });
          const estHours = active.reduce((s, t) => s + (t.estimatedHours || 0), 0);
          const loggedHours = active.reduce((s, t) => s + (t.actualHours || 0), 0);
          const utilization = estHours > 0 ? Math.min(100, Math.round((loggedHours / estHours) * 100)) : 0;
          return { name, total: personTasks.length, activeCount: active.length, completedCount: completed.length, blockedCount: blocked.length, overdueCount: overdue.length, estHours, loggedHours, utilization };
        }).sort((a, b) => b.activeCount - a.activeCount);

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workloadRows.map(row => (
              <div key={row.name} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-black text-[#CCFF00] font-extrabold text-xs flex items-center justify-center">
                      {row.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-gray-900">{row.name}</h4>
                      <span className="text-[11px] text-gray-500">{row.activeCount} active • {row.completedCount} done</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterAssignee(row.name);
                      setViewMode('list');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[10px] font-bold text-gray-800 cursor-pointer"
                  >
                    Filter Tasks
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="bg-indigo-50/70 rounded-xl p-2">
                    <div className="font-black text-indigo-700 tabular-nums">{row.activeCount}</div>
                    <div className="text-[10px] text-indigo-600 font-semibold">Open</div>
                  </div>
                  <div className={`rounded-xl p-2 ${row.overdueCount > 0 ? 'bg-rose-50 text-rose-700' : 'bg-gray-50 text-gray-500'}`}>
                    <div className="font-black tabular-nums">{row.overdueCount}</div>
                    <div className="text-[10px] font-semibold">Overdue</div>
                  </div>
                  <div className={`rounded-xl p-2 ${row.blockedCount > 0 ? 'bg-amber-50 text-amber-800' : 'bg-gray-50 text-gray-500'}`}>
                    <div className="font-black tabular-nums">{row.blockedCount}</div>
                    <div className="text-[10px] font-semibold">Blocked</div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600">
                    <span>Sprint Hours Burn</span>
                    <span className="font-mono tabular-nums">{row.loggedHours}h / {row.estHours}h ({row.utilization}%)</span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${row.estHours > 40 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                      style={{ width: `${row.utilization}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Row 5: 360° Task Details Drawer */}
      {currentSelectedTask && (
        <NativeModal
          isOpen={Boolean(currentSelectedTask)}
          onClose={() => setSelectedTask(null)}
          variant="drawer"
          titleId="task-drawer-title"
          backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, x: 400 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-white w-full max-w-2xl h-full shadow-2xl overflow-y-auto crm-scrollbar flex flex-col p-5 sm:p-8 justify-between"
          >
            <div>
              {/* Header */}
              <div className="flex items-start justify-between pb-5 border-b border-gray-100">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-[9px] font-extrabold px-2.5 py-0.5 rounded ${
                      currentSelectedTask.priority === 'Urgent' ? 'bg-rose-100 text-rose-800' :
                      currentSelectedTask.priority === 'High' ? 'bg-amber-100 text-amber-800' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {currentSelectedTask.priority}
                    </span>
                    <span className={`text-[9px] font-extrabold px-2.5 py-0.5 rounded-full ${
                      currentSelectedTask.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' :
                      currentSelectedTask.status === 'IN PROGRESS' ? 'bg-indigo-100 text-indigo-800' :
                      currentSelectedTask.status === 'BLOCKED' ? 'bg-rose-100 text-rose-800' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {currentSelectedTask.status}
                    </span>
                  </div>
                  <h2 id="task-drawer-title" className="text-xl font-extrabold text-gray-900">{currentSelectedTask.title}</h2>
                    <span className="text-xs text-gray-400">
                      Project: <strong className="text-gray-700">{currentSelectedTask.projectName || 'Internal AGX'}</strong> • Assignee: <strong>{currentSelectedTask.assignedTo}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setEditingTask(currentSelectedTask)}
                      className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Edit3 size={14} /> Edit
                    </button>
                    <button
                      onClick={() => setSelectedTask(null)}
                      className="p-2 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-900 cursor-pointer transition-colors"
                    >
                      <X size={20} />
                    </button>
                  </div>
                </div>

                {/* Quick Linkages Toolbar */}
                <div className="grid grid-cols-3 gap-2 my-4">
                  {currentSelectedTask.projectId && (
                    <button
                      onClick={() => {
                        const pId = currentSelectedTask.projectId;
                        setSelectedTask(null);
                        onNavigate('projects', pId);
                      }}
                      className="py-2 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Briefcase size={13} /> Project Hub
                    </button>
                  )}
                  {currentSelectedTask.clientId && (
                    <button
                      onClick={() => {
                        const cId = currentSelectedTask.clientId;
                        setSelectedTask(null);
                        onNavigate('clients', cId);
                      }}
                      className="py-2 px-2 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Users size={13} /> Client 360°
                    </button>
                  )}
                  <button
                    onClick={() => onNavigate('calendar', 'new')}
                    className="py-2 px-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Calendar size={13} /> Review Call
                  </button>
                </div>

                {/* Stage Progression Buttons */}
                <div className="bg-gray-50 p-3.5 rounded-2xl border border-gray-100 mb-5">
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block mb-2">Stage Progression</span>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {TASK_STATUSES.map(s => (
                      <button
                        key={s.status}
                        onClick={() => {
                          updateTaskStatus(currentSelectedTask.id, s.status);
                          setSelectedTask({ ...currentSelectedTask, status: s.status });
                        }}
                        className={`px-3 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition-all cursor-pointer ${
                          currentSelectedTask.status === s.status
                            ? 'bg-black text-white shadow-xs'
                            : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Hours & Time Logger */}
                <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 mb-5">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <span className="font-bold text-gray-900 block text-xs">Logged Work Hours</span>
                      <span className="text-gray-400 text-[11px]">Due Date: {currentSelectedTask.dueDate}</span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="text-lg font-black text-gray-900">{currentSelectedTask.actualHours}h</span>
                      <span className="text-gray-400 text-xs"> / {currentSelectedTask.estimatedHours}h est</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-gray-200/60">
                    <span className="text-[11px] font-bold text-gray-500">Quick Log Time:</span>
                    <button
                      onClick={() => handleLogHours(currentSelectedTask.id, 1)}
                      className="px-3 py-1 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 font-bold text-xs text-gray-800 cursor-pointer shadow-2xs"
                    >
                      +1h
                    </button>
                    <button
                      onClick={() => handleLogHours(currentSelectedTask.id, 2)}
                      className="px-3 py-1 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 font-bold text-xs text-gray-800 cursor-pointer shadow-2xs"
                    >
                      +2h
                    </button>
                    <button
                      onClick={() => handleLogHours(currentSelectedTask.id, 4)}
                      className="px-3 py-1 rounded-lg bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold text-xs cursor-pointer shadow-2xs"
                    >
                      +4h
                    </button>
                  </div>
                </div>

                {/* Scope & Description */}
                <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 mb-5">
                  <h4 className="font-bold text-gray-900 text-xs mb-2">Acceptance Criteria & Scope</h4>
                  <p className="text-gray-700 text-xs leading-relaxed">
                    {currentSelectedTask.description || 'No detailed scope description provided for this deliverable.'}
                  </p>
                </div>

                {/* Subtasks Checklist */}
                <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 mb-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-gray-900 text-xs">
                      Subtasks Checklist ({(currentSelectedTask.subtasks || []).filter(s => s.done).length}/{(currentSelectedTask.subtasks || []).length})
                    </h4>
                  </div>
                  <div className="space-y-1.5">
                    {(currentSelectedTask.subtasks || []).length === 0 ? (
                      <p className="text-[11px] text-gray-400 italic">Break down deliverables into checkable subtasks below.</p>
                    ) : (
                      (currentSelectedTask.subtasks || []).map(sub => (
                        <div key={sub.id} className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-gray-200/70">
                          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={sub.done}
                              onChange={() => {
                                const nextSubs = (currentSelectedTask.subtasks || []).map(s => s.id === sub.id ? { ...s, done: !s.done } : s);
                                updateTask(currentSelectedTask.id, { subtasks: nextSubs });
                                setSelectedTask({ ...currentSelectedTask, subtasks: nextSubs });
                              }}
                              className="w-3.5 h-3.5 rounded accent-black cursor-pointer shrink-0"
                            />
                            <span className={`text-xs truncate ${sub.done ? 'line-through text-gray-400' : 'text-gray-800 font-medium'}`}>
                              {sub.title}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const nextSubs = (currentSelectedTask.subtasks || []).filter(s => s.id !== sub.id);
                              updateTask(currentSelectedTask.id, { subtasks: nextSubs });
                              setSelectedTask({ ...currentSelectedTask, subtasks: nextSubs });
                            }}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                            title="Remove subtask"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      placeholder="Add a subtask step..."
                      className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs outline-none focus:border-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newSubtaskTitle.trim()) return;
                        const nextSubs = [
                          ...(currentSelectedTask.subtasks || []),
                          { id: `sub-${Date.now()}`, title: newSubtaskTitle.trim(), done: false }
                        ];
                        updateTask(currentSelectedTask.id, { subtasks: nextSubs });
                        setSelectedTask({ ...currentSelectedTask, subtasks: nextSubs });
                        setNewSubtaskTitle('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-black text-white font-bold text-xs cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Task Comments */}
                <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 space-y-3">
                  <h4 className="font-bold text-gray-900 text-xs">
                    Team Discussion & Updates ({(currentSelectedTask.comments || []).length})
                  </h4>
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {(currentSelectedTask.comments || []).length === 0 ? (
                      <p className="text-[11px] text-gray-400 italic">No comments posted yet.</p>
                    ) : (
                      (currentSelectedTask.comments || []).map(cm => (
                        <div key={cm.id} className="bg-white p-2.5 rounded-xl border border-gray-200/70 space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-bold text-gray-900">{cm.author}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-gray-400 font-mono">
                                {new Date(cm.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextComments = (currentSelectedTask.comments || []).filter(c => c.id !== cm.id);
                                  updateTask(currentSelectedTask.id, { comments: nextComments });
                                  setSelectedTask({ ...currentSelectedTask, comments: nextComments });
                                }}
                                className="text-gray-400 hover:text-rose-600 cursor-pointer"
                                title="Delete comment"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-gray-700 leading-relaxed">{cm.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newTaskComment}
                      onChange={(e) => setNewTaskComment(e.target.value)}
                      placeholder="Write a status comment or handoff note..."
                      className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs outline-none focus:border-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newTaskComment.trim()) return;
                        const nextComments = [
                          ...(currentSelectedTask.comments || []),
                          {
                            id: `cm-${Date.now()}`,
                            author: currentUser?.fullName || 'AGX Team',
                            text: newTaskComment.trim(),
                            createdAt: new Date().toISOString()
                          }
                        ];
                        updateTask(currentSelectedTask.id, { comments: nextComments });
                        setSelectedTask({ ...currentSelectedTask, comments: nextComments });
                        setNewTaskComment('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-black text-white font-bold text-xs cursor-pointer"
                    >
                      Post
                    </button>
                  </div>
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                {canPerformAction('tasks', 'delete') ? (
                  <button
                    onClick={() => setTaskToDelete(currentSelectedTask)}
                    className="text-rose-600 hover:bg-rose-50 px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={14} /> Delete Task
                  </button>
                ) : <span />}
                <button
                  type="button"
                  onClick={() => setSelectedTask(null)}
                  className="px-4 py-2 bg-black text-white font-bold text-xs rounded-xl hover:bg-gray-800 cursor-pointer"
                >
                  Close Drawer
                </button>
              </div>
          </motion.div>
        </NativeModal>
      )}

      {/* Add Task Modal */}
      {isAddModalOpen && (
        <NativeModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          titleId="add-task-modal-title"
          backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto crm-scrollbar"
          >
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 id="add-task-modal-title" className="font-extrabold text-lg text-gray-900">Create Operational Task</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Task Title *</label>
                <input
                  type="text"
                  required
                  value={newTask.title}
                  onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
                  placeholder="e.g. Implement webhook retry queues in n8n"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Related Project</label>
                  <CustomSelect
                    ariaLabel="Related Project"
                    value={newTask.projectId}
                    onChange={(val) => {
                      const p = projects.find(pr => pr.id === val);
                      setNewTask({ ...newTask, projectId: val, projectName: p ? p.name : '' });
                    }}
                    options={[
                      { value: '', label: '-- No Specific Project --' },
                      ...projects.map(p => ({ value: p.id, label: p.name }))
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Linked Lead / Opportunity</label>
                  <CustomSelect
                    ariaLabel="Linked Lead"
                    value={newTask.leadId || ''}
                    onChange={(val) => setNewTask({ ...newTask, leadId: val })}
                    options={[
                      { value: '', label: '-- None (Project / Direct Task) --' },
                      ...leads.map(l => ({ value: l.id, label: `${l.company || l.name} (${l.status})` }))
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Assigned Staff</label>
                <CustomSelect
                  ariaLabel="Assigned Staff"
                  value={newTask.assignedTo}
                  onChange={(val) => setNewTask({ ...newTask, assignedTo: val })}
                  options={dynamicAssignees}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Priority</label>
                  <CustomSelect
                    ariaLabel="Task Priority"
                    value={newTask.priority}
                    onChange={(val) => setNewTask({ ...newTask, priority: val as Priority })}
                    options={['Low', 'Medium', 'High', 'Urgent']}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Due Date</label>
                  <CustomDatePicker
                    ariaLabel="Due Date"
                    value={newTask.dueDate}
                    onChange={(val) => setNewTask({ ...newTask, dueDate: val })}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Est. Hours</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={newTask.estimatedHours}
                    onChange={(e) => setNewTask({ ...newTask, estimatedHours: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Description &amp; Acceptance Criteria</label>
                <textarea
                  rows={3}
                  value={newTask.description}
                  onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
                  placeholder="Detail edge cases, required test coverage, or mock payloads..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold shadow-md cursor-pointer"
                >
                  Save Task
                </button>
              </div>
            </form>
          </motion.div>
        </NativeModal>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <NativeModal
          isOpen={Boolean(editingTask)}
          onClose={() => setEditingTask(null)}
          titleId="edit-task-modal-title"
          backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto crm-scrollbar"
          >
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 id="edit-task-modal-title" className="font-extrabold text-lg text-gray-900">Edit Task</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingTask(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditTask} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  value={editingTask.title}
                  onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Related Project</label>
                  <CustomSelect
                    ariaLabel="Related Project"
                    value={editingTask.projectId || ''}
                    onChange={(val) => {
                      const p = val ? projects.find(pr => pr.id === val) : undefined;
                      setEditingTask({
                        ...editingTask,
                        projectId: val,
                        projectName: p ? p.name : '',
                        clientId: p ? p.clientId : undefined,
                        clientName: p ? p.clientName : undefined
                      });
                    }}
                    options={[
                      { value: '', label: '-- No Specific Project --' },
                      ...projects.map(p => ({ value: p.id, label: p.name }))
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Related Lead / Prospect (Optional)</label>
                  <CustomSelect
                    ariaLabel="Related Lead"
                    value={editingTask.leadId || ''}
                    onChange={(val) => {
                      const l = val ? leads.find(le => le.id === val) : undefined;
                      setEditingTask({
                        ...editingTask,
                        leadId: val || undefined,
                        leadName: l ? (l.company || l.name) : undefined
                      });
                    }}
                    options={[
                      { value: '', label: '-- No Linked Lead --' },
                      ...leads.map(l => ({ value: l.id, label: l.company || l.name }))
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Due Date</label>
                <CustomDatePicker
                  ariaLabel="Due Date"
                  value={editingTask.dueDate ? editingTask.dueDate.split('T')[0] : ''}
                  onChange={(val) => setEditingTask({ ...editingTask, dueDate: val })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Assigned Staff</label>
                  <CustomSelect
                    ariaLabel="Assigned Staff"
                    value={editingTask.assignedTo}
                    onChange={(val) => setEditingTask({ ...editingTask, assignedTo: val })}
                    options={dynamicAssignees}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Status</label>
                  <CustomSelect
                    ariaLabel="Task Status"
                    value={editingTask.status}
                    onChange={(val) => setEditingTask({ ...editingTask, status: val as TaskStatus })}
                    options={TASK_STATUSES.map(s => ({ value: s.status, label: s.label }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Priority</label>
                  <CustomSelect
                    ariaLabel="Task Priority"
                    value={editingTask.priority}
                    onChange={(val) => setEditingTask({ ...editingTask, priority: val as Priority })}
                    options={['Low', 'Medium', 'High', 'Urgent']}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Est. Hours</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={editingTask.estimatedHours}
                    onChange={(e) => setEditingTask({ ...editingTask, estimatedHours: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Actual Hours</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={editingTask.actualHours}
                    onChange={(e) => setEditingTask({ ...editingTask, actualHours: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editingTask.description}
                  onChange={(e) => setEditingTask({ ...editingTask, description: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-black text-white font-bold hover:bg-gray-800 shadow-md cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </motion.div>
        </NativeModal>
      )}

      {/* Delete Task Confirmation */}
      {taskToDelete && (
        <NativeModal
          isOpen={Boolean(taskToDelete)}
          onClose={() => setTaskToDelete(null)}
          titleId="delete-task-modal-title"
          backdropClassName="backdrop:bg-black/60 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
          >
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 id="delete-task-modal-title" className="font-extrabold text-base text-gray-900 mb-1">Delete Task?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to permanently remove <strong>{taskToDelete.title}</strong>?
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTaskToDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer"
              >
                Delete Task
              </button>
            </div>
          </motion.div>
        </NativeModal>
      )}
      <BatchActionBar
        selectedCount={selectedTaskIds.length}
        entityLabel="task(s)"
        busy={batchBusy}
        statusOptions={canPerformAction('tasks', 'edit') ? TASK_STATUSES.map(s => ({ label: s.label, value: s.status })) : undefined}
        onApplyStatus={async (st) => {
          setBatchBusy(true);
          await batchMutateRecords('tasks', selectedTaskIds, 'update', { status: st });
          setSelectedTaskIds([]);
          setBatchBusy(false);
        }}
        onDeleteSelected={canPerformAction('tasks', 'delete') ? async () => {
          setBatchBusy(true);
          await batchMutateRecords('tasks', selectedTaskIds, 'delete');
          setSelectedTaskIds([]);
          setBatchBusy(false);
        } : undefined}
        onClearSelection={() => setSelectedTaskIds([])}
      />
    </div>
  );
};
