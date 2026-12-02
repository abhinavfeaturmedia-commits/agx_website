import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  TrendingUp, TrendingDown, BarChart3, PieChart, Users, IndianRupee, Briefcase,
  CheckCircle2, ArrowUpRight, Filter, Download, Sparkles, Target, Layers,
  DollarSign, ArrowRight, ShieldCheck, Zap
} from 'lucide-react';
import { useCrmStore, isSettledPaymentStatus } from '../../lib/crmStore';
import {
  convertToBaseInr,
  getCalendarQuarterBounds,
  isCollectibleInvoice,
  parsePlainDateParts,
  toLocalDateKey
} from '../../lib/crmHelpers';
import { exportService } from '../../lib/exportService';
import { toast } from '../../lib/toastStore';
import { CustomSelect } from '../ui/CustomSelect';

interface AnalyticsViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate: (route: string, entityId?: string) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ store, onNavigate }) => {
  const {
    leads, clients, projects, tasks, invoices, payments, expenses, partnerPayouts,
    currentUser
  } = store;

  const currentYear = new Date().getFullYear();
  const currentQuarter = Math.floor(new Date().getMonth() / 3) + 1;
  const [dateRange, setDateRange] = useState<string>(`This Year (${currentYear})`);

  // Normalization helper for service types to prevent duplicate bucket creation
  const normalizeServiceType = (service?: string): string => {
    if (!service) return 'Custom AI Agent Systems';
    const s = service.toLowerCase().trim();
    if (s.includes('voice') || s.includes('agent') || s.includes('rag') || s.includes('llm')) {
      return 'Custom AI Agent Systems';
    }
    if (s.includes('workflow') || s.includes('n8n') || s.includes('make') || s.includes('automation')) {
      return 'Workflow Automation (n8n/Make)';
    }
    if (s.includes('platform') || s.includes('full-stack') || s.includes('web') || s.includes('app')) {
      return 'Full-Stack Platform Delivery';
    }
    if (s.includes('retainer') || s.includes('sla') || s.includes('maintenance')) {
      return 'Enterprise Retainers & SLA';
    }
    return service;
  };

