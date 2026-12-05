import { useState, useEffect } from 'react'
import { Plus, Edit3, Trash2, Key, UserCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { userAPI } from '../../services/api'
import DataTable from '../../components/ui/DataTable'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatDateTime } from '../../utils/helpers'

const emptyForm = { name: '', email: '', phone: '', password: '', is_active: true }

export default function EmployeeManagement() {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [showResetPw, setShowResetPw] = useState(false)
  const [editEmployee, setEditEmployee] = useState(null)
  const [deleteId, setDeleteId] = useState(null)
  const [resetUserId, setResetUserId] = useState(null)
  const [resetPassword, setResetPassword] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)

  useEffect(() => { fetchEmployees() }, [])

  const fetchEmployees = async () => {
    try {
      const res = await userAPI.list({ role: 'employee', limit: 200 })
      setEmployees(res.data.results || [])
    } catch {
      toast.error('Failed to load employees')
    } finally {
      setLoading(false)
    }
  }

  const openCreate = () => {
    setEditEmployee(null)
    setForm({ ...emptyForm, password: '' })
    setShowModal(true)
  }

  const openEdit = (employee) => {
    setEditEmployee(employee)
    setForm({
      name: employee.name,
      email: employee.email,
      phone: employee.phone || '',
      password: '',
      is_active: employee.is_active,
    })
    setShowModal(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editEmployee) {
        await userAPI.update(editEmployee.id, {
          name: form.name,
          email: form.email,
          phone: form.phone,
          role: 'employee',
          is_active: form.is_active,
        })
        toast.success('Employee updated')
      } else {
        await userAPI.create({ ...form, role: 'employee' })
        toast.success('Employee created')
      }
      setShowModal(false)
      fetchEmployees()
    } catch (err) {
      const msg = err.response?.data?.error || Object.values(err.response?.data || {}).flat().join(', ') || 'Failed to save employee'
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    try {
      await userAPI.delete(deleteId)
      toast.success('Employee deleted')
      setDeleteId(null)
      fetchEmployees()
    } catch {
      toast.error('Failed to delete employee')
    }
  }

  const handleResetPassword = async () => {
    if (!resetPassword) { toast.error('Enter a new password'); return }
    try {
      await userAPI.resetPassword({ user_id: resetUserId, new_password: resetPassword })
      toast.success('Password reset successful')
      setShowResetPw(false)
      setResetPassword('')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to reset password')
    }
  }

  const columns = [
    {
      header: 'Employee',
      accessor: 'name',
      render: (r) => (
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center text-white text-xs font-bold">
            {r.name?.charAt(0)}
          </div>
          <span className="font-medium text-gray-900">{r.name}</span>
        </div>
      ),
    },
    { header: 'Login ID', accessor: 'email' },
    { header: 'Phone', accessor: 'phone', render: (r) => r.phone || '-' },
    {
      header: 'Status',
      accessor: 'is_active',
      render: (r) => (
        <span className={`badge ${r.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {r.is_active ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    { header: 'Created', accessor: 'created_at', render: (r) => formatDateTime(r.created_at) },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Employees</h1>
          <p className="text-gray-500 mt-1">Create employee logins. Employees sign in with their Login ID (email) and password.</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="h-4 w-4" /> Add Employee
        </button>
      </div>

      <div className="card p-4 flex items-start gap-3">
        <div className="p-2 rounded-lg bg-orange-50 text-orange-600">
          <UserCheck className="h-5 w-5" />
        </div>
        <p className="text-sm text-gray-600">
          Employees only get the <span className="font-medium text-gray-900">Lead Management</span> panel.
          Leads are visible to admins only until an admin assigns a lead to an employee — the employee then sees only the leads assigned to them.
        </p>
      </div>

      <DataTable
        columns={columns}
        data={employees}
        loading={loading}
        searchPlaceholder="Search by name, login id, phone..."
        actions={(row) => (
          <div className="flex items-center justify-end gap-2">
            <button onClick={() => { setResetUserId(row.id); setShowResetPw(true) }}
              className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg" title="Reset Password">
              <Key className="h-4 w-4" />
            </button>
            <button onClick={() => openEdit(row)} className="p-2 text-orange-600 hover:bg-orange-50 rounded-lg" title="Edit">
              <Edit3 className="h-4 w-4" />
            </button>
            <button onClick={() => setDeleteId(row.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Delete">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      />

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editEmployee ? 'Edit Employee' : 'Add Employee'} size="sm">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
            <input type="text" className="input-field" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Login ID (Email)</label>
            <input type="email" className="input-field" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="employee@company.com" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input type="text" className="input-field" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
          </div>
          {!editEmployee && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <input type="password" className="input-field" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} placeholder="Login password" required />
            </div>
          )}
          {editEmployee && (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))} className="rounded" />
              Account active
            </label>
          )}
          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? 'Saving...' : editEmployee ? 'Update Employee' : 'Create Employee'}
          </button>
        </form>
      </Modal>

      <Modal isOpen={showResetPw} onClose={() => { setShowResetPw(false); setResetPassword('') }} title="Reset Password" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-gray-500">Enter a new password for this employee.</p>
          <input type="password" className="input-field" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="New password" />
          <button onClick={handleResetPassword} className="btn-primary w-full">Reset Password</button>
        </div>
      </Modal>

      <ConfirmDialog isOpen={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={handleDelete}
        title="Delete Employee" message="Are you sure you want to delete this employee? This action cannot be undone."
        confirmText="Delete" danger
      />
    </div>
  )
}
