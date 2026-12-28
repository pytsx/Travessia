# Corpo inteiro · NPC em controle livre

Revisão optativa para avaliação visual. A referência A é a #284 em `8f77ddb`. B usa o mesmo ator masculino, com 69,1 kg, malha, esqueleto, roupa, luz, materiais, gravidade, terreno e controles do documento. O código de B está em `1aabaaa`. A #274 continua fornecendo os gestos observados. Não houve mudança no catálogo, nos jogos ou na câmera de primeira pessoa.

## Experimentar no Studio

Abra **NPC físico → Ação → Controle livre**. Clique no cenário e segure **W/S** para avançar ou recuar e **A/D** para virar. Também é possível segurar os botões na tela. Ajuste o impulso de 1 a 180 N·s. Zero grau aponta para a frente do ator e +90° para a esquerda. **Espaço** ou **Impulso** aplica a força uma vez. **Surpresa** sorteia na entrada entre 5 e 125 N·s e um ângulo entre −180 e 180°. O autor decide o momento. O documento guarda os valores sorteados. Reproduzir não sorteia de novo.

Para conferir os filmes, use **Projeto → Abrir mundo** com [projeto.json](projeto.json). Selecione **npc-degraus** ou **npc-surpresa**. Também é possível importar os documentos [degraus.json](degraus.json) e [surpresa.json](surpresa.json) em Corpo inteiro. A segunda tomada veio do teclado e do botão Surpresa no navegador, com um impulso de 52 N·s a −179° no passo 76. Os exemplos representam experimentos independentes sobre o mesmo NPC.

- [Tomada livre no editor](Travessia-Controle-Studio.mp4) · 16,67 s. Subida, meia-volta, descida e impulso no passo 484. Captura da janela após reabrir o projeto. Cada imagem mostra dois passos de simulação a 60 Hz por intervalo de vídeo.
- [A/B a 1×](Travessia-Livre-AB.mp4) · 33,87 s. Frontal, lateral, rampa com aceno e queda de costas. O gravador usa o canvas nativo do Studio e verifica a identidade do documento e da matriz da câmera em cada par. A não tinha os comandos livres. Para esse A/B, ambas usam os mesmos comandos da #284.
- [A/B a 0,5×](Travessia-Livre-Lenta.mp4) · 15,2 s. Cada passo de 1/60 s vira um quadro a 30 fps. Amarelo indica centro de massa e verde, contatos. Os números correspondem à rigidez efetiva configurada no eixo de flexão esquerdo em N·m/rad. As barras são logarítmicas.

Na comparação frontal, o alcance das mãos e a flexão depois do contato continuam visíveis. As mãos entram nos passos 75 e 78 nas duas versões. O primeiro contato do volume da cabeça passa de 81 para 92. Na retomada de costas, observe a mão que ainda está apoiada em B perto de 8,5 s do filme lento. A subida do tórax é mais gradual. Ainda existe uma transição perceptível entre sentar-se e passar o peso aos pés. O julgamento estético permanece aberto.

## Documento, autoria e relógio

A versão 1 do NPC permanece válida. Só a ação `free` admite `commands` no documento corporal. Cada entrada carrega `tick`, `move` e `turn` inteiros. Os dois eixos aceitam −1, 0 ou 1 e permanecem ativos até a próxima entrada. O par opcional `force` e `angle` cria uma borda de impulso horizontal na raiz. Os passos são estritamente crescentes, após o primeiro quadro de inicialização e antes do fim. Limite de 192 entradas, uma por passo. A tomada padrão dura 30 s.

O mesmo transporte rege pausa, busca, repetição e gravação. Editar depois de retroceder corta o sufixo ainda não executado. Um evento de soltar a tecla no mesmo passo preserva o impulso. Perder foco solta os comandos mantidos. Os losangos mostram os impulsos. **Limpar comandos** conserva a anatomia e os clipes. Desfazer e refazer usam o histórico do Studio. **Salvar no projeto** seguido de **Salvar mundo** conserva o documento. **Exportar NPC em HTML** entrega o mesmo player offline controlável. As mudanças no player são temporárias. A exportação integral de um jogo ainda não incorpora automaticamente o piloto.

## Como o corpo responde

