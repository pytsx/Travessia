# Retorno ao apoio na água

Base 03e99f2432b5ba6b23c18f267f4baeaf390d7fea. Reserva FI/CO de games/titanic/src/survivors.js, provas próprias e adaptação reutilizável da apresentação aquática. Nenhuma mudança no movimento do barco, na simulação da água, no progresso de resgate, na política dos agentes, em humans.js ou nas frentes #521, #522 e #523.

O mapa registrou apenas importações do rig e da face (1253 e 1256, 42% cada). As relações de AQUA com ANIM e HANDS (1254/1255) estão a revisar. Medir a interrupção no meio do resgate e a retomada com a mesma viagem. O progresso precisa cair imediatamente a zero quando a ajuda é solta. A pessoa na água deve recuperar a flutuação sem descontinuidade, com a mesma onda e sem criar contato ou crédito fictício. Verificar os apoios no barco após uma nova tentativa, as duas anatomias, direção facial, troca de alvo, reinício e cadências de apresentação.

## Saldo proposto ao integrador

| Par | Antes → proposta | Ganho | Diferença fechada | Lacuna para 100% |
| --- | ---: | ---: | ---: | --- |
| 1253 AQUA × RIG | 42 → 72% | +30 p.p. | 51,72% | Mais geometrias de casco, contato de colete, outra embarcação e orçamento na Arc |
| 1256 AQUA × FACE | 42 → 55% | +13 p.p. | 22,41% | O jogo expõe direção explícita. Faltam uso narrativo regular, fala e segunda aplicação |
| 1254 AQUA × ANIM | ? → 72% | — | — | Mais ciclos de nado, outras durações, reentrada distante e revisão de naturalidade |
| 1255 AQUA × HANDS | ? → 70% | — | — | Falha de pega quando o corrimão não é alcançável, dedos, outros assentos e outro host |

Duas mudanças numéricas, duas classificações propostas, nenhuma queda de nota nem novo N/A. As linhas 1254 e 1255 não entram nos ganhos. Isolando os 43 pontos nas relações já avaliadas, FI × CO iria de 50,92 a 54,50%, FI de 62,55 a 63,03% e CO de 56,55 a 57,57%. A base considera a #518 homologada. A fila continua com as provas de retomada física da ART e reabertura de episódios no Studio. A submissão não muda a planilha.

## Por que a cabeça saltava

O progresso de assistência cai para zero ao soltar o comando ou trocar de alvo. O peso de mistura entre nado e sustentação, e a altura visual em relação à onda, eram anulados no mesmo passo. No meio de uma tentativa, sumiam 104,5 mm da altura e quase metade da contribuição do nado. A cabeça podia mudar quase 40 cm entre dois quadros.

A liberação agora parte da última contribuição mostrada. O relógio de pose existente recebe uma função reutilizável de saída suave, com um quarto do tempo da ação neste host, 0,5 s. Uma retomada pode recuperar o gesto antes do fim. A fase de entrada de clipe, a esteira da água, o relógio de assistência, o corpo simulado e a contagem de embarques continuam seguindo o comando atual. A variante que escolhia o clipe pela cauda visual elevava o pico de punho da nova tentativa em tempestade de 83,26 para 85,04 mm. Manter a escolha de clipe pela intenção resolveu isso.

A expressão dirigida persistia ao reaproveitar a mesma posição da lista em outra viagem. Ao mudar a identidade do sobrevivente, o dono anterior da face é descartado e a liberação da pose é reiniciada. A escala vertical dos olhos voltou de 0,005412 a 0,015 na nova partida. O controle antigo não cancela a direção nova. Movimento reduzido e descarte explícito continuam cobertos. Nenhuma emoção é inferida da água.

## Provas

Base A f1dab418e304109512cb19b9fd644629026ebcea. Código B 12107bec1139805a3a48c536ba500d72d92544ed. Semente 1912, dois segundos contínuos para embarcar, mesma onda consultada no corpo e no controle. A posição inicial da lancha foi definida para isolar o embarque. A rota completa do navegador foi validada separadamente.

