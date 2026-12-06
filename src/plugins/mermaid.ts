let inited = false
let n = 0
export async function renderMermaid(code: string): Promise<{ svg: string } | { error: string }> {
  const { default: mermaid } = await import('mermaid')
  if (!inited) {
    mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', theme: 'base',
      fontFamily: "'Google Sans','PingFang SC','Noto Sans SC',sans-serif",
      themeVariables: {
        primaryColor: '#FFFFFF', primaryBorderColor: '#37352F', primaryTextColor: '#37352F', lineColor: '#787774',
        secondaryColor: '#F7F6F3', tertiaryColor: '#F1F1EF', fontSize: '14px', clusterBkg: '#F7F6F3', clusterBorder: '#E9E9E7',
      },
      flowchart: { curve: 'basis', htmlLabels: false, padding: 10 },
    })
    inited = true
  }
  try {
    await mermaid.parse(code)
    const { svg } = await mermaid.render('mmd' + (++n), code)
    return { svg }
  } catch (e) {
    document.querySelectorAll('[id^="dmmd"]').forEach(el => el.remove())
    return { error: (e as Error).message?.split('\n').slice(0, 3).join('\n') || '语法错误' }
  }
}
