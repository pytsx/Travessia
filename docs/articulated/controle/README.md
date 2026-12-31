# Controle corporal no Aqueronte

**Homologação bloqueada.** O retorno à patrulha passou de quatro para cinco das seis visitas diretas com pico de até 4 mm. A matriz independente regrediu de 12 para 11 recuperações válidas em 104. A seleção continua opcional, desmarcada na primeira execução. Não liberar por padrão.

A revisão inicial foi `93fdd72437795e8b503a1328e759c6fb10adbfc7`. A composição preserva os dois históricos com a main `2d9920fe10c377196853499b48a7d27145303925`. A física candidata está em `25425f89d83fddf8de9303561077521479a0234c`, as ferramentas e o teste com dois atores em `5c462a477a19bf98e4e21e84b25373d6e930889e`. Os relatórios de [autoridade](../autoridade/) e [apoio](../apoio/) ficam como registros históricos.

## Como usar

Na Divina, marque **Opções → Corpo físico dos Dízimos** antes de iniciar uma partida de campanha. No Studio, abra o painel do NPC. **Proteção lateral dos braços** habilita a resposta de ombro. **Recuperação por carga das solas** habilita o perfil experimental. Para ensaiar o conjunto, marque as duas opções. Um documento antigo que contenha apenas `npc.adaptiveReach` agora seleciona apenas os braços. Para preservar a combinação experimental, grave também `npc.bilateralReplant=true`.

## Diagnóstico e mudança

O ensaio oblíquo e o de marcha de `articulated-reach` falhavam em A. Selecionar proteção alterava também o cálculo de pressão e a integração de contatos da recuperação bilateral. Mesmo sem recrutar o ombro, a marcha chegava ao retorno em 487 em vez de 457 amostras dinâmicas. O caso oblíquo integrado esgotava o intervalo sem voltar. A separação das opções recuperou os quatro testes originais sem editar suas expectativas. Com ambas ativas, o oblíquo voltou no tick 408, mas atingiu 4,54 mm. No ombro direito em marcha, o retorno foi de 497 para 578 e o pico subiu de 4,13 para 15,43 mm.

A estratégia simples B da #420 e a atuação da #396 continuam no mesmo corpo e mundo Rapier. A seleção de pé não explicava o pico frontal. No tick 256 a sola direita descia a cerca de 2,83 m/s. O amortecedor de quadril via uma velocidade relativa de 12,43 rad/s já alterada pelo impulso angular do próprio comando. O pico contra o chão ocorreu no tick 259. Durante o apoio de bruços, os quadris passam a usar a velocidade da pelve do último passo resolvido. O mundo que declara 120 Hz de frequência natural de contato usa 240 Hz nessa recuperação. A frequência e o erro linear são restaurados no mesmo passo, inclusive em exceção. Este parâmetro é compartilhado pelos corpos simultâneos. O passo permanece em 1/60 s.

| Ablação frontal | Pico em mm | Adoção pelo KCC |
|---|---:|---:|
| A | 9,362 | 452 |
| Só leitura anterior | 4,123 | 413 |
| Só frequência de contato | 7,048 | 523 |
| Ambas | 1,113 | 412 |

Na estabilização, após 0,28 s com uma só sola carregada e margem de captura inferior a −2 cm na escala de referência, quatro sondagens da caixa física da sola livre medem a distância ao chão caminhável. A cadeia tenta estender o membro livre e então flexionar o pivô para baixar a pelve, compensando a inclinação no tornozelo. A sondagem não conta como apoio. Exigem-se compressão da superfície fixa e atrito no pivô. O limite de movimento continua sendo o da junta. O perfil usa a reação da própria face também na margem de apoio anterior à subida. Sem a correção tardia a combinação acima deixava a visita do degrau sem retorno.

A assistência angular limitada de tronco e raiz continua presente. As solicitações dos motores são estimativas PD. Os impulsos normais vêm dos contatos nativos, em N·s. A energia cinética observada não mede o trabalho muscular. O perfil não resolve controle muscular puramente interno nem substitui a locomoção habitual pelo corpo articulado.

## Campanha

[Resultados detalhados](resultados.json) incluem dano, apoios e autoridade. Cada visita dura 1.020 passos. A comparação direta usa Game, Cast, controle do jogador, elenco, IA e física, sem apresentação gráfica no coletor de Node. O jogador inicia na posição de ensaio, o guarda nasce no capítulo. A Brasa custa 12 de mana e causa 36 de dano por disparo. Uma aprovação requer adoção em vida, no máximo 4 mm e ao menos 120 ticks de patrulha com movimento e exatamente um passo KCC.

