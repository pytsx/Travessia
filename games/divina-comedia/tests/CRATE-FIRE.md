# Chama de combustão da caixa — mesma família visual do braseiro

A inconsistência era a representação **física** da caixa de madeira:
três cones emissivos laranja/amarelos em cenarios.js, escalados pelo
estado de calor da caixa. As tochas próximas já usam a função pública
`createVfxFlames` via luminares.braziers, uma folha instanciada voltada
ao observador, com fluxo e silhueta orgânicos.

A caixa passa a usar a mesma função, shader de fluxo, cor emissiva e
participação na atmosfera. Uma folha de dois triângulos substitui as
três malhas de cone, acompanhando a posição da caixa; o halo texturado
existente permanece. Nenhuma partícula, textura, luz pontual, nova
implementação de fogo, dano, hitbox, missão ou colisão foi adicionada.
As luzes próximas das tochas continuam no pool existente. A caixa
original não tinha luz pontual própria; não a inventamos.

Outras geometrias cônicas do cenário foram auditadas: espiras, telhados
e pontas de metal/pedra são arquitetura; cristais e o único marcador
rúnico laranja dos objetivos da Selva não são combustão ambiental
(a runa flutua e desaparece ao completar o objetivo). Não substituir
indiscriminadamente símbolos e objetos mágicos por chamas.

## API genérica reutilizada

O contrato original sem dimensões mantém os mesmos shaders, hashes,
matrizes e padrão de braseiro. Um consumidor pode declarar dimensões
locais em metros (largura, altura, deslocamento da base) e amostrar
a apresentação sem recriar geometria ou textura:

```js
import { createVfxFlames } from '@travessia/engine/vfx'
const flame = createVfxFlames(anchor, [{x:0,y:0,z:0}], '#ff6f1c', {
  dimensions: {width:1.05,height:1.14,baseOffset:0}
})
flame(time, 0, {widthScale:1,heightScale:.75,opacity:.6})
flame.dispose()
```

Escalas de amostragem 0–2, opacidade 0–1, dimensões 0,01–10 m.
Os parâmetros são dados validados, não código arbitrário de shader.
Os mesmos uniformes acompanham o relógio aceito pelo consumidor; a
função não cria estado de combustão. A caixa lê `environment.heat`
e `strength`, que já reagem a projétil, chuva, imersão, dano e save.
Calor zero, objeto destruído e volta de capítulo não deixam chama
visível nem criam recursos a cada frame. Liberação explícita e descarte
da cena são idempotentes por recurso; a textura do halo é emprestada.

O contrato está disponível para consumidores da engine, inclusive
um futuro editor de emissor ambiental no Studio. O editor de VFX
atual ainda não tem um nó declarativo de folha de chama ambiente.
Esta entrega **não declara que o Studio já permite autorar essa
primitiva pela interface**; a integração recomendada é um emissor
ambiental versionado com âncora/dimensões/intensidade e vínculo de
estado autorizado, no host de VFX, usando esta API (sem segundo
renderer, shader custom do usuário ou scheduler).

## Reprodução

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/vfx-ambient.test.mjs tests/atmosphere-visibility.test.mjs games/divina-comedia/tests/crate-fire.test.mjs games/divina-comedia/tests/environment.test.mjs games/divina-comedia/tests/world-interactions.test.mjs
node tools/build.mjs divina-comedia
node tools/build.mjs --test divina-comedia
CHROME_BIN=/caminho/chrome node games/divina-comedia/tests/crate-fire-browser.mjs
```

O A/B nativo carrega a Selva real uma vez, modo livre seed 234890,
usa empurrão aceito e colisão do projétil Brasa para obter o calor
real da caixa. A câmera de inspeção fixa observa a caixa e a tocha
autoral mais próxima; cenário, clima, HDR, estado e relógio ficam
congelados durante alternância da apresentação. A geometria anterior
existe **apenas** no build de teste com query crateFireComparison=1;
o guard de compilação remove essa reconstrução do build de produção.
O teste mede draw calls/triângulos, recursos após aquecimento,
reutilização do efeito, extinção e destruição reais. A captura é
prova de render WebGL, não FPS físico.

### Native result

Chromium 119 / ANGLE SwiftShader, actual offline Selva seed 234890,
1040×640 quality 1, HDR enabled. A real accepted push moved the crate from
(3,41) to (3,39.8); a normal Brasa projectile ignited it (heat 0→1,
spell counter +1). The same frozen observer camera rendered A/B/A/B with
unchanged game state and identical native counts per variant. The left crate
and right authored torch are both visible: the solid cones are replaced by
organic flowing fire, while the torch and separate hovering quest symbol
remain unchanged.

- Legacy: 117 draw calls / 284,549 submitted triangles.
- Organic: 115 draw calls / 284,497 submitted triangles.
- Both warmed test variants: 85 geometries, 45 textures, 56 programs;
  repeated samples unchanged, same flame mesh and geometry identity.
- Existing rain simulation reduced heat 1→0.6→0; flame visibility and
  opacity returned to zero. Destruction removed the collider and hid the crate.
- Zero GL errors, page errors or HTTP requests. Production/test bundles both
  built (48.99 MiB rounded); production contains the organic flame and no
  legacy comparison branch or cone palette token, test bundle retains it.

The counts are for the controlled full scene, not an FPS/VRAM estimate.
