import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Filter, Edit3, Trash2, ArrowRightLeft, Phone, UserCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { leadAPI, userAPI, institutionAPI } from '../../services/api'
import DataTable from '../../components/ui/DataTable'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import Modal from '../../components/ui/Modal'
import useAuthStore from '../../store/authStore'
import {
  formatCurrency, formatDate, getProductLabel, getSourceLabel,
  getLeadStatusBadgeClass, getLeadStatusLabel, getPriorityBadgeClass,
} from '../../utils/helpers'

const emptyLead = {
  lead_name: '',
  mobile: '',
  email: '',
  location: '',
  loan_product: '',
  loan_amount: '',
  source: '',
  status: 'new',
  priority: 'medium',
  assigned_to: '',
  follow_up_date: '',
  remarks: '',
}

const statusOptions = [
  ['new', 'New'],
  ['contacted', 'Contacted'],
  ['qualified', 'Qualified'],
  ['follow_up', 'Follow Up'],
  ['converted', 'Converted'],
  ['lost', 'Lost'],
]

const productOptions = [
  ['home_loan', 'Home Loan'],
  ['personal_loan', 'Personal Loan'],
  ['business_loan', 'Business Loan'],
  ['car_loan', 'Car Loan'],
  ['education_loan', 'Education Loan'],
  ['gold_loan', 'Gold Loan'],
  ['mortgage_loan', 'Mortgage Loan'],
  ['other', 'Other'],
]

