import { build } from 'vite'
import { writeFileSync } from 'node:fs'

const { output } = await build({
  build: {
    write: false,
    cssCodeSplit: false,
    rolldownOptions: { input: 'examples/demo.tsx' },
  },
})
const js = output.find(o => o.type === 'chunk' && o.isEntry).code
const css = output.find(o => o.fileName.endsWith('.css')).source
writeFileSync('../三视角测试.html', `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>星胞 · Astrocell · 三视角测试</title>
<style>${css}</style></head><body><div id="root"></div>
<script type="module">${js.replaceAll('</script','<\\/script')}</script></body></html>`)
