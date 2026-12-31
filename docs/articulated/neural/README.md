# Controle motor aprendido no Travessia Studio

> **Atualização R4** — [Treino Python, Studio, resultados e reprodução](R4.md). As seções abaixo preservam o histórico de R1 a R3. Para treinar na edição atual, abra o Studio pelo treinador local.

**Pesquisa experimental. Homologação bloqueada.** A rede conseguiu modificar uma trajetória no Rapier e devolver o personagem à patrulha. Nenhuma das três candidatas superou a referência na matriz conhecida e na confirmação inédita. A v22 igualou os 11 êxitos anteriores. Não atuou em nenhum dos 24 ensaios de confirmação nem nas seis visitas originais. A seleção continua desligada no jogo.

A referência desta rodada é [677b953](https://github.com/pytsx/Travessia/commit/677b953ee4ef7066d1434d7d54a9c8ef92112da7) com a recuperação bilateral e a proteção dos braços. Os relatórios de [apoio](../apoio/), [autoridade](../autoridade/) e [controle](../controle/) continuam válidos como histórico. A comparação abaixo repete o controle com as mesmas entradas usadas em cada candidata.

## Começar pelo Studio

1. Abra o HTML do Studio em um navegador com WebGL 2. Em **Documentos**, escolha **Aprendizado motor**. Também há uma entrada no documento de NPC físico. A simulação local abre uma comparação da referência com a v8.
2. Em **Abrir estudo**, selecione `Estudo-Travessia.json` do pacote ou gere o arquivo com `node tools/motor/pack.mjs` após o treino. Ele contém as 26 rodadas, 23 versões de v0 a v22, oito cenários de treino e zero avaliações humanas. O seletor mostra geração e identificação curta para distinguir linhagens.
3. Comece pela mudança de direção 100047. A v8 retorna no passo 485 e o controle no 545. A subida mede 3,69 e 3,86 mm, respectivamente. O pico total dos dois é 6,86 mm. Vá ao caso 100114 para investigar dois impactos. Em **Histórico de rodadas**, cada botão repete o primeiro cenário da rodada com o modelo de entrada e o vencedor.
4. Arraste para orbitar, use a roda para aproximar e Shift ao arrastar para mudar a altura. Examine a curva de penetração, o pico, a margem, a velocidade, as reações nos contatos e os limites do eixo que mais recebeu correção. Ajuste câmera, velocidade ou quadros sem alterar a simulação. O vídeo 3D usa todas as transformações gravadas nos passos do Rapier.
5. Marque **Início** e **Fim**, vote, escolha o motivo e decida se autoriza o uso no treino. **Registrar avaliação** acrescenta um registro. Vote de novo para preservar uma reavaliação. Uma avaliação inconclusiva continua no histórico. Clique no registro para recalcular as tomadas e verificar as trajetórias.
6. Em **Configurar impacto**, varie o apoio, a marcha, o estímulo e o terreno. **Simular A e B** atualiza a tomada. **Guardar caso** separa exemplos para o currículo. Há treino sobre o caso em exibição, quatro condições variadas, até oito casos guardados ou até oito exemplos autorizados. Cada rodada do Studio compara o ponto de partida e duas perturbações simétricas. Pausar aguarda o episódio atual. Retomar em memória continua a fila. Ao reabrir uma rodada parcial salva, o programa repete o lote a partir das entradas preservadas.
7. **Validar em 4 casos** executa oito episódios pareados e permite rever cada par. Validação não entra na fila de treino. É um conjunto reutilizável e pequeno. A prova cega fica fora do painel de autoria.
8. **Salvar estudo** conserva versões, histórico e entradas. **Exportar política** grava só a especificação e os pesos de B. **Testar B no NPC** usa a tomada no editor, onde é possível salvar no projeto e dar Play. Selecionar uma versão anterior reverte a escolha. O estudo é local e precisa ser salvo antes de fechar a página.
9. Na Divina, abra **Opções** no menu inicial, marque **Corpo físico dos Dízimos** e carregue o JSON da política. Confira a versão indicada e inicie uma partida. **Usar referência física** limpa a seleção. O arquivo de pesos fica apenas em memória. O jogo não escreve pesos nem registra votos. Reabrir um save recria o capítulo e não restaura uma queda em andamento.

## O que foi aprendido

O treino otimiza uma rede compartilhada pelos eixos das duas pernas, tronco e braços na fase de subida. Ela ainda depende da solução analítica para proteção, busca de apoio, marcha, decisão de levantar e transferência. O código não contém exceção para Dízimo, capítulo, semente ou direção ensaiada.

- O contrato de [inferência](../../../engine/src/articulation/motor-policy.js) expõe 49 entradas, oito unidades ocultas com softsign e uma saída limitada. São 409 parâmetros em ponto flutuante. O JSON contém a sequência de entradas, normalização, ativação, frequência, amplitude, versão de ativação e geração. O navegador usa operações escalares em JavaScript. Não requer servidor, GPU, ONNX ou backend de treino. A ordem de soma é fixa. Os testes não garantem igualdade bit a bit entre plataformas diferentes.
- Cada passo usa dados físicos anteriores. Gravidade, velocidade do centro de massa, centro de pressão e intenção de movimento são expressos no referencial local da raiz. Entram cargas de solas, palmas, joelhos e cotovelos, atrito e normal de superfícies em contato, margem de captura, rotação, massa, fase, limites, ângulo, velocidade, comprimento, lado e ação anterior. A entrada satura em ±2. A rede não tem uma previsão de obstáculos. Percebe o contato quando ocorre. O controlador anterior conserva as sondagens físicas de apoio.
- A saída altera uma única vez o alvo solicitado à junta, em até 0,12 rad e com variação nominal de até 0,0144 rad por passo, antes de aplicar os limites anatômicos e o PD existente. Não movimenta a raiz, não muda velocidades e não escreve poses no corpo dinâmico. A física continua a 60 Hz. Um perfil não compatível produz fallback diagnosticado. A importação recusa pesos malformados.
- A v8 reage a contato próprio ou demora. A v16 espera persistência da transferência por mais de 2,07 s, estabilização por 0,96 s ou flexão por 1,56 s. A v22 exige também velocidade do centro de massa abaixo de 0,075 vezes a escala por mais de 0,5 s. Uma vez ativada, a rede permanece na recuperação. Trocar o contrato é uma intervenção manual registrada nas gerações 9 e 17. As demais mudanças de pesos vêm do otimizador.
- Limite físico importante. O controle herdado envia impulsos angulares auxiliares de tronco e raiz. Foram medidos e desativados em um ensaio separado. Uma atuação residual interna sobre esse controle não basta para alegar recuperação autônoma. As forças exibidas são médias por passo a partir de impulso medido. O esforço é solicitação PD. A soma de módulos dos impulsos angulares auxiliares está em N·m·s. Nenhum desses valores é trabalho mecânico observado em joules.

### Contratos e fronteiras

| Área | Fluxo exercitado |
| --- | --- |
| `recipe`, `controller`, `intent`, `dynamics` | O host controla o KCC até uma aquisição válida. Uma única concessão do mundo rígido recebe a intenção e a política. O host só volta a mover o corpo depois da adoção permitida. |
| `centroidal`, `reaction`, `support-sensor`, `articulated-contacts` | Centro, margem, reações, carga da face da sola, contatos de pele e autocolisão continuam no caminho físico existente. |
| `response`, `arm-reach`, motores | A proteção e a fase são resolvidas antes da correção de alvo. A rede não aplica um segundo torque em paralelo. |
| `rigid-bodies`, `runtime`, `core` | Rapier, limites, streaming e relógio da engine permanecem compartilhados. O treino isolado cria um mundo por ensaio com a mesma implementação. |
| `guard-body`, `guard-pose`, `dizimo-pilot`, `elenco`, `jogo` | O jogo fornece a opção e o recibo. Cast, dano, morte, render e patrulha mantêm seus proprietários. |
| Studio | O documento de NPC, o palco, o inspetor e o workspace de animação compartilham seleção e receitas. O Worker local usa `compileNpc`, `previewHost` e `driveNpc`. Os replays são observações somente para leitura. |

## Método e limites de aprendizagem

[DeepMimic](https://arxiv.org/abs/1804.02717) combina rastreamento de movimento e tarefa. Aqui os gestos autorizados e a marcha já existentes inicializam o corpo e fornecem a referência. Não há uma biblioteca homologada de recuperações humanas retargeteadas para recompensar rastreamento. [AMP](https://arxiv.org/abs/2104.02180) aprende um prior adversarial de movimento. Um discriminador treinado apenas nas quedas atuais tenderia a premiar os defeitos do próprio controlador. [PHC](https://openaccess.thecvf.com/content/ICCV2023/html/Luo_Perpetual_Humanoid_Control_for_Real-Time_Simulated_Avatars_ICCV_2023_paper.html) trata a cobertura de falhas e a recuperação sem força externa. Isso motiva o currículo e a ablação interna, cuja falha impede alegar equivalência. Nenhum dado, código, checkpoint ou modelo dessas publicações foi incorporado. Usamos os ativos do repositório e os respectivos créditos do build.

O [otimizador](../../../engine/src/articulation/motor-learning.js) faz busca aleatória antitética em pesos, com o incumbente e quatro variações por lote offline. Os cinco modelos recebem as mesmas quatro condições. O processo inicializa a leitura de saída em zero e preserva a versão corrente quando ela vence. A cada rodada, o arquivo de treino guarda sementes, candidatas reproduzíveis, métricas por caso, pontuações e pesos vencedores. Foram 240 + 160 + 120 = **520 execuções físicas** em 104 condições de treino distintas das 104 históricas. A simulação usa o mesmo Rapier da engine, até 900 passos por tomada. A CPU treina em quatro Workers Node ou em um Worker do Studio. Não houve treinamento de uma política completa por PPO ou por captura de movimento.

O currículo intercala marcha, curva, frenagem, golpes oblíquos, frontais, traseiros e laterais, ombro, repetição, escada, obstáculo, rampa e equilíbrio. Randomiza massa, escala, velocidade, atrito e geometria. A queda determina a orientação de repouso. Não há cobertura balanceada comprovada de bruços, costas e ambos os lados. A borda foi testada na campanha. O conjunto inicial teve viés de anatomia pelo primeiro sorteio do gerador. Foram 23 de 104 exemplos masculinos no treino e os conjuntos de 24 por fase da validação e teste iniciais usaram só o rig masculino. A confirmação final foi fixada em 12 de cada rig antes da execução, com entradas idênticas para os quatro controladores.

A utilidade combina devolução verificável ao KCC, apoio ou marcha por 120 passos, margem, penetração na subida e ao longo da tomada, deslizamento ponderado, rotação, impacto de cabeça, demanda e assistência. Rejeita estímulos perdidos, fallback e valores não finitos. Um pico baixo com o corpo bloqueado não passa. Ficar em pé por menos de 120 passos não passa. A função de treino ainda pode favorecer uma subida que termine com contato indevido. O critério de aprovação é recalculado separadamente. O relatório registra falhas mesmo quando a recompensa aumenta.

O ajuste de preferências segue a ideia de comparar trechos de [Christiano e colaboradores](https://arxiv.org/abs/1706.03741). Uma regressão logística de Bradley–Terry estima preferência por seis medidas do trecho, incluindo rotação, mudança de giro, deslizamento, penetração, margem e demanda. Aprovar ou reprovar compara B com a origem neutra. A categoria é uma anotação de diagnóstico. O ajuste usa o voto e os sinais físicos do intervalo, sem interpretar texto livre. Avaliações autorizadas podem ser reutilizadas nas rodadas seguintes. O histórico registra os IDs incorporados em cada rodada. Nenhum voto altera diretamente um tensor. Com votos, o seletor exclui candidatas com menos êxitos físicos que a melhor do lote. A contribuição limitada de preferência não muda o limiar de 4 mm. Os identificadores de trajetória detectam alterações acidentais e não autenticam arquivos externos.

## Comparação pareada

O critério histórico de [matriz](matrix.csv) combina estado controlado e pico de até 4 mm **na subida**. O simulador desta matriz termina ao adquirir controle. Não mede marcha posterior. A coluna integral exige ainda pico de até 4 mm em toda a trajetória observada. Os 104 casos são externos ao treino. A matriz era conhecida e foi examinada entre fases. Ela não é uma segunda prova cega.

| Variante | Atuou em | Controle | Subida válida | Ganhou / perdeu vs. referência | Integral |
| --- | ---: | ---: | ---: | ---: | ---: |
| Referência | 0 | 30 | 11 | 0 / 0 | 0 |
| v8 | 104 | 31 | 7 | 2 / 6 | 0 |
| v16 | 98 | 28 | 7 | 0 / 4 | 0 |
| v22 | 55 | 30 | 11 | 0 / 0 | 0 |
| Leitura de saída zerada | 104 | 30 | 11 | 0 / 0 | 0 |
| v8 sem sinais diretos de contato | 104 | 21 | 5 | 2 / 8 | 0 |
| Referência sem assistência | 0 | 0 | 0 | 0 / 11 | 0 |
| v8 sem assistência | 102 | 0 | 0 | 0 / 11 | 0 |

Atuou significa que o adaptador entrou na fase de inferência. A saída zerada reproduziu exatamente retorno, picos e assistência do controle. Na máscara, zeramos os pesos das entradas diretas de contato e preservamos os contatos do mundo, a lógica de ativação e as reações da referência. A diferença mede a dependência desses canais e não todo o efeito causal dos contatos. A v8 sem assistência terminou 81 vezes na flexão. A v22 falhou 40 vezes em transferência e 29 em estabilização. Aguardar mais preservou resultados da referência e reduziu as ocasiões em que a política podia agir.

| Protocolo com o NPC completo | Referência | v8 | v16 | v22 |
| --- | ---: | ---: | ---: | ---: |
| Casos históricos do Studio com retorno e até 4 mm na subida | 8/21 | 9/21 | 8/21 | 8/21 |
| Oblíquo, mm na subida | 4,54 | 9,52 | 4,54 | 4,54 |
| Ombro em marcha, mm na subida | 15,43 | 3,85 | 6,08 | 15,43 |
| Confirmação inédita pareada, incluindo equilíbrio | 8/24 | 7/24 | 8/24 | 8/24 |
| Somente casos de confirmação com impacto | 6/22 | 5/22 | 6/22 | 6/22 |
| Trajeto integral com impacto | 0/22 | 0/22 | 0/22 | 0/22 |

Na [validação e teste por semente](validation.csv) de cada etapa, respectivamente, a v8 obteve 9 contra 8 e 8 contra 10. A v16 empatou em 10 e 10. A v22 empatou em 12 e 10. Cada par usa 24 exemplos. Os blocos das etapas são distintos, por isso só a confirmação de sementes 305000 a 305023 permite comparar todas diretamente. Nela a rede atuou em 18, 8 e 0 tomadas, respectivamente. Os dois casos que passam o critério integral são os de equilíbrio sem impacto. Não há evidência de superioridade ou naturalidade humana.

### Divina Comédia

Na [campanha](campaign.csv), o teste exige um retorno vivo e pelo menos 120 passos de patrulha com deslocamento real, uma chamada KCC e nenhuma atuação simultânea do Rapier. Os retornos aceitos também satisfazem a sequência contínua. Os arquivos de verificação guardam todas as 1.020 amostras por visita, dano, reinício do capítulo e carga.

| Visitas | Referência | v8 | v16 | v22 |
| --- | ---: | ---: | ---: | ---: |
| Seis originais, limite na subida | 5/6 | 4/6 | 5/6 | 5/6 |
| Seis originais, limite integral | 1/6 | 0/6 | 1/6 | 1/6 |
| Três novas, limite na subida | 2/3 | 2/3 | 2/3 | 2/3 |
| Três novas, limite integral | 0/3 | 0/3 | 0/3 | 0/3 |

O frontal da v16 conserva 1,113 mm na subida, mas a queda atinge 7,926 mm antes disso. O degrau devolve controle antes da morte sem voltar a patrulhar. Na lateral filmada, a v16 atuou por 43 passos, limitou a maior correção a 0,054 rad, chegou ao KCC em 506 e patrulhou de 747 a 1019, com 3,876 mm. A referência chegou em 502. As novas posições foram fixadas após o treino. Na rota 234898 a v8 não retornou e alcançou 14,52 mm na subida. As outras retornaram com 5,55 mm e também falharam.

Na travessia com o elenco completo, v16 retornou em 652, 429 e 433, respectivamente nas saídas imediata, +11 e +19. A patrulha durou 348, 571 e 567 passos. Somente o primeiro desses três casos acionou a rede. Na visita letal o guarda morreu no passo 648 sem adoção. O mundo liberou os segmentos e juntas. O replay de **Cast sem render completo** teve 4.363 passos a 30, 60, 120 FPS e cadência irregular, sem divergência em cada versão, incluindo 375 observações ocultas na irregular. A v8 repetiu a falha de 9,934 mm nas quatro. A v16 atingiu 3,066 mm e passou nas quatro. As filmagens em duas câmeras usam render completo no nível gráfico 0 com amostragem a 10 imagens/s da física a 60 Hz. A câmera esquerda é a do jogador e pode perder o guarda de vista na retirada. A câmera direita acompanha o mesmo corpo e o mesmo instante. Não demonstram equivalência de quatro cadências com render completo nem FPS em tempo real.

### Supervisão e teste da versão exportada

A gravação do Studio documenta um teste automatizado, sem atribuir uma opinião ao proprietário. A tomada inicial tem pico de 6,02 mm em A e 13,15 mm em B. O teste marcou 367–395, preferiu A por interpenetração e autorizou o uso. Duas rodadas mantiveram a v8. A terceira trocou 409 pesos. O pico de B caiu a 12,93 mm. A validação no Studio empatou em 1/4. O experimento foi salvo, reaberto, conferido por replay, importado no NPC e executado em Play. Recalcular a seleção sem voto alterou as pontuações e manteve a mesma vencedora nas três rodadas. Não há evidência de que esse voto tenha sido decisivo.

Esta v9 de demonstração deriva da v8 com o contrato inicial. É distinta da v9 de transição para o contrato tardio. No lote adicional de sementes 309000–309023, a referência passou em 8, a v8 em 9 e a v9 de demonstração em 10. As três tiveram apenas 3 êxitos integrais. A v9 de demonstração caiu para 5/104 e 4/6 nas provas anteriores. O mesmo arquivo exportado foi usado na Divina. Na lateral teve 4,236 mm e 283 passos de patrulha. O retorno ao KCC não elimina a reprovação. Nenhum voto simulado entrou na série principal. Veja [contrafactual e novas visitas](followup.json).

## Níveis de detalhe e custo

A admissão de impacto e a transferência têm prioridade. O código mantém uma concessão crítica em detalhe completo. Para atores com política, o histórico de apoio permanece no passo fixo mesmo a distância. A primeira tentativa de limpá-lo mudou o retorno de 449 para 501. O teste atual compara posição do centro, velocidade, estado, contatos, penetração e contador de inferência a cada passo e confirma a mesma trajetória. O modo reduzido dispensa os volumes detalhados e o distante dispensa também o relato de autocolisão do suporte. No KCC não há inferência nem concessão articulada. O piloto de campanha marca interações importantes. Não houve destilação ou redução da frequência de uma recuperação.

[Custos agregados](cost.json) usam Chromium 141 em SwiftShader. Para cada célula, duas repetições de 540 passos de física e atualização dos rigs, com ordem rotativa e uma terceira com 18 renderizações sincronizadas a 1280 × 720. CPU é tempo da thread principal por passo. A parede inclui espera por CPU no ambiente compartilhado. O ensaio força v8 a trabalhar. As versões tardias não chegaram à inferência nessa tomada de 79 N·s.

| Residentes / articulados | CPU controle | CPU v8 | Parede v8 p50 / p95 | Observação e despacho v8 | Rede v8 | Heap JS vivo v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 / 1 | 0,97 ms | 0,96 ms | 0,90 / 5,20 ms | 0,062 ms | 0,046 ms | 50,4 MiB |
| 8 / 8 | 7,96 ms | 7,45 ms | 8,20 / 18,20 ms | 0,130 ms | 0,163 ms | 41,0 MiB |
| 32 / 8 | 12,59 ms | 13,18 ms | 19,30 / 50,80 ms | 0,270 ms | 0,338 ms | 58,5 MiB |

Os tempos dos ganchos incluem instrumentação e resolução limitada do cronômetro. Não interpretar as diferenças pequenas como ganho de desempenho. O heap mede o processo JS no momento da aquisição, com coleta de lixo variável. O teto de 120 segmentos e 115 juntas permite oito atores de 15 segmentos e 14 juntas. Os outros 24 executam referências reais de animação. As esperas medianas por leitura de pixel da v8 foram 153, 1.175 e 1.636 ms. São custos de sincronização e renderização por software. Não há medição da GPU Intel Arc nem comprovação de 30 FPS. O orçamento a 30 FPS seria 33,33 ms para dois passos físicos e toda a apresentação.

### Cena completa com elenco de estresse

O [ensaio do jogo](scene.json) roda o capítulo 1, a IA, Cast, efeitos, terreno e v8. Para controlar a carga, cria guardas adicionais e aplica o efeito de impacto aos elegíveis. Não confundir este ensaio com as visitas pagas. São 540 passos por população em um único mundo, com seis renderizações sincronizadas a 800 × 500, qualidade 0. A mediana usa o percentil empírico por posto. O inverso do tempo de uma amostra sincronizada representa apenas a taxa equivalente dessas amostras. Não é a taxa sustentada da partida.

| Residentes | Pico articulado | Passos com rede, somados entre atores | Passo do jogo p50 / p95 | Passo com render e leitura p50 | Taxa equivalente |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 121 | 3,3 / 16,0 ms | 741,3 ms | 1,35 quadros/s |
| 8 | 8 | 1.279 | 21,2 / 51,4 ms | 821,4 ms | 1,22 quadros/s |
| 32 | 8 | 1.806 | 43,5 / 110,7 ms | 1.435,5 ms | 0,70 quadro/s |

Com 32, houve recusas explícitas por capacidade. A física do jogo e o restante da lógica já excederam o orçamento mediano por passo para 60 Hz com oito ou mais. A medição teve concorrência de outros processos. O tempo de espera inclui a fila do renderizador de software e a leitura do pixel. A memória inicial de heap JS foi 200,5, 215,5 e 231,5 MiB. Os três mundos liberaram os recursos. A meta de jogo a 30 FPS segue aberta.

## Próxima hipótese

Priorizar a geração de impulso por cadeias internas com apoio confirmado antes de aumentar o modelo. A queda já excede o teto na maioria das trajetórias, antes da intervenção da rede. O próximo ensaio deve atuar também na carga e no amortecimento, medir potência por junta, observar obstáculos antes do contato, balancear posturas e reservar outro conjunto cego. Usar referências autorizadas de recuperação e votos reais para testar naturalidade. Só propor promoção se a melhora reaparecer no percurso integral, no jogo com render completo e no hardware alvo.

[Resultados por condição](measurements.json) · [Comandos de reprodução](REPRODUZIR.md)