  // Filter entities by true calendar date range
  const filteredData = useMemo(() => {
    const now = new Date();
    const todayParts = parsePlainDateParts(now) || { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    const quarterBounds = getCalendarQuarterBounds(now);
    const fxRates = store.companySettings?.fxRates;
    const isMonth = dateRange === 'This Month';
    const isQuarter = dateRange.startsWith('This Quarter');
    const isYear = dateRange.startsWith('This Year');

    const filterDate = (dateStr?: string) => {
      if (!dateStr) return true;
      const parts = parsePlainDateParts(dateStr);
      if (!parts) return true;

      if (isMonth) {
        return parts.year === todayParts.year && parts.month === todayParts.month;
      }
      if (isQuarter) {
        const key = toLocalDateKey(dateStr);
        return key >= quarterBounds.startKey && key <= quarterBounds.endKey;
      }
      if (isYear) {
        return parts.year === todayParts.year;
      }
      return true;
    };

    const fLeads = leads.filter(l => filterDate(l.createdAt));
    const fPayments = payments.filter(p => isSettledPaymentStatus(p.status) && filterDate(p.paymentDate || p.createdAt));
    const fExpenses = expenses.filter(e => !(e.description || '').startsWith('Partner Commission Payout') && filterDate(e.expenseDate || e.createdAt));
    const fPartnerPayouts = (partnerPayouts || []).filter(p =>
      (p.status === 'Completed' || (p.status as string) === 'Paid') &&
      filterDate(p.payoutDate || p.createdAt)
    );
    const fProjects = projects.filter(p => filterDate(p.startDate || p.createdAt));
    const fTasks = tasks.filter(t => filterDate(t.createdAt));
    const fInvoices = invoices.filter(i => isCollectibleInvoice(i) && filterDate(i.issueDate || i.createdAt));

    const totalRev = fPayments.reduce((acc, p) => {
      const cur = p.currency || invoices.find(inv => inv.id === p.invoiceId)?.currency || 'INR';
      return acc + convertToBaseInr(p.amount || 0, cur, fxRates);
    }, 0);
    const directOpExp = fExpenses.reduce((acc, e) => acc + (e.amount || 0), 0);
    const partnerPayoutExp = fPartnerPayouts.reduce((acc, p) => acc + (p.amount || 0), 0);
    const totalExp = directOpExp + partnerPayoutExp;
    const netProf = totalRev - totalExp;
    const margin = totalRev > 0 ? Math.round((netProf / totalRev) * 100) : 0;

    const wonCount = fLeads.filter(l => l.status === 'WON').length;
    const convRate = fLeads.length > 0 ? Math.round((wonCount / fLeads.length) * 100) : 0;

    const pipeVal = fLeads
      .filter(l => ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION'].includes(l.status))
      .reduce((acc, l) => acc + (l.estimatedDealValue || 0), 0);

    const completedT = fTasks.filter(t => t.status === 'COMPLETED').length;
    const taskRate = fTasks.length > 0 ? Math.round((completedT / fTasks.length) * 100) : 0;

    const avgDealSize = wonCount > 0 ? Math.round(totalRev / wonCount) : (totalRev > 0 ? totalRev : 0);
    const outstandingInvoices = fInvoices
      .filter(i => i.status !== 'Paid')
      .reduce((s, i) => s + convertToBaseInr(Math.max(0, (i.total || 0) - (i.paidAmount || 0)), i.currency, fxRates), 0);

    return {
      fLeads,
      fPayments,
      fExpenses,
      fPartnerPayouts,
      fProjects,
      fTasks,
      fInvoices,
      totalRev,
      totalExp,
      partnerPayoutExp,
      netProf,
      margin,
      convRate,
      wonCount,
      pipeVal,
      taskRate,
      avgDealSize,
      outstandingInvoices
    };
  }, [leads, payments, expenses, partnerPayouts, projects, tasks, invoices, dateRange, store.companySettings?.fxRates]);

  // Build real 6-month trend sparkline SVG paths from historical data
  const buildSparklinePath = (series: number[]) => {
    const vals = series.length >= 2 ? series : [0, 0];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const stepX = 64 / Math.max(1, vals.length - 1);
    return vals
      .map((v, i) => {
        const x = Math.round(i * stepX);
        const y = Math.round(20 - ((v - min) / span) * 16);
        return `${i === 0 ? 'M' : 'L'}${x},${y}`;
      })
      .join(' ');
  };

  const sparklines = useMemo(() => {
    const now = new Date();
    const monthsBack = [5, 4, 3, 2, 1, 0].map(offset => {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const fxRates = store.companySettings?.fxRates;

    const winSeries = monthsBack.map(ym => {
      const mLeads = leads.filter(l => (toLocalDateKey(l.createdAt) || '').startsWith(ym));
      return mLeads.length > 0 ? Math.round((mLeads.filter(l => l.status === 'WON').length / mLeads.length) * 100) : 0;
    });
    const pipeSeries = monthsBack.map(ym =>
      leads
        .filter(l => l.status !== 'LOST' && (toLocalDateKey(l.createdAt) || '').startsWith(ym))
        .reduce((s, l) => s + (l.estimatedDealValue || 0), 0)
    );
    const profitSeries = monthsBack.map(ym => {
      const rev = payments
        .filter(p => isSettledPaymentStatus(p.status) && (toLocalDateKey(p.paymentDate || p.createdAt) || '').startsWith(ym))
        .reduce((s, p) => s + convertToBaseInr(p.amount || 0, p.currency, fxRates), 0);
      const exp = expenses
        .filter(e => !(e.description || '').startsWith('Partner Commission Payout') && (toLocalDateKey(e.expenseDate || e.createdAt) || '').startsWith(ym))
        .reduce((s, e) => s + (e.amount || 0), 0);
      return rev - exp;
    });
    const taskSeries = monthsBack.map(ym => {
      const mt = tasks.filter(t => (toLocalDateKey(t.createdAt) || '').startsWith(ym));
      return mt.length > 0 ? Math.round((mt.filter(t => t.status === 'COMPLETED').length / mt.length) * 100) : 0;
    });

    return {
      winPath: buildSparklinePath(winSeries),
      pipePath: buildSparklinePath(pipeSeries),
      profitPath: buildSparklinePath(profitSeries),
      taskPath: buildSparklinePath(taskSeries),
    };
  }, [leads, payments, expenses, tasks, store.companySettings?.fxRates]);

  // Clean Normalized Service Line Profitability
  const serviceLines = useMemo(() => {
    const map: { [key: string]: { revenue: number; cost: number; projectCount: number } } = {};

    // Standard service buckets
    const standardServices = [
      'Custom AI Agent Systems',
      'Workflow Automation (n8n/Make)',
      'Full-Stack Platform Delivery',
      'Enterprise Retainers & SLA'
    ];

    standardServices.forEach(srv => {
      map[srv] = { revenue: 0, cost: 0, projectCount: 0 };
    });

    // Populate from projects
    filteredData.fProjects.forEach(proj => {
      const srvName = normalizeServiceType(proj.serviceType);
      if (!map[srvName]) map[srvName] = { revenue: 0, cost: 0, projectCount: 0 };
      
      // Calculate revenue from payments or project received amount
      const projPayments = filteredData.fPayments.filter(p => p.projectId === proj.id || p.projectName === proj.name);
      const projRev = projPayments.reduce((s, p) => s + (p.amount || 0), 0) || proj.receivedAmount || 0;
      
      map[srvName].revenue += projRev;
      map[srvName].projectCount += 1;
    });

    // Populate direct costs & partner payouts into overhead / projects
    let unassignedOverhead = filteredData.partnerPayoutExp || 0;
    filteredData.fExpenses.forEach(exp => {
      if (exp.projectId) {
        const parentProject = filteredData.fProjects.find(p => p.id === exp.projectId);
        if (parentProject) {
          const srvName = normalizeServiceType(parentProject.serviceType);
          if (map[srvName]) map[srvName].cost += exp.amount || 0;
        }
      } else {
        unassignedOverhead += (exp.amount || 0);
      }
    });

    // Distribute unassigned overhead proportionally across service lines based on their revenue share
    if (unassignedOverhead > 0) {
      const totalDirectRevenue = Object.values(map).reduce((sum, item) => sum + item.revenue, 0);
      const activeServices = Object.keys(map).filter(k => map[k].revenue > 0 || map[k].projectCount > 0);

      if (totalDirectRevenue > 0) {
        Object.keys(map).forEach(srvName => {
          const share = map[srvName].revenue / totalDirectRevenue;
          map[srvName].cost += Math.round(unassignedOverhead * share);
        });
      } else if (activeServices.length > 0) {
        const equalShare = Math.round(unassignedOverhead / activeServices.length);
        activeServices.forEach(srvName => {
          map[srvName].cost += equalShare;
        });
      } else {
        const equalShare = Math.round(unassignedOverhead / standardServices.length);
        standardServices.forEach(srvName => {
          map[srvName].cost += equalShare;
        });
      }
    }

    return Object.entries(map).map(([name, data]) => {
      const profit = data.revenue - data.cost;
      const margin = data.revenue > 0 ? `${Math.round((profit / data.revenue) * 100)}%` : (data.projectCount > 0 ? '0%' : '100%');
      return {
        name,
        revenue: data.revenue,
        cost: data.cost,
        profit,
        margin,
        projects: data.projectCount
      };
    });
  }, [filteredData]);

  // Lead Conversion Funnel
  const funnelStages = useMemo(() => {
    const totalLeads = filteredData.fLeads.length || 1;
    const contacted = filteredData.fLeads.filter(l => ['CONTACTED', 'QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION', 'WON'].includes(l.status)).length;
    const inProp = filteredData.fLeads.filter(l => ['PROPOSAL SENT', 'NEGOTIATION', 'WON'].includes(l.status)).length;
    const won = filteredData.fLeads.filter(l => l.status === 'WON').length;

    return [
      { stage: 'New Leads', count: filteredData.fLeads.length, pct: '100%' },
      { stage: 'Contacted & Qualified', count: contacted, pct: `${Math.round((contacted / totalLeads) * 100)}%` },
      { stage: 'Proposals & Negotiation', count: inProp, pct: `${Math.round((inProp / totalLeads) * 100)}%` },
      { stage: 'Closed Won Deals', count: won, pct: `${Math.round((won / totalLeads) * 100)}%` }
    ];
  }, [filteredData]);

  // Lead Acquisition Source Attribution
  const sourceAttribution = useMemo(() => {
    const map: { [key: string]: { leads: number; won: number; value: number } } = {};
    const sources = ['Website Inbound', 'Referral', 'LinkedIn Outreach', 'Event / Demo', 'Cold Email'];

    sources.forEach(s => {
      map[s] = { leads: 0, won: 0, value: 0 };
    });

    filteredData.fLeads.forEach(l => {
      const src = l.source || 'Website Inbound';
      if (!map[src]) map[src] = { leads: 0, won: 0, value: 0 };
      map[src].leads += 1;
      if (l.status === 'WON') {
        map[src].won += 1;
        map[src].value += (l.estimatedDealValue || 0);
      }
    });

    return Object.entries(map).map(([source, data]) => ({
      source,
      leads: data.leads,
      won: data.won,
      convRate: data.leads > 0 ? `${Math.round((data.won / data.leads) * 100)}%` : '0%',
      pipelineValue: data.value
    }));
  }, [filteredData]);

  const handleExportReport = () => {
    exportService.exportToCsv(`agx_executive_intelligence_${dateRange.replace(/\s+/g, '_').toLowerCase()}`, [
      ...serviceLines.map(srv => ({
        Type: 'Service Line',
        Name: srv.name,
        Projects: srv.projects,
        RevenueINR: srv.revenue,
        CostINR: srv.cost,
        ProfitINR: srv.profit,
        Margin: srv.margin
      })),
      ...sourceAttribution.map(src => ({
        Type: 'Lead Channel',
        Name: src.source,
        Projects: src.leads,
        RevenueINR: src.pipelineValue,
        CostINR: 0,
        ProfitINR: src.pipelineValue,
        Margin: src.convRate
      }))
    ]);
    toast.success('Report Exported', 'Executive intelligence statement downloaded as CSV.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
            Executive Analytics & Intelligence
          </h2>
          <p className="text-xs text-gray-500">
            Actionable insights into revenue velocity, conversion efficiency, and operational profitability.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <CustomSelect
            value={dateRange}
            onChange={(val) => setDateRange(val)}
            ariaLabel="Filter analytics date range"
            className="w-full sm:w-auto min-w-[180px]"
            triggerClassName="bg-white border-gray-200 text-xs font-semibold text-gray-800 px-3.5 py-2 shadow-sm hover:border-gray-300"
            options={[
              { value: 'This Month', label: 'This Month' },
              { value: `This Quarter (Q${currentQuarter} ${currentYear})`, label: `This Quarter (Q${currentQuarter} ${currentYear})` },
              { value: `This Year (${currentYear})`, label: `This Year (${currentYear})` },
              { value: 'All Time', label: 'All Time' },
            ]}
          />
          <button
            type="button"
            onClick={handleExportReport}
            className="px-3.5 py-2 rounded-xl bg-black text-white font-bold text-xs shadow-md hover:bg-gray-800 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download size={14} /> Export Report
          </button>
        </div>
      </div>

      {/* Row 1: Top 4 KPI Metrics with Double-Bezel Architecture & SVG Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between relative overflow-hidden">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Lead Conversion Rate</span>
              <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums">{filteredData.convRate}%</span>
              <span className="text-xs text-emerald-600 font-bold flex items-center gap-0.5 mt-1 tabular-nums">
                <TrendingUp size={13} /> {filteredData.wonCount} Closed Deals · Avg ₹{filteredData.avgDealSize.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex flex-col items-end justify-between h-full">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
                <Target size={18} />
              </div>
              <svg aria-hidden="true" className="w-16 h-6 text-emerald-500/70 mt-2 overflow-visible" viewBox="0 0 64 24">
                <path d={sparklines.winPath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between relative overflow-hidden">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Active Pipeline Value</span>
              <span className="text-2xl font-black text-indigo-600 mt-1 block tabular-nums">₹{filteredData.pipeVal.toLocaleString('en-IN')}</span>
              <span className="text-xs text-indigo-700 font-bold mt-1 block">Outstanding Inv: ₹{filteredData.outstandingInvoices.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex flex-col items-end justify-between h-full">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-xs">
                <Zap size={18} />
              </div>
              <svg aria-hidden="true" className="w-16 h-6 text-indigo-500/70 mt-2 overflow-visible" viewBox="0 0 64 24">
                <path d={sparklines.pipePath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between relative overflow-hidden">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Net Operating Profit</span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums">₹{filteredData.netProf.toLocaleString('en-IN')}</span>
              <span className="text-xs text-emerald-700 font-bold mt-1 block tabular-nums">{filteredData.margin}% Net Margin</span>
            </div>
            <div className="flex flex-col items-end justify-between h-full">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
                <IndianRupee size={18} />
              </div>
              <svg aria-hidden="true" className="w-16 h-6 text-emerald-500/70 mt-2 overflow-visible" viewBox="0 0 64 24">
                <path d={sparklines.profitPath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between relative overflow-hidden">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Team Delivery Score</span>
              <span className="text-2xl font-black text-purple-600 mt-1 block tabular-nums">{filteredData.taskRate}%</span>
              <span className="text-xs text-purple-700 font-bold mt-1 block">On-time sprint milestones</span>
            </div>
            <div className="flex flex-col items-end justify-between h-full">
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold shadow-xs">
                <CheckCircle2 size={18} />
              </div>
              <svg aria-hidden="true" className="w-16 h-6 text-purple-500/70 mt-2 overflow-visible" viewBox="0 0 64 24">
                <path d={sparklines.taskPath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Sales Funnel & Lead Source Attribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sales Conversion Funnel (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-3xl p-6 border border-gray-100 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-extrabold text-base text-gray-900">Sales Conversion Funnel</h3>
              <button
                onClick={() => onNavigate('leads')}
                className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer btn-press"
              >
                Inspect Leads <ArrowRight size={12} />
              </button>
            </div>
            <p className="text-xs text-gray-400 mb-5">Pipeline stage drop-off and progression</p>

            <div className="space-y-3">
              {funnelStages.map((stage, idx) => (
                <div key={idx} className="p-3.5 rounded-2xl bg-gray-50/80 border border-gray-100 flex items-center justify-between card-tactile hover:bg-white hover:border-gray-200 transition-all">
                  <div className="flex items-center gap-3">
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shadow-2xs ${
                      idx === 3 ? 'bg-emerald-100 text-emerald-800' :
                      idx === 2 ? 'bg-[#CCFF00] text-black' :
                      idx === 1 ? 'bg-indigo-100 text-indigo-800' :
                      'bg-gray-200 text-gray-800'
                    }`}>
                      0{idx + 1}
                    </div>
                    <div>
                      <span className="font-bold text-gray-900 text-xs block">{stage.stage}</span>
                      <span className="text-[10px] text-gray-400">Step {idx + 1} of 4</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-gray-900 text-xs tabular-nums block">{stage.count} Deals</span>
                    <span className={`text-[10px] font-bold tabular-nums ${
                      idx === 3 ? 'text-emerald-600' : 'text-indigo-600'
                    }`}>{stage.pct} conversion</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-gray-100 text-xs text-gray-500 flex items-center justify-between">
            <span>Filtered Period: <strong>{dateRange}</strong></span>
            <span className="text-emerald-600 font-bold">Active Velocity</span>
          </div>
        </div>

        {/* Lead Source Acquisition Attribution (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-extrabold text-base text-gray-900">Acquisition Channel Attribution</h3>
              <p className="text-xs text-gray-400">Lead volume, won rate, and pipeline value by source</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-3">Acquisition Channel</th>
                  <th className="py-3 px-3">Total Leads</th>
                  <th className="py-3 px-3">Deals Won</th>
                  <th className="py-3 px-3">Win Rate</th>
                  <th className="py-3 px-3 text-right">Value Won</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {sourceAttribution.map((src, idx) => (
                  <tr key={idx} className="hover:bg-gray-50/80 transition-colors">
                    <td className="py-3 px-3 font-bold text-gray-900">{src.source}</td>
                    <td className="py-3 px-3 font-semibold text-gray-600">{src.leads}</td>
                    <td className="py-3 px-3 font-bold text-emerald-600">{src.won}</td>
                    <td className="py-3 px-3">
                      <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md text-[10px]">
                        {src.convRate}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-extrabold text-gray-900 text-right">
                      ₹{src.pipelineValue.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 3: Normalized Service Line Profitability */}
      <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-4">
          <div>
            <h3 className="font-extrabold text-base text-gray-900">Service Line & Engineering Profitability</h3>
            <p className="text-xs text-gray-400">Dynamic revenue realization, direct project expenditure, and operating margins</p>
          </div>
          <button
            onClick={() => onNavigate('projects')}
            className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Briefcase size={13} /> View Projects Hub
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Service Offering</th>
                <th className="py-3 px-3">Engagements</th>
                <th className="py-3 px-3">Realized Revenue</th>
                <th className="py-3 px-3">Direct Operating Cost</th>
                <th className="py-3 px-3">Net Profit</th>
                <th className="py-3 px-4 text-right">Operating Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {serviceLines.map((srv, idx) => (
                <tr key={idx} className="hover:bg-gray-50/80 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-gray-900">{srv.name}</td>
                  <td className="py-3.5 px-3 font-semibold text-gray-600">{srv.projects} Projects</td>
                  <td className="py-3.5 px-3 font-extrabold text-emerald-600">₹{srv.revenue.toLocaleString('en-IN')}</td>
                  <td className="py-3.5 px-3 font-semibold text-rose-600">-₹{srv.cost.toLocaleString('en-IN')}</td>
                  <td className="py-3.5 px-3 font-extrabold text-gray-900">₹{srv.profit.toLocaleString('en-IN')}</td>
                  <td className="py-3.5 px-4 text-right">
                    <span className="font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full text-[10px]">
                      {srv.margin}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 4: Financial Velocity & Quick Navigation Footprint */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div
          onClick={() => onNavigate('finance')}
          className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm hover:border-gray-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Realized Inflows</span>
          <span className="text-xl font-black text-emerald-600 mt-1 block">₹{filteredData.totalRev.toLocaleString('en-IN')}</span>
          <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-2 group-hover:underline">
            Manage Invoices & Ledger <ArrowRight size={12} />
          </span>
        </div>

        <div
          onClick={() => onNavigate('tasks')}
          className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm hover:border-gray-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Sprint Deliverables</span>
          <span className="text-xl font-black text-purple-600 mt-1 block">{filteredData.fTasks.length} Active Tasks</span>
          <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-2 group-hover:underline">
            Sprint Board & Velocity <ArrowRight size={12} />
          </span>
        </div>

        <div
          onClick={() => onNavigate('finance')}
          className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm hover:border-gray-300 hover:shadow-md transition-all cursor-pointer group"
        >
          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Pending Collections</span>
          <span className="text-xl font-black text-amber-600 mt-1 block">₹{filteredData.outstandingInvoices.toLocaleString('en-IN')}</span>
          <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-2 group-hover:underline">
            Accounts Receivable <ArrowRight size={12} />
          </span>
        </div>
      </div>
    </div>
  );
};
