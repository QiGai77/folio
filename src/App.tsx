import { useEffect } from 'react'
import { HashRouter, Routes, Route, useLocation } from 'react-router-dom'
import TabBar from './components/TabBar'
import { ToastHost, DialogHost } from './components/ui'
import Home from './pages/Home'
import PageView from './pages/PageView'
import AI from './pages/AI'
import Plugins from './pages/Plugins'
import Me from './pages/Me'
import Settings from './pages/Settings'
import { SkillEdit, WorkflowEdit } from './pages/SkillEdit'
import { useSettings, applyAppearance } from './lib/settings'
import { ensureDefaults } from './db'
import { useThemeStyle } from './lib/theme'
import './pages/me.css'

function Shell() {
  const { pathname } = useLocation()
  const s = useSettings()
  useThemeStyle()
  useEffect(() => { applyAppearance(s) }, [s.bodyFont, s.bodySize]) // eslint-disable-line
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const showTab = !pathname.startsWith('/p/') && !pathname.startsWith('/me/') && !pathname.startsWith('/ai') && !pathname.startsWith('/plugins/')
  return (
    <div className="app">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/p/:id" element={<PageView />} />
        <Route path="/ai" element={<AI />} />
        <Route path="/ai/:chatId" element={<AI />} />
        <Route path="/plugins" element={<Plugins />} />
        <Route path="/plugins/skill/:id" element={<SkillEdit />} />
        <Route path="/plugins/workflow/:id" element={<WorkflowEdit />} />
        <Route path="/me" element={<Me />} />
        <Route path="/me/:section" element={<Settings />} />
        <Route path="*" element={<Home />} />
      </Routes>
      {showTab && <><div className="fade-bottom" /><TabBar /></>}
    </div>
  )
}

export default function App() {
  useEffect(() => { ensureDefaults(); navigator.storage?.persist?.() }, [])
  return (
    <HashRouter>
      <ToastHost><DialogHost><Shell /></DialogHost></ToastHost>
    </HashRouter>
  )
}
