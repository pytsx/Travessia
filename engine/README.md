# Travessia · API 1

O pacote usa versionamento semântico. Mudanças compatíveis acrescentam capacidades opcionais. Uma mudança que quebra chamadas existentes exige uma nova versão principal, migração dos consumidores e atualização dos testes. O campo `apiVersion` identifica a versão principal do ciclo de execução.
Consulte também [Áudio espacial e ambiente reativo](REACTIONS.md).


A simulação é exportada por `@travessia/engine`. Os subcaminhos públicos incluem `/graphics`, `/humans`, `/character-controller`, `/rigid-bodies`, `/navigation`, `/assets`, `/scene`, `/three` e `/credits`. O módulo `/three` expõe Three.js e mergeGeometries para extensões visuais. O módulo `/credits` fornece avisos de licença durante o build no Node. As aplicações podem construir malhas e materiais próprios sobre a versão de Three.js adotada pelo motor. A simulação básica não importa WebGL nem requer DOM.

## Contrato de jogo

Cada aplicação exporta `gameSpec = defineGame(dados)` em `games/<id>/game.js`. Os manifestos de [Titanic](../games/titanic/game.js) e [Divina Comédia](../games/divina-comedia/game.js) são exemplos executáveis. Os dados são clonados, validados e congelados. O build verifica a versão, o ID da pasta e a inclusão do manifesto no pacote principal. O editor compartilha os schemas de cena com o runtime. Eles validam os dados editáveis antes de aplicar as alterações.

- `apiVersion` vale 1. `systems` lista os módulos na ordem de execução. `gameSystems(gameSpec, registro)` resolve cada ID para um objeto local com `apiVersion`, `step(dt, world)` e `dispose()` opcional. Uma atualização recebe 1/60 s e pode interromper a sequência ao retornar falso. O registro pertence à aplicação. O JSON de uma cena contém apenas dados.
- `world` declara gerador, dimensões totais em metros, seed inteira de 32 bits, bioma, hora solar e clima. `generateWorld` produz uma grade para `terrain`, com camadas de relevo, distritos ou vale fluvial. `scene` aceita uma função de altura autoral e dispensa a grade visual. `variants` guarda sobreposições de configuração do mundo. O contrato valida cada combinação com o mundo base.
- `paths` reserva faixas livres de vegetação. `structures` posiciona assets e `vegetation.count` limita as tentativas de plantio. `placePrefabs(world, spec.assets, sources)` usa modelos Three ou buffers empacotados, agrupa malhas estáticas compatíveis e devolve raiz, colisores e atualização de animação. O jogo escolhe a arte e fornece os arquivos.
- `character` seleciona corpo, roupa, perfil de movimento, cápsula, degrau, gravidade e velocidade de salto. `proportions` aceita fatores visuais positivos de largura, altura e profundidade (`width`, `height`, `depth`). Configure a cápsula e a altura dos olhos de acordo com a silhueta. `actions` usa nomes do catálogo licenciado. `abilities`, `quests` e `rules` carregam parâmetros das mecânicas. `objectives` chama o predicado associado ao objetivo e retorna o ID seguinte, o atual ou `null` no fim.
- Após `await prepareCharacters()`, use `characterController(spec, field)` para cápsulas, `rigidWorld(field)` para corpos e sensores ou `planarWorld(obstacles, bounds)` para cargas em uma superfície móvel. Os três usam Rapier. Cada mundo possui seus recursos e deve ser liberado com `dispose()`. Para gatilhos estáticos, marque `sensor: true` e receba `{sensor, body, entered}` em `step(onTrigger)`. `force(id, x, y, z)` aplica a força em newtons por um passo fixo.
- `camera` e `visuals` alimentam `followCamera`, `Display.forGame` e `sceneLighting`. `budgets` limita vozes e partículas. Para NPCs, combine percepção e desvio local com `routePlanner` e `advanceAgent` de `/navigation`. O Recast pode ficar restrito a uma região navegável, quando a aplicação assim decidir.

Crie um módulo de jogo para mecânicas próprias. Quando outro jogo precisar do comportamento, extraia a parte comum para o motor e mantenha as opções de conteúdo em cada manifesto. O build bloqueia dependências entre jogos, imports diretos de Rapier e Recast e a construção direta dos principais componentes de esqueleto, câmera e renderizador em fontes dos jogos.

## Execução

```js
import { mount } from '@travessia/engine'

const stop = mount({
  apiVersion: 1,
  prepare(dt, now) { return !paused },
  step(dt) { simulation.advance(dt) },
  render(dt, now) { view.draw(simulation) },
  resize() { view.resize() },
  dispose() { view.dispose() }
})
```

