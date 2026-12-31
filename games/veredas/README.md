# Veredas

Sandbox para teclado e mouse. Na raiz, use `npm ci` e `node tools/build.mjs veredas`.
Abra `dist/veredas.html`. O HTML é autocontido. A seed padrão é 4172. Veredas seleciona o Dual Contouring experimental. Acrescente `?mesher=tetra` para escolher Marching Tetrahedra com a mesma custódia de matéria. Use `?seed=18` após `.html` para abrir outro vale.
O mapa aceita outras seeds inteiras de 32 bits. Cada propriedade ocupa um
slot próprio no armazenamento local do navegador. Trocar de navegador,
origem ou pasta pode mudar o acesso a arquivos locais. O tempo avança
em passos da simulação aberta. Fechar o jogo pausa o vale.

## Um caminho possível

- Caminhe com WASD. Shift acelera, Espaço pula e a roda muda o zoom. Clique nas etiquetas ou pressione E para recolher. Não há material nem ferramenta inicial.
- Abra a mochila com I. Separe três galhos e quatro pedras para fabricar as três ferramentas. Use o machado num carvalho, a picareta na rocha e a enxada na terra. O leito do rio tem areia.
- O cubo âmbar indica escavação, o verde-água indica depósito e o vermelho indica impedimento. Na paleta à esquerda, escolha uma célula, uma vala de três ou uma rampa de seis. Aguarde a prévia do lote inteiro antes de confirmar. Se a seleção mudar, confira os cubos atualizados e clique de novo.
- Escolha uma carga na mochila para depositá-la. A mesma operação devolve a célula à origem se o espaço estiver livre. O jogador não pode preencher a própria cápsula nem remover o apoio de uma construção.
- Prepare terra livre com 6 e semeie clicando no canteiro. Encha o cantil na margem com R. Clique na plantação para regar ou colher quando madura. O mapa M mostra a precipitação e os índices meteorológicos do campo espacial.
- Na oficina, transforme toras em tábuas. Quatro tábuas e uma unidade de trigo pagam o galpão. Também é possível construir cercas antes da primeira colheita. Escolha a receita e clique num espaço plano. Esc fecha os painéis.

## Construção na partida

- Use **V** para alternar a câmera. Em terceira pessoa, o telhado e as paredes que separam a câmera da personagem somem por dentro. Do lado de fora, quando a construção encobre a personagem, apenas o piso e a fundação térrea permanecem para marcar a planta; paredes, telhado, escadas internas e pavimento superior ficam ocultos até a visão desobstruir. A colisão continua ativa. Cercas e árvores continuam visíveis.

- Use **V** para alternar entre a visão próxima da personagem e a visão alta. Arraste com o botão direito para orbitar. A roda ajusta o zoom.
- Abra **Planta** com **B**. A câmera permite deslocamento local por WASD, rotação e vista ortográfica. A personagem conserva a posição e a gravidade. **B** ou **Esc** retorna à partida.
- Arraste **Casa** para desenhar um retângulo com piso, fundação, porta aberta, janela, paredes e telhado. Um quadrado de 3 × 3 m usa 16 tábuas. Na seed 4172, recolha os recursos soltos e corte o carvalho inicial e o da margem oeste. Transforme oito toras em tábuas. Limpe as duas pedras a oeste antes de traçar a casa junto à origem.
- Para desenhar uma planta livre, arraste **Piso**, depois **Parede**. **R** gira a direção do traço. Use **Porta** ou **Janela** no mesmo encaixe de uma parede para substituí-la. A unidade de custo é uma tábua por peça, incluindo o piso com embasamento. Remoções devolvem a tábua. A contagem é conferida na reabertura.
- **Cobertura** controla a visibilidade. Para subir, remova o telhado onde entrará o próximo piso. Reserve duas células alinhadas sem cobertura ou laje superior para a escada. Troque de pavimento para criar a chegada ao lado do vão. Remova peças dependentes antes dos apoios. Desfaça e refaça na sessão com os botões ou Ctrl+Z / Ctrl+Y.
- A ferramenta de construção trabalha a até 6 m do corpo. O editor rejeita apoios ausentes, terrenos alagados ou inclinados demais, o espaço do personagem, vegetação, materiais soltos, plantações e sobreposição de peças. A grade do Veredas usa módulos de 1,5 m e pavimentos de 2,4 m. O jogo libera térreo e segundo pavimento.

## Integração e limites

| Contrato da Travessia | Uso no jogo |
| --- | --- |
| `defineGame`, `fixedStep`, `Display`, `humanCharacter` | Aplicação independente. A personagem usa locomoção terrestre, sem depender do controlador experimental. |
| `noise`, `bakeVoxelHeightfieldSource`, `voxelCellRecipe`, `worldStream` | Coordenadas globais, regiões de 6 m com 8 células por lado, uma coroa de amostras ao redor do núcleo. A posição do rio depende apenas da seed e da coordenada global. |
| `cellField`, `refineCellEdges`, `voxelGeometry`, `reduceVoxelFarMesh` | O campo canônico é independente do extrator. A opção dual usa amostras Hermite, QEF e um vértice por componente da célula. A coroa externa usa a redução de malha da engine. A projeção de página descarta a saia da fonte fechada e preserva as normais na borda do núcleo. |
| `characterWorld` e Rapier | Triângulos próximos alimentam a malha e a colisão. A cápsula só avança quando seu apoio tem residência. Trocas preparam primeiro os novos colisores. |
| `contactStimulus`, `materialResponse`, `materialEditWork` | Contato nativo com terreno ou cilindro do tronco. A resistência, o trabalho volumétrico, a dureza relativa e a aresta determinam a admissão. São parâmetros de jogo. Uma ação representa trabalho agregado. |
| `surfacePool`, catálogo de vegetação e `buildArchitecture` | Materiais PBR, variantes procedurais de carvalho, arquitetura e colisores derivados do mesmo documento. A mistura de cor não altera o ID mecânico. |
| `climate`, `spatialClimate`, `regionalClimateSource`, `createRegionalMaterialState` | Uma linha de tempo em ticks. A grade alinhada pode ser reamostrada em qualquer região. A chuva altera a reserva normalizada. O cultivo lê a reserva, a temperatura relativa e a aptidão do solo. |