1. O compositor amostra a referência no tempo do Studio. O espaçador de repouso cede prioridade aos gestos observados. Os testes da #274 verificam a relação clavícula–mão, orientação da palma e dedos. A IK mantém a sola e o balanço da pelve quando o KCC tem autoridade. O ponto de contato roda com a bota em balanço e fica fixo no mundo sob carga. O planejador testa as extremidades e os quatro cantos da área de apoio. Na descida ele consulta a borda atrás do calcanhar. Na virada, reduz a velocidade de avanço e prevê o rumo do próximo apoio.
2. Uma mudança pequena de velocidade durante a passada pode caber no próximo apoio. O controlador estima o desvio adicional do ponto de captura pela diferença entre a velocidade com impulso e a velocidade desejada, multiplicada por √(altura do centro de massa / g). Quando o desvio cabe na meia sola, o KCC recebe a variação de velocidade uma única vez, conserva a aceleração limitada e continua a passada. Exige contato confirmado, impulso horizontal na raiz e marcha livre. As demais solicitações seguem a admissão do Rapier. Recusa por alcance, orçamento, bloqueio ou falta de apoio consome a borda.
3. Com uma instância articulada ativa, o KCC suspende a condução. Impulsos subsequentes chegam à mesma instância. A referência continua disponível aos motores, sem escrever a pose física. Um único passo no mundo compartilhado integra 15 corpos e 14 juntas. O orçamento nativo máximo continua em 120 corpos e 115 juntas. A caminhada sem instância usa zero corpos articulados. A política anterior de distância e importância continua disponível. A prova de custo desta revisão é de um NPC.
4. A política da #284 separa tronco e pelve e conserva a massa. O cotovelo do exemplo respeita os limites do autor dentro de −0,18 a 2,40 rad. Os joelhos começam na flexão medida. O contato do crânio acompanha o osso da cabeça, com a junta no pescoço. O reflexo tem latência de 108 ms e recrutamento de 245 ms. O apoio de mão ou antebraço inicia a cedência de 240 ms. Sem contato, a proteção tem prazo de 1,35 s. Joelhos e quadris cedem até 88% da rigidez inicial e 60% do amortecimento. Após a acomodação, a rigidez cai a zero no repouso. Um apoio oblíquo prolongado pode carregar ombro e coxa sem tocar o peito.
5. O controlador preserva o modelo de força do Rapier 0.19.3. O limite de esforço reduz os ganhos do pedido PD. A API usada não garante um teto rígido para o torque final do solver. As juntas esféricas continuam usando a ligação WASM verificada por eixo. A frequência natural de contato do mundo do NPC é 120 Hz. O relógio permanece em 60 Hz. A ilha ativa do piloto usa 24 iterações adicionais na raiz, antes 20. Mãos e antebraços limitam o atrito a 0,5 para permitir deslizamento. Somente a previsão de colisão da mão cresce com a distância de aproximação de um passo, limitada pelo comprimento do segmento.
6. Depois de 24 passos em repouso, o pedido de levantar verifica espaço e apoio. O controle avança por preparação, apoio, flexão, transferência e extensão. De costas, o recrutamento passa de 0,78 para 1,2 s e o momento permitido cresce de 32% a 40% do peso vezes altura conforme o apoio é transferido. O controlador considera quanto o centro de massa projetado ainda fica atrás dos pés. Continua havendo assistência angular externa limitada nos apoios. O controlador não aplica um impulso vertical de levantamento ao piloto. A tentativa dura no máximo 8 s. Sem estabilidade não há transferência de autoridade. O Studio indica a retomada bloqueada.
7. A transferência exige 12 passos estáveis e aceitação do deslocamento pelo KCC. A posição mundial da raiz é preservada. Em controle livre o primeiro passo inspeciona a pose física e os seguintes compõem a referência antes da IK durante 0,32 s. O próximo apoio parte da sola real. A transferência desocupa toda a instância. O movimento pretendido volta após essa passagem.

## Causas e medidas

[Dados da referência](../response/B.json) · [medição atual](measurements.json) · [tempo por estado](cost.json). Distâncias em mm. O maior contato do Rapier é o negativo da menor distância de contato do solver. A folga da pele usa os vértices deformados com peso de pelo menos 0,6 em pé, dedos ou cabeça contra os mesmos sólidos e a altura do terreno. O sinal negativo indica pele sob a superfície. A folga entre cápsulas de autocolisão é outra medida.

| Mesmo estímulo | #284 | B |
|---|---:|---:|
| Pior contato do Rapier nos 11 percursos físicos | 17,896 | 13,690 |
| Pior contato na rampa | 17,896 | 5,080 |
| Pele da bota na queda à esquerda | −16,435 | −2,859 |
| Pele da bota na jornada dos degraus | −9,211 | −9,049 |
| Folga mínima da cabeça nos degraus | 12,573 | 12,585 |
| Deslocamento máximo da cabeça por passo ao levantar de costas | 56,756 | 42,5 aprox. |
| Assistência angular máxima de costas em N·m | 255,094 | 226,750 |

