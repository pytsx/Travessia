# Efeitos visuais · v1

Importe o ponto de entrada opcional `@travessia/engine/vfx`. Compile uma vez
ao carregar a receita. Crie **um** pool por cena, partilhado por todos os
efeitos. O dono do mundo fornece tempo em segundos, vínculos e posições em
metros. Use o passo do host, por exemplo 1/60, para repetição determinística.

```js
import { compileVfx, createVfx } from '@travessia/engine/vfx'

const fx = createVfx(scene, { particles: 100, segments: 180, effects: 4 })
const recipe = compileVfx({
  version: 1, seed: 32, parameters: { tint: '#69dfff' },
  markers: [{ id: 'open', at: .2 }],
  components: [
    { type: 'sphere', socket: 'tip', duration: .8, fadeOut: .2 },
    { type: 'halo', socket: 'tip', color: '$tint', duration: .8, fadeOut: .2 },
    { type: 'trail', socket: 'tip', color: '$tint', start: 'open', duration: .6 }
  ]
}, { tint: '#42adff' })

// No evento já aceito pelo host
const id = fx.play(recipe, { sockets: { tip: object3D } })
// Após pose e antes de apresentar a cena
fx.update(dt, camera.position)
```

- `position` em play copia XYZ de um evento. `follow` e os valores de `sockets`
  leem XYZ vivos ou Object3D em espaço mundial. A posição do componente é
  um deslocamento nos eixos mundiais. O vínculo desloca a fonte, preservando
  o histórico emitido. O dono deve chamar `stop(id)` ao remover o alvo.
- `freeze(true/false)` bloqueia avanço e novas emissões. `rebase(delta)` soma
  a translação assinada ao histórico e às posições internas, inclusive em
  pausa. O host move seus próprios vínculos uma única vez. `reset()` cancela
  tudo e descongela. `dispose()` solta somente recursos próprios.
- `start` aceita segundos ou o id de um marcador local. Não há fila,
  callbacks, eventos de jogo ou controle da timeline. Marcadores externos
  consumidos pelo diretor podem chamar play. `duration` delimita a janela
  de emissão e as formas diretas. Partículas vivem por mais `life`.
- `vfxCatalog` contém os padrões por tipo. `parameters` aceita números e
  strings referidos por $nome no nível de um campo do componente.
  `blend` é alpha ou additive, cor #RRGGBB, `size` é raio. Curvas de
  tamanho e opacidade interpolam de 2 a 16 multiplicadores equidistantes
  na vida normalizada. `fadeIn/fadeOut` em segundos.
- Emissores usam `shape` point, disc, ring ou sphere, `radius`, cone
  `spread` em radianos ao redor de `direction`, `rate` por segundo, `burst`
  inicial, `speed` nominal em m/s, `life`, `seed`, acelerações `wind` XYZ e
  `gravity` vertical assinada, `stretch` em segundos e `limit` local.
  `trail` conecta amostras da fonte. Anel e onda usam normal, espessura
  `width` e `segments`. Feixe usa direção e comprimento `length`.
- LOD reduz taxa, rajada e tesselação após `near`, suprime emissões além
  de `far` sem recuperar as perdidas. Sem observador usa qualidade integral.
  Limites globais descartam excesso em ordem de submissão. Anéis entram
  inteiros ou são descartados. play devolve 0 quando indisponível.
- `stats.drawCalls` conta lotes visíveis por passagem (até quatro).
  `allocations` conta registros e vetores do pool de simulação visual.
  `stats.rngAllocations` conta geradores criados no disparo e
  `stats.uploadRanges` as faixas de atualização criadas por streakBatch.
  Não representam o heap inteiro do navegador nem alocações do driver.
  A mistura alpha respeita profundidade da cena, sem ordenação individual
  das partículas transparentes dentro de um lote.
