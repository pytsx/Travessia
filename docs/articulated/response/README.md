# Corpo inteiro · resposta ao chão

O documento **NPC físico** no Studio é o ponto de entrada. Abra o projeto, selecione o NPC e pause em Corpo inteiro. Na jornada padrão o NPC caminha, acena e recebe o impulso em 4,85 s. Para repetir o detalhe do filme lento, escolha Receber impulso, Plano, Para a frente, 100 N·s e Tentar levantar. O impulso entra em 0,60 s. Ative Mostrar apoios e volumes para ler a fase, os ganhos de flexão à esquerda e a assistência angular. Uma pessoa pode testar também 6 N·s, trocar a direção e revogar a tentativa. O botão de exportação gera o mesmo documento para o player offline.

- [Velocidade normal · 38,9 s](Travessia-Corpo-AB.mp4) mostra os degraus, a marcha e o aceno na rampa de 10° e no plano, o empurrão fraco lateral e as quedas para a frente e para trás.
- [Meia velocidade · 13,57 s](Travessia-Queda-Contatos.mp4) mostra a queda frontal. A 2,60 s compare os braços. Entre 6 e 9 s acompanhe onde estão as mãos, os joelhos e os pés quando a pelve começa a subir. Os pontos verdes indicam contato e o amarelo marca o centro de massa projetado. Os valores são lineares e as barras usam escala logarítmica.
- [Amostras do piloto](A.json), [amostras novas](B.json), [comparação de custos](cost.json) e [quadros e ablações](contact-witnesses.json) separam grandezas que podem produzir aparências semelhantes na imagem.

## O que se vê

A é a #275 no commit `2eb3ac5`. B usa o mesmo humanoide de 69,1 kg, roupa, geometria de entrada, passo de 1/60 s e comandos. O código de B está em `d5e8fb0`. A anatomia de entrada é idêntica. A derivação física de B separa o tórax da pelve. O capturador chama o próprio `bodyStage` do Studio offline e fixa a lente por entrada e tempo. A montagem exige igualdade dos dois documentos e da matriz de câmera em cada quadro. A luz é a da sala. Nenhum ensaio usa sorteio. A 1× gravamos cada segundo passo a 30 imagens/s. A 0,5× cada passo vira uma imagem. O relógio físico mantém a mesma cadência em ambos. O gráfico desenha os contatos com o chão dos manifolds de Rapier com distância até 2 mm e normal vertical acima de 0,55, ou o apoio confirmado pelo IK quando o KCC tem a autoridade. Proximidade não mede força normal.

A leitura mais clara está na frente. Em A, uma mão encosta no passo 85, a cabeça no 103 e a outra mão só no 137. Em B as mãos chegam nos passos 75 e 78 e a esfera da cabeça no 81. São 100 ms e 50 ms de antecedência. Os cotovelos cedem e a extensão das pernas diminui o efeito de joelhos presos. Ainda há contato da proteção craniana. O rosto medido permaneceu pelo menos 11,69 mm acima do piso nessa queda. O impacto de costas produz uma subida do tronco ainda rápida, com giro durante a transferência. A recuperação frontal continua bastante simétrica. É uma prova de um NPC, com revisão visual pendente.

## Diagnóstico e intervenção

**Autoridade.** A pose era rígida mesmo com os motores passivos. Na frente em A, depois do passo 55 a rigidez já era zero. O ombro tinha um grau de liberdade, a pelve e o tórax giravam juntos e o corpo perdia a chance de preparar defesa. O compositor e o IK não continuavam impondo a queda. O controlador guarda a referência em um buffer separado. Enquanto o corpo perde apoio, cai, repousa ou sobe, o motor recusa novos alvos desse buffer. Só o resultado integrado é exibido. Antes do impacto a raiz é do KCC e o IK resolve a base. Cada impulso aceito transfere a autoridade uma vez. O retorno requer estabilidade durante 12 passos, a varredura de espaço livre e a adoção da posição pelo KCC. A mistura de apresentação usa 0,32 s. A câmera do Studio é filtrada separadamente.

**Gesto.** O repouso que delimitava a duração ocupava a máscara inferior. Mesmo com o estilo observado, o compositor da #274 então seguia o caminho comum. O adaptador neutraliza a reserva desse repouso gerado quando há gesto. Em 99 amostras de aceno e 99 de apontar o teste compara a orientação e a posição da mão em relação à clavícula e os dedos antes e depois do ajuste de apoio. Tolerâncias de 1 mm, 0,001 rad para a palma e 0,00001 rad para os dedos. A autocolisão pode girar o cotovelo para afastá-lo do corpo, preservando a mão. A retirada isolada do estilo observado muda a orientação da palma em mais de 1,5 rad no aceno. Não há alteração nos arquivos do catálogo.

