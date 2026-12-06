import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export const aiMarksKey = new PluginKey('aiMarks')
/** Highlights top-level blocks the AI just changed (by index), until cleared. */
export const AiMarks = Extension.create<object, { idx: number[] }>({
  name: 'aiMarks',
  addStorage() { return { idx: [] } },
  addProseMirrorPlugins() {
    const ext = this
    return [new Plugin({
      key: aiMarksKey,
      props: {
        decorations(state) {
          const idx = ext.storage.idx
          if (!idx.length) return null
          const decos: Decoration[] = []
          state.doc.forEach((node, offset, index) => {
            if (idx.includes(index)) decos.push(Decoration.node(offset, offset + node.nodeSize, { class: 'ai-changed' }))
          })
          return DecorationSet.create(state.doc, decos)
        },
      },
    })]
  },
})
