import { useState, useEffect } from 'react'
import {
  FileSpreadsheet, FileText, Building2, Users, Download, UserPlus,
  Filter, RotateCcw,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { reportAPI, loanAPI, leadAPI, userAPI, institutionAPI } from '../../services/api'
import useAuthStore from '../../store/authStore'
import DataTable from '../../components/ui/DataTable'
import {
  formatCurrency, formatDate, downloadBlob,
  getStatusBadgeClass, getStatusLabel, getProductLabel,
  getLeadStatusBadgeClass, getLeadStatusLabel, getSourceLabel,
} from '../../utils/helpers'

const reportTypes = [
  { type: 'loans', title: 'Loans Report', description: 'Loan applications with customer and bank details', icon: FileSpreadsheet, color: 'blue' },
  { type: 'leads', title: 'Leads Report', description: 'Sales leads, follow-ups and conversion status', icon: UserPlus, color: 'green' },
  { type: 'users', title: 'Users Report', description: 'System users, roles and account status', icon: Users, color: 'indigo' },
  { type: 'institutions', title: 'Institutions Report', description: 'Banks and NBFCs with contact information', icon: Building2, color: 'purple' },
]

const defaultFilters = {
  loans: { status: '', product: '', bank_nbfc: '', created_by: '', date_from: '', date_to: '' },
  leads: { status: '', source: '', loan_product: '', assigned_to: '', date_from: '', date_to: '' },
  users: { role: '', is_active: '' },
  institutions: { type: '', is_active: '' },
}

const loanStatuses = [
  ['pending', 'Pending'], ['in_review', 'In Review'], ['approved', 'Approved'],
  ['rejected', 'Rejected'], ['disbursed', 'Disbursed'], ['closed', 'Closed'],
]

const leadStatuses = [
  ['new', 'New'], ['contacted', 'Contacted'], ['qualified', 'Qualified'],
  ['follow_up', 'Follow Up'], ['converted', 'Converted'], ['lost', 'Lost'],
]

const products = [
  ['home_loan', 'Home Loan'], ['personal_loan', 'Personal Loan'],
  ['business_loan', 'Business Loan'], ['car_loan', 'Car Loan'],
  ['education_loan', 'Education Loan'], ['gold_loan', 'Gold Loan'],
  ['mortgage_loan', 'Mortgage Loan'], ['other', 'Other'],
]

const sources = [
  ['direct', 'Direct'], ['dsa', 'DSA'], ['reference', 'Reference'],
  ['online', 'Online'], ['other', 'Other'],
]

const colors = {
  blue: 'bg-blue-50 text-blue-600',
  green: 'bg-green-50 text-green-600',
  indigo: 'bg-indigo-50 text-indigo-600',
  purple: 'bg-purple-50 text-purple-600',
}

function buildParams(filters) {
  const params = {}
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

export default function ReportsPage() {
  const { isAdmin } = useAuthStore()
  const admin = isAdmin()
  const availableReports = admin
    ? reportTypes
    : reportTypes.filter((r) => r.type === 'loans' || r.type === 'leads')
  const [activeType, setActiveType] = useState('loans')
  const [filters, setFilters] = useState(defaultFilters.loans)
  const [summary, setSummary] = useState(null)
  const [preview, setPreview] = useState([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(null)
  const [users, setUsers] = useState([])
  const [institutions, setInstitutions] = useState([])

  useEffect(() => {
    fetchDependencies()
    fetchPreview('loans', defaultFilters.loans)
  }, [])

  const fetchDependencies = async () => {
    try {
      const requests = [
        admin ? userAPI.list({ limit: 100 }) : Promise.resolve({ data: { results: [] } }),
        institutionAPI.list({ limit: 100 }),
      ]
      const [uRes, iRes] = await Promise.all(requests)
      setUsers(uRes.data.results || [])
      setInstitutions(iRes.data.results || [])
    } catch { /* ignore */ }
  }

  const fetchPreview = async (type, typeFilters) => {
    setLoading(true)
    try {
      const params = buildParams(typeFilters)
      const listRequest = {
        loans: () => loanAPI.list(params),
        leads: () => leadAPI.list(params),
        users: () => userAPI.list(params),
        institutions: () => institutionAPI.list(params),
      }[type]
      const [summaryRes, listRes] = await Promise.all([
        reportAPI.summary(type, params),
        listRequest(),
      ])
      setSummary(summaryRes.data)
      setPreview(listRes.data.results || [])
    } catch {
      toast.error('Failed to load report data')
      setSummary(null)
      setPreview([])
    } finally {
      setLoading(false)
    }
  }

  const selectType = (type) => {
    if (type === activeType) return
    const next = defaultFilters[type]
    setActiveType(type)
    setFilters(next)
    fetchPreview(type, next)
  }

  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  const applyFilters = () => {
    setSummary(null)
    setPreview([])
    fetchPreview(activeType, filters)
  }

  const resetFilters = () => {
    const next = defaultFilters[activeType]
    setFilters(next)
    fetchPreview(activeType, next)
  }

  const handleExport = async (format) => {
    setExporting(format)
    try {
      const params = buildParams(filters)
      const res = format === 'excel'
        ? await reportAPI.exportExcel(activeType, params)
        : await reportAPI.exportPDF(activeType, params)
      const ext = format === 'excel' ? 'xlsx' : 'pdf'
      downloadBlob(res.data, `${activeType}_report_${Date.now()}.${ext}`)
      toast.success(`Filtered ${format.toUpperCase()} report downloaded`)
    } catch {
      toast.error(`Failed to export ${format.toUpperCase()}`)
    } finally {
      setExporting(null)
    }
  }

  const filterConfig = {
    loans: [
      { key: 'status', label: 'Status', options: loanStatuses },
      { key: 'product', label: 'Product', options: products },
      { key: 'bank_nbfc', label: 'Bank/NBFC', options: institutions.map((i) => [String(i.id), i.institution_name]) },
      { key: 'created_by', label: 'Employee', options: users.filter((u) => u.role === 'employee').map((u) => [String(u.id), u.name]) },
      { key: 'date_from', label: 'From Date', type: 'date' },
      { key: 'date_to', label: 'To Date', type: 'date' },
    ],
    leads: [
      { key: 'status', label: 'Status', options: leadStatuses },
      { key: 'loan_product', label: 'Product', options: products },
      { key: 'source', label: 'Source', options: sources },
      { key: 'assigned_to', label: 'Assigned To', options: users.filter((u) => u.role === 'employee').map((u) => [String(u.id), u.name]) },
      { key: 'date_from', label: 'From Date', type: 'date' },
      { key: 'date_to', label: 'To Date', type: 'date' },
    ],
    users: [
      { key: 'role', label: 'Role', options: [['employee', 'Employee'], ['admin', 'Admin'], ['super_admin', 'Super Admin']] },
      { key: 'is_active', label: 'Account Status', options: [['true', 'Active'], ['false', 'Inactive']] },
    ],
    institutions: [
      { key: 'type', label: 'Type', options: [['bank', 'Bank'], ['nbfc', 'NBFC']] },
      { key: 'is_active', label: 'Status', options: [['true', 'Active'], ['false', 'Inactive']] },
    ],
  }

  const columns = {
    loans: [
      { header: 'S.No', accessor: 's_no' },
      { header: 'Login Date', accessor: 'login_date', render: (r) => formatDate(r.login_date) },
      { header: 'Customer', accessor: 'customer_name' },
      { header: 'Mobile', accessor: 'contact_no', render: (r) => r.contact_no || r.customer_mobile || '-' },
      { header: 'Bank/NBFC', accessor: 'bank_name' },
      { header: 'Product', accessor: 'product', render: (r) => getProductLabel(r.product) },
      { header: 'Loan Type', accessor: 'loan_type', render: (r) => r.loan_type || '-' },
      { header: 'Amount', accessor: 'loan_amount', render: (r) => formatCurrency(r.loan_amount) },
      { header: 'Status', accessor: 'status', render: (r) => <span className={getStatusBadgeClass(r.status)}>{getStatusLabel(r.status)}</span> },
      { header: 'Sourcing', accessor: 'sourcing', render: (r) => r.sourcing ? r.sourcing.replace('_', ' ') : '-' },
      { header: 'Created By', accessor: 'created_by_name', render: (r) => r.created_by_name || '-' },
    ],
    leads: [
      { header: 'ID', accessor: 'id' },
      { header: 'Lead', accessor: 'lead_name' },
      { header: 'Mobile', accessor: 'mobile' },
      { header: 'Email', accessor: 'email', render: (r) => r.email || '-' },
      { header: 'Location', accessor: 'location', render: (r) => r.location || '-' },
      { header: 'Product', accessor: 'loan_product', render: (r) => getProductLabel(r.loan_product) },
      { header: 'Amount', accessor: 'loan_amount', render: (r) => formatCurrency(r.loan_amount) },
      { header: 'Source', accessor: 'source', render: (r) => getSourceLabel(r.source) },
      { header: 'Status', accessor: 'status', render: (r) => <span className={getLeadStatusBadgeClass(r.status)}>{getLeadStatusLabel(r.status)}</span> },
      { header: 'Priority', accessor: 'priority', render: (r) => <span className="capitalize">{r.priority || '-'}</span> },
      { header: 'Assigned To', accessor: 'assigned_to_name', render: (r) => r.assigned_to_name || '-' },
      { header: 'Follow Up', accessor: 'follow_up_date', render: (r) => formatDate(r.follow_up_date) },
    ],
    users: [
      { header: 'Name', accessor: 'name' },
      { header: 'Email', accessor: 'email' },
      { header: 'Phone', accessor: 'phone' },
      { header: 'Role', accessor: 'role', render: (r) => <span className="capitalize">{r.role?.replace('_', ' ')}</span> },
      { header: 'Status', accessor: 'is_active', render: (r) => <span className={r.is_active ? 'badge-approved' : 'badge-rejected'}>{r.is_active ? 'Active' : 'Inactive'}</span> },
      { header: 'Last Login', accessor: 'last_login', render: (r) => formatDate(r.last_login) },
      { header: 'Joined', accessor: 'created_at', render: (r) => formatDate(r.created_at) },
    ],
    institutions: [
      { header: 'Name', accessor: 'institution_name' },
      { header: 'Type', accessor: 'type', render: (r) => <span className="uppercase text-xs font-semibold">{r.type}</span> },
      { header: 'Contact Person', accessor: 'contact_person' },
      { header: 'Email', accessor: 'contact_email' },
      { header: 'Phone', accessor: 'contact_phone' },
      { header: 'Address', accessor: 'address', render: (r) => r.address || '-' },
      { header: 'Status', accessor: 'is_active', render: (r) => <span className={r.is_active ? 'badge-approved' : 'badge-rejected'}>{r.is_active ? 'Active' : 'Inactive'}</span> },
    ],
  }

  const activeReport = reportTypes.find((r) => r.type === activeType)
  const showAmount = activeType === 'loans' || activeType === 'leads'
  const activeFilters = filterConfig[activeType].filter(
    (field) => admin || !['created_by', 'assigned_to'].includes(field.key),
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{admin ? 'Reports' : 'My Reports'}</h1>
        <p className="text-gray-500 mt-1">
          {admin
            ? 'Filter system data and export the matching records to Excel or PDF'
            : 'View and download reports for the records you own'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {availableReports.map((report) => (
          <button
            key={report.type}
            onClick={() => selectType(report.type)}
            className={`card p-4 text-left transition-all ${activeType === report.type ? 'ring-2 ring-orange-500 border-orange-200' : 'hover:border-orange-200'}`}
          >
            <div className={`inline-flex p-2.5 rounded-xl ${colors[report.color]} mb-3`}>
              <report.icon className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-gray-900">{report.title}</h3>
            <p className="text-xs text-gray-500 mt-1">{report.description}</p>
          </button>
        ))}
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-4 w-4 text-orange-500" />
          <h2 className="text-base font-semibold text-gray-900">{activeReport.title} Filters</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {activeFilters.map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-medium text-gray-600 mb-1">{field.label}</label>
              {field.type === 'date' ? (
                <input
                  type="date"
                  className="input-field text-sm"
                  value={filters[field.key] || ''}
                  onChange={(e) => handleFilterChange(field.key, e.target.value)}
                />
              ) : (
                <select
                  className="select-field text-sm"
                  value={filters[field.key] || ''}
                  onChange={(e) => handleFilterChange(field.key, e.target.value)}
                >
                  <option value="">All</option>
                  {field.options.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button onClick={applyFilters} className="btn-primary text-sm">Apply Filters</button>
          <button onClick={resetFilters} className="btn-outline text-sm flex items-center gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <div className="flex-1" />
          <button
            onClick={() => handleExport('excel')}
            disabled={!!exporting}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2"
          >
            <Download className="h-4 w-4" /> {exporting === 'excel' ? 'Exporting...' : 'Excel'}
          </button>
          <button
            onClick={() => handleExport('pdf')}
            disabled={!!exporting}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2"
          >
            <FileText className="h-4 w-4" /> {exporting === 'pdf' ? 'Exporting...' : 'PDF'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Matching Records</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{summary?.count ?? '-'}</p>
        </div>
        {showAmount && (
          <div className="card p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Total Amount</p>
            <p className="text-2xl font-bold text-gray-900 mt-1">{formatCurrency(summary?.total_amount)}</p>
          </div>
        )}
        {summary?.status_breakdown && Object.keys(summary.status_breakdown).length > 0 && (
          <div className="card p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Status Breakdown</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(summary.status_breakdown).map(([status, count]) => (
                <span key={status} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
                  <span className="capitalize">{status.replace('_', ' ')}</span>
                  <span className="font-semibold">{count}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div>
        <h3 className="text-lg font-semibold text-gray-900 mb-3">Report Preview</h3>
        <DataTable
          columns={columns[activeType]}
          data={preview}
          loading={loading}
          searchable={false}
          pageSize={8}
        />
      </div>
    </div>
  )
}
