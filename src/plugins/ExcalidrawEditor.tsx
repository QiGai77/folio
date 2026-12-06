import { useRef } from 'react'
import { Excalidraw, exportToSvg } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { Check } from '@phosphor-icons/react'

export default function ExcalidrawEditor({ data, onSave, onClose }: { data: any; onSave: (d: any) => void; onClose: () => void }) {
  const api = useRef<any>(null)
  const save = async () => {
    const a = api.current
    if (!a) return onClose()
    const elements = a.getSceneElements()
    const files = a.getFiles()
    let svg = ''
    if (elements.length) {
      const el = await exportToSvg({ elements, files, appState: { exportBackground: false, viewBackgroundColor: '#ffffff', exportWithDarkMode: false }, exportPadding: 12 })
      el.removeAttribute('width'); el.removeAttribute('height')
      el.setAttribute('style', 'width:100%;height:auto;max-height:360px')
      svg = el.outerHTML
    }
    onSave({ elements, files, svg })
    onClose()
  }
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Excalidraw
        excalidrawAPI={(a: any) => { api.current = a }}
        initialData={{ elements: data?.elements || [], files: data?.files || {}, appState: { viewBackgroundColor: '#ffffff', currentItemFontFamily: 1 }, scrollToContent: true }}
        langCode="zh-CN"
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: true, toggleTheme: false } }}
        renderTopRightUI={() => (
          <button className="exc-done" onClick={save}><Check size={18} weight="bold" /> 完成</button>
        )}
      />
    </div>
  )
}
