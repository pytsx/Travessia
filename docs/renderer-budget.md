# Renderer · orçamento por vista e por passe

Referência `cf1ae0f` da main, com #391 e #392 integradas. A comparação mede só esta rodada. O vídeo inclui uma seleção das trajetórias e capturas de distribuição no fim. [Seleção de cenas em vídeo](renderer-evidence/pareado.mp4) · [Fotos do jogo](renderer-evidence/quadros.jpg) · [Amostras resumidas](renderer-evidence/medidas.csv).

## O que mudou na campanha

A Divina Comédia reuniu 216 quadros por versão. As chamadas de desenho caíram **335,3 → 152,9 por quadro** (-54,4%). A câmera de primeira pessoa respondeu pela maior parte da diferença, com 216,0 → 36,3 chamadas por apresentação. O timer WebGL em SwiftShader registrou para as sombras 4,72 → 3,74 ms por quadro (-20,8%), e o p95 sincronizado ficou em 736,9 → 671,2 ms (-8,9%).

A submissão CPU dos desenhos de profundidade registrou 0,452 → 0,411 ms/q. A etapa inteira de iluminação, incluindo preparo e volumetria, usou 1,06 → 1,23 ms/q de CPU e 6,45 → 5,23 ms/q nos intervalos do timer. A restauração de profundidade cobriu 42.467.328 → 1.234.553 pixels em 72 composições. A contagem inclui as cópias integrais nas invalidações.

A seleção dos reflexos teve um custo de CPU. A submissão por captura consumiu 2,91 → 3,83 ms, com 162.564 → 153.435 triângulos e 177,62 → 165,94 ms no timer por captura emitida. O timer amortizado registrou 57,56 → 53,78 ms/q. A água manteve peso planar 1 nos quadros medidos, sem custo transferido para o caminho de emergência. A submissão das mãos consumiu 2,48 → 1,75 ms/q e o timer das mãos registrou 18,93 → 15,16 ms/q. A câmera principal continuou dominante, com 268,6 → 262,5 ms médios no timer. O custo do shader de água está incluído no mundo e não foi medido isoladamente.

| Conjunto | N/lado | Δ p95 | Δ CPU sombras/q | Δ timer sombras/q | Δ draws | Δ triângulos | Δ CPU total p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Selva | 120 | -8,1% | -19,9% | -18,3% | -54,2% | -1,3% | -10,3% |
| Jardim | 96 | -10,0% | +3,8% | -24,1% | -54,6% | -1,9% | +0,7% |
| Campanha | 216 | -8,9% | -9,1% | -20,8% | -54,4% | -1,6% | -0,7% |
| Titanic | 72 | +12,7% | -10,8% | -16,0% | 0,0% | 0,0% | +0,8% |
| Studio | 24 | -15,2% | — | — | -6,9% | 0,0% | -40,3% |
| Amostra completa | 312 | -8,4% | -9,4% | -19,3% | -46,7% | -1,4% | -8,6% |

Variações negativas indicam economia. Pioras de p95 no ensaio principal ocorreram em Selva · noite no rio (+20,5%), Selva · margem com chuva (+4,4%), Jardim · margem com chuva (+2,5%), Titanic · chuva (+22,3%), Titanic · tempestade (+0,9%). Na repetição independente da noite da Selva, com a ordem inicial invertida e 48 quadros por lado, o p95 variou de 1.014,6 para 638,5 ms (-37,1%). A repetição fica separada da amostra principal. No Titanic com chuva a ordem inversa também mudou o sinal do p95, com 516,8 → 365,8 ms (-29,2%) em 24 quadros por lado. As repetições não demonstram ganho consistente nessas duas situações.