- `prepare` recebe segundos desde o quadro anterior, limitados a 0,12 s, e o instante do navegador em milissegundos. Retornar falso suspende a simulação e zera o saldo.
- `step` recebe 1/60 de segundo. Retornar falso interrompe os passos restantes do quadro. O jogo escolhe as regras e o estado.
- `render` roda uma vez por quadro, inclusive em menus. `resize` e `dispose` são opcionais. A função de parada cancela o próximo quadro e chama a limpeza uma única vez.
- `createLoop` devolve a função de quadro para testes sem navegador. `capture` solicita captura do mouse. `lookInput(canvas, active, rotate)` entrega deltas em radianos, eixos opcionais nas bordas, `reset` e `dispose`.

## Espaço e física

Metros, segundos e radianos. O plano de movimento é XZ, a altura é Y e o rumo zero aponta para −Z. Rumo positivo gira para +X.

- `moveBody(obstacles, body, dx, dz, bounds)` altera a posição de um corpo circular `{x,z,r}`. Os limites `{x,z}` representam meias extensões em torno da origem. O jogo determina o deslocamento e interpreta o resultado.
- `indexObstacles(array, extent)` cria uma grade para obstáculos estáticos. Reindexe após mutações. Fora da área coberta, as consultas usam a lista completa. `blocked` testa segmentos e `sweepCamera` aceita uma função de altura do cenário.
- `waves(components, sharpness = 0)` aceita até quatro tuplas `[kx,kz,frequência angular,amplitude]`. Para `s = sen(kx·x + kz·z − ω·t)`, a elevação soma termos `A · (s + sharpness · (s² − 0,5))`. A nitidez da crista aceita de 0 a 0,45. `at(x,z,t)` amostra a altura. `float({x,z,yaw},t,comprimento,largura)` estima altura, arfagem e balanço com quatro amostras. É uma aproximação de superfície, sem simulação volumétrica de fluidos.

- `buoyancy(pose, field, body, t, dt, length, width, response, draft)` integra a altura e as duas inclinações com amortecimento crítico. A resposta padrão é 7 por segundo. O parâmetro draft afunda o casco em metros conforme a carga e começa em zero. Use um estado por casco, atualizado em `step`.
- `wade(depth, [vx,vz], dt)` calcula o deslocamento em metros pela corrente. O jogo informa a profundidade de imersão, zero em superfícies secas, pontes ou gelo.
- `separateCapsule(p, body, halfLine, clearance)` afasta o ponto de uma cápsula orientada no plano XZ. O parâmetro final inclui os raios do casco e do corpo.

## Terreno e fundações

`terrainGrid(extent, resolution, sample)` amostra uma grade quadrada centrada na origem. O lado mede duas vezes `extent`. Use `height(x,z)` para a simulação e para construir a malha, com a diagonal entre os vértices +X e +Z de cada célula.

Antes de gerar a malha, chame `foundation(x,z,largura,profundidade,cota,transição)` para cada base retangular alinhada aos eixos. A função rebaixa o terreno que atravessaria a construção e calcula uma base contínua até o ponto mais baixo, com 8 cm de embutimento. Use `level` como piso e `x,y,z,width,height,depth` para desenhar a fundação. Se os cortes compartilharem vértices, recalcule os apoios com a mesma cota e transição zero ao final. Para apoios entre superfícies conhecidas, use `support(x,z,largura,profundidade,topo,base)`.

## Pessoas e animação

O pacote `/humans` inclui [corpos e clipes CC0](licenses/Quaternius.txt), cinco retratos do projeto e a [base facial do MediaPipe](licenses/MediaPipe.txt). O empacotador deve ler `.gz` como binário e `.webp` como URL de dados. Inclua `humanCredits` de `@travessia/engine/credits` nos avisos do HTML.

1. Carregue `actors()` para a biblioteca terrestre ou `aquaticActors()` para flutuar, nadar e sentar. O retorno assíncrono contém `man`, `woman` e `clips`. Compartilhe os dados, criando um esqueleto por personagem.
2. `humanRig(parent, source)` cria a hierarquia e devolve `root`, `bones`, `skeleton`, `list` e `mount(nome, x, y, z)`. A montagem usa coordenadas da pose de repouso.
3. `bodyMesh(root, skeleton, source, {color, map, omit})` cria a malha com pesos. A função `color(x,y,z)` devolve uma cor de Three.js. As opções de textura e exclusão de superfícies cobertas pelo figurino são opcionais. `skin` permite criar outros tecidos vinculados aos mesmos ossos.
4. `clipMixer(root, clips).pose(pesos, tempo)` mistura os clipes. Passe pesos positivos cuja soma seja um. Para controle individual, o retorno também expõe `mixer` e `actions`.
5. `portraitTextures()` prepara o atlas. `faceMesh(cabeça, textura, índice)` usa um dos cinco mapeamentos de UV e devolve a função de expressão que recebe tempo e abertura da boca entre zero e um. A aplicação escolhe identidade, cabelo, trajes, diálogos e regras.

