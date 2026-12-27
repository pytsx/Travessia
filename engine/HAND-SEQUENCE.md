# Autoria de mãos · formato 1

[Exemplo executável](examples/hand-sequence.json) · [catálogo e limites](HAND-POSES.md)

```js
import { handSequenceRegistry, compileHandSequence } from '@travessia/engine/hand-poses'
const library = handSequenceRegistry()
const doc = library.register(JSON.parse(text))
const plan = compileHandSequence(library.get(doc.id, doc.revision))
const body = plan.bind(worldBones, clips)
const arms = plan.bind(viewmodelBones, clips)

// A cada quadro, depois de avaliar o mixer e capturar o viewmodel
for (const rig of [body, arms]) rig.sample(elapsed, { occupied: ['r'], cancelAt })
```

O registro é local ao consumidor, imutável por par ID/revisão. Para gravar uma
variação, incremente revision ou escolha outro id. Para transportar, use
JSON.stringify(doc). Não serialize os objetos ligados aos ossos. A validação
pública defineHandSequence(doc) devolve cópia congelada. Os três pontos de
entrada validam toda a configuração antes de tocar no rig.

| Campo obrigatório | Semântica |
|---|---|
| format, version | travessia.hand-sequence, inteiro 1 |
| id, revision | Identificador de até 48 caracteres, começa com a–z e aceita a–z, 0–9 e hífen. Revisão inteira positiva |
| model, catalogVersion | man ou woman. Perfil 2.1.1 ou catálogo original 1.0.0, sem substituição implícita |
| speed, cancel.release | Fator de 0,1 a 4 e decaimento de 0,04 a 3 segundos reais |
| poses | Até 32 nomes locais. Cada valor tem base do catálogo e joints com ajustes por junta |
| clips | De 1 a 16 camadas, até 60 s antes e depois da escala global |
| markers | Até 32 pares id e at na linha de tempo, sem nomes repetidos |

Cada clipe declara id único, gesture do catálogo **ou** pose local, hand
(l, r ou both), start, duration, speed, intensity (0–1), priority (inteiro
de −100 a 100), fadeIn, fadeOut e curve (linear ou smooth). As rampas em
segundos do clipe não podem somar mais que duration. A curva governa as
rampas de peso. A trajetória calibrada interna conserva a interpolação do
catálogo. Use rampas nas entradas e saídas. Zero é um corte deliberado,
útil quando os quadros contíguos coincidem, como na abertura das palmas.
A duração na régua é duration / speed do clipe. O fator global reescala a
régua inteira, incluindo os marcadores. Os cortes pertencem ao próximo
clipe, com a última amostra da apresentação preservada.

A máscara opcional mask restringe os canais originais. Aceita wrist, index,
middle, ring, pinky, thumb ou juntas individuais como index-2. A mão escolhida
usa a variante correspondente do par. Maior prioridade aplica por último.
O mesmo canal na mesma mão não admite empate durante sobreposição.
Exemplo de pose para referenciar com `"pose":"ajuste"` no lugar de gesture

```json
{"ajuste":{"base":"open","joints":{"index-1":{"flex":0.08,"spread":0.02},"thumb-1":{"roll":0.06}}}}
```

Valores em radianos substituem o componente a partir da amostra nativa,
sem acumular deltas. handJointLimits limita cada eixo e defineDigitalPose
limita o vetor. Isso não garante ausência de interpenetrações em combinações
arbitrárias. O entrelaçamento é parcial e visual. O documento não tem
eventos físicos, scripts, importação de clips externos ou alvos de objetos.

plan.duration e plan.markers estão em segundos reais para PresentationDirector
(#135). O host decide quando consumir os marcadores. Os marcos internos
rig.catalogMarkers são metadados, sem disparos implícitos. Para cancelar,
passe cancelAt em segundos reais e amostre até cancelAt + plan.release.
A fase congela e o peso retorna a zero. A prioridade de ocupação do host
prevalece mesmo durante a liberação. Reaplique a pose de base antes de cada
amostra, inclusive ao arrastar a régua em sentido inverso. Nenhum passo
incrementa tempo, muda a simulação ou executa ações por conta própria.

## Transporte de apresentação e consumidor independente

A #164 forneceu frame, ocultação, fila e consumo dos marcos. A autoria
precisa também de seek(segundos), pause() e resume(now) na mesma instância
de PresentationDirector. seek marca os eventos ultrapassados como consumidos.
Voltar a régua não autoriza executá-los novamente. Nova execução e repetição
iniciam uma passagem limpa. A pausa congela advance e frame e não acumula
o intervalo invisível. A amostra final permanece até complete ou cancel.

O adaptador DOM opcional presentationControls(root,{render,onMarker,prefix})
em @travessia/engine/presentation-controls fornece os mesmos controles ao
Studio e ao exemplo independente. load(plan,segundos) espera duration,
markers e release opcional. render recebe elapsed, progress, cancelAt e
cancelled. Uma liberação usa o mesmo executor, com o tempo da pose congelado
e sem novos marcos. dispose remove o listener e os controles. Outros hosts
podem usar o diretor diretamente, inclusive sem DOM.

Execute `node tools/build-hand-player.mjs` e abra dist/hand-player.html
offline. Importe o JSON e experimente reservar cada mão. O build inspeciona
as dependências e falha se incluir código do Studio ou dos jogos. O palco
de demonstração, disponível em @travessia/engine/hand-stage, só prepara os
dois rigs, a iluminação, as câmeras e a pose base antes de invocar o host.