**Degraus.** O pico de 106,064 mm mede deslocamento da sola entre duas amostras. No passo 85 para 86, o tornozelo de referência direito sobe de 234,633 a 237,667 mm, mas o ajuste de piso leva a sola de 107,351 a 201 mm quando o extremo cruza a borda. O planejador opcional escolhe uma área que comporte o comprimento da sola, antecipa a primeira borda, preserva o apoio no antepé e permite frenagem. A pelve usa o alcance dos dois membros e desloca o peso para o membro carregado. O IK existente continua resolvendo as articulações. O valor de 71,956 mm restante inclui o movimento horizontal do pé livre.

| Marcha, passos 33 a 152 | Pico da sola A → B (mm) | Menor altura da pele A → B (mm) | Pico vertical da pelve B (mm) | Apoio B |
|---|---:|---:|---:|---:|
| Plano | 80,197 → 66,759 | −8,731 → 0,997 | 15,699 | 120/120 |
| Rampa | 81,132 → 66,761 | −8,858 → 1,011 | 15,898 | 120/120 |
| Degraus | 106,064 → 71,956 | −7,144 → 0,998 | 12,186 | 120/120 |

**Interpenetração.** No empurrão posterior de 100 N·s o canto da caixa do pé direito estava 45,2 mm abaixo do plano no passo 55 de A. O manifold registrou 45,245 mm no passo 56. A série abaixo altera um único fator do piloto nos primeiros 82 passos. Para repetir, aplique as mudanças em uma cópia de A e registre o mínimo de `solverContactDist` em `bodyPool.finish`. Use o mesmo documento de impulso posterior. Desative apenas a contribuição indicada.

| Mudança em A | Pico (mm) |
|---|---:|
| Referência, 20 iterações adicionais, CCD preditivo ativo | 45,245 |
| 40 iterações adicionais | 42,517 |
| Distância preditiva zero | 42,883 |
| Sem o torque de equilíbrio | 46,065 |
| Sem o acréscimo de passada | 43,875 |
| Sem motor do tornozelo | 35,494 |
| Sem motores das cadeias das pernas | 35,637 |
| Frequência natural de contato de 90 Hz | 14,626 |
| Frequência natural de contato de 180 Hz | 12,873 |

A combinação de motores carregando o pé e complacência de contato dominava o erro. O mundo exclusivo do NPC usa 120 Hz em `integrationParameters.contact_natural_frequency`. O host continua integrando a 60 Hz uma única vez. Escolhemos um valor intermediário pela resposta das mãos e dos pés. Em B o mesmo empurrão posterior mede 10,051 mm. O pior manifold dos 11 ensaios ativos mudou para a mão esquerda na rampa, 17,896 mm.

**Malha versus volume.** O centro da esfera do crânio usava apenas a orientação do pescoço. Na revisão intermediária apareciam −10,334 mm de pele no repouso dos degraus. Ancorar o centro no osso da cabeça preservou o raio e a junta no pescoço. A extremidade da bota direita também alcançava −40,431 mm numa queda lateral quando só a normal da sola orientava a caixa. O eixo longo agora segue o pé e o de flexão é perpendicular ao pé e à canela. A mesma bota chega a −5,247 mm. O pior resíduo é −16,435 mm no pé esquerdo no passo 87 da queda lateral esquerda, com cinco passos abaixo de −12 mm. O ensaio mede os vértices com peso de pelo menos 0,6 por osso, incluindo os dedos dos pés. O máximo residual das cápsulas de autocolisão durante a marcha é 6,82 mm e chega a 20,64 mm fora dela. Estes valores não são intercambiáveis com os do manifold.

## Controle físico e limites de uso

O opt-in é `recovery.contactTransfer` na derivação protegida usada pelo documento, com `planSteps` no adaptador de intenções. A validação exige um tronco articulado, dois apoios e duas cadeias protetoras sem sobreposição. O modelo conhece essas funções pela definição dos segmentos. O adaptador de humanoide conhece os nomes dos ossos. A configuração inicial de 30 kg no tronco vira 13,2 kg na pelve e 16,8 kg no peito. A cabeça pesa 5 kg. O total continua em 69,1 kg. O centro de massa é a média ponderada de `worldCom()` dos corpos. Na ausência de tensor explícito Rapier calcula a inércia para cada forma e massa. A troca do colisor do tronco altera a distribuição da inércia mesmo conservando o total de massa. Os 15 corpos e 14 juntas existem durante a transferência de autoridade e retornam a zero. Os limites e a reserva de setores continuam no pool do host.

