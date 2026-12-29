# Repetir a comparação de apoios

Use uma árvore limpa da revisão em análise. A referência é a execução padrão do mesmo código. O resumo de 46 tomadas também é comparado ao da main sem as mudanças. O estudo anterior está no [handoff da #353](https://github.com/pytsx/Travessia/blob/a53d758e66ed68eb380eb134dd22640ce41d4370/docs/articulated/handoff/ATUACAO.md). A interpretação e os limites estão em [APOIOS.md](../../docs/articulated/handoff/APOIOS.md).

## Ambiente

Node 24, npm com workspaces, Chrome ou Chromium, FFmpeg com libx264 e ffprobe. Comandos abaixo em Bash, a partir da raiz. Use diretórios de saída novos para cada revisão. Não misture arquivos de ramos diferentes. O caminho do navegador é um exemplo. O teste precisa de WebGL2 e espaço para os traços comprimidos. O build normal não usa as extensões de instrumentação.

~~~sh
set -eu
npm ci
export CHROME_BIN='/usr/bin/google-chrome'
mkdir -p dist
T=tools/actuation
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/articulated*.test.mjs tests/body-actions.test.mjs tests/body-catalog.test.mjs tests/body-intent*.test.mjs tests/npc-contact-response.test.mjs tests/studio-body*.test.mjs games/divina-comedia/tests/dizimo-pilot.test.mjs
node tools/body-load-audit.mjs dist/before --support >dist/before.json
node tools/body-load-audit.mjs dist/after --support >dist/after.json
node --import ./tools/actuation/lease.mjs tools/body-load-audit.mjs dist/live46 --support >dist/live46.json
cmp dist/before.json dist/live46.json
~~~

Para o A/B de código, rode a primeira auditoria em outra árvore na base, com seu próprio `npm ci`. Use o caminho absoluto para gravar `before.json` na pasta de resultados da candidata. O comando sem o carregador na própria candidata testa o padrão desativado. Em PowerShell use versão 7.4 ou mais recente para que redirecionar stdout nativo preserve os bytes. A referência tem 46 entradas, 15 só com KCC e 31 com Rapier. O carregador liga somente a opção de admissão para todos os casos.

## Primeiro os diagnósticos

~~~sh
node "$T/support.mjs"
CASES='^(?!edge-)' PROBE_ONLY=1 OUT=dist/band node --import ./tools/actuation/geometry.mjs "$T/support.mjs"
export CASES='^(riser|edge-65|oblique|right|light|rearSide|slope)$'
EXTRA=1 OUT=dist/transfer node "$T/support.mjs"
EXTRA=1 REACH=1 OUT=dist/transfer-pilot node "$T/support.mjs"
unset CASES
node "$T/verify.mjs"
node "$T/film.mjs"
node "$T/body-film.mjs" --support
~~~

`support` roda com e sem sensor e exige igualdade exata das amostras físicas, exceto na ablação explícita da caixa. A coluna final indica o primeiro retorno. `undefined` indica que faltou retorno dentro da janela. `geometry` troca apenas o ajuste horizontal da caixa na aquisição e preserva os parâmetros de massa, inércia e alvos. Essa ablação não é uma opção do editor. `verify` produz 96 ensaios, incluindo inversão, liberação, três escalas de inércia, contato e limites. Os vídeos saem em `dist/actuation/A.mp4` e `dist/support-film/A.mp4`.

## Corpo completo

~~~sh
MODES=observe,adaptive,recruit,muscle OUT=dist/series node "$T/body.mjs"
MODES=reach,catch OUT=dist/prior node "$T/body.mjs"
MODES=reserve OUT=dist/reserve node "$T/body.mjs"
MODES=confirmed OUT=dist/confirmed node "$T/body.mjs"
REFERENCE=1 CASES='ledge-88|flat-oblique' MODES=observe,reserve OUT=dist/anomaly node "$T/body.mjs"
REFERENCE=1 CASES='^(curve|grade-2|grade-3)$' MODES=confirmed OUT=dist/deferred node "$T/body.mjs"
REFERENCE=1 MODES=observe OUT=dist/reference node "$T/body.mjs"
EXTRA=1 MODES=observe,reserve OUT=dist/extra node "$T/body.mjs"
EXTRA=1 MODES=confirmed OUT=dist/blind node "$T/body.mjs"
REFERENCE=1 MODES=integrated OUT=dist/side46 node "$T/body.mjs"
MODES=integrated OUT=dist/side21 node "$T/body.mjs"
EXTRA=1 MODES=integrated OUT=dist/side12 node "$T/body.mjs"
node "$T/body-film.mjs"
~~~

Os nomes de modos são privados do ensaio. `observe` mede o padrão. `reach` antecipa, `catch` limita pelo tempo restante, `adaptive` interpola, `recruit` troca apenas o atuador do ombro, `muscle` combina ambos. `reserve` decide no primeiro contato, `confirmed` confirma a carga e `integrated` usa a opção real do documento com seleção pelo movimento lateral. O arquivo `tools/actuation/cooperation.mjs` contém apenas ablações de teste. Em uma execução rápida compare `MODES=observe,integrated CASES='^oblique'` num OUT temporário. Nunca sobrescreva a matriz completa com o filtro. O vídeo de corpo inteiro e os recibos por tick ficam em `dist/body-film`.

## Editor e jogo real

~~~sh
node tools/build.mjs
node "$T/roundtrip.mjs"
node "$T/roundtrip.mjs" --study
node --import ./tools/actuation/hooks.mjs tools/build.mjs --test --voice-fixture divina-comedia
MODES=observe,integrated node "$T/combat.mjs"
MODES=observe,integrated node "$T/campaign.mjs"
~~~

O mesmo Studio abre o documento de NPC, grava os controles, salva e reabre. O teste lê o Blob de exportação antes do download e compara o texto de estado nos ticks selecionados com o HTML reaberto offline. Acrescente `--lateral` em cada execução para repetir só 48 N·s a +45°. Saídas em `dist/live/Lateral.html` e `dist/live-study/Lateral.html`. Use pastas distintas se quiser preservar os arquivos entre compilações.

A instrumentação do jogo existe somente no bundle de teste. Cada comparação roda as funções reais de jogo e combate no navegador. O único seletor extra habilita a opção na admissão física. A campanha usa a testemunha publicada em `after()`. Não confundir com a testemunha antiga de `step()`. Opcionalmente inclua `plain` antes de `observe` em MODES para comparar também com o caminho sem observador. Mantenha os relatórios e as capturas em `dist/combat`. Os modos de bancada não estão disponíveis no jogo.

## Custos e fechamento

~~~sh
node "$T/cost.mjs"
node "$T/cost.mjs" --draw
node "$T/cost.mjs" --draw --repeat
node "$T/report.mjs"
node "$T/evidence.mjs"
~~~

Execute os custos sem builds concorrentes. Três passagens alternam a ordem, com 24 ticks de aquecimento e 240 medidos por passagem. O p99 agregado é o elemento de ordem 713 nas 720 observações. O custo por ator é a divisão do lote pelo número de personagens. Os registros individuais ficam em `dist/actuation/{physics,render,render-repeat}.json`. O pacote de fechamentos usa `dist/report.json` com vetores e magnitudes por origem e `dist/evidence.json` com comparações e cargas. O verificador falha em caso de divergência das 46, perda de retorno nas 21, erro de autoridade, captura parcial de custo ou discrepância do par exportado. Não emite aprovação artística.
