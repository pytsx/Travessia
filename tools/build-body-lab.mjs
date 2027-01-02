import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'

const {outputFiles:[script]} = await build({
  entryPoints:['tools/body-lab.js'],bundle:true,write:false,minify:true,format:'esm',
  loader:{'.gz':'binary','.webp':'empty'},
})
mkdirSync('output',{recursive:true})
writeFileSync('output/fabrica-de-corpos.html',`<!doctype html>
<html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Travessia · Fábrica de corpos</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f5ef;color:#243c38;font:14px system-ui;display:grid;grid-template-columns:1fr 350px;height:100dvh}
main{position:relative;min-width:0;background:radial-gradient(#fbf9f2,#c8d7d5);overflow:hidden}
canvas{display:block;touch-action:none;cursor:grab}aside{padding:24px;overflow:auto}
small,h2{font:bold 11px system-ui;letter-spacing:.16em;text-transform:uppercase;color:#477065}
h1{font:32px Georgia;margin:6px 0 18px}h2{margin:22px 0 8px}
label{display:grid;grid-template-columns:1fr 42% 38px;align-items:center;min-height:30px}
output{text-align:right;font:12px monospace;color:#53776f}
input{accent-color:#1b685a;min-width:0}button,select{font:inherit;padding:8px;border:1px solid #bccac4;background:#fffcf8;border-radius:7px;color:inherit;cursor:pointer}
nav{display:flex;flex-wrap:wrap;gap:6px}footer{position:absolute;bottom:12px;display:flex;gap:6px;width:100%;justify-content:center}
button[aria-pressed=true],#save{background:#205b50;color:white}
@media(max-width:700px){body{display:grid;grid-template-columns:1fr;grid-template-rows:56dvh 44dvh}aside{padding:16px}footer{bottom:4px;gap:3px}footer button{font-size:12px;padding:6px}}
</style>
<main><footer><button id="resetView">Frente</button><button id="side">Perfil</button><button id="zoom">Rosto</button><button id="hands">Mão</button><button id="feet">Pé</button><button id="bones">Ossos</button></footer></main>
<aside><small>Travessia &nbsp; / &nbsp; Personagens</small><h1>Fábrica de corpos</h1>
<nav><select id="source" aria-label="Origem"><option>Procedural</option><option>Malha nativa</option></select>
<select id="model" aria-label="Modelo"><option value="man">Masculino</option><option value="woman">Feminino</option></select>
<select id="motion" aria-label="Movimento"><option value="idle">Repouso</option><option value="walk">Caminhar</option><option value="run">Correr</option><option value="">Pose T</option></select>
<button id="factory">Editar no canvas</button><button id="save">Salvar JSON</button></nav>
<h2>Perfis</h2><nav id="profiles"></nav><div id="controls"></div></aside>
<script type="module">${script.text.replaceAll('</script','<\\/script')}</script></html>`)
