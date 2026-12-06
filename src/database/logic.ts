import type { DbView, Page, PropDef, FilterRule, PropType } from '../db'

export const TYPE_NAME: Record<PropType, string> = {
  title: '标题', text: '文本', number: '数字', select: '单选', multi: '多选', status: '状态', date: '日期', checkbox: '复选框', url: '网址',
}

export function rawValue(r: Page, p: PropDef): unknown {
  return p.type === 'title' ? r.title : r.props?.[p.id]
}
export function textValue(r: Page, p: PropDef): string {
  const v = rawValue(r, p)
  if (v == null || v === '') return ''
  switch (p.type) {
    case 'select': case 'status': return p.options?.find(o => o.id === v)?.name || ''
    case 'multi': return (v as string[]).map(id => p.options?.find(o => o.id === id)?.name).filter(Boolean).join(', ')
    case 'checkbox': return v ? '是' : '否'
    default: return String(v)
  }
}

function cmp(a: unknown, b: unknown, p: PropDef): number {
  const empty = (x: unknown) => x == null || x === '' || (Array.isArray(x) && !x.length)
  if (empty(a) && empty(b)) return 0
  if (empty(a)) return 1
  if (empty(b)) return -1
  switch (p.type) {
    case 'number': return Number(a) - Number(b)
    case 'date': return String(a).localeCompare(String(b))
    case 'checkbox': return (a ? 1 : 0) - (b ? 1 : 0)
    case 'select': case 'status': {
      const ia = p.options?.findIndex(o => o.id === a) ?? 0, ib = p.options?.findIndex(o => o.id === b) ?? 0
      return ia - ib
    }
    default: return String(a).localeCompare(String(b), 'zh-CN', { numeric: true })
  }
}

function match(r: Page, f: FilterRule, props: PropDef[]): boolean {
  const p = props.find(x => x.id === f.propId); if (!p) return true
  const v = rawValue(r, p)
  const t = textValue(r, p).toLowerCase()
  const val = (f.value || '').toLowerCase()
  switch (f.op) {
    case 'contains': return t.includes(val)
    case 'is': return Array.isArray(v) ? v.includes(f.value) : (p.type === 'select' || p.type === 'status') ? v === f.value : t === val
    case 'isNot': return Array.isArray(v) ? !v.includes(f.value) : (p.type === 'select' || p.type === 'status') ? v !== f.value : t !== val
    case 'empty': return v == null || v === '' || (Array.isArray(v) && !v.length)
    case 'notEmpty': return !(v == null || v === '' || (Array.isArray(v) && !v.length))
    case 'checked': return !!v
    case 'unchecked': return !v
    case 'before': return !!v && String(v) < (f.value || '')
    case 'after': return !!v && String(v) > (f.value || '')
    case 'gt': return v != null && v !== '' && Number(v) > Number(f.value)
    case 'lt': return v != null && v !== '' && Number(v) < Number(f.value)
  }
}

export function applyView(rows: Page[], view: DbView, props: PropDef[], q = '') {
  let out = rows.filter(r => view.filters.every(f => match(r, f, props)))
  if (q.trim()) { const s = q.trim().toLowerCase(); out = out.filter(r => props.some(p => textValue(r, p).toLowerCase().includes(s))) }
  if (view.sorts.length) {
    out = [...out].sort((a, b) => {
      for (const s of view.sorts) {
        const p = props.find(x => x.id === s.propId); if (!p) continue
        const c = cmp(rawValue(a, p), rawValue(b, p), p)
        if (c) return s.dir === 'asc' ? c : -c
      }
      return a.order - b.order
    })
  } else out = [...out].sort((a, b) => a.order - b.order)
  return out
}

export const OPS: Record<PropType, [FilterRule['op'], string][]> = {
  title: [['contains', '包含'], ['is', '是'], ['empty', '为空'], ['notEmpty', '不为空']],
  text: [['contains', '包含'], ['is', '是'], ['empty', '为空'], ['notEmpty', '不为空']],
  url: [['contains', '包含'], ['empty', '为空'], ['notEmpty', '不为空']],
  number: [['gt', '大于'], ['lt', '小于'], ['is', '等于'], ['empty', '为空'], ['notEmpty', '不为空']],
  select: [['is', '是'], ['isNot', '不是'], ['empty', '为空'], ['notEmpty', '不为空']],
  status: [['is', '是'], ['isNot', '不是']],
  multi: [['is', '包含'], ['isNot', '不包含'], ['empty', '为空'], ['notEmpty', '不为空']],
  date: [['before', '早于'], ['after', '晚于'], ['is', '是'], ['empty', '为空'], ['notEmpty', '不为空']],
  checkbox: [['checked', '已勾选'], ['unchecked', '未勾选']],
}

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
