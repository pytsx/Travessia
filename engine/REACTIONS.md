# Áudio espacial e ambiente reativo

## Contrato da Travessia

A aplicação mantém o contexto de áudio, a câmera principal, a simulação de contatos, o clima, os comandos, os assets, o salvamento e as decisões de jogo. Os dois módulos de simulação são independentes, sem imports. O adaptador visual importa apenas Three.js. O build da plataforma e os testes de fronteiras verificam essas dependências.

```js
import { environment, footsteps, spatialAudio } from '@travessia/engine'
import { surfaceEffects, wetFinish } from '@travessia/engine/graphics'

const world = environment({ surface: terrain.materialAt, saved: save.props })
const box = world.register('box', { x: 3, z: 4 })
const sound = spatialAudio(output, { blocked: lineBlocked, limit: 16 })
const drawMarks = surfaceEffects(scene, terrain.height)
const wet = wetFinish(soilMaterial)

function step(at, yaw, side) {
  const material = world.react({ type: 'step', at, yaw, side })
  const [rate, cutoff] = footsteps[material]
  sound?.play(clip, { position: at, rate, cutoff })
}
function simulate(dt) {
  world.update(dt, weather.rain)
}
function render(camera) {
  sound?.setListener(camera, 0.04)
  wet(world.wet)
  drawMarks(world)
}
```

## Som

Criar um mixer por contexto após o gesto de início. Sem panner ou convolução, o retorno é null e os jogos mantêm o caminho simples. O mixer recebe um AudioNode de saída e um predicado opcional de obstrução. A câmera deve fornecer posição mundial e quaternion normalizado, com frente em −Z e cima em +Y. Atualizar uma vez por desenho com a câmera do jogador. A câmera de reflexo não altera o ouvinte.

- `play(AudioBuffer, options)` devolve um identificador ou undefined. Aceita posição XYZ em metros, level, rate, offset e duration no áudio original em segundos, loop, reference em metros e cutoff em Hz. `setSource(id, position)` move um emissor. `stop(id)` encerra somente essa fonte.
- Atenuação inversa, panorama estéreo de potência constante, um filtro por fonte e uma convolução estéreo compartilhada. O segundo argumento de `setListener` regula o envio para o ambiente. Oclusão aproximada pela projeção horizontal dos obstáculos, consultada ao iniciar e a 10 Hz. A acústica depende da região e não simula propagação geométrica.
- O limite de efeitos simultâneos é 16 na Divina Comédia e 12 no Titanic. A fonte pontual mais antiga cede a vaga. Se todas estiverem em loop, o próximo efeito é ignorado. `mute(true)` silencia e limpa as fontes. `clear()` troca de cena e `dispose()` desconecta o mixer antes do encerramento. A aplicação controla o volume geral, trilhas, vento, motor, chuva, vozes narrativas e suspensão.

## Ambiente

Uma instância por mundo. `update(dt, rain)` recebe segundos simulados e chuva de 0 a 1. A umidade sobe e decai exponencialmente. `sampleSurface(position)` converte solo em lama acima de 55%. `react` recebe step ou splash com at, yaw, side e amount opcionais exceto at. Retorna o material. O banco de passos usa a mesma amostra local com afinações e filtros distintos. Um anel reutiliza 48 contatos na Divina e 24 no Titanic. A idade determina a visibilidade. O renderizador desenha até 96 partes de pegadas e 144 gotas em dois lotes, descartados com a cena. Omitir a função de altura desliga pegadas. `wetFinish` captura o estado seco de materiais Phong. `brushTransform()` devolve uma função que recebe a matriz da planta e o jogador com altura relativa ao chão. Copiar a matriz temporária imediatamente. Raízes permanecem fixas.

Até 64 objetos por mundo. `register(id, pose, { strength, flammable })` devolve a referência usada em `react({ type, object: box, at, amount })`. A aplicação valida o destino de push e atualiza o índice de colisão. hit, ignite e extinguish alteram resistência e calor. Chuva forte apaga o fogo. `snapshot()` copia somente estado persistente dos objetos, restaurado por ID ao registrar no próximo mundo com a mesma seed. Soltar a instância ao sair.

## Exercício nos jogos

- Divina Comédia. Caminhar na mata, atravessar água, comparar com o eco no Cócito. Perto da entrada, olhar para a caixa e usar E para empurrar, J para bater ou F para incendiar. Salvar e voltar à fase.
- Titanic. Acelerar, trocar o alvo, ouvir o sinal, atingir um destroço e observar a carga sob chuva. G alterna o clima e M silencia inclusive as fontes em loop.

## Validação

Rodar `npm test`, `npm run build` e `npm run e2e`. O teste de áudio mede energia por canal no OfflineAudioContext. O teste dos jogos usa Chromium sem rede. Para comparar, preservar os HTML de teste da base 02155dc em ../base44 e gerar os novos com `node tools/build.mjs --test`.

```sh
REACTIVE=1 PAIR=../base44 node tools/benchmark-world.mjs ../compare
```

Orçamento definido antes da implementação de até +5% na mediana e +10% no p95. O ensaio alterna as duas versões em 480 × 270 com a mesma trajetória, resolução fixa, SwiftShader e leitura síncrona de pixels. REACTIVE acrescenta contatos, umidade e atualização do ouvinte onde disponíveis. Mede desenho e envio de comandos, sem contabilizar todo o trabalho assíncrono da thread de áudio. Os números são comparativos e não estimam FPS em GPU dedicada.