O botão de salvar e cada alteração de jogo passam pelo mesmo limite de transação. Falhas de registro físico ou de gravação restauram o inventário, os lotes, a página visível, a malha nativa, os canteiros e o histórico de construção. O armazenamento local guarda a versão 2 em chave própria. O parâmetro `?import=v1` importa uma única vez o slot legado da mesma seed e edição quando o novo slot está vazio. O arquivo antigo fica preservado. O formato antigo não atesta por conta própria a função geradora. Não há importação silenciosa de snapshots avulsos. Em contexto sem acesso a localStorage, o jogo avisa que a sessão é volátil.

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
de galhos. O rio usa `waves` para a superfície e a captação. A chuva usa `rainfall` e o estado espacial do Climatempo. Não há
escoamento hidráulico após escavação.

O extrator compartilhado está em `engine/src/voxel-dual.js`. O estudo
offline permanece como referência. A escolha é explícita por jogo, inclusive
no worker de LOD. Esta versão usa células uniformes e redução conservadora
das bordas. Não há octree adaptativa nem Transvoxel. As máscaras locais
cobertas pelos testes não constituem uma prova para qualquer campo escalar.
A prévia da escavação mostra o lote discreto que muda de custódia.
A superfície interpolada pode curvar-se nos limites e altera a colisão junto com a malha.
A escavação da campanha alcança camadas expostas e preserva a base.

O trigo é a primeira cultura. Cada canteiro irrigável guarda a umidade
de uma célula regional e o último tick. Canteiros plantados são integrados
em intervalos de um segundo, com o histórico do campo nas mesmas coordenadas.
Só as regiões residentes são percorridas. Na reentrada, a evolução usa os intervalos
pendentes da mesma série climática. A reserva continua após o amadurecimento
e a colheita. Nas fases sem crescimento, o cálculo agregado mantém a cauda
de 600 s em resolução de um segundo. Não há avanço por relógio de parede nem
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
npm run test:veredas
npm run build
New-Item -ItemType Directory -Force temp | Out-Null
node games/veredas/tests/budget.mjs temp/budget.json
node tools/build.mjs --test veredas
$env:VEREDAS_PROOF = "temp/prova"
npm run e2e:veredas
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

## Veredas v2 e motor compartilhado

Veja a [revisão da #423](evidence/423/README.md) para os percursos com gravidade, as falhas de troca de região, a confirmação do cubo e as fotos da câmera na casa.

Consulte [os contratos, as medições e as imagens da nova jornada](evidence/v2/README.md). Os dados da primeira entrega permanecem abaixo para rastreabilidade. Foram obtidos em outro equipamento e com outro extrator.

## Histórico da primeira entrega, PR #418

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

## Trabalho físico com ferramentas

Pá e picareta, ao retirar uma única célula de face superior, usam por padrão
a ação corporal de apoio, preparo, golpe e recuperação. A pose e a varredura
nativa do gume usam os mesmos ticks; o material só entra na carga após o
primeiro contato real e a transação autoritativa. Aproxime-se da face,
pare e apoie os pés. Andar, pular, trocar equipamento, perder residência
ou mudar a seleção cancelam antes de consumir matéria. A escavação em
linha, rampa e face vertical continua com o comportamento anterior,
assim como o machado; ainda não usa a nova trajetória corporal.
Provas: `node --import ./tools/test-physics.mjs --test games/veredas/tests/ground-tool*.test.mjs`,
e `node tools/build.mjs --test veredas` seguido de
`node games/veredas/tests/ground-tool-browser.mjs`.


### Cortar um carvalho
O machado usa o mesmo relógio e o mesmo planejador de contato físico da pá/picareta.
Aproxime-se do lado do tronco, pare com os pés apoiados, equipe o machado e use
o ponto visível do carvalho. O alvo fica na superfície lateral na altura de
trabalho do personagem (não no centro da árvore). O gesto de 108 passos fixos
usa o mesmo gume montado que o personagem mostra. Só o primeiro contato
nativo confirmado com aquele tronco, seguido da autorização de material
existente, retira a árvore e concede a madeira. Um golpe que não encontra a
superfície, é bloqueado por outro volume ou é cancelado não rende madeira.
A troca de ferramenta, deslocamento, remoção, streaming ou mudança de
terreno invalida a ação antes do impacto. As operações de solo mantêm seu
contrato; não há mudança nas quantidades de madeira ou nas regras de cultivo.


### Efeitos de contato das ferramentas
O gesto físico e o inventário continuam usando a mesma autoridade. Depois de
um contato nativo **aceito e confirmado atomicamente**, o jogo repassa à
fábrica VFX da engine um recibo imutável com tick, material e ponto de contato.
Terra/areia geram poeira e grãos, pedra usa a receita portátil stone-impact
do catálogo Studio, casca solta pequenas lascas. Não há VFX de contato
antecipado, em prévias, golpes negados, cancelamentos antes do impacto ou
reabertura de save. O emitente visual não aplica dano, altera inventário ou
consulta outra colisão. Uma fábrica por cena, com 4 slots/128 partículas,
relógio de simulação existente e zero desenhos quando vazia.