As metas de 20% em sombras e 10–20% no p95 são avaliadas separadamente. O timer da campanha atingiu o primeiro limiar. A campanha ficou aquém dos 10% no p95. A dispersão entre cenas e as caudas curtas impedem garantir estabilidade em uma GPU física. Na campanha, a economia de cerca de 1 ms/q na profundidade é pequena perto do mundo e a visibilidade adicional exige CPU. A contagem de desenhos não mede custo de fragmentos, cobertura nem latência de sincronização. O agregado global dá peso a cada quadro, inclusive à cena parada do Studio. A medição original do Titanic ficou 12,7% pior no p95, com o mesmo volume de geometria. No novo ensaio dos três climas, o agregado do Titanic mudou de 447,3 para 346,1 ms. Essa inconsistência impede considerar o Titanic uma prova de aceleração. O p99 do Jardim subiu de 836,1 para 878,8 ms, apesar do p95 menor. Não se somam economias à #391.

## Método e leitura das tabelas

Chromium offline, ANGLE com SwiftShader em software. Controle causal, sem inferência de FPS em placa física. A é a main e B é a candidata. A mesma campanha e os mesmos seletores do jogo desenharam seis quadros de aquecimento por lado e cenário e seis blocos de quatro medições por lado, alternando AB e BA. Preset 1, escala fixa, 384×216 nos jogos, seed 234890 na Selva e 234895 no Jardim. O Titanic usa 1912 e sua via direta. No Studio, editor outdoor em pausa, bacia e tempestade, seed 234890 e tela nativa de 960×429. O ensaio do editor expõe o Display apenas em cópias descartáveis dos dois builds de teste.

O teste dirige as câmeras pelo mesmo relógio de 60 Hz e compara suas matrizes quadro a quadro. Também exige o mesmo clima, iluminação, óptica e número de índices da água. A marcha usa passos de 5,5 cm e giro senoidal. A chuva autoral vale 0,58 e a tempestade vale 1. As sequências cobrem rajadas e chuva máxima, sem garantir um relâmpago no intervalo curto. A compilação de distribuição foi exercitada à parte pelo menu, teclado e F9. As tomadas de teclado não têm sincronismo de simulação.

Tempos em ms, na ordem p50 / p95 / p99. Com 24 quadros por lado o p99 coincide com o máximo. A coluna de quadro vai de draw até a conclusão de uma leitura de 1 pixel. CPU cobre a submissão de draw, incluindo preparação. Timer é a soma dos intervalos WebGL disjuntos do mesmo quadro, apenas quando todos os emitidos estão disponíveis. Ficam fora as lacunas entre intervalos. Os percentis são calculados depois de formar cada amostra. Ausência é “—”. Um zero cronometrado pode ficar abaixo da granularidade do relógio. Estouraram 16,67 e 33,33 ms respectivamente 312 e 312 dos 312 quadros de cada lado neste controle.

