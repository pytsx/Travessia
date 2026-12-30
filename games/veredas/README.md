# Veredas

Sandbox para teclado e mouse. Na raiz, use `npm ci` e `node tools/build.mjs veredas`.
Abra `dist/veredas.html`. O HTML é autocontido. A seed padrão é 4172. Use `?seed=18` após `.html` para abrir outro vale.
O mapa aceita outras seeds inteiras de 32 bits. Cada propriedade ocupa um
slot próprio no armazenamento local do navegador. Trocar de navegador,
origem ou pasta pode mudar o acesso a arquivos locais. O tempo avança
em passos da simulação aberta. Fechar o jogo pausa o vale.

## Um caminho possível

- Caminhe com WASD. Shift acelera, Espaço pula e a roda muda o zoom. Clique nas etiquetas ou pressione E para recolher. Não há material nem ferramenta inicial.
- Abra a mochila com I. Separe três galhos e quatro pedras para fabricar as três ferramentas. Use o machado num carvalho, a picareta na rocha e a enxada na terra. O leito do rio tem areia.
- Clique para escavar. Escolha uma carga na mochila e clique em outra coluna para depositá-la. A mesma operação devolve a célula à origem se o espaço estiver livre. O jogador não pode preencher a própria cápsula nem remover o apoio de uma construção.
- Prepare terra livre com 6 e semeie clicando no canteiro. Encha o cantil na margem com R. Clique na plantação para regar ou colher quando madura. O mapa M mostra a precipitação e os índices meteorológicos do campo espacial.
- Na oficina, transforme toras em tábuas. Quatro tábuas e uma unidade de trigo pagam o galpão. Também é possível construir cercas antes da primeira colheita. Escolha a receita e clique num espaço plano. Esc fecha os painéis.

## Integração e limites

| Contrato da Travessia | Uso no jogo |
| --- | --- |
| `defineGame`, `fixedStep`, `Display`, `humanCharacter` | Aplicação independente. A personagem usa locomoção terrestre, sem depender do controlador experimental. |
| `noise`, `bakeVoxelHeightfieldSource`, `voxelCellRecipe`, `worldStream` | Coordenadas globais, regiões de 6 m com 8 células por lado, uma coroa de amostras ao redor do núcleo. A posição do rio depende apenas da seed e da coordenada global. |
| `cellField`, `refineCellEdges`, `voxelGeometry`, `reduceVoxelFarMesh` | O campo canônico usa tetraedros e refinamento local de arestas. A coroa externa usa a redução de malha da engine. A projeção de página descarta a saia da fonte fechada e preserva as normais na borda do núcleo. |
| `characterWorld` e Rapier | Triângulos próximos alimentam a malha e a colisão. A cápsula só avança quando seu apoio tem residência. Trocas preparam primeiro os novos colisores. |
| `contactStimulus`, `materialResponse`, `materialEditWork` | Contato nativo com terreno ou cilindro do tronco. A resistência, o trabalho volumétrico, a dureza relativa e a aresta determinam a admissão. São parâmetros de jogo. Uma ação representa trabalho agregado. |
| `surfacePool`, catálogo de vegetação e `buildArchitecture` | Materiais PBR, variantes procedurais de carvalho, arquitetura e colisores derivados do mesmo documento. A mistura de cor não altera o ID mecânico. |
| `climate`, `spatialClimate`, `regionalClimateSource`, `createRegionalMaterialState` | Uma linha de tempo em ticks. A grade alinhada pode ser reamostrada em qualquer região. A chuva altera a reserva normalizada. O cultivo lê a reserva, a temperatura relativa e a aptidão do solo. |

A extensão optativa `createVoxelPages` projeta a custódia existente em
endereços globais. Não guarda a receita amostrada no save. Ao abrir,
cada identidade deslocada precisa ocorrer exatamente uma vez no terreno
ou em transporte. Receitas e estoques são reconciliados com as coletas,
os custos das ferramentas, os canteiros, as colheitas e as construções.
É uma verificação de consistência de jogo local, sem servidor autoritativo.

O orçamento comporta 25 regiões visuais, nove próximas com colisão, uma
carga agendada por vez e 12 fontes em cache. O limite global de 4.096
registros de matéria inclui reservas de depósito. A extensão herda o
limite de revisão da engine. O mundo tem fronteira a 50 km por eixo.
A edição é por coluna exposta com camada de base protegida. A carga é um
lote discreto de 0,421875 m³. Não há simulação da força de transporte da
personagem. O carvalho é uma entidade removível, com aproveitamento de
toras inteiras pelo volume de seu colisor. Não há queda ou fratura dinâmica
de galhos. O rio tem superfície animada e é uma fonte de irrigação. Não há
escoamento hidráulico após escavação.

O piloto de Dual Contouring com QEF em `tools/voxel-cells/dual.mjs` é uma
comparação offline. A própria auditoria em `docs/voxel-cells/README.md`
registra arestas não manifold e ausência de integração nativa. O benchmark
executa o piloto e o extrator efetivo sobre a mesma fonte fechada.
Não se reivindica Transvoxel, octree ou Dual Contouring em produção.

O trigo é a primeira cultura. Cada canteiro irrigável guarda a umidade
de uma célula regional e o último tick. Canteiros plantados são integrados
em intervalos de um segundo, com o histórico do campo nas mesmas coordenadas.
Só as regiões residentes são percorridas. Na reentrada, a evolução para
quando a espiga amadurece. Canteiros vazios usam a relaxação de célula
dormente ao serem reutilizados. Não há avanço por relógio de parede nem
bônus de produção condicionado a uma flag de chuva.

