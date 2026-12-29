# Travessia · custo do mundo principal

A é a main [f8b3e73](https://github.com/pytsx/Travessia/commit/f8b3e73b6dd34bc1abc99fca142ae4f87afdd668), já com #391, #392, #393 e #394. B é a branch perf/main-world-passes. As diferenças abaixo são exclusivas da rodada 3.

[Vídeo pareado](world-evidence/pareado.mp4) · [Fotos](world-evidence/quadros.jpg) · [CSV por série, passe e resolução](world-evidence/medidas.csv)

## Resultado na campanha

Na Selva e no Jardim, a câmera principal enviou **190.059 → 172.668 triângulos por quadro** (-9,2%), com 72,02 chamadas. Nos passes em conjunto foram 265.956 → 247.857 triângulos (-6,8%) e 152,9 chamadas. O mundo teve menos triângulos em todos os 432 quadros pareados da campanha, com 7.512.984 triângulos evitados. A economia vem de índices que deixam de ser enviados, instâncias fora da vista e leituras de textura evitadas. A simulação e a densidade visível continuam as mesmas.

O mundo consumiu 74,5% do tempo coberto pelos timers na referência e 73,6% na candidata. O timer médio desse passe foi de 227,73 → 207,67 ms (-8,8%). O quadro sincronizado passou de 333,5 / 534,2 / 649,7 para 315,2 / 511,3 / 568,0 ms em p50 / p95 / p99. A submissão total na CPU passou de 11,4 / 21,6 / 30,3 para 11,9 / 21,4 / 29,9 ms. O p95 de quadro variou -4,3%. São observações de software em duas séries, sem extrapolação para uma placa física.

O timer médio do mundo caiu nas nove trajetórias da campanha nas duas ordens. A maior queda ocorreu em Selva · dia no rio (-15,3%). A menor queda ocorreu em Jardim · água e céu limpo (-3,9%). O p95 do quadro completo subiu em Selva · caminhada sob copas (+6,4%), Selva · margem com chuva (+2,4%), Titanic · céu aberto (+2,3%), Titanic · chuva (+43,3%), Studio · edição com chuva (+11,0%). Cada trajetória tem só 48 medições por lado. Uma mudança de poucos quadros altera a cauda.

O Studio reduziu os triângulos da vista principal em 39,9%. O p95 do quadro no editor variou −19,9% em AB e +29,4% em BA. A redução de geometria se repetiu, o ganho de tempo do editor permanece inconclusivo. No Titanic, ficaram em 70.923 por quadro, com +1,7% no timer do mundo e +3,3% no p95 do quadro. O Titanic usa lotes rígidos e superfície oceânica. As novas opções do terreno e da Cidadela não se aplicam ao barco. Na chuva o p95 variou +58,2% na primeira série e -13,4% na inversa, com +43,3% no conjunto. Não atribuímos ganho ao Titanic.

| Conjunto | N/lado | Triângulos do mundo/q | Δ tri. | Timer mundo/q | Δ timer | CPU mundo/q | Δ quadro p50 | Δ quadro p95 | Δ CPU total p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Selva | 240 | 172.298 → 154.424 | -10,4% | 224,04 → 201,33 | -10,1% | 2,88 → 2,65 | -6,9% | -8,4% | -6,9% |
| Jardim | 192 | 212.262 → 195.474 | -7,9% | 232,35 → 215,59 | -7,2% | 2,79 → 3,29 | -3,0% | -6,8% | +9,5% |
| Campanha | 432 | 190.059 → 172.668 | -9,2% | 227,73 → 207,67 | -8,8% | 2,84 → 2,93 | -5,5% | -4,3% | -0,9% |
| Titanic | 144 | 70.923 | 0,0% | 166,82 → 169,67 | +1,7% | 3,08 → 3,19 | -0,7% | +3,3% | 0,0% |
| Studio | 48 | 34.013 → 20.445 | -39,9% | 73,51 → 71,43 | -2,8% | 0,62 → 0,64 | -3,9% | +11,0% | +17,4% |
| Amostra completa | 624 | 150.563 → 137.479 | -8,7% | 201,81 → 188,42 | -6,6% | 2,72 → 2,81 | -4,5% | -5,5% | -0,5% |

![Selva de dia, Jardim sob copas, Titanic na chuva e Studio no temporal, referência à esquerda](world-evidence/quadros.jpg)

## Como o trabalho foi reduzido

- **Diagnóstico inicial.** Consultas intrusivas por desenho, em oito quadros por cena, destacaram o solo sob as copas da Selva (37.512 triângulos em média no grupo principal) e um grupo de folhas LOD2 (8.880). No Studio, o terreno sozinho enviava 32.768. No Titanic com chuva, a água era o desenho mais caro. Essas consultas alteram o escalonamento e ficaram fora da medição final.
- **Rugosidade no mapa de normais.** Apenas no conjunto privado do solo gerado, o canal alfa livre recebe o byte verde do mapa de rugosidade antes da primeira concessão. Mesma cadeia linear RGBA8, UV, filtros, nível de detalhe, gradientes e resposta à umidade. O shader usa uma única amostra para ler normal e rugosidade por camada, economizando três leituras de textura por fragmento do terreno e mais uma onde há depósito ativo. A receita, os originais em CPU, os mapas públicos e o caminho com conjunto compartilhado foram preservados.
- **Instâncias coloridas.** O seletor de cenário estático passou a aceitar RGB declarado imutável. A Cidadela adere a esse contrato. Cores e transformações acompanham o mesmo índice e a mesma ordem. Cada atributo envia só o intervalo modificado no seu próprio tamanho, incluindo escritas pendentes. Cores mutáveis continuam fora da seleção. A restauração integral mantém a fonte original em CPU, além dos limites e da lista de índices.
- **Relevo entre a câmera e o setor.** A grade contínua e opaca é validada antes da compactação. Depois do frustum, a engine projeta o volume inteiro do setor sobre arestas intermediárias de X ou Z. Todos os vértices do intervalo ampliado precisam ficar acima de todos os raios possíveis. O teste deixa 4 cm de margem vertical e 20% da distância livre até a caixa. Testar uma linha a cada quatro pode deixar passar uma oportunidade, mas nunca pula um vértice da linha usada como prova. Só o solo e as extensões visuais de margem da campanha adotam essa prova.
- **Proteção por vista.** A prova é recalculada na pose atual. Ela exige plano próximo inteiramente acima do solo, grade fixa e material opaco compatível. Fora da grade, com transparência, geometria alterada, transformação incompatível ou evidência insuficiente vale o frustum original. A câmera do reflexo reconsidera todos os setores e restaura a seleção principal. Os índices de luz e as colisões permanecem independentes. Esses solos já não lançavam sombra.
- **Studio.** A grade regular com pelo menos 64 divisões usa os setores existentes de 8×8 células. Há folga para o deslocamento subpixel do pós. A seleção por raio e a colisão do rio usam o índice completo. O custo extra em CPU, para 128×128 células com índices de 16 bits, é de duas cópias de 192 KiB e os limites dos setores. Voxel e terreno carregado por regiões seguem em seus caminhos originais.
- **Limites.** O carregamento inicial valida a topologia e copia os canais uma vez. A prova não cria texturas de profundidade nem novos passes. Continuam ativos os caminhos originais de sombra, HDR, atmosfera, vegetação, transparência, cáusticas, transmissão, reflexos e óptica. O teste cobre as poses e configurações listadas. Outras sementes, resoluções e drivers ainda exigem validação.

## Checagem independente de oclusão

O teste de interseção percorre as células do terreno original ao longo de cada raio e consulta os dois triângulos, com a face frontal. Foram duas seeds por região nas oito regiões da campanha, com 16 poses cada. Em 255 poses a prova ficou ativa e em uma manteve-se o frustum sem oclusão. A amostra de caixas rejeitadas inclui 2.550 do solo e 2.547 das margens. Os 45.873 raios, um para cada canto e um para o centro, encontraram a malha opaca depois do plano próximo e antes de 80,1% da distância até o alvo. O teste cobre setores em todas as direções, inclusive fora da câmera. A condição de descarte no runtime exige a cobertura do intervalo inteiro.

## Experimentos de uma variável

Ensaios curtos na base de desenvolvimento da rodada 2, com 12 pares por intervenção e comparação RGB sem diferença observada. A sequência da Selva à noite usou o resultado de cada etapa como controle da próxima. Os tempos desses pilotos tinham concorrência de outros processos. O critério aqui foi a quantidade de trabalho reproduzível.

| Intervenção | Medida A → B | Decisão |
|---|---:|---|
| Rugosidade com normal | 66 → 62 texturas WebGL, mesmos 173.828 triângulos | manter |
| Relevo oclusor | 173.828 → 161.735 triângulos do mundo | manter |
| Instâncias coloridas | 161.735 → 156.469 | manter |
| Seleção adicional da vegetação por olho | 156.469 → 151.204 | retirar, custo de seleção alto no piloto |
| Oclusão adicional da vegetação | 151.204 → 150.604 | retirar, apenas 600 triângulos além da etapa anterior |
| Setores no Studio, ensaio próprio | 34.013 → 20.445 | manter |

Uma experiência para calcular a espuma a partir da margem mais próxima no Titanic foi retirada. A redução de operações no shader não se traduziu em ganho consistente. A versão final conserva o shader da água da main. Também foram mantidas as geometrias e os níveis de detalhe das árvores.

## Programa do terreno na margem

No navegador, o programa WebGL vinculado da Selva passou de 16 para 12 samplers ativos tanto na variante com luz local quanto fora dela. Os quatro mapas de normais permaneceram ativos. As quatro leituras separadas de rugosidade saíram. A cena a 940×620 preservou o depósito de areia e passou de 68 a 64 texturas. Esse teste abre um perfil da campanha pelo menu e fixa três câmeras após o carregamento. O instante de simulação pode variar entre sessões. Ele não entra nos 656 pares sincronizados nem nos tempos da rodada.

O teste original de areia excedeu o limite de espera ao abrir ambas as versões. O ensaio offline agora desativa o bloqueio do ponteiro e verifica o carregamento a cada 150 ms. A execução conjunta passou com os dois builds. O controle original, anterior à inclusão da areia, continua disponível sem a opção SAND_PACKING.

## Custo da seleção em CPU

Reprodução em Node com as 24 matrizes de cada trajetória da primeira série. Cada lado percorre seis voltas de aquecimento e 24 medidas, alternando a ordem. São 576 amostras por trajetória e lado para as três grades, sem divisão por luz, upload ou desenho. A diferença entre medianas vai de +0,187 a +0,325 ms. O custo existe mesmo quando o timer WebGL cai. O ensaio isolado usa o relevo reconstruído da seed e não substitui a contagem do render real.

| Trajetória | Grade A | Grade B | Δ tri. | CPU A | CPU B | Δ p50 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 35.177 | 21.019 | -40,2% | 0,049 / 0,081 / 0,172 | 0,241 / 0,328 / 0,387 | 0,192 |
| Selva · dia no rio | 35.200 | 21.024 | -40,3% | 0,049 / 0,136 / 0,209 | 0,257 / 0,460 / 1,213 | 0,207 |
| Selva · caminhada sob copas | 41.381 | 31.965 | -22,8% | 0,118 / 0,512 / 2,533 | 0,442 / 1,431 / 4,609 | 0,325 |
| Selva · margem com chuva | 34.731 | 20.421 | -41,2% | 0,072 / 0,173 / 0,251 | 0,268 / 0,468 / 0,617 | 0,196 |
| Selva · tempestade | 34.731 | 20.421 | -41,2% | 0,071 / 0,179 / 0,343 | 0,278 / 0,464 / 0,880 | 0,207 |
| Jardim · água e céu limpo | 34.533 | 19.669 | -43,0% | 0,050 / 0,114 / 0,275 | 0,239 / 0,418 / 1,204 | 0,190 |
| Jardim · caminhada sob copas | 40.979 | 32.561 | -20,5% | 0,149 / 0,445 / 1,692 | 0,340 / 0,623 / 1,080 | 0,191 |
| Jardim · margem com chuva | 34.495 | 19.663 | -43,0% | 0,074 / 0,144 / 0,285 | 0,265 / 0,413 / 0,980 | 0,191 |
| Jardim · tempestade | 34.495 | 19.663 | -43,0% | 0,072 / 0,149 / 0,274 | 0,259 / 0,425 / 0,556 | 0,187 |

## Repetibilidade e ordem

As duas séries finais medem os mesmos builds. AB começa pela main, BA pela candidata com a ordem dos ambientes invertida. Em ambas as séries os lados trocam de posição após dois quadros. A tabela também registra dois pilotos contra 3d8ba92, antes da integração da #394 e da atualização da base. Eles continham a tentativa de espuma no Titanic e não entram em nenhum agregado final. A variação de sinal nos pilotos recomenda cautela com p95.

| Campanha | Tri. mundo/q | Timer mundo/q | Δ timer | CPU total p50 | Quadro p50 | Quadro p95 | Quadro p99 | Δ p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Piloto AB · blocos de 4 | 190.059 → 172.668 | 286,1 → 279,9 | -2,2% | 13,2 → 14,2 | 414,1 → 388,8 | 838,9 → 968,9 | 1.135,2 → 1.351,2 | +15,5% |
| Piloto BA · blocos de 3 | 190.059 → 172.668 | 295,5 → 259,6 | -12,2% | 12,9 → 13,8 | 405,5 → 379,4 | 849,1 → 770,5 | 1.994,4 → 1.278,5 | -9,3% |
| Final AB · blocos de 2 | 190.059 → 172.668 | 231,7 → 213,5 | -7,9% | 11,3 → 12,0 | 329,5 → 322,7 | 549,6 → 526,1 | 641,3 → 652,7 | -4,3% |
| Final BA · blocos de 2 | 190.059 → 172.668 | 223,7 → 201,8 | -9,8% | 11,4 → 11,9 | 334,3 → 308,5 | 530,6 → 495,6 | 649,7 → 541,6 | -6,6% |

| Cenário | Δ timer AB | Δ timer BA | Δ timer conjunto | Δ p95 AB | Δ p95 BA | Δ p95 conjunto | Δ CPU total p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | -7,6% | -18,6% | -12,9% | +26,8% | -28,0% | -8,8% | +13,2% |
| Selva · dia no rio | -17,8% | -12,9% | -15,3% | -19,4% | -25,7% | -25,2% | +17,3% |
| Selva · caminhada sob copas | -2,7% | -5,3% | -4,0% | +10,6% | -7,2% | +6,4% | +9,7% |
| Selva · margem com chuva | -4,4% | -6,6% | -5,5% | -7,0% | +2,6% | +2,4% | -25,7% |
| Selva · tempestade | -16,8% | -9,1% | -13,3% | -24,8% | -3,6% | -9,7% | -24,1% |
| Jardim · água e céu limpo | -3,2% | -4,6% | -3,9% | -10,9% | -2,8% | -8,0% | +12,1% |
| Jardim · caminhada sob copas | -5,4% | -10,9% | -8,2% | -2,6% | -19,4% | -18,6% | -2,5% |
| Jardim · margem com chuva | -6,2% | -12,2% | -9,3% | -21,0% | -2,8% | -5,3% | +23,2% |
| Jardim · tempestade | -7,8% | -7,2% | -7,5% | +0,5% | -13,4% | -1,6% | -1,0% |
| Titanic · céu aberto | +1,4% | -6,5% | -2,3% | +13,0% | -14,8% | +2,3% | +1,9% |
| Titanic · chuva | +38,6% | -6,3% | +19,3% | +58,2% | -13,4% | +43,3% | +9,8% |
| Titanic · tempestade | -20,1% | +2,6% | -11,4% | -19,9% | +15,3% | -22,8% | +36,6% |
| Studio · edição com chuva | -10,1% | +3,1% | -2,8% | -19,9% | +29,4% | +11,0% | +17,4% |

## Método e leitura das tabelas

Chromium 141.0.7390.0 offline, WebGL2 com ANGLE e SwiftShader. Escala fixa e qualidade 1 nos jogos, 384×216. Selva usa seed 234890, Jardim 234895 e Titanic 1912. A campanha roda com HDR, profundidade de campo, borrão de movimento e água transparente. O Titanic mantém a saída direta original. O Studio usa seed 234890, bacia, temporal, HDR e tela de 960×429. O ensaio de edição chama o Display com a cena preparada e pausada, sem incluir o custo de atualizar a interface e selecionar a grade a cada movimento. Edição e Play em movimento são exercitados à parte.

Seis quadros de aquecimento e doze blocos de dois por lado, cena e série. As duas séries somam 624 pares. A simulação usa relógio de 60 Hz, avanço de 5,5 cm por passo e giro senoidal nas caminhadas. Chuva com intensidade 0,58 e temporal com 1, sem garantia de relâmpago nesse intervalo. Matrizes, clima, céu, parâmetros ópticos e índices visíveis da água são verificados entre lados. A câmera e o relógio são controlados nos builds de teste. Os jogos de distribuição são exercitados separadamente pelo menu e teclado.

Tempos em ms. As trincas estão na ordem p50 / p95 / p99 pelo posto superior. Para até 48 observações o p99 coincide com o máximo. O quadro sincronizado mede do início da chamada de desenho à conclusão da leitura de um pixel. CPU total cobre a submissão de desenho, incluindo preparo do jogo. O timer usa intervalos WebGL sem sobreposição dentro de cada quadro, excluindo lacunas. Os percentis são calculados nas amostras individuais. Ausência aparece como “—” ou célula vazia. Nos 624 quadros por lado das duas séries, 624 excederam 16,67 ms e 624 excederam 33,33 ms. O custo de leitura e a execução por software impedem comparar esses números com uma taxa de apresentação física.

| Trajetória | Quadro A | Quadro B | Δ p95 | CPU total A | CPU total B | Timer mundo A | Timer mundo B |
|---|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 329,5 / 534,2 / 618,0 | 279,5 / 487,4 / 836,9 | -8,8% | 11,8 / 23,5 / 42,4 | 11,5 / 26,6 / 160,6 | 198,4 / 332,3 / 468,4 | 179,2 / 273,0 / 533,2 |
| Selva · dia no rio | 316,9 / 574,9 / 604,9 | 262,3 / 430,1 / 542,5 | -25,2% | 10,1 / 19,1 / 21,9 | 9,6 / 22,4 / 29,9 | 209,3 / 341,9 / 364,8 | 185,1 / 262,5 / 290,5 |
| Selva · caminhada sob copas | 334,3 / 501,6 / 532,0 | 319,7 / 533,5 / 701,8 | +6,4% | 11,1 / 19,5 / 64,7 | 10,6 / 21,4 / 23,4 | 245,9 / 302,3 / 357,0 | 236,4 / 289,7 / 325,7 |
| Selva · margem com chuva | 358,5 / 499,5 / 729,8 | 329,8 / 511,3 / 533,0 | +2,4% | 10,6 / 21,4 / 23,8 | 10,9 / 15,9 / 19,5 | 192,5 / 281,0 / 304,4 | 172,7 / 313,8 / 422,0 |
| Selva · tempestade | 353,1 / 529,3 / 640,4 | 322,7 / 477,9 / 652,7 | -9,7% | 10,7 / 26,6 / 30,3 | 10,8 / 20,2 / 20,6 | 196,9 / 319,3 / 404,3 | 171,8 / 246,3 / 258,3 |
| Jardim · água e céu limpo | 316,9 / 558,7 / 641,3 | 297,6 / 514,0 / 541,6 | -8,0% | 13,0 / 23,2 / 29,2 | 14,9 / 26,0 / 173,0 | 211,5 / 325,4 / 376,6 | 205,5 / 350,6 / 386,0 |
| Jardim · caminhada sob copas | 370,2 / 655,5 / 769,3 | 350,5 / 533,8 / 568,0 | -18,6% | 12,4 / 20,2 / 22,3 | 13,5 / 19,7 / 28,0 | 273,0 / 373,1 / 392,4 | 250,2 / 316,7 / 341,2 |
| Jardim · margem com chuva | 318,7 / 480,6 / 599,3 | 273,3 / 455,3 / 538,7 | -5,3% | 12,0 / 18,1 / 25,3 | 12,5 / 22,3 / 54,5 | 207,1 / 265,6 / 311,6 | 182,1 / 274,7 / 401,2 |
| Jardim · tempestade | 271,4 / 446,7 / 600,4 | 259,0 / 439,6 / 515,1 | -1,6% | 11,2 / 19,8 / 25,0 | 11,7 / 19,6 / 24,6 | 191,4 / 242,3 / 248,9 | 174,3 / 218,8 / 296,0 |
| Titanic · céu aberto | 153,7 / 251,8 / 356,7 | 151,9 / 257,5 / 370,7 | +2,3% | 4,2 / 10,5 / 11,2 | 4,0 / 10,7 / 14,6 | 141,3 / 240,9 / 327,0 | 138,6 / 237,2 / 269,6 |
| Titanic · chuva | 172,4 / 273,4 / 323,2 | 173,5 / 391,9 / 848,7 | +43,3% | 4,5 / 11,2 / 11,6 | 4,7 / 12,3 / 19,4 | 153,3 / 269,1 / 317,3 | 150,1 / 384,5 / 767,6 |
| Titanic · tempestade | 154,7 / 347,4 / 472,8 | 156,6 / 268,1 / 300,2 | -22,8% | 4,3 / 11,2 / 18,6 | 4,3 / 15,3 / 19,5 | 139,1 / 325,4 / 355,7 | 138,2 / 217,6 / 292,7 |
| Studio · edição com chuva | 118,2 / 176,2 / 425,9 | 113,6 / 195,6 / 572,7 | +11,0% | 1,7 / 4,6 / 7,9 | 1,7 / 5,4 / 8,0 | 65,4 / 115,7 / 250,9 | 61,7 / 105,1 / 218,2 |

## Mundo principal por cena

Tempos do mundo nas duas séries combinadas. O timer é a consulta do passe inteiro. Nos jogos, a seleção de terreno e instâncias acontece antes dele e entra no tempo total. Os triângulos e chamadas são médias por quadro.

| Trajetória | Draws/q | Tri. A | Tri. B | Δ tri. | CPU A | CPU B | Timer A | Timer B | Δ timer médio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 71,0 | 173.906 | 153.655 | -11,6% | 2,40 / 7,70 / 14,90 | 2,50 / 5,10 / 8,70 | 198,4 / 332,3 / 468,4 | 179,2 / 273,0 / 533,2 | -12,9% |
| Selva · dia no rio | 71,0 | 173.992 | 153.728 | -11,6% | 2,40 / 5,20 / 12,50 | 2,20 / 6,20 / 17,10 | 209,3 / 341,9 / 364,8 | 185,1 / 262,5 / 290,5 | -15,3% |
| Selva · caminhada sob copas | 80,4 | 201.210 | 191.713 | -4,7% | 2,20 / 6,60 / 7,50 | 2,50 / 7,20 / 9,70 | 245,9 / 302,3 / 357,0 | 236,4 / 289,7 / 325,7 | -4,0% |
| Selva · margem com chuva | 70,3 | 164.603 | 144.925 | -12,0% | 2,10 / 7,20 / 8,20 | 2,00 / 3,70 / 4,60 | 192,5 / 281,0 / 304,4 | 172,7 / 313,8 / 422,0 | -5,5% |
| Selva · tempestade | 65,1 | 147.777 | 128.099 | -13,3% | 2,10 / 9,00 / 15,80 | 1,90 / 3,70 / 7,70 | 196,9 / 319,3 / 404,3 | 171,8 / 246,3 / 258,3 | -13,3% |
| Jardim · água e céu limpo | 71,0 | 204.051 | 183.873 | -9,9% | 2,70 / 7,80 / 15,70 | 2,60 / 11,50 / 76,60 | 211,5 / 325,4 / 376,6 | 205,5 / 350,6 / 386,0 | -3,9% |
| Jardim · caminhada sob copas | 71,8 | 243.690 | 234.768 | -3,7% | 2,50 / 4,50 / 4,60 | 2,80 / 4,70 / 6,30 | 273,0 / 373,1 / 392,4 | 250,2 / 316,7 / 341,2 | -8,2% |
| Jardim · margem com chuva | 75,8 | 210.681 | 191.654 | -9,0% | 2,50 / 4,40 / 6,40 | 2,50 / 5,40 / 7,60 | 207,1 / 265,6 / 311,6 | 182,1 / 274,7 / 401,2 | -9,3% |
| Jardim · tempestade | 71,8 | 190.627 | 171.600 | -10,0% | 2,30 / 3,80 / 4,50 | 2,20 / 3,80 / 5,80 | 191,4 / 242,3 / 248,9 | 174,3 / 218,8 / 296,0 | -7,5% |
| Titanic · céu aberto | 121,0 | 70.607 | 70.607 | 0,0% | 2,60 / 4,50 / 5,10 | 2,50 / 5,70 / 6,80 | 141,3 / 240,9 / 327,0 | 138,6 / 237,2 / 269,6 | -2,3% |
| Titanic · chuva | 116,8 | 71.081 | 71.081 | 0,0% | 2,90 / 4,80 / 6,40 | 2,70 / 5,80 / 12,60 | 153,3 / 269,1 / 317,3 | 150,1 / 384,5 / 767,6 | +19,3% |
| Titanic · tempestade | 116,8 | 71.082 | 71.082 | 0,0% | 2,50 / 6,60 / 12,80 | 2,60 / 4,80 / 14,20 | 139,1 / 325,4 / 355,7 | 138,2 / 217,6 / 292,7 | -11,4% |
| Studio · edição com chuva | 6,0 | 34.013 | 20.445 | -39,9% | 0,50 / 1,30 / 2,20 | 0,50 / 0,80 / 5,60 | 65,4 / 115,7 / 250,9 | 61,7 / 105,1 / 218,2 | -2,8% |

## Giro de 360° na margem

Na Selva à noite, 32 poses por lado a 640×360, em oito blocos de quatro após aquecimento. A câmera anda e gira uma volta. A decisão do reflexo, os pixels do alvo, a cobertura, o peso planar e o estado do espelho coincidiram. A contagem de triângulos do mundo variou -9,6%, o timer médio -6,9% e o p95 do quadro -4,5%. O p95 da submissão CPU do mundo subiu de 5,8 para 11,0 ms. O giro fica fora das estatísticas a 384×216.

| Versão | Mundo tri./q | CPU mundo | Timer mundo | Timer mundo/q | Quadro | Capt. | Draws/q | Todos tri./q | Alvos MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 172.010 | 2,10 / 5,80 / 16,10 | 392,7 / 596,1 / 719,3 | 422,9 | 830,1 / 1.177,4 / 1.472,3 | 31 | 195,9 | 362.493 | 16,69 |
| B | 155.542 | 2,10 / 11,00 / 28,20 | 373,2 / 556,1 / 586,1 | 393,6 | 828,0 / 1.124,5 / 1.323,8 | 31 | 194,5 | 339.208 | 16,69 |

## Custos por passe

Médias da campanha com as duas ordens de execução juntas. Custos por emissão usam apenas os passes emitidos. Timer por quadro divide o tempo de todas as emissões pelo total de quadros. A água faz parte do mundo. As 140 capturas preservaram o peso planar e o número de pixels. Os outros efeitos ficaram nas configurações originais.

| Passe | N emitido | CPU por emissão | Timer por emissão | Timer/q | Triângulos/q | Draws/q |
|---|---:|---:|---:|---:|---:|---:|
| Mundo | 432 | 2,84 → 2,93 | 227,73 → 207,67 | 227,73 → 207,67 | 190.059 → 172.668 | 72,0 |
| Reflexo | 140 | 3,89 → 3,68 | 146,51 → 138,22 | 47,48 → 44,79 | 49.724 → 49.016 | 19,9 |
| Iluminação | 432 | 1,07 → 1,15 | 3,76 → 3,85 | 3,76 → 3,85 | 11.618 | 17,6 |
| Mãos | 432 | 1,56 → 1,49 | 14,01 → 13,37 | 14,01 → 13,37 | 14.548 | 36,3 |
| AO | 432 | 0,06 → 0,08 | 1,01 → 0,97 | 1,01 → 0,97 | 1 | 1,0 |
| Exposição e bloom | 432 | 0,13 → 0,12 | 0,82 → 0,88 | 0,82 → 0,88 | 4 | 4,0 |
| Temporal | 432 | 0,05 → 0,05 | 5,44 → 5,35 | 5,44 → 5,35 | 1 | 1,0 |
| Saída e óptica | 432 | 0,11 → 0,08 | 5,34 → 5,38 | 5,34 → 5,38 | 1 | 1,0 |

Abertura por cenário da primeira série AB, com 24 quadros por lado. Est./din. conta atualizações de profundidade estática e móvel. Cópia mede a área recomposta em milhões de pixels. Sombras agrega profundidade estática, cópia e profundidade móvel. O CSV também inclui BA e giro. As linhas de componentes pertencem ao passe pai. A coluna ms mede duração sincronizada em frame/sync e tempo de CPU nas demais linhas. Os limites de orçamento se referem a essa coluna. Contagens de submissão incluem chamadas sem emissão.

| Trajetória | Est./din. | Cópia · Mpx | CPU sombras/q | Timer sombras/q | CPU reflexo/capt. | Timer/capt. | Timer reflexo/q | Timer mundo/q |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 0/8 | 0,005 | 0,38 → 0,53 | 2,46 → 3,37 | 5,17 → 4,00 | 138,83 → 139,49 | 34,71 → 34,87 | 234,48 → 216,69 |
| Selva · dia no rio | 0/8 | 0,005 | 0,30 → 0,41 | 1,86 → 2,25 | 3,87 → 5,07 | 126,11 → 118,74 | 31,53 → 29,69 | 227,35 → 186,84 |
| Selva · caminhada sob copas | 0/8 | 0,009 | 0,35 → 0,51 | 1,29 → 2,83 | 3,13 → 3,20 | 161,12 → 165,20 | 40,28 → 41,30 | 255,51 → 248,52 |
| Selva · margem com chuva | 0/8 | 0,006 | 0,33 → 0,28 | 2,42 → 1,81 | 3,08 → 2,78 | 152,14 → 121,46 | 76,07 → 60,73 | 205,19 → 196,16 |
| Selva · tempestade | 1/8 | 0,595 | 0,38 → 0,61 | 4,04 → 5,45 | 3,96 → 3,32 | 146,01 → 132,65 | 73,01 → 66,32 | 228,01 → 189,72 |
| Jardim · água e céu limpo | 0/8 | 0,005 | 0,44 → 0,71 | 1,54 → 2,98 | 4,08 → 4,23 | 141,81 → 139,73 | 35,45 → 34,93 | 241,70 → 233,85 |
| Jardim · caminhada sob copas | 0/8 | 0,008 | 0,43 → 0,41 | 2,15 → 2,38 | 4,52 → 4,77 | 184,89 → 188,01 | 46,22 → 47,00 | 285,07 → 269,72 |
| Jardim · margem com chuva | 0/8 | 0,006 | 0,42 → 0,33 | 2,56 → 1,31 | 3,44 → 3,74 | 160,09 → 138,39 | 53,36 → 46,13 | 209,14 → 196,16 |
| Jardim · tempestade | 1/8 | 0,595 | 0,46 → 0,70 | 5,19 → 6,35 | 4,06 → 3,41 | 129,93 → 132,43 | 43,31 → 44,14 | 199,26 → 183,73 |
| Titanic · céu aberto | 0/8 | 0,000 | 0,20 → 0,24 | 4,83 → 3,34 | 4,00 → 4,02 | 27,10 → 39,12 | 6,78 → 9,78 | 164,59 → 166,92 |
| Titanic · chuva | 0/8 | 0,000 | 0,22 → 0,42 | 6,25 → 5,67 | 4,28 → 5,43 | 27,89 → 35,55 | 6,97 → 8,89 | 191,19 → 265,02 |
| Titanic · tempestade | 0/8 | 0,000 | 0,19 → 0,22 | 5,15 → 5,08 | 4,12 → 5,63 | 35,05 → 30,10 | 8,76 → 7,53 | 218,23 → 174,34 |
| Studio · edição com chuva | 0/0 | 0,000 | — | — | 0,70 → 0,83 | 6,29 → 3,71 | 1,05 → 0,62 | 65,85 → 59,18 |

## Imagens e memória

Os 624 pares das duas séries e 32 do giro tiveram diferença máxima de **0/255** nos canais RGB dos PNGs decodificados. A diferença temporal entre quadros consecutivos também foi zero. A comparação abrange o quadro final, inclusive a metade inferior. Não compara a precisão interna dos buffers HDR. A seleção em vídeo é reamostrada e comprimida, com ritmo de reprodução ilustrativo.

A tabela usa a primeira série AB. G/T/P conta geometrias, texturas e programas do renderer. Alvos são a soma nominal observada de anexos de cor, profundidade e multiamostragem. A estimativa exclui backbuffer, buffers de geometria, alinhamento e armazenamento privado do driver. Na qualidade 1 cada cadeia linear RGBA8 de 256² com mipmaps ocupa 349.524 bytes nominais. A queda de quatro texturas na Selva e três no Jardim corresponde a cerca de 1,33 e 1,00 MiB respectivamente. Os mapas originais continuam em RAM. As medições não indicaram descarte de alvo durante uma trajetória aquecida.

| Trajetória | Mundo · px | Draws/q | Triângulos/q | Capturas | Tri./captura | Alvos MiB | G/T/P | Erro máx. médio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 384×216 | 147,1 | 235.414 → 214.353 | 6 | 143.882 → 140.646 | 12,00 | 112/66/59 → 112/62/59 | 0,0000 |
| Selva · dia no rio | 384×216 | 147,3 | 235.503 → 214.431 | 6 | 143.893 → 140.661 | 12,00 | 112/66/59 → 112/62/59 | 0,0000 |
| Selva · caminhada sob copas | 384×216 | 157,8 | 267.471 → 257.959 | 6 | 162.881 → 162.820 | 12,00 | 112/66/59 → 112/62/59 | 0,0000 |
| Selva · margem com chuva | 384×216 | 162,6 | 261.001 → 240.209 | 12 | 141.714 → 139.484 | 12,00 | 112/66/59 → 112/62/59 | 0,0000 |
| Selva · tempestade | 384×216 | 156,3 | 237.953 → 217.160 | 12 | 124.345 → 122.115 | 12,00 | 112/66/59 → 112/62/59 | 0,0000 |
| Jardim · água e céu limpo | 384×216 | 146,1 | 272.035 → 250.976 | 6 | 169.792 → 166.266 | 12,00 | 120/60/59 → 120/57/59 | 0,0000 |
| Jardim · caminhada sob copas | 384×216 | 147,6 | 318.534 → 309.591 | 6 | 197.216 → 197.130 | 12,00 | 120/60/59 → 120/57/59 | 0,0000 |
| Jardim · margem com chuva | 384×216 | 157,8 | 294.649 → 274.820 | 8 | 175.280 → 172.872 | 12,00 | 120/60/59 → 120/57/59 | 0,0000 |
| Jardim · tempestade | 384×216 | 153,5 | 271.048 → 251.218 | 8 | 154.939 → 152.532 | 12,00 | 120/60/59 → 120/57/59 | 0,0000 |
| Titanic · céu aberto | 384×216 | 166,7 | 91.184 | 6 | 43.968 | 5,15 | 47/14/84 | 0,0000 |
| Titanic · chuva | 384×216 | 161,1 | 91.480 | 6 | 43.798 | 5,15 | 47/14/84 | 0,0000 |
| Titanic · tempestade | 384×216 | 161,4 | 91.548 | 6 | 43.823 | 5,15 | 47/14/84 | 0,0000 |
| Studio · edição com chuva | 960×429 | 13,5 | 39.603 → 23.774 | 4 | 33.500 → 19.932 | 12,55 | 9/17/15 | 0,0000 |

## Distribuição e F9

Os HTMLs de distribuição abriram offline em 640×360 sem a interface de teste. Na campanha, um perfil salvo entrou por Campanha, Continuar e Espaço. No Titanic, a partida começou pelo botão inicial. Mantivemos W pressionado durante doze fotos de cada sessão e baixamos o diagnóstico F9. A tabela usa a amostragem completa de submissões. Como os instantes de teclado divergem, as sessões servem à inspeção funcional e visual e ficam fora do cálculo de desempenho.

| Sessão | Quadros F9 | Amostras completas | Vistas principais | Tri./vista | Draws/vista | Tuplas repetidas |
|---|---:|---:|---:|---:|---:|---:|
| Selva · A | 120 | 99 | 99 | 171.073 | 73,7 | 0 |
| Selva · B | 121 | 97 | 97 | 167.313 | 74,2 | 0 |
| Titanic · A | 123 | 83 | 83 | 65.362 | 84,1 | 0 |
| Titanic · B | 126 | 82 | 82 | 65.102 | 84,0 | 0 |

## Verificações locais

1.486 testes aprovados na bateria completa e 35 no recorte de terreno, visibilidade, reflexo e óptica da água. Builds de teste e distribuição dos jogos e do Studio nos dois lados. A primeira execução encontrou uma asserção que exigia três leituras do depósito de areia em todas as variantes. A prova agora verifica três com o conjunto compartilhado e duas no privado, os gradientes e o uso do alfa na rugosidade. A bateria foi reexecutada por inteiro. Em árvore local separada com a #395 (b3a54b6) e estas alterações, passaram 61 testes de integração, os builds dos jogos e do Studio e a verificação de oclusão nas oito regiões. Essa árvore não participa dos tempos.

A troca de preset percorreu 768 → 384 → 1536 → 768 → 384 → 1536 → 768 px no mapa solar. Em cada troca o mapa e os lotes anteriores das mãos foram liberados uma vez, com HDR ativo e peso planar 1. A segunda volta manteve as contagens de recursos por preset. No retorno final, geometria/texturas/programas ficaram em 85/63/52 (A) e 85/59/52 (B).

A travessia Selva–Aqueronte testa duas idas e voltas com quatro mudanças de origem, restauração do alvo e nova captura na volta. Os controles incluem ausência de água, distância e invalidação. O Studio cobre transformação, bacia, Play, contato e ondulações, terceira pessoa, edição de luzes pontuais e focais, HDR, salvar, reabrir, exportar e executar offline. A travessia do rio e o terreno procedural têm provas adicionais na candidata.

## Reprodução local

Use duas árvores separadas com as respectivas dependências instaladas, referência em ../reference e candidata no diretório atual. Em cada árvore execute os três comandos de build. Defina CHROME_BIN para o Chromium disponível. A análise de imagem usa FFmpeg. Os dados de execução ficam fora da distribuição.

~~~sh
node tools/build.mjs --test divina-comedia titanic
npm run build
node tools/build-studio.mjs --test
~~~

Na candidata, use diretórios de saída vazios. Os arquivos brutos de BA têm a candidata no índice 0 e a main no 1. O CSV desta entrega normaliza os lados para a = main, b = candidata em todas as séries.

~~~sh
npm test
export RENDER_AUDIT=1 WIDTH=384 BLOCK=2 REPEATS=12
for scene in selva jardim titanic studio
do
  SCENE=$scene node tools/reflection-budget-browser.mjs ../reference/dist dist ../ab
done
node tools/reflection-summary.mjs ../ab
SCENE=selva WORLD_TURN=1 WIDTH=640 BLOCK=4 REPEATS=8 node tools/reflection-budget-browser.mjs ../reference/dist dist ../turn
node tools/reflection-summary.mjs ../turn
node tools/terrain-selection-replay.mjs ../ab
node tools/terrain-occlusion-audit.mjs
SAND_PACKING=1 SAND_QUALITY=1 SNAP_DIR=../sand-final node games/divina-comedia/tests/campaign-river-sand-browser.mjs ../reference/dist/test-index.html dist/test-index.html
for scene in studio titanic jardim selva
do
  SCENE=$scene node tools/reflection-budget-browser.mjs dist ../reference/dist ../ba
done
node tools/reflection-summary.mjs ../ba
RELEASE_CLIP=1 RELEASE_DIR=../reference/dist node tools/reflection-release-browser.mjs ../release-a
RELEASE_CLIP=1 node tools/reflection-release-browser.mjs ../release-b
node tools/renderer-quality-browser.mjs dist ../quality.json
node tools/reflection-controls-browser.mjs ../controls
node tools/reflection-regions-browser.mjs ../regions
node tools/draw-submissions-browser.mjs
node tools/studio-water-browser.mjs
node tools/studio-local-lights-browser.mjs
node tools/studio-river-crossing-browser.mjs
node tools/studio-transform-browser.mjs
node tools/studio-procedural-terrain-browser.mjs
TERRAIN_SAMPLES=1 TERRAIN_MODES=default node games/divina-comedia/tests/procedural-terrain-browser.mjs
node tools/daylight-browser.mjs
node tools/post-browser.mjs
node tools/gpu-pass-profiler-browser.mjs
~~~

Para validar numa GPU física, execute as mesmas trajetórias com NATIVE_GPU=1 e confira a identificação do dispositivo. Registre novamente os intervalos válidos e os quadros sincronizados na resolução de uso. Os resultados deste documento se limitam ao ambiente medido.