A perda é reconhecida pela margem de captura, inclinação ou estado de queda. A direção do impulso é projetada no referencial do rig. A defesa frontal recruta ombro, cotovelo e punho com latência de 108 ms e rampa de 245 ms. A cadeia das pernas cede. A distância até a superfície e a velocidade vertical da mão dosam o amortecimento antes do toque. O primeiro contato inicia a absorção, o tronco no chão reduz o tônus progressivamente e em repouso a rigidez cai a zero com amortecimento residual. O sinal de repouso combina a velocidade do centro de massa, movimento linear e angular por segmento ponderado pela massa e confirmação de contato por 24 passos. O movimento angular usa um braço característico da forma, uma aproximação para decidir repouso.

A tabela registra K e D enviados ao motor de flexão esquerdo após o limite da demanda. Unidades de N·m/rad e N·m·s/rad. Registros do ensaio frontal do filme B.

| Passo | Fase | Ombro | Cotovelo | Joelho |
|---:|---|---:|---:|---:|
| 48 | Recrutamento | 147,3 / 11,0 | 47,8 / 3,4 | 248,0 / 21,7 |
| 70 | Proteção | 157,3 / 11,0 | 40,8 / 3,4 | 46,9 / 11,6 |
| 78 | Absorção | 36,1 / 2,7 | 13,1 / 2,5 | 46,9 / 11,6 |
| 99 | Acomodação | 36,6 / 13,2 | 9,5 / 4,1 | 25,4 / 8,1 |
| 154 | Repouso | 0 / 6,6 | 0 / 2,0 | 0 / 4,0 |
| 177 | Apoio | 113,9 / 7,4 | 114,1 / 6,3 | 705,4 / 38,8 |
| 245 | Transferência | 140,7 / 7,7 | 158,1 / 7,4 | 977,5 / 45,7 |

Rapier JS 0.19.3 usa motores do tipo `ForceBased`. A ligação para juntas esféricas usa os eixos angulares da interface nativa já validada por versão em `motors.js`. A ligação não expõe `setMotorMaxForce` por eixo. O controle escala ambos os ganhos por demanda e divide o orçamento nas juntas esféricas. O teto de 161,5 N·m é de solicitação calculada. Não há medição nem garantia de teto para o torque realizado pelo solver, impulsos de contato ou limites de fim de curso. O gráfico apresenta o ganho efetivamente configurado, sem inferir rigidez anatômica da trajetória.

**Retomada.** Em A, no plano, integrar a componente vertical de `assist` ao longo de 69 passos dá 264,59 N·s. Em 21 desses passos a assistência ultrapassava 40% do peso mesmo sem contato das mãos. Em B a assistência linear da subida é zero. A recuperação começa da configuração em repouso. O lado do corpo no chão distingue apoio de frente e de costas. Preparação, pressão, recolhimento, transferência e extensão usam alvos articulares variáveis. A progressão depende dos contatos do último passo concluído, da orientação e da velocidade. Um limite de tempo ou espaço insuficiente interrompe a tentativa. O teste de espaço considera o chão local na ponta, no centro e no calcanhar antes de classificar um degrau como bloqueio.

Ainda há assistência angular externa no peito e na pelve, condicionada ao apoio de mãos, antebraços, pernas ou pés. Seu teto é o menor entre a soma dos orçamentos das cadeias apoiadas e 45% do peso vezes a altura inicial da raiz, escalado pela ativação. O pico medido foi 264,27 N·m. Reduzir a fração a 30% impediu a retomada posterior e lateral direita neste rig. Não há prova de recuperação puramente por torques internos. O teste frontal de 100 N·s passou de 12 passos sem contato na subida para zero. Nas sete quedas fortes houve contato em todos os passos da subida. Em todos os 11 casos ativos houve um impulso aceito, uma retomada e deslocamento da pelve abaixo de 0,01 mm no instante da troca. O maior deslocamento por passo durante a mistura seguinte foi 3,45 mm.

