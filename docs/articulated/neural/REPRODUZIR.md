# Reprodução local

> **Atualização R4** — [Treino Python, Studio, resultados e reprodução](R4.md). As seções abaixo preservam o histórico de R1 a R3. Para treinar na edição atual, abra o Studio pelo treinador local.

Use a raiz deste commit, Node 24, as dependências do lockfile e um Chromium compatível com Playwright. Os testes nesta máquina usaram Node 24.24.0 e Chromium 141.0.7390.37. Em uma cópia limpa, informe o caminho do executável em `CHROME_BIN`. O navegador opera offline. Não versionar os binários de distribuição.

## Montagem e treino

```bash
npm ci
npm run build
node --import ./tools/test-physics.mjs --test --test-concurrency=3 tests/*.test.mjs games/*/tests/*.test.mjs
export BODY_GPU=software
export D=docs/articulated/neural
unset MOTOR INTERNAL_ONLY PREVIOUS TRANSFER_CASES TRANSFER_VISITS VERIFY
node tools/motor/run.mjs
OUT=dist/refine ROUNDS=8 node tools/motor/run.mjs refine "$D/candidate.json"
OUT=dist/plateau ROUNDS=6 node tools/motor/run.mjs plateau "$D/late.json"
cmp dist/neural/candidate.json "$D/candidate.json"
cmp dist/refine/candidate.json "$D/late.json"
cmp dist/plateau/candidate.json "$D/plateau.json"
OUT=dist/neural node tools/motor/run.mjs evaluate "$D/candidate.json"
OUT=dist/refine node tools/motor/run.mjs evaluate "$D/late.json"
OUT=dist/plateau node tools/motor/run.mjs evaluate "$D/plateau.json"
OUT=dist/final node tools/motor/run.mjs confirm
node tools/motor/pack.mjs
```

A busca offline usa quatro processos de trabalho. Cada item de `train.json` guarda cinco lotes pareados em ordem, o índice vencedor e o checkpoint. Os pesos de cada proposta podem ser reconstruídos com `proposals`, o modelo anterior e a seed. As versões de transição estão em `frozen.json`. Os tempos em milissegundos variam entre execuções.

## Ensaios pareados e ablações

```bash
run_matrix() {
  for split in reference validation replication
  do
    node tools/body-campaign/matrix.mjs P "$split" "$1"
  done
}
for variant in base candidate late plateau
do
  case "$variant" in
    base) dest=dist/neural; side=A; unset MOTOR ;;
    candidate) dest=dist/neural; side=B; export MOTOR="$D/candidate.json" ;;
    late) dest=dist/refine; side=B; export MOTOR="$D/late.json" ;;
    plateau) dest=dist/plateau; side=B; export MOTOR="$D/plateau.json" ;;
  esac
  run_matrix "$dest/$side"
  OUT="$dest/npc$side" MODES=integrated node tools/body-campaign/body.mjs
  OUT="$dest/game$side" node tools/body-campaign/run-field.mjs
  TRANSFER_VISITS=1 OUT="dist/final/visits/$variant" node tools/body-campaign/run-field.mjs
done
unset MOTOR
node tools/motor/ablate.mjs
MOTOR=dist/final/zero.json run_matrix dist/final/zero
MOTOR=dist/final/no-load.json run_matrix dist/final/no-load
INTERNAL_ONLY=1 run_matrix dist/final/base-internal
INTERNAL_ONLY=1 MOTOR="$D/candidate.json" run_matrix dist/neural/internal
```

A matriz conhecida separa 24 referências, 32 validações e 48 réplicas. Nenhum dos 104 casos integra o treino. O controle de assistência desabilita os envios auxiliares em ambas as variantes. A máscara de contato preserva todos os colisores.

## Studio, jogo e vídeos

```bash
HTML=dist/studio.html node tools/motor/reopen.mjs
FILM=1 OUT=dist/studio-film HTML=dist/studio.html node tools/motor/studio.mjs
node tools/motor/film.mjs dist/studio-film dist/Studio.mp4 --studio
OUT=dist/final node tools/motor/run.mjs study dist/studio-film/study.json
MOTOR=dist/studio-film/after.json run_matrix dist/final/demo
MOTOR=dist/studio-film/after.json OUT=dist/final/demo-game node tools/body-campaign/run-field.mjs
node tools/build.mjs --test --voice-fixture
node tools/build-studio.mjs --test
cp dist/test-index.html dist/late-game.html
export HTML=dist/late-game.html WITHDRAW=back DUAL_CAMERA=1 STRIDE=6 TICKS=1020
MOTOR="$D/late.json" OUT=dist/filmFull node tools/body-campaign/campaign.mjs 234891 0 3.2 1 1020
MOTOR=dist/studio-film/after.json OUT=dist/filmStudio node tools/body-campaign/campaign.mjs 234891 0 3.2 1 1020
node tools/motor/film.mjs dist/filmFull dist/Aqueronte.mp4
node tools/motor/film.mjs dist/filmStudio dist/Exportada.mp4
unset WITHDRAW DUAL_CAMERA STRIDE TICKS HTML
node tools/motor/cost.mjs
HTML=dist/late-game.html MOTOR="$D/candidate.json" REPORT=dist/final/sample.json node tools/body-campaign/game-cost.mjs --sample
```

O arquivo `after.json` pertence somente ao ensaio automatizado. A gravação da UI é a sequência integral entregue pelo compositor do navegador, com os intervalos originais e um segundo adicional no fim. O comando de vídeo requer FFmpeg, libx264 e drawtext. Os ensaios de campanha usam a entrada paga de Brasa e o jogo com controles de teste, semente e posição inicial determinadas. A câmera secundária não ressimula o mundo. A taxa da filmagem não é uma medição de desempenho.

## Relógio e ponte com elenco completo

```bash
CONTROL=current node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
cp dist/test-index.html dist/late-observed.html
export CAST_ONLY=1 TRIAL_BUILD=dist/late-observed.html
for dest in neural refine
do
  if [ "$dest" = neural ]; then export MOTOR="$D/candidate.json"; else export MOTOR="$D/late.json"; fi
  TRIAL_ROOT="dist/$dest/cadence" node tools/body-campaign/authority.mjs clock
  node tools/body-campaign/check-clock.mjs "dist/$dest/cadence/clock"
done
export MOTOR="$D/late.json" HTML="$TRIAL_BUILD" DIZIMO_CAMPAIGN_PREFERENCE=1 CADENCE=30
for name in onze reserva morte
do
  case "$name" in
    onze) delay=11; roster=withdraw ;;
    reserva) delay=19; roster=withdraw ;;
    morte) delay=0; roster=stay ;;
  esac
  SNAP_DIR="dist/refine/$name" FULL_ROSTER="$roster" CAST_DELAY="$delay" node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
done
unset MOTOR CAST_ONLY TRIAL_BUILD HTML DIZIMO_CAMPAIGN_PREFERENCE CADENCE
node tools/motor/report.mjs
node tools/motor/analysis.mjs
```

Use diretórios novos para a ponte. O primeiro comando de cadência da v8 encerra com erro por exceder o limite físico e preserva os quatro recibos. Execute também a comparação de relógio e a segunda candidata. O script de síntese confere partições, identidades das condições, ausência de dupla autoridade, resultados da política nula, contratos, retornos, reaberturas e falhas. As tabelas resultantes ficam em `dist/final/summary`. A compilação observada serve exclusivamente à captura de relógio. Para hardware D3D11, use `--native` nos medidores de custo em um ambiente com placa real.