| Caso | Queda relativa à onda | Pico da cabeça | Pico do punho |
| --- | ---: | ---: | ---: |
| Soltar após 60 passos, céu limpo, 60 Hz | 104,50 → 5,22 mm | 393,31 → 40,76 mm | 204,18 → 61,13 mm |
| Trocar após 44, tempestade, 60 Hz | 95,47 → 4,77 mm | 356,53 → 35,88 mm | 336,89 → 61,09 mm |

Aplicar a 30, 60 e 120 apresentações por segundo, sempre com simulação a 60 Hz. A 120, repetir a mesma amostra física. Critérios para os 42 passos após interrupção abaixo de 15 mm na diferença de nível, 95 mm na cabeça e 145 mm nos punhos. Zero progresso, nenhum assento e nenhuma alteração da intensidade de esteira nesse intervalo. Nova tentativa completa no passo 222 ou 206, com um único assento. Erro final das duas palmas abaixo de 0,001 mm no alvo geométrico do primeiro assento, tolerância 6 mm. A precisão do alvo de IK não mede força, penetração ou pressão de dedos no objeto.

No HTML compilado, câmera de piloto, início da lancha 0,5 m à esquerda e 4,3 m atrás do alvo, mesma entrada da primeira prova. Máximo da cabeça 393,42 → 42,04 mm e igualdade nos 11 campos de viagem em todos os 252 passos. As duas capturas abaixo usam uma segunda câmera fixa sobre a mesma cena porque a borda da lancha encobre o alvo na vista do piloto.

| A · passo 61 | B · passo 61 |
| --- | --- |
| ![Primeiro passo A](a-61.jpg) | ![Primeiro passo B](b-61.jpg) |

[Trajetória A](a-rescue.json) · [Trajetória B](b-rescue.json) · [Provas dos dois modelos, olhos, palmas e custo](recibos.json). Chromium offline com SwiftShader. Quatro quadros completos, excluída a câmera auxiliar, 47 geometrias e 14 texturas nos dois lados. No quadro 61, 69 chamadas e 61.483 triângulos na vista lateral do piloto e 111 chamadas e 115.297 triângulos na vista frontal. O giro lateral de verificação variou até 220 triângulos em outro quadro. Sem medição de GPU, VRAM ou FPS na Arc.

O tempo de CPU dos passageiros subiu em Node 24. Medianas em 1.610 amostras por passagem, p50 0,03880 → 0,04164 ms, p95 0,10993 → 0,12620 ms e p99 0,21032 → 0,25129 ms. Custo adicional observado de 0,01627 ms no p95. A dispersão entre execuções supera a diferença das medianas. A medida não isola a GPU.

A suíte local de B passou 2.206/2.206 antes da instrumentação final dos testes. Na contraprova de jogo, 0/2 → 2/2, mais duas provas do relógio de pose. O navegador de produto completou 4.384 passos, nove embarques e desembarque com integridade 100, incluindo pausa, treino, tempestade, pós-processamento e reacesso ao alvo. Aguardam CI oficial e revisão.

## Como repetir

Em dois diretórios com npm ci, compilar com o mesmo navegador. Copiar o teste de viagem para o caminho correspondente em A. Para medir, alternar AB/BA/AB e comparar a mediana dos percentis. A linha passengerCPU mede apenas a atualização dos nove passageiros, sem o renderizador, após os primeiros 32 passos de cada cenário.

```sh
node tools/build.mjs --test --voice-fixture titanic
RESCUE_COST=1 node --import ./tools/test-physics.mjs --test games/titanic/tests/fi-co-rescue.test.mjs
node --test tests/fi-co-release.test.mjs
GAME_HTML=../A/dist/test-titanic.html SNAP_DIR=dist/a node games/titanic/tests/fi-co-rescue-browser.mjs
COMPARE_RESCUE=dist/a/rescue.json SNAP_DIR=dist/b node games/titanic/tests/fi-co-rescue-browser.mjs
node games/titanic/tests/browser.mjs
```
