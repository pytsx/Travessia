import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { actorMeshes } from './optimize-actors.mjs'
import { mkdirSync } from 'node:fs'

const { outputFiles } = await build({
  entryPoints:['tools/character-review.js'], bundle:true, write:false,
  loader:{'.gz':'binary','.webp':'dataurl'}, plugins:[actorMeshes],
})
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN})
try {
  mkdirSync('dist',{recursive:true})
  const page = await browser.newPage({offline:true,viewport:{width:1400,height:800}})
  await page.addScriptTag({content:outputFiles[0].text})
  await page.evaluate(()=>window.ready)
  await page.screenshot({path:'dist/characters.png'})
} finally { await browser.close() }