## Autoria

Execute `npm run build` e abra as cenas dos jogos no Studio. Veredas usa
o mesmo contrato de documento, histórico, validação, prévia e exportação.
Ajuste seed, clima, posição inicial, duração ideal de crescimento do trigo e recursos
adicionais. O tamanho de cada recurso define a quantidade. Os custos vêm
das receitas em `src/recipes.js` e aparecem para consulta. O Studio não
tem uma grade genérica de edição de receitas. O documento exportado ganha
slot próprio. Na prévia isolada, um navegador que bloqueia o armazenamento
mantém apenas a sessão.

## Reprodução das evidências

```powershell
npm test
npm run build
New-Item -ItemType Directory -Force temp | Out-Null
node games/veredas/tests/budget.mjs temp/budget.json
node tools/build.mjs --test veredas
$env:VEREDAS_PROOF = "temp/prova"
node games/veredas/tests/browser.mjs
node games/veredas/tests/climate-browser.mjs
node tools/build.mjs --test
node tools/build-studio.mjs --test
node games/veredas/tests/studio-browser.mjs
npm run e2e
```

Configure `CHROME_BIN` para o executável local quando necessário.
Com `VEREDAS_VIDEO=1`, o teste também registra JPEGs e timestamps pelo
CDP. Execute a medição de desempenho em outra sessão, sem a captura.
A instrumentação de teste só expõe leituras, projeção de pontos e tempos.
O percurso usa teclado, botões e cliques reais. A ida e volta até a outra
margem passa pela mesma simulação do HTML distribuído.

## Resultados locais da seed 4172

Chrome em Windows, Intel Arc 140T, ANGLE D3D11, 1366 × 768. As medições
são de uma execução sem screencast. O percurso ainda inclui capturas PNG
e as ações da interface. O vídeo usa uma execução separada.

| Indicador | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| FPS instantâneo | 59,88 | 60,61 | 60,98 |
| Tempo de quadro (ms) | 16,70 | 33,20 | 33,60 |
| CPU no quadro (ms) | 6,20 | 11,30 | 19,40 |
| GPU por consulta WebGL (ms) | 3,22 | 4,92 | 5,57 |
| Chamadas de desenho | 316 | 348 | 354 |
| Triângulos | 155.294 | 157.860 | 160.174 |
| Tempo de quadro em deslocamento (ms) | 16,70 | 33,40 | 50,00 |
| CPU em deslocamento (ms) | 7,00 | 15,00 | 26,30 |
| GPU em deslocamento (ms) | 4,13 | 5,21 | 6,57 |
| Chamadas em deslocamento | 291 | 354 | 354 |
| Triângulos em deslocamento | 146.612 | 160.174 | 160.174 |

O ciclo completo teve 1.137 quadros e média de 55,37 FPS. A travessia
de ida e volta teve 339 quadros e média de 50,60 FPS. Os percentis de
FPS são de frequências instantâneas. Os percentis altos de duração de
quadro mostram os engasgos. Os tempos de CPU e GPU podem se sobrepor.
O heap JS informado pelo navegador no fim do ciclo foi 75.469.179 bytes.
Em outra execução, o Windows informou 919.875.584 bytes (877,3 MiB)
na soma dos conjuntos de trabalho dos processos da instância do Chrome.
Essa leitura inclui o navegador e pode contar páginas compartilhadas
mais de uma vez. O valor não representa memória exclusiva do jogo.

| Regiões visitadas | Sem edição | Uma carga retirada por região |
| ---: | ---: | ---: |
| 0 | 226 B | 226 B |
| 10 | 226 B | 514 B |
| 100 | 226 B | 3.392 B |

Tamanhos do JSON em UTF-8. O ensaio de volume fixa a pose e o relógio
para isolar o histórico das regiões. O limite observado foi de 25 regiões,
nove com colisão e 12 fontes. Na amostra central, o LOD reduziu 1.032
triângulos para 636. Na fonte fechada, o piloto QEF gerou 3.152 triângulos
e o extrator nativo gerou 11.676. Estes totais medem tesselação, sem
estabelecer equivalência topológica.

- Em [cycle.json](evidence/cycle.json), o contato em (3, 5,25) desceu de 3,431 m a 2,581 m após escavar. O evento `outra-margem` registra a ausência da região inicial. Tanto a volta quanto a reabertura preservaram a altura e a ausência do carvalho. O estado reaberto mediu 702 B.
- Em [climate.json](evidence/climate.json), os dois canteiros receberam o mesmo trigo na mesma janela de simulação, em terra e sem chuva. Aos dez segundos, a planta sem rega atingiu 10,32% e a irrigada, 92,06%. As reservas de água ficaram em 17,48% e 39,75%. São índices normalizados.
- O teste determinístico fixa também a coordenada de ambos os tratamentos. Aos dez segundos, obteve 9,99% e 94,81%. O trigo sem rega produziu uma unidade aos 117 s, o irrigado produziu quatro aos 11 s. Na areia irrigada, o crescimento foi 36,03% aos dez segundos. Na seed 18, o campo chuvoso levou o reservatório a 91,04%.
- [budget.json](evidence/budget.json) registra as seis medições de persistência e os contadores de malha. O teste de borda também compara os vértices de regiões negativas em níveis de detalhe distintos.

## Quadros da partida gravada

| Antes da retirada | Depois da retirada | Propriedade reaberta |
| --- | --- | --- |
| ![Antes](evidence/antes.jpg) | ![Depois](evidence/depois.jpg) | ![Reabertura](evidence/reaberto.jpg) |
