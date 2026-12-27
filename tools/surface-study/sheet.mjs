import assert from 'node:assert/strict'
export async function sheet(browser, page) {
  const names = {
    original: 'Divina · original',
    pilot: 'Piloto v1',
    ...(await page.evaluate(() => study.names)),
  }
  const metrics = [],
    cards = []
  for (const [id, title] of Object.entries(names)) {
    const images = []
    for (let i = 0; i < 3; i++) {
      const { url, info } = await page.evaluate(([id, i]) => study.sample(id, i), [id, i])
      assert.equal(info.hdr, false)
      assert.ok(url.length > 15000)
      metrics.push({ id, ...info })
      images.push(url)
    }
    assert.equal(new Set(images).size, 3)
    console.log(id, metrics.at(-1).metrics)
    cards.push(
      '<strong>' + title + '</strong>' + images.map((src) => '<img src="' + src + '">').join(''),
    )
  }
  const sheet = await browser.newPage({ offline: true, viewport: { width: 1660, height: 900 } })
  await sheet.setContent(`<!doctype html><html lang="pt-BR"><meta charset=utf-8><style>
 body{background:#101416;color:#efece6;margin:40px;font:21px sans-serif}
 h1{font-size:48px;letter-spacing:-1.5px;margin:18px 0}
 small,b{color:#e5bc7c}small{letter-spacing:.12em}b{text-align:center}
 p{color:#b8bfc2;margin:10px 0 32px}
 main{display:grid;grid-template-columns:189px repeat(3,1fr);align-items:center;gap:14px}
 img{width:100%;display:block;border-radius:6px}
 </style><small>TRAVESSIA　 /　 ESTUDO DE MATERIAIS　02</small>
 <h1>Da pedra original aos acabamentos procedurais</h1>
 <p>Vista frontal de 1,75 × 1,75 m por amostra　 ·　 Exposição 1,10　 ·　 Mapas procedurais de 512 × 512</p>
 <main><span></span><b>Luz difusa</b><b>Luz rasante</b><b>Luz fria</b>${cards.join('')}</main></html>`)
  await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
  await sheet.screenshot({ path: 'dist/Travessia-Amostras-PBR.png', fullPage: true, timeout: 120000 })
  await sheet.close()
  return metrics
}