Use `spawnCharacter(gameSpec, posição)` para o estado físico e `humanCharacter(parent, biblioteca, gameSpec)` para o esqueleto. Adicione a roupa, o rosto e os acessórios antes de preparar o filtro de perspectiva. Crie o controlador de animação uma única vez. Um exemplo para o perfil terrestre `ground` é

```js
const animation = rig.motion({ floor: field.height })
const armsOnly = rig.perspective()
const follow = followCamera(display.cam, gameSpec)
function draw(dt, time, body, eye, third) {
  const external = follow.update(dt, { body, eye, third, obstacles, height: field.height })
  armsOnly(!external)
  animation.pose(dt, time, body)
  display.render(scene)
}
```

A câmera altera a faixa de índices desenhada e a visibilidade dos acessórios. Na primeira pessoa, ficam apenas os triângulos com os três vértices controlados majoritariamente pelos braços ou mãos, junto com os objetos presos a eles. A volta à terceira pessoa restaura a faixa original e os acessórios visíveis. Use geometria própria para o jogador. As instâncias com a mesma geometria compartilham a faixa de desenho. Os perfis `actions` e `aquatic` usam a mesma regra de perspectiva, com seus próprios comandos de pose.

`heldItems()` administra os itens das duas mãos. `equip(side, item)` coloca um item na mão, `release(side)` libera o item e `use(side, context)` chama a ação definida pelo jogo. No esqueleto, `rig.hands.hold(side, model, radius)` prende o modelo à palma. Use `rig.hands.pose(upper)` após o mixer para ajustar os dedos ao cabo. `landMotion` já faz esse ajuste. Para um apoio externo, como a borda do bote, `upper.hold(side, point, quaternion, gain)` combina alcance e preensão.

## Gráficos

`streakBatch(capacity)` em `@travessia/engine/graphics` agrupa pontos e segmentos luminosos em uma chamada de desenho por passe. Adicione `batch.mesh` à cena. A cada quadro, chame `begin()`, envie `point(posição, raio, cor, opacidade)` e `segment(início, fim, raio, cor, opacidade, raioFinal)`, depois chame `end()`. As posições são locais à malha, os raios estão em metros e a cor é um `THREE.Color`. Um envio acima da capacidade retorna `false`. Verifique `stats.count` e `stats.dropped` antes do próximo `begin()`. O jogo controla o tempo de vida e a prioridade dos efeitos.

`Display` cria a câmera e o renderizador WebGL. `resize` aplica o orçamento de pixels. `present(scene,overlay,overlayCam)` admite uma segunda cena opcional com profundidade separada. `instance` agrupa malhas estáticas repetidas em coordenadas locais da raiz. `hullGeometry(meioComprimento, meiaLargura, base, topo)` cria uma seção de casco ao longo de X. `sectors` filtra grades trianguladas por visibilidade.

`atmosphereDome` recebe cores, direção de luz e volume de ruído do céu. Passe os mesmos uniformes para `waterSurface(scene, options)`.

| Opção | Contrato |
| --- | --- |
| geometry | BufferGeometry horizontal em coordenadas de mundo com posição e atributo escalar depth em metros |
| sky, ripples | Uniformes do céu e textura de pequenas ondulações |
| deep, shallow | Cores de fundo e superfície rasa |
| field, frozen | Campo opcional de ondas e chave para congelamento |
| current, roughness | Vetor de deslocamento da textura e intensidade das pequenas ondulações |
| plane | Plano de repouso normalizado para reflexão, por padrão Y = 0. Passe null para refletir só o céu |
| follow | Centraliza a malha em torno de uma posição de esteira fornecida em update |
| shore | Lista de margens circulares {x,z,r} para espuma de contato |
| lights | Até oito pares de posição Vector3 e cor Color, lidos por referência |

A geometria contém a altura de repouso. O shader reduz a amplitude na margem e zera o movimento no gelo. A malha interpola os vértices deslocados e pode diferir levemente da amostra analítica. `update(t, {x,z,strength,dx,dz}, contacts)` recebe o tempo em segundos, uma intensidade de 0 a 1 e a direção opcional da esteira. `dispose()` remove a superfície e libera geometria e material. As texturas de entrada continuam sob responsabilidade do chamador.