| Trajetória | Quadro A | Quadro B | Δ p95 | CPU A | CPU B | Timer A | Timer B |
|---|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 469,6 / 763,3 / 781,2 | 471,2 / 919,8 / 1.036,8 | +20,5% | 13,8 / 34,0 / 177,4 | 14,3 / 42,0 / 132,4 | 390,1 / 532,7 / 553,7 | 405,1 / 822,2 / 933,6 |
| Selva · dia no rio | 392,0 / 1.021,7 / 2.062,5 | 350,1 / 546,4 / 619,2 | -46,5% | 10,6 / 27,1 / 28,6 | 10,5 / 16,2 / 17,1 | 319,4 / 660,8 / 1.569,6 | 287,4 / 473,4 / 497,1 |
| Selva · caminhada sob copas | 331,5 / 525,7 / 589,0 | 325,5 / 458,5 / 465,6 | -12,8% | 9,0 / 20,5 / 60,4 | 12,2 / 22,5 / 24,3 | 293,5 / 482,3 / 522,7 | 283,3 / 422,4 / 432,9 |
| Selva · margem com chuva | 346,3 / 572,2 / 905,7 | 345,4 / 597,6 / 645,5 | +4,4% | 10,4 / 16,8 / 17,1 | 9,5 / 23,4 / 31,6 | 296,6 / 519,2 / 714,2 | 294,1 / 504,8 / 558,8 |
| Selva · tempestade | 408,1 / 802,1 / 856,8 | 373,1 / 606,7 / 667,7 | -24,4% | 10,6 / 18,6 / 33,8 | 10,6 / 21,4 / 28,4 | 367,0 / 710,7 / 729,8 | 329,5 / 526,3 / 570,8 |
| Jardim · água e céu limpo | 359,7 / 654,2 / 711,9 | 406,5 / 629,7 / 640,5 | -3,7% | 13,8 / 39,0 / 56,5 | 15,3 / 38,7 / 40,1 | 275,6 / 598,6 / 637,5 | 351,7 / 542,2 / 586,3 |
| Jardim · caminhada sob copas | 366,0 / 725,9 / 750,2 | 361,7 / 671,2 / 684,5 | -7,5% | 11,6 / 23,2 / 25,3 | 11,3 / 22,0 / 23,3 | 324,2 / 678,9 / 696,5 | 313,7 / 604,2 / 636,9 |
| Jardim · margem com chuva | 305,0 / 479,6 / 497,2 | 301,9 / 491,8 / 509,3 | +2,5% | 13,6 / 20,5 / 30,1 | 11,9 / 20,6 / 24,5 | 271,1 / 421,0 / 461,1 | 245,0 / 453,4 / 457,6 |
| Jardim · tempestade | 448,1 / 711,4 / 836,1 | 380,2 / 676,3 / 878,8 | -4,9% | 14,8 / 24,0 / 29,1 | 11,6 / 26,9 / 42,3 | 335,0 / 640,0 / 734,0 | 310,8 / 585,4 / 724,5 |
| Titanic · céu aberto | 174,1 / 364,9 / 463,5 | 157,0 / 302,9 / 366,7 | -17,0% | 4,6 / 12,4 / 13,5 | 4,9 / 9,4 / 13,1 | 168,7 / 357,0 / 458,0 | 152,9 / 298,3 / 361,6 |
| Titanic · chuva | 233,7 / 357,1 / 393,5 | 254,5 / 436,7 / 525,6 | +22,3% | 5,3 / 13,9 / 15,4 | 4,8 / 15,9 / 17,1 | 230,2 / 350,2 / 386,9 | 246,7 / 429,1 / 514,8 |
| Titanic · tempestade | 173,8 / 241,4 / 301,8 | 187,9 / 243,5 / 402,5 | +0,9% | 4,2 / 10,4 / 11,1 | 4,4 / 10,6 / 12,0 | 166,5 / 238,6 / 297,4 | 184,8 / 238,5 / 387,5 |
| Studio · edição com chuva | 108,1 / 159,8 / 161,8 | 101,2 / 135,5 / 147,6 | -15,2% | 2,0 / 6,2 / 12,5 | 1,5 / 3,7 / 4,2 | 104,0 / 133,8 / 148,7 | 98,7 / 127,1 / 143,2 |

## Geometria, imagem e recursos

Draws e triângulos são médias por quadro de todas as vistas. Capturas são totais, tri./captura é a média condicional. G/T/P conta geometrias, texturas e programas consultados no renderer. MiB estimados apenas dos alvos observados, com cor conhecida, profundidade nominal e eventual armazenamento separado de MSAA. Não inclui toda a VRAM do driver. No Studio o alvo de volumetria de 144×64 permanece residente em B e não foi redesenhado durante a amostra. Os 0,035 MiB de diferença observada não são economia de memória. A instância dos acessórios cria variantes de programa nos dois capítulos, sem alvos adicionais. Não houve liberação de alvos no interior das séries aquecidas.

