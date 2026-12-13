import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import { Alert, Loading } from './components/ui'
import { AuthProvider, useAuth } from './lib/auth'
import { supabaseConfigured } from './lib/supabase'
import Dashboard from './pages/Dashboard'
import EventDetail from './pages/EventDetail'
import Events from './pages/Events'
import Feedback from './pages/Feedback'
import Finance from './pages/Finance'
import History from './pages/History'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import ProductDetail from './pages/ProductDetail'
import Products from './pages/Products'
import PublicFeedback from './pages/PublicFeedback'
import Settings from './pages/Settings'
import Simulation from './pages/Simulation'

function Protected() {
  const { session, ready, company } = useAuth()
  if (!ready) return <Loading />
  if (!session) return <Navigate to="/login" replace />
  if (!company) return <Onboarding />
  return <Layout />
}

export default function App() {
  if (!supabaseConfigured) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <Alert tone="warn" title="Supabase ei ole seadistatud">
          Loo fail <code>frontend/.env</code> (vaata <code>.env.example</code>) ja lisa sinna
          VITE_SUPABASE_URL ning VITE_SUPABASE_PUBLISHABLE_KEY. Seejärel taaskäivita <code>npm run dev</code>.
        </Alert>
      </div>
    )
  }
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/t/:token" element={<PublicFeedback />} />
          <Route element={<Protected />}>
            <Route index element={<Dashboard />} />
            <Route path="tooted" element={<Products />} />
            <Route path="tooted/:id" element={<ProductDetail />} />
            <Route path="tagasiside" element={<Feedback />} />
            <Route path="uritused" element={<Events />} />
            <Route path="uritused/:id" element={<EventDetail />} />
            <Route path="simulatsioon" element={<Simulation />} />
            <Route path="finants" element={<Finance />} />
            <Route path="ajalugu" element={<History />} />
            <Route path="seaded" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