| Visita | Pico A → B em mm | Adoção A → B | Patrulha A → B |
|---|---:|---:|---:|
| Frente | 9,362 → 1,113 | 452 → 412 | 548 → 588 |
| Lateral | 3,876 → 3,876 | 517 → 502 | 262 → 277 |
| Degrau | 5,790 → 1,190 | 466 → 464 | 0 → 0 |
| Segundo impacto | 3,794 → 1,087 | 367 → 379 | 633 → 621 |
| Duplo lateral | 3,717 → 3,717 | 401 → 401 | 378 → 378 |
| Borda | 2,675 → 2,675 | 472 → 472 | 528 → 528 |

Na visita do degrau o guia atingiu o guarda nos ticks 59, 285, 489 e 680. O último golpe o matou. Mudando somente a retirada do jogador para a lateral, o retorno ocorreu no mesmo tick 464 com o mesmo pico e 536 ticks de patrulha. Mantivemos a falha original. Degrau e borda identificam pontos do cenário. Todas as reações positivas registradas nas solas durante essas duas recuperações vieram do terreno de identificador 0. Não há comprovação de carga sobre o topo do obstáculo. Nos degraus de 10 cm do Studio, o ensaio de costas voltou no tick 521 com 2,97 mm. O frontal não voltou e atingiu 6,29 mm.

No navegador, os vídeos de inspeção usam a cena da Divina, câmera próxima, qualidade 0, 800 × 500 e uma imagem a cada quatro passos, sem cortes ou interpolação de vídeo. A captura A/B frontal contém 165 imagens por lado, 11 segundos. A primeira patrulha aparece nos ticks 472 e 432. A captura lateral dupla termina no tick 599, antes da patrulha no 642. Os últimos 420 passos estão na telemetria. A capa cobre parte dos membros e há contato da cabeça com o chão. A naturalidade ainda demanda revisão.

| Ponte, com travessia e elenco | Pico A → B em mm | Adoção A → B | Patrulha A → B |
|---|---:|---:|---:|
| Marcha | 3,062 → 3,062 | 652 → 652 | 348 → 348 |
| Frenagem +11 | 3,881 → 3,548 | 420 → 429 | 580 → 571 |
| Preparação +19 | 1,829 → 1,809 | 435 → 433 | 565 → 567 |

Em +19 a solicitação ocorreu com 0,767 s de preparação restante e uma sola plantada. O impacto foi adquirido um tick depois do dano. No ensaio letal da ponte houve 14 juntas no tick 648, zero adoções e liberação integral. Com dois guardas em uma visita controlada, houve 28 juntas em um mundo e 479 ticks com duas autoridades Rapier e ao menos uma recuperação. Nenhum dos dois voltou durante a janela. Os picos foram de 1,25 e 9,99 mm. O teste valida propriedade e limpeza.

[Cadências](cadencias.json) compara o trajeto todo em Chromium com 30, 60, 120 e intervalos irregulares. Não houve divergência em 4.363 ticks de entrada, ator, pose, velocidade, juntas e contatos. A variante irregular ocultou o guarda em 375 desenhos e o apresentou em 372. A prova usa Cast e sua interpolação, sem submeter a cena completa à GPU a cada quadro. O checkpoint salvo durante a recuperação e reaberto nas seis visitas recriou o capítulo sem juntas ou impactos herdados. O formato público não serializa o estado intermediário de Rapier.

## Limites da generalização

A [matriz completa](matriz.csv) contém variações de impulso, espelho, fase de marcha e inclinação. Cada observação termina em controle físico ou falha. Controle físico é anterior à adoção do KCC. A matriz mede 32 → 30 retornos e 12 → 11 retornos dentro de 4 mm. Na réplica 3, os pés se comprimiram no tick 407 e o pico passou de 3,45 para 6,62 mm. Dos 78 excessos da candidata, 67 tiveram o pico entre membros. Das 74 falhas de controle, 39 terminaram em transferência e 27 em estabilização.

Dobrar iterações na ilha após compressão reduziu os êxitos da referência de 5 para 1 em 24. Amortecer a meta dos motores que fechavam o contato por projeção do braço de alavanca na normal obteve 7 em 24, mas perdeu a ponte nominal. A variante preditiva caiu para 4 em 24. Ambas foram descartadas. Sem exceções por cenário.

No Studio, em oblíquo, degraus, marcha de costas e marcha em rampa, o segundo modelo anatômico de 69,1 kg voltou em 2/4 e nenhum retorno cumpriu 4 mm. O modelo de 82,92 kg voltou em 3/4 com dois retornos dentro do limite. Os 46 casos da auditoria de cargas passaram nos contratos próprios de locomoção e continuidade. Não equivalem a 46 recuperações aprovadas.