- Na rampa, a mão esquerda fechava 58,8 mm no passo anterior ao pior contato e a previsão cobria 36 mm. Alterar só a previsão de aproximação reduziu o pico do cenário para 4,128 mm. A correção conjunta alterou a trajetória. O pico final da rampa é no pé esquerdo. O maior pico do conjunto é no pé esquerdo no plano, passo 292.
- O tornozelo estava no centro de uma caixa de 55 mm de meia largura. As extensões da malha eram 38,07 e 71,38 mm. Centralizar a área de apoio pelos extremos medidos, em vez de alargar a bota, eliminou a maior parte da diferença lateral. Usar apenas essa correção com a previsão aumentou o pico de giro do punho na rampa para 45,152 rad/s. A redução de atrito de captura e as iterações locais trouxeram o pico do cenário para 15,265 rad/s. A queda lateral piorou ligeiramente no contato do solver, de 7,857 para 8,166 mm.
- No controle livre, rolar em torno de uma caixa plana deixava a ponta elevada. O perfil usa a envoltória dos vértices em 13 ângulos entre 0 e 0,6 rad, calculada uma vez por montagem. A posição de contato considera a normal local. Nos quatro percursos sem impulso todos os passos têm apoio medido.
- No segundo impacto em degraus, a pose física terminou com os pés separados por cerca de 87 cm em profundidade. A interpolação das rotações após IK levava a sola a −53,463 mm. A ordem atual reduziu a invasão na transferência para 1,271 mm. O primeiro passo de retorno preservou a pelve, com deslocamento abaixo de 0,01 mm. O pico nos passos posteriores da mistura foi 18,2 mm.
- As 11 trajetórias físicas anteriores passaram os limites originais e retornaram ao KCC. Nas oito tomadas livres, todos os 3.243 passos sob o KCC tiveram pelo menos uma sola a até 12 mm do chão e um apoio declarado. A pior distância de contato do Rapier foi 13,708 mm. A curva com impulso teve pico de giro de 25,329 rad/s, ligeiramente acima da régua de 25 dos ensaios antigos. O custo e a confiabilidade fora desses casos ainda precisam de avaliação.

### Caso conhecido para reproduzir

Em `series` no plano e na rampa, o NPC absorve 8 N·s durante a passada, dá um passo após 36 N·s e volta ao KCC. Depois de 112 N·s a −118° ele cai e não consegue manter dois apoios para completar a extensão. A tentativa expira e o NPC fica em repouso sob autoridade física. As tomadas estão em [body-npc-takes.mjs](../../../tools/body-npc-takes.mjs). A saída conserva `last=resting` e `recovery=blocked`. As outras seis tomadas terminam em pé. Não habilitar globalmente com base nesta prova.

## Tempo de execução

Um NPC no Node v24.16.0, Intel(R) Core(TM) Ultra 9 285H. Milissegundos de relógio por passo de simulação, excluídos renderização, montagem, leitura dos vértices para medição e E/S. Uma rodada de aquecimento por conjunto. A e B percorrem o plano, a rampa e os degraus cinco vezes. Livre percorre as oito tomadas três vezes. Repetimos invertendo A e B. Cada série inclui 15 descartes de A, 15 de B e 24 de Livre, todos com zero corpos e juntas residuais. Os máximos incluem picos do processo. Não se pode atribuí-los à GPU nem inferir FPS de uma sessão interativa.

| Série | Cenário | Passos | p50 | p95 | p99 | Máximo | Acima de 16,67 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | A | 11700 | 0,5331 | 1,4304 | 1,9462 | 4,5238 | 0 |
| 1 | B | 11700 | 0,7035 | 1,8542 | 2,9849 | 110,9025 | 3 |
| 1 | Livre | 19326 | 0,6899 | 1,8256 | 3,4492 | 67,5000 | 19 |
| 2 | B | 11700 | 0,4007 | 1,3056 | 1,7533 | 5,1419 | 0 |
| 2 | A | 11700 | 0,3660 | 1,2128 | 1,7495 | 4,2177 | 0 |
| 2 | Livre | 19326 | 0,4376 | 1,3671 | 1,8274 | 6,8545 | 0 |

O p95 de B no percurso original aumentou nas duas séries. Na segunda a diferença foi de 0,093 ms. As duas séries do controle livre tiveram 19 e 0 passos acima do orçamento, respectivamente. Os picos da primeira medição precisam de uma captura com o diagnóstico do host em equipamento real. O arquivo de custo inclui dados de coleta de lixo, medições de tempo de thread quando disponíveis e os percentis por estado.

## Repetir localmente

Execute na raiz com as dependências do repositório, Chrome em `CHROME_BIN` e FFmpeg para filmar. Use uma cópia intacta da #284 em `dist/base284` para a referência. A captura do editor exige a compilação do Studio. As tomadas de teclado e o sorteio variam, os arquivos salvos reproduzem os valores.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/body-npc-sampling.mjs --push --free
node tools/body-response-cost.mjs
node tools/body-response-cost.mjs --free
node tools/build.mjs
node tools/build-studio.mjs
node tools/body-npc-browser.mjs
node tools/body-npc-browser.mjs --live --record
node tools/body-motion-capture.mjs dist/base284 dist/controlA slope:0:704:2 flat-back-100:0:455:1 flat-forward-100:0:406:2 flat-left-100:0:460:2
node tools/body-motion-capture.mjs . dist/controlB slope:0:704:2 flat-back-100:0:455:1 flat-forward-100:0:406:2 flat-left-100:0:460:2
node tools/body-motion-film.mjs dist/controlA dist/controlB dist/films --control
```

O teste de navegador executa offline. A validação de teclado inclui um sorteio real, desfazer, salvar, reabrir e comparar o estado do player independente com o editor em oito instantes. A suíte passou em 920 testes. As novas tomadas são evidência do piloto e mantêm os casos de falha visíveis.