Cada contato `{x,z,strength}` gera um pulso em coordenadas do mundo. A janela guarda até 16 pulsos durante 1,5 s. Use `waveTexture()` para criar uma textura repetível por mundo. A esteira, a espuma nas margens e os pulsos são efeitos locais. A flutuação amostra o campo de ondas principal.

A reflexão planar recorta o que fica abaixo do plano e reutiliza a última projeção entre capturas. Na qualidade baixa, média e alta, o maior lado da textura chega a 256, 512 e 768 pixels a cada quatro, dois ou um quadro. Uma grande mudança da câmera força a atualização. O motor ignora superfícies fora do enquadramento e filhos diretos da cena com `userData.excludeReflection`. O reflexo acompanha a visibilidade e o nível de detalhe escolhidos pela aplicação, com distorção pelas ondas. Ele não calcula múltiplas reflexões nem refração volumétrica.


### Visibilidade e iluminação na API 1.2

A imagem do espelho e a câmera principal usam as mesmas matrizes de mundo durante `Display.present`. Atualize transformações e luzes antes dessa chamada. O motor preserva a configuração de atualização da cena ao sair, mesmo que ocorra um erro na captura.

Para uma malha regular indexada, informe a opção `grid` com `columns`, `rows` e a margem vertical `padding` em metros. Cada célula usa dois triângulos em ordem de linhas. A margem padrão de 1,5 m precisa cobrir o deslocamento das ondas e dos contatos. Chame `surface.cull(camera)` após atualizar a água e a matriz da câmera. Com `follow`, o recorte acompanha a translação da malha. Fora da grade visível, o motor deixa de enviar os índices e dispensa a captura quando a grade está vazia.

`pointLightVolumes(scene)` acompanha a posição e o alcance das luzes pontuais. Chame `update()` após posicioná-las. Uma mudança de intensidade positiva mantém os mesmos volumes. Desligar a luz ou movê-la invalida os lotes. Um alcance zero é infinito, como no Three.js.

Para instâncias opacas de geometria fixa na raiz da cena, use `splitInstances(mesh, volumes, padding)`. Adicione o lote `outside` à cena. Para cada matriz em coordenadas de mundo, `select(matrix)` devolve o lote onde registrar a instância. A margem em metros deve incluir o deslocamento máximo de vento. Apenas o lote inteiramente fora dos alcances pula o cálculo das luzes pontuais. Os dois lotes usam a mesma geometria, texturas e animação. Recrie os lotes ao trocar o material de origem.

O último argumento opcional de `sectors(mesh, columns, rows, dx, dz, columnMajor, padding, volumes)` aceita o mesmo conjunto de luzes. Use uma grade em coordenadas de mundo com um único material de origem. Os setores visíveis são agrupados em até duas chamadas de desenho, com e sem iluminação pontual. A função devolvida aceita a câmera e a translação horizontal opcional da grade.

### Luz direcional e volumétrica na API 1.3

A exportação `daylight` de `@travessia/engine/graphics` é opcional. Crie um conjunto por cena. O motor orienta a fonte direcional pela mesma direção normalizada que o céu e a água utilizam. A aplicação escolhe a cor, o alcance, o preenchimento hemisférico e a trajetória de um eventual refletor.

```js
const rig = daylight(scene, {
  sky: dome.uniforms, quality: display.quality, span: 46, range: 32,
  color: 0xffdb8b, intensity: 3.85, fill: 0xfff9d5, ground: 0x52664a,
  ambient: 1.18, strength: 0.235
})
// Em cada quadro, após atualizar os objetos
rig.update(seconds)
display.present(scene)
// Ao substituir o cenário
dispose(scene)
```