## Custo

[CPU](cpu.json) em Chromium 141, Linux virtualizado em AMD EPYC, três rodadas alternadas de 360 ticks por célula. Mediana do tempo de CPU da thread principal por passo sem desenho, incluindo matrizes e esqueletos.

| Residentes / ativos | A em ms | B em ms | P95 de parede A → B em ms |
|---|---:|---:|---:|
| 1 / 1 | 0,97 | 0,94 | 1,2 → 1,2 |
| 8 / 8 | 6,54 | 7,05 | 9,2 → 10,1 |
| 32 / 8 | 11,21 | 11,77 | 21,3 → 20,5 |

O [ensaio gráfico](custo.json) desenhou os rigs a 1280 × 720 a cada 30 ticks com sincronização por leitura de pixel. Em SwiftShader, submissão e espera juntas tiveram medianas de 179, 956 e 2.048 ms na candidata com outros processos concorrentes. Isso inclui espera de CPU e compilação. Não é tempo nativo de GPU. Sem Intel Arc 140T neste ambiente, a meta de 30 FPS permanece sem verificação.

## Reprodução

Execute em Bash na raiz, com dependências instaladas e CHROME_BIN apontando para Chromium. Use diretórios novos para as capturas. No checkout anterior instale as mesmas dependências. O comparador requer as duas séries completas.

```bash
git worktree add --detach ../a93 93fdd72
cp tools/body-campaign/{field,run-field}.mjs ../a93/tools/body-campaign/
(cd ../a93 && npm ci && node tools/build.mjs --test --voice-fixture divina-comedia)
mkdir -p dist
cp ../a93/dist/test-index.html dist/A.html
OUT="$PWD/dist/before" bash -c 'cd ../a93 && node tools/body-campaign/run-field.mjs'
OUT=dist/after node tools/body-campaign/run-field.mjs
RETREAT=side OUT=dist/side node tools/body-campaign/run-field.mjs degrau
for s in reference validation replication; do
  PREVIOUS=1 node tools/body-campaign/matrix.mjs P "$s" dist/gridA
  node tools/body-campaign/matrix.mjs P "$s" dist/peaksP
done
export BODY_GPU=software
TRIAL_ROOT=dist/base TRIAL_BUILD=dist/A.html node tools/body-campaign/authority.mjs B esparso onze reserva morte
node tools/build.mjs --test --voice-fixture divina-comedia
cp dist/test-index.html dist/physical.html
CONTROL=current node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
cp dist/test-index.html dist/observed.html
CAST_ONLY=1 TRIAL_ROOT=dist/candidate node tools/body-campaign/authority.mjs clock
node tools/body-campaign/check-clock.mjs dist/candidate/clock
for n in onze reserva morte; do
  delay=11; roster=withdraw
  if [ "$n" = reserva ]; then delay=19; fi
  if [ "$n" = morte ]; then delay=0; roster=stay; fi
  dest="dist/candidate/P-$n"
  mkdir -p "$dest"
  CADENCE=30 CAST_ONLY=1 DIZIMO_CAMPAIGN_PREFERENCE=1 HTML=dist/observed.html SNAP_DIR="$dest" FULL_ROSTER="$roster" CAST_DELAY="$delay" node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
done
node tools/body-campaign/cost.mjs --base=93fdd72 --thread
node tools/body-campaign/cost.mjs --base=93fdd72 --thread --sample-render
node tools/body-campaign/compare-control.mjs
node tools/body-load-audit.mjs dist/check46 --support --reach >dist/check46.json
for model in man woman; do
  ANATOMY="$model" MODES=integrated OUT="dist/$model" node tools/body-campaign/body.mjs
done
MASS_SCALE=1.2 MODES=integrated OUT=dist/heavy node tools/body-campaign/body.mjs
for mode in A physical; do
  CLOSE_CAMERA=1 HTML="dist/$mode.html" OUT="dist/film$mode" WITHDRAW=back STRIDE=4 TICKS=1020 node tools/body-campaign/campaign.mjs 234891 5.65 0 20 660
done
CLOSE_CAMERA=1 SECOND_HIT=1 HTML=dist/physical.html OUT=dist/filmD WITHDRAW=back STRIDE=4 TICKS=1020 node tools/body-campaign/campaign.mjs 234891 0 3.2 1 600
npm test
VERIFY=1 OUT=dist/gate node tools/body-campaign/run-field.mjs
```

A última verificação retorna erro para a visita do degrau. A execução local da suíte principal passou em 1.867 testes. O teste simultâneo acrescentado depois passou isoladamente. O pacote de provas inclui também os dados rejeitados.
