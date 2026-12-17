import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { NotFound, Protected, RoleGate } from './components/guards'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { UpdateGate } from './components/UpdateGate'
import { AutoPromo } from './components/AutoPromo'
import { OfflineBanner } from './components/OfflineBanner'
import { Dashboard } from './pages/Dashboard'
import { Tournaments } from './pages/Tournaments'
import { TournamentDetail } from './pages/TournamentDetail'
import { WalletPage } from './pages/WalletPage'
import { HistoryPage } from './pages/HistoryPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { SupportPage } from './pages/SupportPage'
import { SettingsPage } from './pages/SettingsPage'
import { ForgotPassword, PolicyPage, Register } from './pages/auth/Register'
import { Login } from './pages/auth/Login'
import { OrganiserDesk } from './pages/organiser/OrganiserDesk'
import { CreateTournament } from './pages/organiser/CreateTournament'
import { CheckerDesk } from './pages/checker/CheckerDesk'
import { CheckerReview } from './pages/checker/CheckerReview'
import { AdminOverview } from './pages/admin/AdminOverview'
import { AdminUsers } from './pages/admin/AdminUsers'
import { AdminDeposits } from './pages/admin/AdminDeposits'
import { AdminWithdrawals } from './pages/admin/AdminWithdrawals'
import { AdminTournaments } from './pages/admin/AdminTournaments'
import { AdminComplaints } from './pages/admin/AdminComplaints'
import { AdminWanted } from './pages/admin/AdminWanted'
import { AdminGames } from './pages/admin/AdminGames'
import { AdminAudit } from './pages/admin/AdminAudit'
import { AdminSettings } from './pages/admin/AdminSettings'
import { AdminCleanup } from './pages/admin/AdminCleanup'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname])
  return null
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <UpdateGate />
        <OfflineBanner />
        <BrowserRouter>
          <ScrollToTop />
          <AutoPromo />
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot" element={<ForgotPassword />} />
            <Route path="/privacy" element={<PolicyPage mode="privacy" />} />
            <Route path="/terms" element={<PolicyPage mode="terms" />} />

            <Route element={<Protected />}>
              <Route element={<AppShell />}>
                <Route path="/app" element={<Dashboard />} />
                <Route path="/app/tournaments" element={<Tournaments />} />
                <Route path="/app/tournaments/:id" element={<TournamentDetail />} />
                <Route path="/app/wallet" element={<WalletPage />} />
                <Route path="/app/history" element={<HistoryPage />} />
                <Route path="/app/notifications" element={<NotificationsPage />} />
                <Route path="/app/support" element={<SupportPage />} />
                <Route path="/app/settings" element={<SettingsPage />} />
                <Route path="/app/create-tournament" element={<CreateTournament backTo="/app" />} />

                <Route path="/organiser" element={<RoleGate role="organiser" />}>
                  <Route index element={<OrganiserDesk />} />
                  <Route path="create" element={<CreateTournament />} />
                  <Route path="tournaments/:id" element={<TournamentDetail />} />
                </Route>

                <Route path="/checker" element={<RoleGate role="checker" />}>
                  <Route index element={<CheckerDesk />} />
                  <Route path="review/:id" element={<CheckerReview />} />
                </Route>

                <Route path="/admin" element={<RoleGate role="admin" />}>
                  <Route index element={<AdminOverview />} />
                  <Route path="users" element={<AdminUsers />} />
                  <Route path="payments" element={<AdminDeposits />} />
                  <Route path="withdrawals" element={<AdminWithdrawals />} />
                  <Route path="tournaments" element={<AdminTournaments />} />
                  <Route path="complaints" element={<AdminComplaints />} />
                  <Route path="wanted" element={<AdminWanted />} />
                  <Route path="games" element={<AdminGames />} />
                  <Route path="audit" element={<AdminAudit />} />
                  <Route path="settings" element={<AdminSettings />} />
                  <Route path="cleanup" element={<AdminCleanup />} />
                </Route>

                <Route path="/app/*" element={<NotFound />} />
                <Route path="/organiser/*" element={<NotFound />} />
                <Route path="/checker/*" element={<NotFound />} />
                <Route path="/admin/*" element={<NotFound />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