**Limites e regressões.** A bateria exige contato físico abaixo de 20 mm, folga entre âncoras abaixo de 3 mm, giro abaixo de 25 rad/s, pele da cabeça sem penetração, tentativa sem fase aérea e sem queda com 6 N·s. Os picos de giro dos segmentos aumentaram de 14,64 para 21,87 rad/s no impacto posterior e de 17,80 para 24,89 rad/s no lateral esquerdo. Nos impulsos fracos também subiram, de cerca de 2 para 8,5 rad/s. A transferência em repouso atende a esta amostra, com pouca margem no lateral esquerdo. Os braços podem chegar em momentos diferentes e a proteção pode falhar para outras velocidades. Os dados de escala 1/4/8 do piloto anterior não qualificam esta configuração nova. A câmera 1P, a Divina, o combate, a IA e o catálogo permanecem fora desta mudança de comportamento.

## Custo

Windows, Intel Core Ultra 9 285H, Node 24.16, um ator, 60 passos/s de tempo simulado. Uma passagem de aquecimento em cada terreno, cinco ciclos medidos com 780 passos por terreno. Relógio de parede em torno de `previewHost.advance`, incluindo compositor, ajustes, mudança de autoridade e passo Rapier. Construção da malha, desenho e leitura de vértices para as provas ficam fora. O gravador da #266 fecha cada intervalo de CPU em separado. A captura WebGL usa Chrome com SwiftShader. Nenhum desses valores mede a taxa de quadros da GPU do usuário.

| Rodada | p50 A / B (ms) | p95 A / B | p99 A / B | Máximo A / B | Acima de 16,67 ms A / B |
|---|---:|---:|---:|---:|---:|
| Inicial | 0,617 / 0,616 | 1,448 / 1,830 | 2,497 / 2,923 | 7,77 / 64,59 | 0 / 5 |
| Com rastreamento | 0,619 / 0,867 | 1,346 / 1,939 | 2,423 / 3,253 | 8,27 / 44,30 | 0 / 5 |
| Ordem invertida | 0,623 / 0,821 | 1,280 / 1,880 | 2,343 / 3,058 | 11,37 / 15,30 | 0 / 0 |

Em B, 10 de 35.100 passos ultrapassaram o orçamento inteiro de 60 Hz. A segunda rodada registrou uma coleta de memória sobreposta ao pico da queda. Nos quatro picos restantes o relógio de CPU da thread não avançou na granularidade disponível. A causa continua em aberto. Na rodada instrumentada o p95 passou de 1,35 para 1,94 ms no conjunto. Subida e repouso mantêm mais trabalho articular e a subida ocupa mais tempo da jornada. Os resultados por estado e os descartes das 15 instâncias sequenciais por versão e rodada estão em [cost.json](cost.json). O piloto continua opcional. Não há aprovação de desempenho global.

## Reprodução

Use dois diretórios com dependências instaladas. No exemplo abaixo, A é a cópia da #275 e B é esta branch. Copie apenas as ferramentas de medição para a cópia descartável de A. Defina `CHROME_BIN` para o Chrome local e disponibilize FFmpeg no PATH.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/build.mjs
node tools/build-studio.mjs
node tools/body-npc-browser.mjs
node tools/body-npc-sampling.mjs --push
node tools/body-response-cost.mjs
cp tools/body-response-cost.mjs tools/body-npc-sampling.mjs ../A/tools/
(cd ../A && node tools/body-npc-sampling.mjs --push && node tools/body-response-cost.mjs)
node tools/body-motion-capture.mjs ../A dist/before flat-forward-100:0:406:1 steps:0:778:2 flat-back-100:0:462:2 flat-right-6:0:120:2 slope:0:278:2 flat:0:278:2
node tools/body-motion-capture.mjs . dist/studioB flat-forward-100:0:406:1 steps:0:778:2 flat-back-100:0:462:2 flat-right-6:0:120:2 slope:0:278:2 flat:0:278:2
node tools/body-motion-film.mjs dist/before dist/studioB dist/proofFilms
```

O ensaio de navegador exercitou a leitura do projeto, edição de anatomia, desfazer e refazer, gravação, reabertura e a exportação HTML sem rede. O player do documento padrão reproduziu os estados exibidos no Studio em 3,35, 5,6, 8,6 e 12,9 s. O teste do documento editado confirma também os dados e a amostra de 3,2 s. A suíte local passou em 909 testes. Os resultados visuais acima são parte da revisão.

### Devolução à frente de ensaios

Não houve edição de gestos. Há espaço para revisar com o autor o giro do cotovelo nas bordas do aceno quando a autocolisão resolve o braço junto ao quadril. A mão manteve a intenção e a orientação. A assimetria do levantamento e o controle dos punhos sob impacto seguem com o modelo físico.
