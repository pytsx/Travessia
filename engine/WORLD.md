# Setores e renderização • #31 e #32

O núcleo não importa Three nem jogos. O build impede dependências em stream e resolution e verifica a presença dos dois módulos nas duas aplicações.

```js
import { worldStream } from '@travessia/engine'
import { Display } from '@travessia/engine/graphics'

const stream = worldStream({
  size: 8, radius: 3, budget: 4, seed: 42,
  state: save.sectors, sampleTerrain: ground.height,
  loadSector: (key, cell) => assets.decode(key, cell.seed, cell.lod, cell.state, cell.signal),
  unloadSector: (key, descriptor) => assets.release(descriptor)
})
const display = new Display(canvas)
display.setQuality(1)
function frame(observer) {
  stream.update(observer)
  scenery.sync(stream.values(), stream.revision)
  display.render(scene, camera)
}
// Ao redimensionar, display.resize(). Ao sair, stream.dispose() e display.dispose().
```

O jogo fornece coordenadas em metros, função de altura independente da residência e descritores de CPU. Chaves x,z usam piso inclusive em coordenadas negativas. Cada update prioriza o centro e inicia até budget cargas, descontando as pendentes. O anel externo usa LOD 1. O anterior continua ativo até a conclusão da troca. O carregador pode retornar valor ou Promise, deve respeitar AbortSignal e liberar recursos parciais em caso de erro. O stream descarta respostas tardias, repete falhas no próximo update e chama unloadSector por valor, inclusive nas trocas. O jogo mantém as edições em state (Map por mundo, persistida pelo dono do save), nunca em uma cópia do descritor.

Divina Comédia mantém as posições compactadas, instancia a grama em células de 8 m e reutiliza lotes de GPU. Titanic distribui fragmentos de gelo em células de 24 m e consulta a altura das ondas a cada quadro. Ambos liberam o stream junto da malha. A base contínua e as colisões permanecem residentes. O agendamento em microtarefas reparte o trabalho entre quadros, sem worker ou rede.

Display aceita cena Three e câmera, perfis 0 a 2 e present com sobreposição. resolution reduz a escala em 1/16 após 60 quadros acima de 25 ms em média e recupera após duas janelas abaixo de 18 ms. Limites de 75% a 100% por eixo, com reinício do histórico temporal ao mudar. O sinal mede cadência total, incluindo CPU. alloy usa PBR apenas nos metais selecionados. O reflexo hemisférico aproxima céu e chão e a luz indireta acompanha a neblina e a chuva. A água mantém o reflexo planar de objetos.

WebGPU foi avaliado por compatibilidade. Os materiais GLSL com onBeforeCompile, os alvos de profundidade e o pós-processamento dependem do WebGLRenderer. A versão usa WebGL2 mesmo em aparelhos com WebGPU. Sem suporte ao pós-processamento HDR continua disponível a renderização direta. Não há caminho WebGPU nativo nesta entrega.

## Comparação offline

Executar node tools/build.mjs --test e CHROME_BIN=/caminho/chrome node tools/benchmark-world.mjs prefixo em cada revisão, copiando o script para a base 08e9d36. Chromium SwiftShader, 480 × 270, rota em movimento, 4 quadros de aquecimento e 24 medidos com readPixels, percentis por posto mais próximo. A janela é menor que a primeira adaptação. Limites definidos antes da alteração de +20% p50, +35% p95 e +10% por contagem de recursos gráficos.

| Cena | p50 ms | p95 ms | Geometrias / texturas | Heap JS aproximado MB | RMSE visual normalizado |
|---|---|---|---|---|---|
| Éden | 346,1 → 282,1 | 552,3 → 476,6 | 73 / 37 → 73 / 37 | 81,4 → 64 | 0,0019 |
| Titanic | 134,8 → 102,6 | 233,7 → 216,1 | 40 / 24 → 41 / 24 | 37,3 → 26 | 0,0242 |

Amostra de desenvolvimento antes do ajuste final da capacidade dos lotes. Os PNGs do último quadro mostram a margem e o reflexo do navio preservados. RMSE mede diferença, não preferência. O heap varia com a coleta de lixo e a contagem de recursos não mede VRAM. Os tempos de software não estimam FPS em placa dedicada. Os testes simulam ida e volta por 100 setores, troca de LOD e descarte tardio.

## Picos de quadro • #41

Use rigidScenery(scene, root) depois de montar um conjunto rígido. Tanto o pai quanto a câmera podem se mover. As matrizes individuais, a geometria e a quantidade original de instâncias ficam fixas. Registre cada lote uma vez por cena. A versão staticScenery também permite guardar a profundidade estática. Shaders que deslocam vértices precisam de caixas que englobem todo o deslocamento.

