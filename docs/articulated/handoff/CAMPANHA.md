# Apoio e proteção no controlador compartilhado

> Este documento descreve a primeira versão da #396 em `94b0161`. Para a opção padrão da campanha, a comparação corrigida e os comandos atuais, consulte [Recuperação em combate](RECUPERACAO.md).

Base de comparação `cf1ae0fea8acf4290f3ecd857299d26d40f09e90`. As PRs continuam independentes. O ensaio usa o mesmo passo de 1/60 s. A e B preservam o mesmo rig, a mesma aquisição, o terreno e o disparo pago.

| Estudo | Manter | Limite observado |
|---|---|---|
| #347 fe140a2 | captura, ensaio de perturbações e orçamento | 6 → 12/16 sem queda continha passos KCC. Não contar como passada por torque |
| #352 043729c | momento centroidal, separação entre impulso e demanda | 0/2 recuperações na campanha sem assistência. Descartada a substituição por dinâmica inversa |
| #353 a53d758 | prever chegada do braço e respeitar o tempo disponível | 21/21 retornos não compensam mais assistência e penetração na campanha. Excluir o atuador experimental |
| #358 248e5cd | reação normal por contato, ponta/calcanhar, teste da face finita e alcance do lado livre | 12/12 adicionais, mas nenhuma ativação lateral em quatro disparos. Não substituir pelo casco convexo nem assumir que todo tiro vem de lado |

## Autoridade e contraprova

O compositor e o IK alimentam a pose de entrada em `studio/body-npc.js` e `games/divina-comedia/src/dizimo-pilot.js`. O host autoriza o evento de combate. `intent.js` consome uma borda por serial. `controller.js` entrega ao corpo dinâmico. `dynamics.js` mantém autocolisão, restrições, pares adjacentes filtrados e um passo compartilhado. `response.js` arbitra os alvos antes de `driveAxis`. O KCC só readquire após o teste de adoção. O teste da ponte lê o recibo em after(), após a publicação de todos os atores.

A observação opcional em `tools/body-campaign/observer.mjs` acusa dupla escrita no mesmo motor. Registra separadamente o golpe, os impulsos angulares de postura e de subida e as vias legadas. A soma de módulos de impulso angular direto (N·m·s) não cancela pares opostos. A energia cinética usa a inércia principal e a orientação de cada corpo. Os ganhos e a demanda do motor não medem torque entregue. O impulso normal do Rapier é medido. O atrito do solver é um coeficiente, a velocidade tangencial é cinemática.

```sh
node tools/body-load-audit.mjs dist/before --support > dist/before.json
node tools/body-campaign/body.mjs
```

A primeira série é o contrato de 46 tomadas, 31 com retorno. Na segunda use EXTRA=1 para os 12 adicionais, REFERENCE=1 para reexecutar as 31 físicas, OUT para separar destinos. Guarde o JSON original em UTF-8. O erro de âncora é o afastamento dos pivôs da junta, distinto da profundidade nativa e da distância pele–apoio.

## Adoção e limites da intervenção

Na Divina, em **Opções**, marque **Corpo físico dos Dízimos** antes de iniciar/carregar o Aqueronte. A preferência local começa desligada. É possível continuar na campanha com patrulha, progressão e salvamento. A visita experimental que descarta o progresso continua distinta. No Studio, **NPC físico**, habilite a proteção lateral para a ação livre. O projeto e o HTML offline preservam `npc.adaptiveReach`. Omitir a chave mantém o caminho aprovado.

A mudança entra apenas na fase de proteção durante a posse do Rapier. Em `arm-reach.js`, velocidade do centro de massa, momento angular, linha do impacto, gravidade e carga de cada pé distinguem rolagem dentro da sola, perda lateral da base e pivô de uma passada interrompida. No apoio unilateral, a decisão depende também do movimento anterior ao impulso, da excentricidade e da persistência do pivô. Um segundo evento reinicia essa avaliação. A troca precoce de apoio pode cancelar o plano antes da atuação.

Para cada braço livre, projetamos o tempo de chegada da cabeça à superfície a partir da velocidade normal e da gravidade. Verificamos o terreno na faixa do ombro, com recrutamento limitado pelo tempo disponível. Uma reação na palma ou no antebraço retira a contribuição extra desse braço. Há uma meta combinada por eixo no motor original, com seus limites. A aproximação balística ignora as próximas restrições e colisões. O sensor de diagnóstico não move ossos. A reação medida decide se houve carga.

