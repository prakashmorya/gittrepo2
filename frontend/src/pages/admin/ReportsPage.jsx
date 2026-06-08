import { FileSpreadsheet, FileText, Building2, Users, Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { reportAPI } from '../../services/api'
import { downloadBlob } from '../../utils/helpers'

export default function ReportsPage() {
  const handleExport = async (type, format) => {
    try {
      const res = format === 'excel' ? await reportAPI.exportExcel(type) : await reportAPI.exportPDF(type)
      const ext = format === 'excel' ? 'xlsx' : 'pdf'
      downloadBlob(res.data, `${type}_report_${Date.now()}.${ext}`)
      toast.success(`${format.toUpperCase()} report downloaded`)
    } catch {
      toast.error(`Failed to export ${format.toUpperCase()}`)
    }
  }

  const reports = [
    {
      title: 'Loans Report',
      description: 'Export all loan applications with complete details',
      icon: FileSpreadsheet,
      color: 'blue',
      type: 'loans',
    },
    {
      title: 'Users Report',
      description: 'Export all system users and their details',
      icon: Users,
      color: 'indigo',
      type: 'users',
    },
    {
      title: 'Institutions Report',
      description: 'Export all banks and NBFCs data',
      icon: Building2,
      color: 'purple',
      type: 'institutions',
    },
  ]

  const colors = {
    blue: 'from-blue-500 to-blue-600 bg-blue-50 text-blue-600',
    indigo: 'from-indigo-500 to-indigo-600 bg-indigo-50 text-indigo-600',
    purple: 'from-purple-500 to-purple-600 bg-purple-50 text-purple-600',
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
        <p className="text-gray-500 mt-1">Export system data in Excel or PDF format</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reports.map((report) => (
          <div key={report.type} className="card p-6">
            <div className={`inline-flex p-3 rounded-xl ${colors[report.color].split(' ').slice(2).join(' ')} mb-4`}>
              <report.icon className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-1">{report.title}</h3>
            <p className="text-sm text-gray-500 mb-6">{report.description}</p>
            <div className="flex gap-3">
              <button
                onClick={() => handleExport(report.type, 'excel')}
                className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Download className="h-4 w-4" /> Excel
              </button>
              <button
                onClick={() => handleExport(report.type, 'pdf')}
                className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <FileText className="h-4 w-4" /> PDF
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
