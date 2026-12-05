import { Routes, Route, Navigate } from 'react-router-dom'
import useAuthStore from './store/authStore'
import DashboardLayout from './components/layouts/DashboardLayout'
import LoginPage from './pages/auth/LoginPage'
import LoanList from './pages/user/LoanList'
import LoanForm from './pages/user/LoanForm'
import LoanDetail from './pages/user/LoanDetail'
import UserProfile from './pages/user/UserProfile'
import AdminDashboard from './pages/admin/AdminDashboard'
import LoanManagement from './pages/admin/LoanManagement'
import UserManagement from './pages/admin/UserManagement'
import EmployeeManagement from './pages/admin/EmployeeManagement'
import InstitutionManagement from './pages/admin/InstitutionManagement'
import ReportsPage from './pages/admin/ReportsPage'
import ActivityLogs from './pages/admin/ActivityLogs'
import LeadManagement from './pages/leads/LeadManagement'

function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, user } = useAuthStore()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    if (user?.role === 'admin' || user?.role === 'super_admin' || user?.role === 'user') return <Navigate to="/admin" replace />
    return <Navigate to="/user" replace />
  }
  return children
}

function PublicRoute({ children }) {
  const { isAuthenticated, user } = useAuthStore()
  if (isAuthenticated) {
    if (user?.role === 'admin' || user?.role === 'super_admin' || user?.role === 'user') return <Navigate to="/admin" replace />
    return <Navigate to="/user" replace />
  }
  return children
}

function UserHome() {
  const { user } = useAuthStore()
  if (user?.role === 'employee') return <Navigate to="/user/leads" replace />
  return <Navigate to="/admin" replace />
}

const ADMIN_ONLY = ['admin', 'super_admin']
const OPERATIONAL = ['admin', 'super_admin', 'user']

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />

      <Route
        path="/user"
        element={
          <ProtectedRoute allowedRoles={['employee', 'user', 'admin', 'super_admin']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<UserHome />} />
        <Route path="loans" element={<LoanList />} />
        <Route path="loans/new" element={<LoanForm />} />
        <Route path="loans/:id" element={<LoanDetail />} />
        <Route path="loans/:id/edit" element={<LoanForm />} />
        <Route path="leads" element={<LeadManagement />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="profile" element={<UserProfile />} />
      </Route>

      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={OPERATIONAL}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="loans" element={<LoanManagement />} />
        <Route path="loans/:id" element={<LoanDetail />} />
        <Route path="leads" element={<LeadManagement />} />
        <Route path="users" element={<ProtectedRoute allowedRoles={ADMIN_ONLY}><UserManagement /></ProtectedRoute>} />
        <Route path="employees" element={<ProtectedRoute allowedRoles={ADMIN_ONLY}><EmployeeManagement /></ProtectedRoute>} />
        <Route path="institutions" element={<ProtectedRoute allowedRoles={ADMIN_ONLY}><InstitutionManagement /></ProtectedRoute>} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="activity" element={<ProtectedRoute allowedRoles={ADMIN_ONLY}><ActivityLogs /></ProtectedRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