A mudança da aterrissagem altera as condições iniciais da recuperação existente. Não foi adicionada outra rotina de levantar. Permanecem os controles de tornozelo, quadril, passos, tônus, transições temporizadas e a assistência angular direta anterior, inclusive na raiz. O piloto não demonstrou mais quedas evitadas nem uma passada inteiramente movida por torque. Não ampliar a ativação para outros atores ou considerar a água aprovada.

## Resultado local

No contrato antigo os 46 registros de A e B são idênticos. Há 31 retornos físicos e 15 tomadas sem aquisição. A referência limpa começa em `cf1ae0f`. Para isolar o efeito na campanha normal, que antes não tinha a opção, usamos o mesmo caminho de aquisição nas duas execuções e inibimos apenas o novo alcance em A. Nos quatro combates históricos também comparamos com o build de teste anterior. Sem alteração de câmera, mapa, artes ou parâmetros do solver.

| Série / A → B | Retornos | Sem queda | Assistência direta (N·m·s) | Penetração nativa máx. (mm) | Sobreposição entre pernas máx. (mm) |
|---|---:|---:|---:|---:|---:|
| 21 de #353 | 21 → 21 | 2 → 2 | 10.946,95 → 10.879,26 | 12,98 → 12,98 | 4,19 → 4,19 |
| 12 adicionais | 10 → 12 | 0 → 0 | 7.706,81 → 7.731,19 | 17,58 → 8,81 | 2,86 → 4,20 |

A assistência somada nas 33 caiu 43,31 N·m·s. Os dois retornos adicionais são +45° a 48 N·s (t435) e −118° a 79 N·s (t707). Na oblíqua de −45° a 48 N·s a âncora melhorou de 1,765 para 0,438 mm e o p99 de deslizamento amostrado de 6,19 para 2,62 mm por passo. O retorno demorou mais (t365 → t410). Nos degraus, −65° a 54 N·s, o retorno foi de t509 para t474, com penetração de 6,83 → 7,31 mm. Os ensaios de borda sem garantia de apoio incluem duas falhas (`edge-40` e `edge-65`) no controle. Não entram nos 21 nem nos 12.

| Brasa paga / A → B | Ticks de atuação B | Devolução ao KCC | Marcha posterior |
|---|---:|---:|---:|
| drySame | 0 | 357 → 357 | 428 → 428 |
| drySeed | 0 | 461 → 461 | 532 → 532 |
| lateDrySame | 15 | 445 → 416 | 516 → 487 |
| published, travessia desde a Selva | 0 | 444 → 444 | 515 → 515 |
| Frontal, em marcha | 15 | 451 → 442 | 508 → 499 |
| Flanco | 16 | 460 → 493 | 509 → 542 |
| Costas | 15 | 340 → 343 | 398 → 401 |

As três direções da campanha somam 2.308,47 → 2.044,02 N·m·s. Os quatro primeiros usam o índice de amostra da prova histórica. Nos três últimos o relógio começa no disparo. A marcha posterior é a primeira amostra acima de 0,1 após devolução. Os ângulos relativos entre guarda e observador são 179,98°, 89,63° e 0,02°. O combate da campanha usa capítulo 1, seed 234891, grupo de encontro normal e a posição original do guarda (−9,396, 34,477), inclinação local 10,73°. A ferramenta posiciona **o observador** para repetir a tomada, equipa e pede a ação primária do jogo. Não injeta o impulso. A travessia desde a Selva cobre a aproximação contínua. O disparo inicial usa 12 de mana, com 90 → 54 de vida. Observamos um impacto aceito e 14 juntas durante a posse, sem passo KCC concorrente. O restante do combate continua. Pode haver dano posterior. Os retornos da campanha foram medidos com o guarda ainda vivo.

Na frontal houve carga de palma no índice físico 40 e de cabeça no 50 nas duas versões. O pico de impulso normal por passo na cabeça foi 11,79 → 5,78 N·s, mas o acumulado foi 156,28 → 161,74 N·s. Nas palmas foram 266,00 → 354,15 N·s. A energia cinética máxima foi 603,95 → 607,23 J. Assistência 1.093,40 → 768,66 N·m·s, âncora 2,63 → 2,48 mm e penetração 7,61 → 6,53 mm. O flanco custa 33 ticks adicionais e a assistência aumenta de 629 para 675 N·m·s. Por trás, 586 → 601 N·m·s, âncora 0,51 → 1,50 mm. A soma nas três orientações diminui. Há ainda um disparo a 4,1 m com plano abortado antes de atuar. Não contar a seleção de um plano como acionamento.