- `span` é a largura em metros da área de sombras locais, centrada adiante do observador. A câmera da luz se desloca em passos inteiros de texel. A contribuição da sombra diminui perto das bordas. `range` é a distância de integração na névoa. `strength` controla a intensidade da dispersão.
- Ative `castShadow` nas malhas opacas de material único. Recortes alfa, instâncias, esqueletos e `customDepthMaterial` participam da passagem de profundidade. Ative `receiveShadow` para materiais Lambert, Phong e Standard. A água já recebe sombras. Reserve o primeiro direcional para a fonte criada pelo motor. Mantenha materiais com iluminação específicos de cada cena e desative mapas de sombra nativos concorrentes.
- Use `userData.staticShadow` apenas com silhuetas fixas. A mudança de área ou direção renova o mapa estático. Chame `rig.invalidate()` ao editar, remover ou incluir um objeto estático. Uma função opcional `userData.shadowCull(frustum)` atualiza o lote do ponto de vista da luz. As copas usam a pose de repouso para a silhueta e continuam animadas no desenho. `userData.vertexDaylight` interpola luz e dispersão nos triângulos pequenos em qualidade baixa e média.
- O motor integra a visibilidade da luz ao longo do raio em quatro intervalos de profundidade, armazenados nos canais RGBA de uma textura menor. Cada superfície recebe apenas a parcela à sua frente. A captura refletida usa a mesma profundidade solar e omite a névoa calculada para a câmera principal. O céu, a água e o mundo recebem a dispersão antes da conversão para sRGB.
- O parâmetro opcional `beam` recebe `position` e `direction` como vetores 3D atualizáveis, com direção unitária, além de `length` em metros, `spread` como tangente do semiângulo e `power` como intensidade. O feixe usa uma aproximação gaussiana e ilumina a água. Só a luz direcional tem mapa de oclusão próprio.

| Qualidade | Profundidade | Frequência alvo das sombras | Largura máxima da névoa | Amostras por raio |
| --- | --- | --- | --- | --- |
| Baixa | 384 × 384 | 12 Hz | 88 px | 8 |
| Média | 768 × 768 | 24 Hz | 144 px | 16 |
| Alta | 1536 × 1536 | 60 Hz | 240 px | 28 |

O intervalo limita atualizações quando o jogo produz quadros mais rápido. Mudanças bruscas de posição, reinício do relógio e troca de direção forçam atualização. A névoa acompanha cada quadro. A área estática custa uma passagem extra ao ser reconstruída. O teste de câmera fixa mede o estado aquecido e não inclui o custo de entrada no mapa.

Use `staticScenery(scene, root)` uma vez por cenário após `instance(root)`, em uma raiz imóvel. O motor inclui as malhas fixas no cache da luz. Para lotes grandes sem cor ou morph por instância, calcula esferas em coordenadas de mundo e mantém uma cópia das matrizes originais. A luz, o reflexo e a câmera principal selecionam seus próprios subconjuntos. Mantenha personagens, embarcações móveis e outros objetos animados fora dessa raiz.

### Clima na API 1.4

Crie um controlador por partida com `climate({hour, daySeconds, seed})`. Passe segundos acumulados e crescentes de simulação para `update(t)` a cada passo fixo. O mesmo objeto `state` é atualizado no lugar. Uma pausa não avança o relógio. Crie outro controlador ao reiniciar o tempo. A semente varia a duração das frentes e o instante das rajadas e descargas.

- `set(mode)` seleciona `auto`, `rain`, `storm`, `fog` ou `clear`. `next()` percorre os cinco modos. Uma troca manual interpola a partir do estado visível em 2,4 segundos. `advance()` soma seis horas só ao relógio solar em três segundos.
- No pacote de gráficos, monte `weather(scene, {sky, rig, quality, fill, nightPalette, flashes})` uma vez, após criar `FogExp2`, a cúpula e a luz direcional. Passe a cúpula completa em `sky` e a saída de `daylight` em `rig`. A função devolvida recebe `state` antes do desenho. A paleta original serve ao meio-dia ou, com `nightPalette`, à noite. Use `flashes: false` para desativar clarões. Opcionalmente, o perfil `nightLighting` v1 calibra radiância noturna relativa ao legado (`direct`, `ambient`, `fill`, `sky`, `fog`, `water`, todos 0..1), `solarElevationExponent` (0..2, irradiância direcional ao longo da elevação solar) e `diffuseElevation` (0..1, influência suave na luz difusa). O zênite mantém os valores originais; a direção, disco lunar, sombras, clarões aditivos, luzes locais, densidade atmosférica e HDR continuam no mesmo pipeline. Sem perfil não há mudança. A Selva normal declara o perfil; demais regiões, Titanic, Studio e protótipos voxel preservam seus perfis atuais. A calibração não simula iluminação física em lux nem oclusão hemisférica da copa.
- A luz direta acompanha a órbita a cada quadro. Com cenário estático, o motor estima quanto a sombra de uma haste de 3 m se desloca no chão. Recalcula o mapa ao ultrapassar 1,8 texel ou o limite angular da qualidade. Perto do horizonte, o critério passa a ser angular, com tolerâncias de aproximadamente 0,8°, 0,52° e 0,26°. A luz direta e o céu continuam em movimento mesmo quando a profundidade é reutilizada.
- A chuva usa um lote de segmentos com profundidade e no máximo 1.400, 3.000 ou 5.400 gotas. Não há desenho desse lote em tempo seco. Os impactos visuais usam uma distribuição local até 17 m, independente da trajetória de cada gota. O gelo não ondula.
- Passe `state.swell` como último argumento opcional de `at`, `float` e `buoyancy` para acompanhar a amplitude do shader. O espectro de ondas continua imutável. Vincule o vento a `state.wind` e use `state.windTravel` como fase para evitar saltos de animação.
- Crie `weatherAudio(output)` uma vez por barramento Web Audio. Passe o estado à função retornada ou `null` para silenciar o ambiente. A aplicação continua responsável pelo volume e pela suspensão do contexto.