| Trajetória | Mundo · px | Draws/q | Triângulos/q | Capturas | Tri./captura | Alvos MiB | G/T/P | Erro máx. médio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 384×216 | 330,1 → 147,1 | 237.896 → 235.414 | 6 | 147.753 → 143.882 | 12,00 | 112/66/56 → 112/66/59 | 0,0004 |
| Selva · dia no rio | 384×216 | 330,1 → 147,3 | 237.959 → 235.503 | 6 | 147.753 → 143.893 | 12,00 | 112/66/56 → 112/66/59 | 0,0001 |
| Selva · caminhada sob copas | 384×216 | 340,2 → 157,8 | 274.005 → 267.471 | 6 | 183.656 → 162.881 | 12,00 | 112/66/56 → 112/66/59 | 0,0003 |
| Selva · margem com chuva | 384×216 | 345,0 → 162,6 | 263.655 → 261.001 | 12 | 143.911 → 141.714 | 12,00 | 112/66/56 → 112/66/59 | 0,0026 |
| Selva · tempestade | 384×216 | 338,9 → 156,3 | 239.544 → 237.953 | 12 | 126.218 → 124.345 | 12,00 | 112/66/56 → 112/66/59 | 0,0006 |
| Jardim · água e céu limpo | 384×216 | 328,3 → 146,1 | 275.813 → 272.035 | 6 | 178.326 → 169.792 | 12,00 | 120/60/56 → 120/60/59 | 0,0004 |
| Jardim · caminhada sob copas | 384×216 | 329,3 → 147,6 | 326.803 → 318.534 | 6 | 224.323 → 197.216 | 12,00 | 120/60/56 → 120/60/59 | 0,1086 |
| Jardim · margem com chuva | 384×216 | 340,0 → 157,8 | 300.367 → 294.649 | 8 | 188.244 → 175.280 | 12,00 | 120/60/56 → 120/60/59 | 0,0009 |
| Jardim · tempestade | 384×216 | 335,9 → 153,5 | 275.832 → 271.048 | 8 | 167.641 → 154.939 | 12,00 | 120/60/56 → 120/60/59 | 0,0003 |
| Titanic · céu aberto | 384×216 | 166,7 | 91.184 | 6 | 43.968 | 5,15 | 47/14/84 | 0,0000 |
| Titanic · chuva | 384×216 | 161,1 | 91.480 | 6 | 43.798 | 5,15 | 47/14/84 | 0,0000 |
| Titanic · tempestade | 384×216 | 161,4 | 91.548 | 6 | 43.823 | 5,15 | 47/14/84 | 0,0000 |
| Studio · edição com chuva | 960×429 | 14,5 → 13,5 | 39.605 → 39.603 | 4 | 33.500 | 12,58 → 12,55 | 9/17/15 | 0,0000 |

Erro máx. médio é a maior média de diferenças absolutas RGB por imagem, na escala 0–255. Entre todas as cenas o maior MAE foi 0,1086, o maior desvio pontual de canal foi 112 e a maior média do erro entre variações de quadros consecutivos foi 0,1091. Arredondamento de transformações instanciadas e seleção nas bordas podem diferir. O maior erro ocorreu no quadro 03 da caminhada pelo Jardim, concentrado na luva e na espada. Apenas um pixel teve desvio de canal superior a 100 nesse quadro. A inspeção visual cobre as tomadas fornecidas. Não exclui artefatos em todas as poses ou distâncias.

## Distribuição e F9

Na partida normal da Selva, o arquivo F9 da candidata continha 120 quadros e 113 registros de plano distintos por instante. Foram 9 mudanças de foco, 9 retenções e 95 ajustes dinâmicos. Nesses ajustes, a área restaurada teve p50 de 952, p95 de 1.947 e p99 de 589.824 pixels, com uma restauração integral. Na seleção principal de instâncias, o tempo CPU p50/p95/p99 foi 0,1/0,3/0,9 ms em A e 0,1/0,3/0,8 ms em B. Na vista refletida foi 0,1/1,0/3,7 e 0,2/0,8/0,9 ms. São marcações observacionais dos registros retidos. Como a execução com teclado e captura de tela não alinha os instantes, elas não demonstram uma economia de tempo da seleção isolada.