### Desnível nativo em combate

Na seed 237790, a distância mínima do trajeto à borda de um obstáculo marcado pelo jogo como degrau de 40,3 cm foi 1,015 m. A e B voltaram ao KCC em t377 e à marcha em t426. Na seed 237802, a marcha voltou em t522 junto à rocha de 41,7 cm (trajeto a 0,566 m da borda). Nos dois casos o plano adicional não atuou. Ao mudar a aproximação para (+3,1 m, −1,25 m) e esperar 32 passos, houve carga de palma junto à borda, mas ambas as versões permaneceram no recolhimento e chegaram a zero de vida em t653, sem devolução ao KCC. A proximidade não prova que a pedra recebeu a carga. Não atribuímos a falha exclusivamente à geometria. A primeira tomada, a +4,85 m / −2,05 m, usa 20 passos de preparação e retorna ao KCC em t473. A reprodução do caso negativo grava os arquivos e sai com falha por projeto. Não alterar o critério de retorno.

## O que o apoio realmente mede

`support-sensor.js` separa pontos geométricos, impulso normal positivo com separação até 2 mm, face finita com normal vertical ≥ 0,55, persistência e deslizamento (velocidade tangencial relativa × dt acima de 2 mm). A região visual usa triângulos indexados visíveis com peso do grupo ≥ 0,6 e os acessórios rígidos do pé. O observador também registra os objetos enviados para instâncias de desenho, sem mudar sua visibilidade. Um ponto ou resultante fora da face não recebe confirmação visual. Cada face mantém seu plano. A resultante é ponderada pelo impulso normal, com resíduo até o suporte visual e erro de momento. A confirmação exige menos de 4 mm. `points[].supporting` indica persistência física. `patches[].supporting` exige também verificação do material.

Na frontal B, só a pele dava distância mínima de 20,90 mm ao ponto físico. Incluir as botas instanciadas reduz o mínimo a 10,54 mm. Das 693 resultantes de sola, zero passam a verificação (0/629 em A). Em B há 132 resultantes persistentes confirmadas de palma e 39 de antebraço. A contagem é por grupo, face e tick. O sensor repetiu os 434/425 passos físicos A/B sem alterar velocidades, energia, contatos, estados ou impulsos. A divergência do sapato permanece. Não apresentar ausência de pares de pele como deslizamento zero. O p99 de velocidade tangencial do colisor sobre terreno estático foi 1,97 → 1,95 m/s, incluindo transferência. O próximo experimento deve calibrar o volume com os triângulos reais da bota e repetir as regressões antes de alterar o cuboide de contato.

## Custo em navegador

Chrome 159.0.8154.113, SwiftShader, três passagens alternadas por condição, 24 passos de aquecimento e 240 úteis por passagem. Mesmo mundo, 15 corpos/14 juntas por ator. Valores em ms por passo do grupo, p50/p95/p99. A primeira coluna inclui simulação, matrizes e esqueleto sem desenhar. A segunda é outra execução com submissão WebGL a 1280 × 720.

| Atores | Simulação A → B | Até submissão A → B |
|---|---|---|
| 1 | 0,7/1,2/2,1 → 0,7/1,1/1,4 | 1,1/11,7/12,8 → 1,1/10,9/11,8 |
| 4 | 2,6/4,0/4,5 → 2,7/3,8/4,5 | 3,5/73,9/105,1 → 3,4/73,3/78,4 |
| 8 | 5,1/6,9/8,1 → 5,2/7,0/7,7 | 9,2/210,4/323,8 → 6,7/196,8/277,9 |

B com oito atores custa 0,65/0,875/0,963 ms por ator, por divisão do tempo do grupo. Na primeira rodada concorrente o p99 sem desenho piorou de 9,8 para 14,8 ms. A variância e as filas do renderizador por software inviabilizam conclusões sobre FPS, GPU física ou o quadro completo da campanha. O maior heap JS amostrado com oito atores na simulação foi 63 → 55 MB na página compartilhada. Não isola memória por ator, WASM ou VRAM. Todos os ensaios devolveram os contadores de corpos e juntas a zero. Não elevar o limite de admissão.

## Reproduzir