export default function LeadManagement() {
  const navigate = useNavigate()
  const { isOperational } = useAuthStore()
  const admin = isOperational()
  const basePath = admin ? '/admin' : '/user'

  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [users, setUsers] = useState([])
  const [institutions, setInstitutions] = useState([])
  const [filters, setFilters] = useState({ status: '', source: '', loan_product: '', assigned_to: '' })
  const [showFilters, setShowFilters] = useState(false)

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyLead)
  const [saving, setSaving] = useState(false)

  const [deleteId, setDeleteId] = useState(null)
  const [assignLead, setAssignLead] = useState(null)
  const [assignTo, setAssignTo] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [convertLead, setConvertLead] = useState(null)
  const [convertForm, setConvertForm] = useState({ bank_nbfc_id: '', loan_amount: '', tenure: '', interest_rate: '' })
  const [converting, setConverting] = useState(false)

  useEffect(() => {
    fetchLeads()
    fetchDependencies()
  }, [])

  const fetchLeads = async (params = {}) => {
    setLoading(true)
    try {
      const res = await leadAPI.list(params)
      setLeads(res.data.results || [])
    } catch {
      toast.error('Failed to load leads')
    } finally {
      setLoading(false)
    }
  }

  const fetchDependencies = async () => {
    try {
      const [iRes, uRes] = await Promise.all([
        institutionAPI.list({ limit: 100 }),
        admin ? userAPI.list({ limit: 100 }) : Promise.resolve({ data: { results: [] } }),
      ])
      setInstitutions(iRes.data.results || [])
      setUsers(uRes.data.results || [])
    } catch { /* ignore */ }
  }

  const buildParams = (source = filters) => {
    const params = {}
    Object.entries(source).forEach(([key, value]) => {
      if (value !== '' && value != null) params[key] = value
    })
    return params
  }

  const applyFilters = () => fetchLeads(buildParams())

  const resetFilters = () => {
    setFilters({ status: '', source: '', loan_product: '', assigned_to: '' })
    fetchLeads()
  }

  const openCreate = () => {
    setEditingId(null)
    setForm({ ...emptyLead, assigned_to: '' })
    setShowForm(true)
  }

  const openAssign = (lead) => {
    setAssignLead(lead)
    setAssignTo(lead.assigned_to ? String(lead.assigned_to) : '')
  }

  const handleAssign = async () => {
    if (!assignTo) {
      toast.error('Please select an employee')
      return
    }
    setAssigning(true)
    try {
      await leadAPI.assign(assignLead.id, { assigned_to: Number(assignTo) })
      toast.success('Lead assigned successfully')
      setAssignLead(null)
      setAssignTo('')
      fetchLeads(buildParams())
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to assign lead')
    } finally {
      setAssigning(false)
    }
  }

  const openEdit = (lead) => {
    setEditingId(lead.id)
    setForm({
      lead_name: lead.lead_name || '',
      mobile: lead.mobile || '',
      email: lead.email || '',
      location: lead.location || '',
      loan_product: lead.loan_product || '',
      loan_amount: lead.loan_amount || '',
      source: lead.source || '',
      status: lead.status || 'new',
      priority: lead.priority || 'medium',
      assigned_to: lead.assigned_to || '',
      follow_up_date: lead.follow_up_date || '',
      remarks: lead.remarks || '',
    })
    setShowForm(true)
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.lead_name.trim()) {
      toast.error('Please enter the lead name')
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...form,
        loan_amount: form.loan_amount !== '' ? parseFloat(form.loan_amount) : null,
        assigned_to: form.assigned_to !== '' ? Number(form.assigned_to) : null,
        follow_up_date: form.follow_up_date || null,
      }
      if (editingId) {
        await leadAPI.update(editingId, payload)
        toast.success('Lead updated')
      } else {
        await leadAPI.create(payload)
        toast.success(admin ? 'Lead created' : 'Lead submitted — admin will assign it to you')
      }
      setShowForm(false)
      fetchLeads(buildParams())
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save lead')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    try {
      await leadAPI.delete(deleteId)
      toast.success('Lead deleted')
      setLeads((prev) => prev.filter((lead) => lead.id !== deleteId))
    } catch {
      toast.error('Failed to delete lead')
    }
    setDeleteId(null)
  }

  const openConvert = (lead) => {
    setConvertLead(lead)
    setConvertForm({
      bank_nbfc_id: '',
      loan_amount: lead.loan_amount || '',
      tenure: '',
      interest_rate: '',
    })
  }

  const handleConvert = async () => {
    if (!convertForm.bank_nbfc_id) {
      toast.error('Please select a bank/NBFC')
      return
    }
    setConverting(true)
    try {
      const payload = {
        bank_nbfc_id: Number(convertForm.bank_nbfc_id),
        loan_amount: convertForm.loan_amount !== '' ? parseFloat(convertForm.loan_amount) : null,
        tenure: convertForm.tenure !== '' ? parseInt(convertForm.tenure) : null,
        interest_rate: convertForm.interest_rate !== '' ? parseFloat(convertForm.interest_rate) : null,
      }
      const res = await leadAPI.convert(convertLead.id, payload)
      toast.success(`Lead converted to Loan #${res.data.s_no}`)
      setConvertLead(null)
      fetchLeads(buildParams())
      navigate(`${basePath}/loans/${res.data.s_no}`)
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to convert lead')
    } finally {
      setConverting(false)
    }
  }

  const columns = [
    {
      header: 'Lead',
      accessor: 'lead_name',
      render: (r) => (
        <div>
          <p className="font-medium text-gray-900">{r.lead_name}</p>
          {r.mobile && (
            <p className="text-xs text-gray-500 flex items-center gap-1">
              <Phone className="h-3 w-3" /> {r.mobile}
            </p>
          )}
        </div>
      ),
    },
    { header: 'Product', accessor: 'loan_product', render: (r) => getProductLabel(r.loan_product) },
    { header: 'Amount', accessor: 'loan_amount', render: (r) => formatCurrency(r.loan_amount) },
    { header: 'Source', accessor: 'source', render: (r) => getSourceLabel(r.source) },
    {
      header: 'Priority',
      accessor: 'priority',
      render: (r) => <span className={getPriorityBadgeClass(r.priority)}>{(r.priority || 'medium').charAt(0).toUpperCase() + (r.priority || 'medium').slice(1)}</span>,
    },
    {
      header: 'Status',
      accessor: 'status',
      render: (r) => <span className={getLeadStatusBadgeClass(r.status)}>{getLeadStatusLabel(r.status)}</span>,
    },
    { header: 'Assigned To', accessor: 'assigned_to_name', render: (r) => r.assigned_to_name || '-' },
    { header: 'Follow Up', accessor: 'follow_up_date', render: (r) => formatDate(r.follow_up_date) },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Lead Management</h1>
          <p className="text-gray-500 mt-1">Track prospective customers and convert leads into loan applications</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowFilters(!showFilters)} className="btn-outline flex items-center gap-2">
            <Filter className="h-4 w-4" /> Filters
          </button>
          <button onClick={openCreate} className="btn-primary flex items-center gap-2">
            <Plus className="h-4 w-4" /> Add Lead
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="card p-4 fade-in">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
              <select className="select-field text-sm" value={filters.status} onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}>
                <option value="">All Statuses</option>
                {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Product</label>
              <select className="select-field text-sm" value={filters.loan_product} onChange={(e) => setFilters((p) => ({ ...p, loan_product: e.target.value }))}>
                <option value="">All Products</option>
                {productOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Source</label>
              <select className="select-field text-sm" value={filters.source} onChange={(e) => setFilters((p) => ({ ...p, source: e.target.value }))}>
                <option value="">All Sources</option>
                <option value="direct">Direct</option>
                <option value="dsa">DSA</option>
                <option value="reference">Reference</option>
                <option value="online">Online</option>
                <option value="other">Other</option>
              </select>
            </div>
            {admin && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Assigned To</label>
                <select className="select-field text-sm" value={filters.assigned_to} onChange={(e) => setFilters((p) => ({ ...p, assigned_to: e.target.value }))}>
                  <option value="">All Employees</option>
                  {users.filter((u) => u.role === 'employee').map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 mt-3">
            <button onClick={applyFilters} className="btn-primary text-sm">Apply Filters</button>
            <button onClick={resetFilters} className="btn-outline text-sm">Reset</button>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={leads}
        loading={loading}
        pageSize={15}
        searchPlaceholder="Search by name, mobile, email, location..."
        actions={(row) => (
          <div className="flex items-center justify-end gap-1">
            {admin && (
              <button onClick={() => openAssign(row)} className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg" title="Assign / Reassign">
                <UserCheck className="h-4 w-4" />
              </button>
            )}
            <button onClick={() => openEdit(row)} className="p-2 text-orange-600 hover:bg-orange-50 rounded-lg" title="Edit">
              <Edit3 className="h-4 w-4" />
            </button>
            {!row.converted_loan_no && row.status !== 'converted' && (
              <button onClick={() => openConvert(row)} className="p-2 text-green-600 hover:bg-green-50 rounded-lg" title="Convert to loan">
                <ArrowRightLeft className="h-4 w-4" />
              </button>
            )}
            <button onClick={() => setDeleteId(row.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Delete">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      />

      <Modal isOpen={showForm} onClose={() => setShowForm(false)} title={editingId ? 'Edit Lead' : 'Add New Lead'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Lead Name *</label>
              <input type="text" name="lead_name" value={form.lead_name} onChange={handleChange} className="input-field" placeholder="Customer name" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Mobile</label>
              <input type="text" name="mobile" value={form.mobile} onChange={handleChange} className="input-field" placeholder="Mobile number" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input type="email" name="email" value={form.email} onChange={handleChange} className="input-field" placeholder="Email address" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
              <input type="text" name="location" value={form.location} onChange={handleChange} className="input-field" placeholder="City / area" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Loan Product</label>
              <select name="loan_product" value={form.loan_product} onChange={handleChange} className="select-field">
                <option value="">Select product</option>
                {productOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Loan Amount (₹)</label>
              <input type="number" name="loan_amount" value={form.loan_amount} onChange={handleChange} className="input-field" placeholder="Expected amount" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
              <select name="source" value={form.source} onChange={handleChange} className="select-field">
                <option value="">Select source</option>
                <option value="direct">Direct</option>
                <option value="dsa">DSA</option>
                <option value="reference">Reference</option>
                <option value="online">Online</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
              <select name="status" value={form.status} onChange={handleChange} className="select-field">
                {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
              <select name="priority" value={form.priority} onChange={handleChange} className="select-field">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Follow Up Date</label>
              <input type="date" name="follow_up_date" value={form.follow_up_date} onChange={handleChange} className="input-field" />
            </div>
            {admin && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Assign To</label>
                <select name="assigned_to" value={form.assigned_to} onChange={handleChange} className="select-field">
                  <option value="">Me (default)</option>
                  {users.filter((u) => u.role === 'employee').map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Remarks</label>
            <textarea name="remarks" value={form.remarks} onChange={handleChange} rows={3} className="input-field" placeholder="Additional notes..." />
          </div>
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-outline flex-1">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-60">
              {saving ? 'Saving...' : editingId ? 'Update Lead' : 'Create Lead'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!convertLead} onClose={() => setConvertLead(null)} title="Convert Lead to Loan" size="sm">
        {convertLead && (
          <div className="space-y-4">
            <div className="p-3 bg-orange-50 rounded-lg">
              <p className="text-sm font-medium text-gray-900">{convertLead.lead_name}</p>
              <p className="text-xs text-gray-500">{convertLead.mobile || 'No mobile'} · {getProductLabel(convertLead.loan_product)}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Bank / NBFC *</label>
              <select className="select-field" value={convertForm.bank_nbfc_id} onChange={(e) => setConvertForm((p) => ({ ...p, bank_nbfc_id: e.target.value }))} required>
                <option value="">Select institution</option>
                {institutions.map((i) => (
                  <option key={i.id} value={i.id}>{i.institution_name} ({i.type})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Loan Amount (₹)</label>
              <input type="number" className="input-field" value={convertForm.loan_amount} onChange={(e) => setConvertForm((p) => ({ ...p, loan_amount: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tenure (months)</label>
                <input type="number" className="input-field" value={convertForm.tenure} onChange={(e) => setConvertForm((p) => ({ ...p, tenure: e.target.value }))} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Interest (%)</label>
                <input type="number" step="0.01" className="input-field" value={convertForm.interest_rate} onChange={(e) => setConvertForm((p) => ({ ...p, interest_rate: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setConvertLead(null)} className="btn-outline flex-1">Cancel</button>
              <button onClick={handleConvert} disabled={converting} className="btn-primary flex-1 disabled:opacity-60">
                {converting ? 'Converting...' : 'Convert to Loan'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!assignLead} onClose={() => setAssignLead(null)} title="Assign Lead" size="sm">
        {assignLead && (
          <div className="space-y-4">
            <div className="p-3 bg-indigo-50 rounded-lg">
              <p className="text-sm font-medium text-gray-900">{assignLead.lead_name}</p>
              <p className="text-xs text-gray-500">{assignLead.mobile || 'No mobile'} · {getProductLabel(assignLead.loan_product)}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Assign To</label>
              <select className="select-field" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                <option value="">Select employee</option>
                {users.filter((u) => u.role === 'employee').map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </div>
            <p className="text-xs text-gray-500">The employee will only see leads that are assigned to them.</p>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setAssignLead(null)} className="btn-outline flex-1">Cancel</button>
              <button onClick={handleAssign} disabled={assigning} className="btn-primary flex-1 disabled:opacity-60">
                {assigning ? 'Assigning...' : 'Assign Lead'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="Delete Lead"
        message="Are you sure you want to delete this lead? This action cannot be undone."
        confirmText="Delete"
        danger
      />
    </div>
  )
}
