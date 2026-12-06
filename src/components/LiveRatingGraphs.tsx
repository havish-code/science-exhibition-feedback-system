import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import { Activity, Award, Users } from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import type { PublicRatingStats, StarDistribution } from '../types/feedback';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

interface LiveRatingGraphsProps {
  stats: PublicRatingStats;
}

const STAR_KEYS: readonly (5 | 4 | 3 | 2 | 1)[] = [5, 4, 3, 2, 1];

function buildBarChartData(
  distribution: StarDistribution,
  palette: [string, string, string, string, string],
) {
  return {
    labels: ['5 Stars', '4 Stars', '3 Stars', '2 Stars', '1 Star'],
    datasets: [
      {
        label: 'Ratings',
        data: STAR_KEYS.map((star) => distribution[star] || 0),
        backgroundColor: palette,
        borderRadius: 8,
        maxBarThickness: 44,
      },
    ],
  };
}

const CHART_OPTIONS: ChartOptions<'bar'> = {
  responsive: true,
  maintainAspectRatio: false,
  animation: {
    duration: 450,
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: '#0B1528',
      padding: 10,
      cornerRadius: 8,
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: { color: '#475569', font: { size: 12, weight: 600 } },
    },
    y: {
      beginAtZero: true,
      suggestedMax: 5,
      ticks: {
        precision: 0,
        stepSize: 1,
        color: '#64748B',
        font: { size: 12 },
      },
      grid: { color: '#F1F5F9' },
    },
  },
};

export function LiveRatingGraphs({ stats }: LiveRatingGraphsProps) {
  const total = stats.totalCount;
  const behaviourAvg = total > 0 ? (stats.behaviourSum / total).toFixed(2) : '0.00';
  const projectAvg = total > 0 ? (stats.projectSum / total).toFixed(2) : '0.00';

  const behaviourData = buildBarChartData(stats.behaviourDistribution, [
    '#0891B2',
    '#06B6D4',
    '#22D3EE',
    '#94A3B8',
    '#CBD5E1',
  ]);

  const projectData = buildBarChartData(stats.projectDistribution, [
    '#2563EB',
    '#3B82F6',
    '#60A5FA',
    '#94A3B8',
    '#CBD5E1',
  ]);

  return (
    <section
      aria-label="Live exhibition star rating graphs"
      data-testid="live-rating-graphs"
      className="mt-8 sm:mt-12 bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100 mb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1 mb-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
            Live Auto-Updating Graphs
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#0B1528] tracking-tight">
            Exhibition Star Rating Breakdown
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Automatically updates after every visitor rating for Students Behaviour and Project Review.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 shrink-0">
          <Activity className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          <div className="text-xs">
            <div className="text-slate-500">Total Ratings</div>
            <div
              data-testid="live-total-ratings-count"
              className="font-mono font-bold text-base text-[#0B1528] tabular-nums"
            >
              {total}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bar Graph 1: Students Behaviour */}
        <article
          data-testid="behaviour-bar-graph-card"
          className="rounded-2xl border border-cyan-100 bg-gradient-to-b from-cyan-50/40 to-white p-5"
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-cyan-100 text-[#0891B2] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0B1528]">Students Behaviour</h3>
                <p className="text-xs text-slate-500">Courtesy, clarity & presentation</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-extrabold font-mono text-[#0891B2] tabular-nums">
                {behaviourAvg} <span className="text-xs font-normal text-slate-400">/ 5.00</span>
              </div>
              <div className="text-[11px] font-medium text-slate-500">Average Stars</div>
            </div>
          </div>

          <div className="h-56 w-full">
            <Bar data={behaviourData} options={CHART_OPTIONS} />
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-5 gap-1.5 text-center">
            {STAR_KEYS.map((star) => (
              <div key={star} className="rounded-lg bg-slate-50 py-1.5 px-1">
                <div className="text-[11px] font-semibold text-slate-500">{star}★</div>
                <div className="text-xs font-mono font-bold text-[#0B1528] tabular-nums">
                  {stats.behaviourDistribution[star] || 0}
                </div>
              </div>
            ))}
          </div>
        </article>

        {/* Bar Graph 2: Project Review */}
        <article
          data-testid="project-bar-graph-card"
          className="rounded-2xl border border-blue-100 bg-gradient-to-b from-blue-50/40 to-white p-5"
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0B1528]">Project Review</h3>
                <p className="text-xs text-slate-500">Innovation, working model & concept</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-extrabold font-mono text-[#2563EB] tabular-nums">
                {projectAvg} <span className="text-xs font-normal text-slate-400">/ 5.00</span>
              </div>
              <div className="text-[11px] font-medium text-slate-500">Average Stars</div>
            </div>
          </div>

          <div className="h-56 w-full">
            <Bar data={projectData} options={CHART_OPTIONS} />
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-5 gap-1.5 text-center">
            {STAR_KEYS.map((star) => (
              <div key={star} className="rounded-lg bg-slate-50 py-1.5 px-1">
                <div className="text-[11px] font-semibold text-slate-500">{star}★</div>
                <div className="text-xs font-mono font-bold text-[#0B1528] tabular-nums">
                  {stats.projectDistribution[star] || 0}
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