## Custos por passe

Est./din. conta atualizações estáticas e dinâmicas. Mpx mede a área efetivamente recomposta, incluindo o recorte. Sombras inclui a renderização da profundidade estática, composição e profundidade móvel. No CSV, ms mede o tempo sincronizado em frame/sync e a submissão CPU nas demais linhas. Os contadores de orçamento usam essa mesma coluna. As linhas de submissão completa incluem chamadas sem emissão. O CSV separa ainda volume, mundo, mãos, AO, exposição, bloom, temporal e acabamento com óptica. Ele contém contagem de intervalos, resolução, desenhos e triângulos. O custo amortizado divide o tempo de todas as emissões pelo número de quadros. Uma linha com nenhuma emissão informa a contagem e omite a duração.

| Trajetória | Est./din. | Cópia · Mpx | CPU sombras/q | Timer sombras/q | CPU reflexo/capt. | Timer/capt. | Timer reflexo/q | Timer mundo/q |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Selva · noite no rio | 0/8 | 4,719 → 0,005 | 0,49 → 0,41 | 4,72 → 7,51 | 4,52 → 4,95 | 187,48 → 218,30 | 46,87 → 54,57 | 304,91 → 355,13 |
| Selva · dia no rio | 0/8 | 4,719 → 0,005 | 0,51 → 0,33 | 6,47 → 2,05 | 2,52 → 3,63 | 163,86 → 160,37 | 40,97 → 40,09 | 303,68 → 256,99 |
| Selva · caminhada sob copas | 0/8 | 4,719 → 0,009 | 0,33 → 0,43 | 2,99 → 3,74 | 1,68 → 3,23 | 166,60 → 147,58 | 41,65 → 36,89 | 257,59 → 249,96 |
| Selva · margem com chuva | 0/8 | 4,719 → 0,006 | 0,41 → 0,32 | 2,54 → 1,40 | 2,91 → 3,10 | 150,05 → 134,63 | 75,02 → 67,31 | 216,51 → 216,22 |
| Selva · tempestade | 1/8 | 4,719 → 0,595 | 0,50 → 0,29 | 7,86 → 5,37 | 2,53 → 3,70 | 172,58 → 151,98 | 86,29 → 75,99 | 271,84 → 237,24 |
| Jardim · água e céu limpo | 0/8 | 4,719 → 0,005 | 0,55 → 0,65 | 3,61 → 2,58 | 3,80 → 5,77 | 167,63 → 199,62 | 41,91 → 49,90 | 260,23 → 276,39 |
| Jardim · caminhada sob copas | 0/8 | 4,719 → 0,008 | 0,30 → 0,28 | 3,53 → 1,73 | 3,25 → 3,85 | 237,88 → 195,52 | 59,47 → 48,88 | 296,42 → 287,13 |
| Jardim · margem com chuva | 0/8 | 4,719 → 0,006 | 0,53 → 0,35 | 3,83 → 1,95 | 2,96 → 3,39 | 155,91 → 149,07 | 51,97 → 49,69 | 219,91 → 211,65 |
| Jardim · tempestade | 1/8 | 4,719 → 0,595 | 0,46 → 0,63 | 6,96 → 7,34 | 2,56 → 3,89 | 221,74 → 181,97 | 73,91 → 60,66 | 285,91 → 272,00 |
| Titanic · céu aberto | 0/8 | 0,000 | 0,21 → 0,21 | 6,72 → 3,49 | 4,78 → 4,27 | 44,02 → 34,12 | 11,00 → 8,53 | 200,73 → 172,36 |
| Titanic · chuva | 0/8 | 0,000 | 0,24 → 0,21 | 7,10 → 7,92 | 5,00 → 4,40 | 35,98 → 56,10 | 9,00 → 14,03 | 233,07 → 251,18 |
| Titanic · tempestade | 0/8 | 0,000 | 0,24 → 0,20 | 4,18 → 3,72 | 4,50 → 3,93 | 27,26 → 31,19 | 6,82 → 7,80 | 167,59 → 180,89 |
| Studio · edição com chuva | 0/0 | 0,000 | — | — | 0,45 → 0,83 | 5,04 → 6,10 | 0,84 → 1,02 | 60,90 → 59,25 |

