# Veredas · jornada de integração

Seed 4172 no HTML offline. A nova branch parte da #418 e incorpora a main até `701bd8b` (#421). A gravação usa somente teclado e ponteiro. A ponte compilada com `--test` observa estado, altura de contato, projeção de tela e métricas. A distribuição não inclui poderes de edição de save, avanço de relógio ou concessão de recursos.

| Integridade | Superfície dual | Seleção |
| --- | --- | --- |
| ![Mochila após escavação](step-1.jpg) | ![Volume escavado](step-2.jpg) | ![Cubo do lote](step-3.jpg) |

| Construção dentro da partida | Fazenda ao voltar da outra margem |
| --- | --- |
| ![Prévia modular e custo](step-4.jpg) | ![Casa e trigo maduro](step-5.jpg) |

| Antes da escavação | Depois da escavação | Reabertura |
| --- | --- | --- |
| ![Prévia da terra](antes.jpg) | ![Retirada confirmada](depois.jpg) | ![Casa e trigo no save](reaberto.jpg) |

## Observações da campanha

O [registro do percurso](route.json) contém os ticks, as coordenadas, a residência da região inicial, o contato do terreno, as identidades de matéria, as peças e a produção. A imagem da quarta etapa mostra o módulo individual e a quinta usa uma área de quatro módulos.

A personagem partiu sem ferramentas. Depois da coleta e da oficina, retirou uma rocha e devolveu o mesmo lote. O registro de deltas voltou a zero. O contato em x = 3 m, z = 5,25 m passou de 3,429485 m para 2,615466 m após a escavação seguinte. O jogo conservou a carga de terra.

A coleta de dois carvalhos rendeu oito toras. A oficina produziu 16 tábuas. A planta retangular de 3 × 3 m consumiu as 16. Desfazer devolveu as 16 e refazer consumiu as mesmas tábuas. A gravação mostra a planta ortográfica, a vista sem cobertura e o retorno à caminhada.

Na margem oposta, x = 18,88 m, a página 0,0 estava ausente. A personagem voltou a pé. A altura de contato coincidiu exatamente na volta e na reabertura. A planta persistente, as duas árvores ausentes e o inventário foram conferidos. O trigo passou de 52,43% na captura distante a 77,43% na volta. A personagem salvou o trigo maduro e fez a colheita após recarregar. O save desse ponto mediu 2.937 bytes.

## Umidade e produção

No [ensaio no navegador](climate.json), os dois canteiros de terra receberam o mesmo trigo na mesma janela do relógio, sem chuva. As duas semeaduras e uma rega acionaram os botões da campanha no mesmo turno do navegador. Aos dez segundos, o trigo sem rega havia crescido 10,91% e o irrigado, 93,66%. As reservas normalizadas eram 17,69% e 39,54%. A idade foi idêntica.

O ensaio de código repete a comparação na mesma coordenada, com a mesma seed e o mesmo tick de início. A única diferença entre os dois tratamentos é a reserva após a irrigação. O trigo sem rega produziu uma unidade aos 117 s e o irrigado produziu quatro aos 11 s. Na areia, a mesma planta irrigada atingiu 36,03% aos dez segundos. Na seed 18, o campo chuvoso elevou a reserva para 89,58%. A colheita lê a qualidade acumulada ao longo do tempo. O coeficiente de umidade altera o crescimento por meio do armazenamento regional.

## Custódia, malha e edição