Para comparar a tempestade com a versão anterior, compile ambas com `node tools/build.mjs --test`, defina `CHROME_BIN` e rode `node tools/benchmark-water.mjs caminho/dist-anterior dist both --move --weather=storm`. Remova `--weather=storm` para observar o início automático e `--move` para câmera fixa. A série curta em SwiftShader inclui leitura de pixels e mede o custo conjunto do desenho. Use a mesma câmera, resolução e qualidade ao comparar com uma GPU física.

### Pós-processamento na API 1.5

`new Display(canvas)` usa renderização direta por padrão. Para iniciar com pós-processamento, use `new Display(canvas, { postprocessing: true })`. Leia `display.postprocessing` para consultar o estado efetivo. `display.setPostprocessing(boolean)` devolve o estado após a tentativa. Desligar libera texturas, geometria e materiais do tratamento. Sem `EXT_color_buffer_float`, o motor continua no caminho direto com o antialiasing disponível no canvas.

A aplicação continua chamando `present` uma vez por quadro. Materiais personalizados devem fornecer RGB linear e usar `#include <colorspace_fragment>` na saída. O motor aplica a conversão final para sRGB uma única vez.

1. Com o tratamento ativo, a cena vai para RGBA16F com profundidade. Reflexos, sombras e seleção de setores conservam a projeção estável. A câmera de primeira pessoa reserva 1/16 da faixa de profundidade para as mãos e a arma.
2. A oclusão ambiental em espaço de tela reconstrói a normal a partir da profundidade. Usa 5, 8 ou 12 amostras por pixel de trabalho conforme a qualidade. Cada dimensão é dividida por três no perfil baixo e por dois nos demais. A oclusão desaparece entre 21 e 45 metros.
3. O fotômetro usa uma grade de 16 × 9, média logarítmica ponderada e dois alvos de 1 pixel. A exposição varia entre 0,86 e 1,47 com adaptação mais lenta no escuro. O bloom seleciona altas luzes por intensidade com transição suave e usa escalas de 1/4, 1/8 e 1/16.
4. O antialiasing temporal alterna oito deslocamentos subpixel. O motor reprojeta o histórico pela câmera, limita a cor pela vizinhança e reduz o peso em desoclusões. Movimentos independentes de objetos não têm vetores próprios. Trocas de cena ou de sobreposição, saltos de câmera, redimensionamento, mudança de perfil e restauração do contexto reiniciam o histórico.
5. A composição combina bloom e exposição, ajusta tons frios e quentes e comprime os realces para saída SDR. O processamento permanece na GPU, sem ler pixels na CPU durante a partida.

`npm run e2e` verifica a resposta a luzes e sombras em uma cena controlada e alterna o tratamento dentro de cada jogo. As leituras de pixels pertencem apenas aos testes.

### Controle do jogador na API 1.6

- `capture(canvas)` solicita entrada direta, tenta a captura convencional se a opção for incompatível e evita requisições concorrentes.
- `lookInput(canvas, active, rotate, {edgeTurn: false})` entrega radianos de deslocamento sem multiplicar pelo tempo. Aplicações que desejem ler eixos contínuos nas bordas podem habilitar `edgeTurn` e consultar `x` e `y`. Chame `reset()` em mudanças de controle e `dispose()` ao desmontar.
- `rotateView(view, dx, dy, minPitch, maxPitch)` acumula `yaw` e limita `pitch` no próprio objeto. Os limites padrão são −1,49 e 1,49 rad.
- `moveRelative(body, strafe, forward, speed, response, dt)` ajusta `vx` e `vz` conforme `body.yaw`. A velocidade é dada em m/s, a resposta em s⁻¹ e o passo em segundos. A aplicação ainda resolve colisões e deslocamentos externos.
- `followHeading(current, target, dt)` devolve um ângulo de apresentação. Os dois ângulos devem usar a mesma convenção contínua. Use `turn` para calcular o menor arco entre direções independentes.

