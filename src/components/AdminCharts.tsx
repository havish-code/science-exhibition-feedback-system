import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { FEEDBACK_CATEGORIES, type FeedbackStats } from '../types/feedback';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

interface AdminChartsProps {
  stats: FeedbackStats;
}

const STAR_LABELS = ['5 Stars', '4 Stars', '3 Stars', '2 Stars', '1 Star'];

export function AdminCharts({ stats }: AdminChartsProps) {
  const behaviourData = {
    labels: STAR_LABELS,
    datasets: [
      {
        label: 'Students Behaviour',
        data: [
          stats.behaviourDistribution[5],
          stats.behaviourDistribution[4],
          stats.behaviourDistribution[3],
          stats.behaviourDistribution[2],
          stats.behaviourDistribution[1],
        ],
        backgroundColor: ['#0891B2', '#06B6D4', '#22D3EE', '#94A3B8', '#CBD5E1'],
        borderRadius: 6,
        maxBarThickness: 40,
      },
    ],
  };

  const projectData = {
    labels: STAR_LABELS,
    datasets: [
      {
        label: 'Project Review',
        data: [
          stats.projectDistribution[5],
          stats.projectDistribution[4],
          stats.projectDistribution[3],
          stats.projectDistribution[2],
          stats.projectDistribution[1],
        ],
        backgroundColor: ['#2563EB', '#3B82F6', '#60A5FA', '#94A3B8', '#CBD5E1'],
        borderRadius: 6,
        maxBarThickness: 40,
      },
    ],
  };

  const barOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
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
        ticks: { color: '#475569', font: { size: 12 } },
      },
      y: {
        beginAtZero: true,
        ticks: {
          precision: 0,
          color: '#64748B',
          font: { size: 12 },
        },
        grid: { color: '#F1F5F9' },
      },
    },
  };

  const categoryData = {
    labels: [...FEEDBACK_CATEGORIES],
    datasets: [
      {
        data: FEEDBACK_CATEGORIES.map((cat) => stats.categoryCounts[cat]),
        backgroundColor: ['#2563EB', '#0891B2', '#64748B', '#F59E0B'],
        borderColor: '#FFFFFF',
        borderWidth: 2,
      },
    ],
  };

  const categoryOptions: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '64%',
    plugins: {
      legend: {
        position: 'bottom',
        labels: {
          usePointStyle: true,
          padding: 16,
          color: '#334155',
          font: { size: 12 },
        },
      },
      tooltip: {
        backgroundColor: '#0B1528',
        padding: 10,
        cornerRadius: 8,
      },
    },
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-base font-bold text-[#0B1528]">Students Behaviour</h2>
          <span className="text-xs font-mono text-[#0891B2] font-semibold tabular-nums">
            Avg {stats.averageBehaviourRating.toFixed(2)}/5
          </span>
        </div>
        <div className="h-64 w-full">
          <Bar data={behaviourData} options={barOptions} />
        </div>
      </div>

      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-base font-bold text-[#0B1528]">Project Review</h2>
          <span className="text-xs font-mono text-[#2563EB] font-semibold tabular-nums">
            Avg {stats.averageProjectRating.toFixed(2)}/5
          </span>
        </div>
        <div className="h-64 w-full">
          <Bar data={projectData} options={barOptions} />
        </div>
      </div>

      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-base font-bold text-[#0B1528]">Category Breakdown</h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {stats.positivePercentage}% positive
          </span>
        </div>
        <div className="h-64 w-full">
          <Doughnut data={categoryData} options={categoryOptions} />
        </div>
      </div>
    </div>
  );
}