## Controles causais

Na Selva à noite, o mesmo quadro do piloto a 384×216 permitiu separar as mudanças abaixo. As séries curtas de quatro ou seis amostras servem para contar trabalho emitido. Não são projeções de tempo nem somas de ganhos. O controle de pós-processamento verificou a sequência de sete passes, uma única vinculação do destino final e restauração da projeção após a apresentação.

| Mudança isolada no piloto | Quantidade observada | Antes | Depois |
|---|---|---:|---:|
| Recorte sobre profundidade estática | Texels de uma composição | 589.824 | 680 |
| Frustum dos acessórios | Draws das mãos | 216 | 205 |
| Agrupamento rígido com filtro inicial | Draws das mãos | 205 | 192 |
| Grade independente no espelho com setores originais | Triângulos na captura | 147.753 | 149.481 |
| Permissão explícita do gancho metálico de fragmentos | Draws das mãos | 192 | 36 |
| Refinar limites espaciais sem alterar a malha | Triângulos na captura | 149.481 | 147.945 |
| Filtro de instâncias de vegetação | Triângulos na captura | 147.945 | 143.861 |

Os controles WebGL incluem 1294 pixels vermelhos do marcador situado fora da câmera principal, retenção de alvos compartilhados, invalidação, retorno sem água e retorno de contagens após descarte. A amostra do primeiro piloto de setores levou ao ajuste da granularidade. A seleção final por eixos orientados foi verificada também contra uma caixa comprida atrás do plano oblíquo. O cronômetro da seleção CPU isolada por objeto não participa das conclusões.

## Auditoria e limites do reuso

- **Luz.** O rig mantém os mesmos mapas, filtro, penumbra, bias, foco estabilizado, tolerância orbital e cadência máxima existente. Em uma atualização de profundidade com base estática, compara transformações efetivas, instâncias, geometria e ossos. Projeta a ocupação anterior dos móveis alterados no espaço da luz, com margem de dois texels. Restaura a base ali e redesenha os móveis alterados e os que cruzam a restauração. A escrita nova não é recortada. Folhas neutras na profundidade estática continuam com vento na vista colorida. Materiais de profundidade próprios, deformações desconhecidas, remoção, falha ou mudança do referencial conservam o caminho integral. A API aceita a união dos bounds anteriores e novos numa invalidação localizada. Na ausência dessa união a invalidação é global.
- **Movimento.** Não há temporizador novo. O cache só dispensa trabalho com entradas equivalentes. Órbita, teleporte, máscara de oclusores e troca de mapa mantêm prioridade. Projéteis que projetam sombra seguem o mesmo contrato dos móveis. As luzes pontuais continuam nos volumes locais existentes. O feixe do Titanic sempre integra a volumetria. Em pausa e sem feixe, a integral pode ser mantida apenas com profundidade, resolução, direção solar, origem, alcance e raios idênticos.
- **Visibilidade.** A seleção estática conserva a última lista para os mesmos seis planos e transformação, sem Hi-Z ativo. Nenhuma oclusão especulativa nova. A câmera das mãos usa o agrupador de instâncias da engine para folhas rígidas opacas compatíveis. Não altera a malha animada nem remove nós da simulação. Setores de terreno e serra consultam a grade integral, aplicam os planos oblíquos e restauram o índice e os grupos de iluminação. No piloto da Selva a grade inicial isolada aumentou 1.728 triângulos em uma captura, motivando a redução do tamanho dos setores, preservando a resolução da malha.
- **Reflexo e pós.** Na vegetação, a filtragem incide sobre os lotes residentes e LODs fornecidos pelo host. A vista refletida testa caixas orientadas com margem para o vento e a reação. Não recupera plantas já excluídas pelo streaming do host. A seleção da luz é independente. A política da #391, a matriz de projeção, os materiais de água e a transparência continuam iguais. A leitura do histórico de exposição é compartilhada no código do shader. A saída HDR é vinculada uma vez e as inversas originais são restauradas. Não se atribui ganho em ms a essas simplificações individuais.
- **Diagnóstico.** F9 registra a causa do plano, lotes e área restaurada em modo detalhado e conta estouros por série válida. O coletor de submissões separa as vistas e não instala contagem por objeto fora do modo de diagnóstico. O ensaio intrusivo mede cada chamada nativa do passe de luz e de exposição/bloom apenas no navegador de prova.