Veja o [contrato de controle e os critérios de aceitação](controle-do-jogador.md).

### Locomoção compartilhada na API 1.8

Em `@travessia/engine/humans`, cada ator tem um `Gait` e um `footPlacement(bones)` criado na pose de referência de `humanRig`. O jogo escolhe as ações e fornece os obstáculos e a superfície.

1. Chame `gait.update(dt, body, scale, heading)` com segundos, posição XZ em metros, `moving` em m/s, `travel` e orientação do corpo em radianos. Se retornar verdadeiro, descarte os apoios anteriores com `feet.reset()`. Faça o mesmo ao saltar ou trocar de superfície.
2. Use `gait.weight(id)` para misturar idle, walk e run. Sincronize os clipes pela mesma fração `gait.phase`. Os ciclos atuais começam pelo calcanhar esquerdo.
3. Chame `feet.restore()` antes do mixer e `feet.save()` logo depois. Aplique `feet.balance(gait, gain)` e depois `feet.place(floor, gait, {scale})`. O ajuste preserva o comprimento dos ossos e limita o alcance da perna em degraus altos.
4. Em um piso rígido móvel, forneça a matriz mundial atualizada em `frame` e defina `floor(x,z)` nas coordenadas desse piso. No Titanic, `gait=null` mantém os dois apoios após o embarque. Durante a natação o jogo usa apenas os clipes aquáticos.

### Tronco, braços e mãos na API 1.9

Crie `upperBody(bones)` na pose de referência de `humanRig`. A cada quadro, use `restore()` antes do mixer e `save()` depois. Aplique o equilíbrio dos pés antes de animar a parte superior.

- `look(dt, yaw, pitch, gain)` recebe segundos e ângulos locais em radianos. O modelo olha para +Z, com yaw positivo para +X e pitch positivo para cima. A cabeça responde antes da coluna. A rotação perde força na região atrás do corpo.
- `sway(time, gait, gain)` adiciona respiração e contrapeso à passada. Reduza o ganho para priorizar gestos e golpes.
- Para um objeto conduzido pela mão, alinhe o centro do cabo a `palmOffset(side, radius)` no espaço do punho. Para uma alça externa de 16 mm de raio, use `reach(side, point, quaternion, gain)` com centro da pega e orientação desejada do punho em coordenadas mundiais. A cadeia de dois ossos limita o alcance sem alongar o braço.
- Aplique `grip(side, gain, radius)` com lado l ou r e raio em metros. A pose dos dedos interpola entre cabos de 16 e 26 mm. O jogo define alvos e pesos. Não há simulação de colisão individual das falanges.

### Núcleo de simulação

`createWorld(systems, { onEntity })` não depende de subsistemas. O mundo guarda referências aos dados que o jogo possui. Cada `create(value)` entrega um identificador imutável, válido por referência somente naquele mundo. O número local é diagnóstico. A gravação do jogo continua usando os próprios IDs. `get(entity)` consulta o valor, `remove(entity)` informa se houve remoção. O observador opcional recebe de forma síncrona `{type: 'created' | 'removed', entity, value}` após a alteração.

```js
import { createWorld } from '@travessia/engine'
const position = { x: 0 }
const world = createWorld([{ step(dt) { position.x += 2 * dt } }])
const handle = world.create(position)
world.step(1 / 30) // dois passos de 1/60 s
world.remove(handle)
world.dispose()
```

O mundo limita cada avanço a 120 ms e executa sistemas na ordem declarada. Cada sistema recebe `step(dt, world)`. Retornar falso interrompe o lote e descarta o saldo. `pause()` descarta o saldo, `pause(false)` retoma. O descarte remove entidades e encerra sistemas em ordem inversa, uma vez. Não compartilhe sistemas com estado entre mundos. O motor não impõe armazenamento por componentes ou barramento de mensagens.

`createLoop` e `mount` aceitam a chamada `step` da API 1 ou uma lista `systems`. O adaptador controla a pausa via `prepare`, apresenta inclusive menus e encerra a aplicação após os sistemas. Divina Comédia mantém a API original. Titanic compõe câmera e simulação. Execute `node tools/benchmark-loop.mjs` para comparar o custo de simulação por passo sem renderização.

[Streaming de setores e renderização adaptativa](WORLD.md)

## Habilidades e ações contínuas

O motor exporta `AbilityBook` e `Channel` de `@travessia/engine`. As definições e o perfil pertencem ao jogo. Cada definição contém `ranks` em ordem crescente, com `cost`, `cooldown` em segundos e os parâmetros que a aplicação interpretar. Um livro por personagem recebe o perfil serializável com `ranks`, `points` e `rewards`. Nível zero indica uma habilidade bloqueada. A aplicação decide quando chamar `unlock(id)`, `reward(chave, quantidade)` e `improve(id)`. Repetir a mesma chave de recompensa não duplica o saldo.

