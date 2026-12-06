import { db } from '../db'
import { download } from './markdown'
import { pageFromMarkdown } from './append'

export async function exportAll() {
  const data = {
    app: 'folio', version: 1, exportedAt: new Date().toISOString(),
    pages: await db.pages.toArray(),
    snapshots: await db.snapshots.toArray(),
    chats: await db.chats.toArray(),
    msgs: await db.msgs.toArray(),
    // API keys are deliberately not exported
    models: (await db.models.toArray()).map(m => ({ ...m, apiKey: '' })),
    kv: await db.kv.toArray(),
    skills: await db.skills.toArray(),
    workflows: await db.workflows.toArray(),
  }
  const d = new Date()
  download(`folio-备份-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`, JSON.stringify(data), 'application/json')
}

export async function importBackup(file: File) {
  const data = JSON.parse(await file.text())
  if (data.app !== 'folio' || !Array.isArray(data.pages)) throw new Error('不是 Folio 备份')
  await db.transaction('rw', [db.pages, db.snapshots, db.chats, db.msgs, db.models, db.kv, db.skills, db.workflows], async () => {
    await db.pages.bulkPut(data.pages)
    if (data.snapshots) await db.snapshots.bulkPut(data.snapshots)
    if (data.chats) await db.chats.bulkPut(data.chats)
    if (data.msgs) await db.msgs.bulkPut(data.msgs)
    if (data.models) for (const m of data.models) { const cur = await db.models.get(m.id); await db.models.put({ ...m, apiKey: cur?.apiKey || '' }) }
    if (data.kv) await db.kv.bulkPut(data.kv)
    if (data.skills) await db.skills.bulkPut(data.skills)
    if (data.workflows) await db.workflows.bulkPut(data.workflows)
  })
  return data.pages.length as number
}

export async function importMarkdownFiles(files: File[]) {
  let n = 0
  for (const f of files) {
    let md = await f.text()
    let title = f.name.replace(/\.(md|markdown|txt)$/i, '')
    const h = md.match(/^\s*#\s+(.+)\n/)
    if (h) { title = h[1].trim(); md = md.slice(h[0].length) }
    await pageFromMarkdown(title, md)
    n++
  }
  return n
}