## Verificações locais

A bateria completa passou em 1480 testes locais. O retorno de qualidade percorreu 768 → 384 → 1536 → 768 → 384 → 1536 → 768 px. A cada troca, o mapa anterior e os lotes da câmera das mãos foram liberados uma vez. A segunda volta manteve as contagens de recursos por preset. A main também cai de 111 geometrias e 65 texturas para 85 e 63 após a primeira troca. A diferença na contagem estabilizada é de três programas, 49 na referência e 52 na candidata. O teste de profundidade compara recorte e composição integral nas três qualidades, inclusive com o ator atravessando o limite anterior. As provas complementares cobrem reflexo fora da câmera, substituição e liberação de alvos, cena seca, viagens Selva–Aqueronte, edição, Play, alteração de luzes, gravação, reabertura e exportação offline do Studio. Nas duas versões, o Studio passou pela translação, rotação e escala de um bloco com o mouse, cancelamento, desfazer, refazer e restauração. As provas de luz verificam o efeito de acender as fontes sobre a luminância de uma região próxima em duas publicações independentes. Na exportação, a diferença média de luminância local ao ativar as luzes foi de 14,731 em A e 14,732 em B na escala de 0 a 255. As cenas de Play e publicação são verificações funcionais e não entram nos percentis do editor.

## Reprodução

Use instalações separadas da referência e da candidata com npm ci. Em ambas execute npm run build, node tools/build.mjs --test divina-comedia titanic e node tools/build-studio.mjs --test. Defina CHROME_BIN com o executável local. O resumo usa FFmpeg para decodificar os PNGs. Para medir em uma GPU física, use NATIVE_GPU=1 no ensaio de orçamento e verifique a identificação do adaptador e a validade dos timers nos arquivos de saída. Na candidata execute os comandos a seguir.

```sh
npm test
RENDER_AUDIT=1 WIDTH=384 BLOCK=4 REPEATS=6 node tools/reflection-budget-browser.mjs ../reference/dist dist dist/audit
node tools/reflection-summary.mjs dist/audit
SCENE=selva SMOKE=1 RENDER_AUDIT=1 WIDTH=384 BLOCK=4 REPEATS=12 node tools/reflection-budget-browser.mjs dist ../reference/dist dist/reverse
SCENE=titanic RENDER_AUDIT=1 WIDTH=384 BLOCK=4 REPEATS=6 node tools/reflection-budget-browser.mjs dist ../reference/dist dist/reverse-sea
node tools/renderer-quality-browser.mjs
node tools/daylight-browser.mjs
node tools/reflection-regions-browser.mjs
node tools/reflection-controls-browser.mjs
node tools/gpu-pass-profiler-browser.mjs
node tools/draw-submissions-browser.mjs
node tools/post-browser.mjs
RELEASE_CLIP=1 node tools/reflection-release-browser.mjs
node tools/studio-transform-browser.mjs
node tools/studio-water-browser.mjs
node tools/studio-local-lights-browser.mjs
```