Para uma posição local x e transformação M, a distância orientada tem sinal dado por pᵀMx. Cada lote transforma apenas os seis planos por Mᵀ. Para a caixa de centro c e semieixos e, o raio projetado é |n|·e. Rejeitamos um bloco de até 16 peças quando n·c + d + |n|·e é negativo além da margem. Os planos que aceitam todo o bloco saem da máscara dos filhos. Sombra, reflexo e vista principal sempre partem das matrizes originais. O teste compara 54 poses de 99 instâncias contra os oito cantos de cada caixa.

batchHalos(parent) agrupa sprites aditivos fixos antes do primeiro desenho. Use apenas para filhos diretos sem animação individual, com projeção padrão. A fumaça e as balizas permanecem independentes. Display.prime(scene, camera) desenha uma vista de preparação fora da tela com os materiais reais, antes de liberar o jogo. Isso antecipa parte do custo para o carregamento. Invalide reflexos e sombras após a preparação quando a vista inicial for diferente.

### Medição contra ff68aa1

Compile as duas revisões com node tools/build.mjs --test em pastas separadas. Use o mesmo script atualizado para ambas. Exemplo em Bash com CHROME_BIN apontando para o Chrome local.

```sh
TRACE=1 node tools/benchmark-world.mjs antes- ../base/dist
TRACE=1 node tools/benchmark-world.mjs depois- dist
```

A saída mostra p50, p95, máximo em ms, triângulos e chamadas médias, capturas e variação na contagem de programas. Quatro quadros de preparação e 48 medidos em movimento, resolução fixa 480 × 270, SwiftShader offline e leitura sincronizada. A primeira dupla foi executada na ordem nova/base e a segunda na ordem base/nova. O tempo de carregamento fica fora da amostra.

| Rota | p50 ms | p95 ms | Máximo ms | Chamadas médias |
|---|---|---|---|---|
| Titanic A | 120 → 101,9 | 212 → 140,6 | 386,8 → 181,9 | 355 → 265 |
| Titanic B | 114,1 → 95,5 | 205 → 133,3 | 260,7 → 157 | 355 → 265 |
| Éden | 285,4 → 267,7 | 454,2 → 409,4 | 543,4 → 496,4 | 246 → 246 |

Em todas as rotas ocorreram 24 capturas de reflexo por 48 quadros. No Titanic o total de programas passou de 26 para 28 na base e ficou em 29 durante a rota nova. Na dupla A, RMSE normalizado das três capturas do Éden igual a zero e do Titanic abaixo de 0,0016. Há pequenas diferenças de composição e arredondamento. O teste não cobre todas as câmeras nem GPUs físicas.

Na dupla B a atualização isolada das matrizes da cena inteira no Titanic caiu de 117 para 52 µs (mediana de 11 lotes após dois de aquecimento). As quatro formas reutilizadas pelos 14 icebergs requerem 79.616 bytes de atributos e matrizes enviados à GPU ante 1.064.448 bytes de atributos expandidos. Essa razão de 13,4× exclui metadados e cópias auxiliares de CPU. A contagem de geometrias do renderizador subiu de 45 para 49, com 26 texturas nas duas revisões. O ganho global por quadro ficou abaixo de 10×.

## Visibilidade e reconstrução • #43

Por padrão, a Travessia usa `THREE.Frustum.intersectsBox` com caixas locais por bloco e por instância nas vistas principal, refletida e de sombra. Cada vista recompõe a lista a partir das matrizes originais. O teste de profundidade do WebGL2 resolve a visibilidade de fragmentos opacos. Objetos dentro da câmera mas atrás de paredes podem enviar mais vértices à GPU. A contagem `scene.userData.occluded` é zero nesse modo e mede exclusivamente rejeições do pré-filtro de CPU.

Para comparar com o pré-filtro, abra qualquer jogo com `?fps=1&hiz=1`. Também é possível definir `scene.userData.softwareHiZ` como booleano para sobrepor o parâmetro por cena. O modo padrão dispensa a construção da pirâmide em ambas as câmeras. A profundidade da GPU já era usada nos dois modos.

No modo opcional a aplicação descreve áreas opacas em coordenadas locais. Use `occluder(root, largura, altura, x, y, z)` de `@travessia/engine/graphics` para um retângulo XY inteiramente dentro do volume opaco. O centro padrão é a origem. Cadastre na raiz antes de rigidScenery ou staticScenery, ou em uma peça antes de instance. Os retângulos acompanham a raiz. Não use em portas animadas, objetos transparentes, superfícies vazadas ou objetos cuja visibilidade muda independentemente da raiz.