Node 24, npm ci, Chrome em `CHROME_BIN`, FFmpeg com libass em `FFMPEG`. Na raiz do projeto, shell POSIX. Use diretórios de saída novos. O HTML de teste usa a opção de voz de teste. Os HTML de entrega são de release. O observador via esbuild só aceita o build de teste. Para a referência histórica pura, guardar `before.json` e os quatro diretórios A ao executar os respectivos comandos em um checkout de `cf1ae0f` e copiá-los para dist do candidato.

```sh
npm ci
npm run build
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/body-npc-browser.mjs --live --reach --blob
node tools/body-load-audit.mjs dist/before --support > dist/before.json
node tools/body-load-audit.mjs dist/after --support --reach > dist/after.json
for k in A B; do
  mode=observe
  if [ "$k" = B ]; then mode=integrated; fi
  MODES=$mode OUT=dist/series-$k node tools/body-campaign/body.mjs
  MODES=$mode EXTRA=1 OUT=dist/extra-$k node tools/body-campaign/body.mjs
  MODES=$mode REFERENCE=1 OUT=dist/reference-$k node tools/body-campaign/body.mjs
done
node tools/body-campaign/support.mjs
node tools/body-campaign/verify.mjs
node tools/body-campaign/cost.mjs
node tools/body-campaign/cost.mjs --draw
```

Para os quatro combates secos, execute a função abaixo com o diretório correspondente ao build corrente. O parâmetro `DIZIMO_REACH` habilita a preferência antes da aquisição no teste de B.

```sh
dry() {
  for c in drySame drySeed lateDrySame; do
    DIZIMO_PILOT_ONLY=1 DIZIMO_CASE=$c SNAP_DIR=dist/$1/$c node games/divina-comedia/tests/dizimo-brasa-browser.mjs || return 1
  done
  SNAP_DIR=dist/$1/published node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
}
node tools/build.mjs --test --voice-fixture divina-comedia
dry A
node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
DIZIMO_REACH=1 TRACE_LOADS=1 dry real
```

Para a campanha persistente e os vídeos, as entradas são seed, deslocamento X/Z do observador, preparação e quantidade de ticks filmados. Use variáveis de ambiente apenas para o processo indicado. A câmera 1P, o terreno e o lançamento primário são os mesmos em cada par. A filmagem amostra um quadro a cada quatro passos. O vídeo de campanha reapresenta as fases a ¼ e ½ da velocidade, com o mesmo recorte e tratamento de luz nos dois lados. O segundo vídeo usa a cena e o controlador do Studio, com sobreposição de diagnóstico em bancada de captura. A prova do editor e do documento exportado é separada.

```sh
for k in A B; do
  control=0; suffix=""
  if [ "$k" = A ]; then control=1; suffix="-A"; fi
  CONTROL=$control node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
  OUT=dist/final-$k STRIDE=4 TICKS=620 node tools/body-campaign/campaign.mjs 234891 5.65 0 20 556
  OUT=dist/flank$suffix node tools/body-campaign/campaign.mjs 234891 0 3.2 1
  OUT=dist/back$suffix node tools/body-campaign/campaign.mjs 234891 -3.2 0 1
  OUT=dist/low-$k TICKS=840 node tools/body-campaign/campaign.mjs 237790 -3.4 1.6 32
  OUT=dist/lip-$k TICKS=750 node tools/body-campaign/campaign.mjs 237802 4.85 -2.05 20
  if [ "$k" = B ]; then OUT=dist/recoil node tools/body-campaign/campaign.mjs 234891 4.1 0 20; fi
  # Contraprova separada, esperada a falha de retorno. Inspecionar HP no game.json.
  OUT=dist/rim$suffix TICKS=840 node tools/body-campaign/campaign.mjs 237802 3.1 -1.25 32 || echo "Verificar o controle negativo"
  CONTROL=$control AUDIT_FACE=1 node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
  OUT=dist/shoe-$k TICKS=570 node tools/body-campaign/campaign.mjs 234891 5.65 0 20
done
node tools/body-campaign/verify.mjs --game --angles --faces --steps
node tools/body-campaign/film.mjs
node tools/body-campaign/studio-film.mjs
```

O verificador interrompe em caso de regressão das 46, perda de retornos, piora da assistência somada nas 33, ausência de atuação real ou retorno à marcha inválido. Os totais de assistência não autorizam apagar resultados individuais piores. Os limites adicionais de segurança incluem 220 N·s e outro evento de 20 N·s durante a queda, vazio, parede vertical, atrito zero e liberação do orçamento. A aceitação visual e de desempenho continua pendente.
