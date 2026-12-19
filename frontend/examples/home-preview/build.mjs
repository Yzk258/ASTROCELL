import { build } from 'vite'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const dir=fileURLToPath(new URL('.',import.meta.url))
process.chdir(resolve(dir,'../..'))
const {output}=await build({
  build:{write:false,cssCodeSplit:false,assetsInlineLimit:2000000,
    rolldownOptions:{input:'examples/home-preview/Home.tsx'}},
})
const js=output.find(o=>o.type==='chunk' && o.isEntry).code
const css=output.find(o=>o.fileName.endsWith('.css')).source
writeFileSync(resolve(dir,'首页预览.html'),`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>星胞 · Astrocell · 首页预览</title>
<style>${css}</style></head><body><div id="root"></div>
<script type="module">${js.replaceAll('</script','<\\/script')}</script></body></html>`)