Nesse modo, cada vista de perspectiva com viewport reconstrói em CPU seis níveis de profundidade a partir de 128 × 64 células. Uma célula só recebe o limite mais distante do retângulo quando coberta integralmente, com margem de um pixel para o deslocamento temporal. A redução pelo máximo conserva buracos como infinito. Só há descarte se a caixa inteira estiver atrás dos limites do nível consultado. A contagem scene.userData.occluded inclui blocos e peças rejeitados. Reflexos e sombras continuam com suas próprias listas de visibilidade. Não há leitura síncrona da GPU no jogo.

Com HDR, a escala automática anterior de 75% a 100% passa a atuar no mundo, na oclusão ambiental e no bloom. A saída e os dois históricos mantêm o tamanho do perfil. A projeção com deslocamento subpixel é corrigida antes da reconstrução. Cor, profundidade e reprojeção da câmera reduzem a influência de amostras antigas em silhuetas móveis. Não há vetores de movimento individuais por objeto. Mudanças de resolução interna, perfil e cortes descartam o histórico. O modo direto sem HDR continua disponível.

A variação regional é feita nos shaders de pós-processamento. A oclusão ambiental usa metade das amostras, arredondada para cima, em regiões distantes com baixa variação de profundidade e normal favorável. Uma espiral rotativa distribui as amostras entre quadros. Regiões estáveis com pouca variação de cor podem dispensar quatro leituras vizinhas na reconstrução. Esse mecanismo não depende de VRS de hardware e conserva a malha e a resolução dos reflexos.

### Como comparar

Compile as duas revisões com node tools/build.mjs --test em diretórios distintos. Com CHROME_BIN configurado, execute na revisão nova em Bash.

```sh
PAIR=../base42 node tools/benchmark-world.mjs comparacao-
SCALE=0.75 TRACE=1 node tools/benchmark-world.mjs reconstruido-
```

PAIR aponta para o diretório com os dois HTML de testes da versão anterior. O ensaio alterna a ordem a cada dois quadros para equilibrar a cadência do espelho. São quatro quadros de preparação e 48 sincronizados por versão em 480 × 270, com capturas nos índices 7, 23 e 47. Cada linha imprime cena, p50, p95, máximo em ms, total de rejeições e quadros com reflexo, primeiro para a base e depois para a revisão. Use escala 1 para comparar desempenho em condições iguais. A resolução interna reduzida deve ser avaliada separadamente.

## Sombras, reflexos e personagens • #63–65

A câmera ortográfica, a matriz de textura e os planos de seleção vêm de `sun.shadow` (DirectionalLightShadow). O sol visível continua em movimento enquanto a câmera da sombra se alinha aos texels. Use `rig.invalidate()` ou `rig.sun.shadow.needsUpdate = true` para renovar o cache estático. Ativar `autoUpdate` força a renovação a cada quadro. A Travessia controla as duas capturas e a composição de profundidade compartilhada pela iluminação e pela volumetria. Na atualização dinâmica, um único triângulo de tela lê a profundidade estática residente com texelFetch e escreve gl_FragDepth antes dos objetos móveis. O teste de profundidade produz a menor profundidade por texel; o PCF continua a filtrar uma única textura combinada na resolução original. Usar depthComposition: "blit" ou ?shadowBlit=1 reativa o caminho anterior para comparação. Manter o passe automático do WebGLShadowMap desligado evita desenhar os mesmos objetos duas vezes.

O Reflector do Three.js opera fora da árvore da cena. Ele calcula a câmera virtual e o plano oblíquo. A engine usa uma captura RGBA8 sem MSAA, recorta as instâncias na vista refletida e restaura o estado do renderizador em caso de erro. A margem de 2,5 cm sob a superfície evita lacunas na linha da água. Ao atualizar o Three.js, valide o adaptador de renderização com os testes de reflexão e o Chrome offline.

O build aplica Meshoptimizer aos dois corpos compartilhados antes de embutir o gzip. A ordem dos vértices muda entre o arquivo original e a versão embarcada. Posições, juntas e pesos seguem a mesma permutação. A ferramenta não simplifica a silhueta. Os arquivos atuais são tabelas JSON compactadas, sem contêiner glTF. A aplicação continua lendo o mesmo formato. O encoder e seu WASM ficam na compilação. Para medir o primeiro aparecimento de inimigos, execute `node tools/benchmark-spawn.mjs`.
