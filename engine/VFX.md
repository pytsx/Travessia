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

## Grafos v2 opcionais

Os documentos v1 continuam pelo caminho original. Na v2, declare id, version 2 e componentes nomeados. O mesmo compileVfx congela o plano e o mesmo createVfx o executa. As funções de pose, altura e renderização são serviços do host em código confiável. O arquivo aceita dados finitos, sem callbacks ou programas.

```js
import { createVfx, compileVfx } from '@travessia/engine/vfx'

const doc = {
  version: 2, id: 'link', seed: 741,
  parameters: { tint: '#ffaa43' },
  channels: { charge: {min:0,max:1,default:0} },
  anchors: [{id:'focus', from:'l', to:'r', mix:.5},
            {id:'apex', from:'focus', offset:[0,.09,0], smooth:.025}],
  presets: { thread:{type:'filament',socket:'l',to:'focus',control:'apex',
    color:'$tint',size:.003,bend:.01,frequency:1,spin:3,duration:4} },
  components: [
    {id:'pair',children:[{id:'left',use:'thread'},
      {id:'right',use:'thread',override:{socket:'r'}}]},
    {id:'center',type:'halo',socket:'focus',duration:4,size:.08,
     bind:[{input:'charge',field:'size',curve:[.1,.45,1],ease:'smooth'}]},
  ],
}
const fx = createVfx(scene)
const values = {charge:0}
const id = fx.play(compileVfx(doc), {values,sockets:{l:leftPalm,r:rightPalm},event:'accept-471'})
values.charge = .75
fx.update(1/60, camera.position)
fx.inspect(id)
fx.stop(id)
fx.dispose()
```

|Elemento|Semântica|
|---|---|
|Plano|Até 16 folhas, 4 níveis de grupo, 16 presets, 32 parâmetros numéricos ou cores, 16 canais, 32 âncoras. Caminhos de grupo distinguem ids locais. Overrides de preset substituem campos, exceto tipo e estrutura. A paleta pública é vfxCatalog mais vfxOperators. vfxProperties expõe campos e limites.|
|Tempo|Em segundos. age é a fração da janela, time é tempo do handle. Marcadores v1 continuam locais. O host controla a sustentação e escolhe outro plano no evento de liberação ou contato. Planos finitos, sem relógio paralelo.|
|Curvas|bind multiplica o campo nos limites da paleta. Entradas adicionais em values são lidas a cada passo. range opcional define domínio. when limita a faixa normalizada ativa. ease aceita linear, smooth ou step. Curvas têm de 2 a 16 amostras. gradient aceita 2 a 8 cores sRGB interpoladas em linear. energy multiplica RGB de 0 a 4.|
|Anatomia|sockets contém Object3D ou xyz. Use o próprio nó de um dedo, osso, raiz ou objeto. from e to podem referenciar âncoras acíclicas ou entradas externas. mix interpola posição e rotação. offset local aplica rotação, em metros, sem escala herdada. smooth é constante de tempo em segundos. distance e speed vêm das amostras. normal nomeia um vetor de direção de contato.|
|Mãos|vfxHands recebe l, r, primary e câmeras opcionais. update(state, shot, age) consulta handInteractionAnchor após a pose. Expõe focus, projected, launch e tail, com transição de apresentação parametrizável. Trocar de vista exige escolher o rig visível. Estado, colisão, gesto e trajetória vêm do host.|
|Caminhos|filament usa socket, to, control quadrático opcional, steps, strands, bend, spin, frequency, noise e taper. flow desenha intervalos móveis. trail usa o histórico v1. particles, smoke, mist, sparks e dissipate aceitam turbulence e attraction com sinal.|
|Geometria|shard é um octaedro orientado, fragments usa velocidade e aspect, sprite é uma placa orientada, decal um disco tangente com offset de profundidade. São malhas instanciadas. wave e ring aceitam surface como deslocamento vertical em metros no serviço height(x,z). O decal plano não recorta a superfície.|
|Luz|Passe uma PointLight dedicada em light. O maior power visível entre core, halo e sphere ocupa a luz por quadro. O dono remove a luz ao encerrar. HDR, bloom e materiais permanecem sob Display.|
|Lotes|Limites de esfera, segmentos, partículas, instâncias, LOD e coverage. Este último estima área angular com o observador e não mede pixels. Sob carga, a densidade de emissão e a tesselação v2 diminuem em função da ocupação. Ver lodSkipped, dropped*, clamped e lostAnchors. Geometria tem lote por forma e blend, sob demanda.|
|Ciclo|play é idempotente para event enquanto o handle estiver ativo. O consumidor deduplica notificações antigas por tick e sessão. Ausência suspende as camadas dependentes, inspect informa o primeiro vínculo ausente. available=false informa despawn de nó ainda referenciado. stopMany encerra um grupo com um só redesenho. freeze, rebase, reset e dispose seguem v1. Reexecução restaura as entradas e a seed desde o primeiro tick.|

Em nativeActions, mantenha o socket primário da faixa. Em v2 a faixa recebe também slot.sockets e slot.vfxValues do ator adquirido. A ação já aceita determina início e fim. O integrador deve publicar os canais antes da atualização visual e liberar handles ao cancelar. O painel original do Studio permanece em v1.

Veja [a matriz de migração](VFX-AUTHORING.md) e [o laboratório](../tools/vfx-lab/README.md).

### Preparação explícita de recursos nativos

`const fx = createVfx(scene, budget); fx.prepare([compiledA, compiledB])`
prepara somente os batches de geometria instanciada por operador/blend e os
slots de halo exigidos por receitas v1/v2 **já validadas**. A lista tem limite
64; recursos são deduplicados por família e respeitam os budgets existentes.
A chamada é opcional, idempotente antes do primeiro `play`, e exige as
texturas/superfície declaradas. Não cria um efeito, partícula, emissão, relógio,
comando, colisão ou hit. Se o conjunto tem recurso inválido, a validação inteira
falha antes de alocar. Não carregar assets remotamente. `dispose` mantém a
vida útil existente, inclusive textura emprestada (não descartada pela fábrica).

Use na preparação do cenário, antes de iniciar simulação, para evitar que
Three crie buffers/material/UUID somente durante o primeiro impacto. Isso
elimina draws globais de `Math.random` por alocação tardia de grupos já
preparados, sem substituir o RNG global nem modificar autoridade de jogo;
as partículas continuam usando semente própria. A fábrica antiga ainda pode
alocar sob demanda se um host não optar explicitamente por `prepare`.
`tests/vfx-prepare.test.mjs` verifica somente os grupos declarados, zero nova
alocação/draw global durante reprodução, idempotência, rejeição e disposal.

### Profundidade finita de halos de cena

`createVfxHalo(parent, { ..., depthEnvelope: 0.6 })` permite declarar, em metros
do mundo, a extensão de um halo de ar luminoso à frente da origem. O padrão
é zero (billboard plano original); valores são finitos, não negativos e
limitados à metade da menor dimensão da placa e a 2 m. O parâmetro não move
o objeto, não amplia o recorte projetado e não muda textura, opacidade, fog
ou blend. O shader mantém depthTest ativo, depthWrite desativado: opacos
mais próximos que a extensão continuam ocluindo o halo, inclusive sem HDR.
Use apenas quando o volume de ar junto à fonte justifica a extensão; não
use para tornar partículas visíveis através de paredes. Halos opt-in ficam
fora de `batchHalos`, que preserva sua implementação de projeção plana.