- `@travessia/engine/voxel-world` aceita `mesher: 'dual'` nas opções de `createVoxelField`, `createVoxelPages` e `createVoxelScene`. O padrão compartilhado continua `tetra`. O worker conserva a escolha por geração. A identidade persistida inclui parâmetros mecânicos e gerador, sem acoplar os lotes à triangulação.
- A célula dual agrupa interseções por conectividade nas faces. O QEF regularizado usa pontos Hermite e normais da densidade. Em faces alternadas, os arcos compartilham a decisão sobre o canto sólido. Um vértice adicional por arco evita arestas com quatro incidências quando os ramos se encontram do outro lado. A orientação vem do sinal da aresta primal, com triangulação por leque se as duas diagonais forem ruins.
- A propriedade da face é determinada pela origem da aresta em intervalo semiaberto. Os vizinhos são amostrados no halo, com conversão a float após o deslocamento global. A redução do LOD bloqueia bordas abertas. O Veredas envia os mesmos índices e posições da região próxima ao renderizador e ao Rapier. Somente a representação distante dispensa colisão.
- `raycastVoxel` lê a interseção, a normal e, na malha dual, o endereço discreto do sólido. `selectVoxel` retorna a revisão, o volume, a região, o alcance, a identidade de origem e a decisão por lote. A operação de depósito escolhe o lado livre da face. O pincel de rampa opera sobre três colunas, com uma, duas e três células. Trata-se de uma rampa escalonada. A seleção por tetraedros infere a coluna exposta da interseção.
- `prepareVoxelSelection` reconfere o alvo. `prepareBatch` limita o lote a 16 células distintas. O jogo prepara uma malha por página afetada, efetua a troca reversível dos colisores e grava um snapshot único. Os testes injetam erro de sincronização nativa e de armazenamento, inclusive num lote inteiro. A câmera pode usar `terrainSweep` diretamente contra o Rapier.
- Os 256 padrões binários de oito cantos em vizinhança fechada foram verificados por área de triângulo, incidências orientadas e conexão do leque em cada vértice. Os demais testes cobrem SDF, morro, vala, diagonal, três retiradas em profundidade, apoio da cápsula, LOD misto, fronteira negativa, descarregamento e reabertura. A tolerância entre altura da malha e contato é de 0,015 m. Não há homologação universal de topologia ou desempenho em GPU dedicada.

## Autoria de planta compartilhada

`@travessia/engine/floor-plan` usa `createFloorPlan({grid,storey,seed})` e `floorSession(doc)`. A grade admite módulos de 1,5 a 4 m e altura de pavimento de 2,15 a 3,2 m. O limite do contrato é de 4.096 peças e oito níveis. O editor da fazenda oferece dois. `editFloorPlan(session,command,env)` devolve uma proposta pura com `added`, `removed` e nova sessão. O consumidor fornece a altura de apoio e o veto de ocupantes ou regras da campanha. O resultado só é adotado depois da admissão econômica e da sincronização física. O save contém o documento, sem malhas, objetos Three, histórico ou identificadores do Rapier. O histórico da sessão admite 32 operações.

O encaixe de parede é compartilhado pelos dois pisos vizinhos. A validação verifica a exclusividade das peças, a continuidade da cota, os apoios dos pavimentos, a área da escada e os vãos. A fundação amostra nove pontos por módulo, nivela o conjunto e estende o embasamento abaixo do ponto mais baixo. A estrutura utiliza as dimensões, os materiais, a geometria e as caixas físicas do catálogo. A cobertura é modular, a porta é um vão permanentemente aberto e a janela tem painel fixo. O apoio é uma regra geométrica. Não há cálculo de resistência estrutural nem carga de ruptura. O teste de campanha verifica obstrução da parede e passagem pela porta na colocação, na volta e na reabertura. A cápsula caminha pela porta sobre o piso nativo com erro de apoio inferior a 1 cm e é bloqueada pela parede lateral. O teste verifica também falha de gravação, refit e rejeição de fundação adulterada.

## Medições

Chromium 141, Linux, WebGL via ANGLE e SwiftShader, 1.100 × 700. Os dados de cada etapa estão nos JSON correspondentes. A quinta etapa inclui screencast e uma carga de trabalho mais longa. São observações da partida, sem isolar ganho causal de FPS. O equipamento aqui não mede a Intel Arc. A meta de 30 FPS permanece sem homologação.

