import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { House, Sparkle, PuzzlePiece, UserCircle, NotePencil } from '@phosphor-icons/react'
import { createPage } from '../db'
import './tabbar.css'

const TABS = [
  { to: '/', icon: House, label: '首页', match: (p: string) => p === '/' || p.startsWith('/p/') },
  { to: '/ai', icon: Sparkle, label: 'AI', match: (p: string) => p.startsWith('/ai') },
  { to: '/plugins', icon: PuzzlePiece, label: '插件', match: (p: string) => p.startsWith('/plugins') },
  { to: '/me', icon: UserCircle, label: '我的', match: (p: string) => p.startsWith('/me') },
]

export default function TabBar() {
  const { pathname } = useLocation()
  const nav = useNavigate()
  const newPage = async () => {
    const p = await createPage()
    nav(`/p/${p.id}?new=1`)
  }
  return (
    <div className="tabbar-wrap">
      <nav className="tabbar glass" aria-label="主导航">
        {TABS.map(t => {
          const on = t.match(pathname)
          const I = t.icon
          return (
            <NavLink key={t.to} to={t.to} className={'tab' + (on ? ' on' : '')} aria-label={t.label} aria-current={on ? 'page' : undefined}>
              <I size={25} weight={on ? 'fill' : 'regular'} />
            </NavLink>
          )
        })}
      </nav>
      <button className="tab-new glass" onClick={newPage} aria-label="新建页面">
        <NotePencil size={25} />
      </button>
    </div>
  )
}