`cast(id, tempoDeSimulação, recursoDisponível, aplicar)` só inicia a recarga se a habilidade estiver liberada, houver saldo e o efeito retornar verdadeiro. A aplicação desconta o custo da especificação retornada. O retorno nulo indica rejeição. `remaining(id, tempoDeSimulação)` alimenta o HUD. Recargas e canais são transitórios e ficam suspensos ao pausar a simulação.

`channel.update(alvo, dt, duração)` retorna uma fração até 1. Passe o mesmo alvo enquanto a condição persistir e nulo na interrupção. Trocar de alvo reinicia o intervalo. A aplicação confirma o efeito quando a fração chega a 1 e encerra o canal. [Exemplo de uso em uma campanha](../games/divina-comedia/src/provas.js).

## Iluminação indireta experimental

A opção `?gi=1` ativa sondas locais na Divina Comédia e no Titanic. Para comparar, reabra o mesmo HTML sem esse parâmetro. Consulte [o contrato, as imagens e os limites da validação](gi/README.md).

### Prática automática opcional

Uma habilidade pode declarar `practice: [8, 24]` para níveis 1→2 e 2→3. O número de limiares deve corresponder aos ranks menos um, com inteiros positivos limitados. `castTracked` usa a mesma política de recursos/recarga de `cast`, devolvendo um token transitório e o snapshot do rank aceito. Apenas após um efeito real confirmado pelo host, `recordPractice(token)` consome o token uma única vez; múltiplos alvos nunca concedem múltiplos avanços. A implementação do jogo não deve contabilizar tentativas, erro ou ações rejeitadas. Retorna progresso ou transição `{id, from, to}`, para persistência e apresentação sem alterar a ação que já foi resolvida. Não infere prática a partir de contadores globais antigos. `profile.practice` é aditivo; ranks, pontos e recompensas existentes permanecem intactos. O jogo pode usar o mesmo livro sem prática automática e manter a política anterior.

### Coherent regional weather fronts

The optional meteorology profile `frontProfile:"coherent-v1"` makes
two-dimensional low-pressure systems dominate a weaker, slower spatial
wave, and correlates humidity on the same broad scale. It shares the
existing 32×32 grid, four-Hz update, advection, wind and interpolation
contracts. The original profile remains the generic default. A regional front may cover much of a
chapter or leave it dry, but actual wet and dry regions coexist where a
front edge crosses the world. No observer-dependent weather switch, added
texture, new simulation or changed forced weather modes.

### Macro-scale air masses

The optional `air-mass-v2` front profile replaces the dominant spatial
sine with seeded, advected two-dimensional pressure systems of 180 m
nominal scale, plus correlated broad humidity and temperature variation.
Normal Divina authors the existing 32×32 wind/sky snapshots at 26 m spacing
(806 m between outer sample centers, versus 310 m before); 260 m chapter
origins remain aligned. Moisture cells remain 10 m and sample the same
weather through the aligned lattice adapter. The same field image continues
to feed sky, water and all existing material, smoke, vegetation and rain
consumers, with no extra texture or pass. Far sky outside the resident field
still falls back to the existing authored envelope; this is not a global
weather simulation.

`worldClimate(...,{spatial:{frontProfile:"air-mass-v2",...}})` uses a 3×
automatic weather interval (about 90–108 s) and smooth proportional transitions.
The existing absolute meteorological time and seed drive both spatial
advection and the automatic envelope/wind strength across chapter boundaries.
Solar time, explicit authored/manual modes, and the existing lightning
pulse remain on their original clock. The historical non-spatial `update(t)`
contract is unchanged; macro spatial callers use the explicit automatic
time method of the existing clock. Saves retain their existing clock
checkpoint and global field time, without serializing a second field.

This is deliberately a stylized, deterministic approximation of air-mass
transport, not numerical weather prediction: [NOAA Air Masses](https://www.noaa.gov/jetstream/synoptic/air-masses),
[NOAA Synoptic Meteorology](https://noaa.gov/jetstream-synoptic-large-scale-meteorology),
[ECMWF atmospheric advection](https://www.ecmwf.int/en/newsletter/173/earth-system-science/new-way-computing-semi-lagrangian-advection-ifs).
The referenced physical processes motivate spatial coherence and transport;
the implementation retains an analytic advected field rather than solving
the governing atmospheric equations.