| Etapa | FPS médio | Quadro p50 / p95 / p99 (ms) | Heap JS (MiB) | Triângulos p50 | Chamadas p50 | Geração regional p50 / p95 / p99 (ms) | Remalha local p50 / p95 / p99 (ms) |
| --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| [1. Integridade](step-1.json) | 3,95 | 249,9 / 299,9 / 350 | 34,2 | 156.384 | 302 | 18 / 59,9 / 61,5 | 18,1 / 21,9 / 21,9 |
| [2. Dual](step-2.json) | 3,54 | 266,7 / 333,4 / 450 | 45,0 | 145.008 | 301 | 8,7 / 15,6 / 15,8 | 7,4 / 10,3 / 10,3 |
| [3. Seleção](step-3.json) | 4,13 | 233,3 / 283,3 / 383,3 | 38,0 | 145.008 | 301 | 6,8 / 12,5 / 21,1 | 5,7 / 8,8 / 8,8 |
| [4. Construção](step-4.json) | 3,61 | 250,1 / 383,3 / 550 | 38,4 | 145.184 | 306 | 8,4 / 12,6 / 18,8 | 5,5 / 8,3 / 8,3 |
| [5. Jornada](step-5.json) | 3,30 | 233,4 / 566,6 / 1.216,6 | 31,2 | 139.052 | 309 | 5,8 / 11,0 / 23,5 | 6,7 / 24,5 / 24,5 |

A amostra da jornada contém 561 quadros até o save. CPU p50/p95/p99 de 5,7 / 22,1 / 78,3 ms, medidas pela duração do trabalho JS e submissão do quadro. O navegador não retornou amostras válidas de temporização GPU. A soma dos RSS dos processos do navegador foi 580.661.248 bytes e pode contar páginas compartilhadas mais de uma vez. O tempo de malha é por região, exclui o custo de gravar e de apresentar o quadro. Houve duas amostras de remalha em cada uma das quatro primeiras etapas e 10 na quinta.

| Regiões | Intactas | Uma retirada por região |
| ---: | ---: | ---: |
| 0 | 1.506 B | 1.506 B |
| 10 | 1.506 B | 1.794 B |
| 100 | 1.506 B | 4.672 B |

O [ensaio de residência](residency.json) mantém pose e relógio fixos, gera páginas pelo agendador real e reabre cada snapshot. Pico observado de 25 páginas, nove malhas físicas e 12 fontes em cache. O núcleo inicial teve 260 triângulos próximos e 180 distantes. A jornada no navegador faz o deslocamento com o controle da personagem.

Para reproduzir cada uma das primeiras quatro capturas, use o commit indicado, gere o HTML de teste e execute `node games/veredas/tests/proof.mjs N` com o número correspondente. Para a quinta use `node games/veredas/tests/journey.mjs` com `VEREDAS_PROOF` em uma pasta temporária e, se desejar, `VEREDAS_VIDEO=1`. O vídeo de revisão acelera em quatro vezes os timestamps das imagens do navegador. Os capítulos identificam a escavação, a planta, a travessia, a persistência e a colheita.

## Regressão local

- `npm test` passou em 1.591 testes. `npm run test:veredas` passou em 85, com o worker, o catálogo e os testes do jogo. A travessia física pela porta e a reabertura com o extrator alternativo também foram exercitadas em `house.test.mjs`.
- `npm run build` gerou Divina, Titanic, Veredas e Studio. O teste do galpão conferiu o snapshot de disco antes do primeiro quadro e a evolução exata de todos os campos de cada canteiro no relógio reaberto.
- As jornadas individuais de Divina e Titanic passaram em Chromium na integração com `456aa45`, antes da sincronização final de tochas. O HTML de produção do Veredas permaneceu idêntico nessa sincronização. A execução isolada da Divina concluiu os combates, perfis, clima, rio, atlas, troca de seed, câmeras e as duas sequências de evolução. O teste do Titanic completou o resgate e a atracação com nove pessoas.
- `npm run e2e` parou no teste de VFX do Studio em `tools/studio-vfx-browser.mjs` aguardando por 90 s a mensagem `Invalid VFX version`. A mesma linha expirou na reprodução de controle extraída da main `456aa45`, com build próprio. O teste envia versão 2 para um compilador que já trata essa versão. A asserção e o código VFX foram preservados. Não há aprovação integral da suíte de navegador.
