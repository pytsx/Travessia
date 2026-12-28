# Reprodução do estudo de atuação

Leia [o diagnóstico e os critérios de interrupção](../../docs/articulated/handoff/ATUACAO.md). Ferramentas optativas para uma árvore descartável. Nada aqui deve ser incluído em uma publicação da engine. Os scripts de captura geram arquivos grandes em `dist/`. Reserve espaço também para imagens dos testes da Divina. A saída de cada conjunto é substituída em nova execução.

## Ambiente

Node 24.16.0, dependências do lockfile, Chrome ou Chromium e FFmpeg com libx264 para os filmes. Comandos para shell POSIX na raiz. Em PowerShell, defina variáveis com `$env:NOME='valor'` e remova com `Remove-Item Env:NOME` ao terminar cada comando. Use o caminho real de Chrome em `CHROME_BIN` se o Playwright não tiver um executável padrão. No ensaio local o mapeamento de workspace do esbuild precisou encaminhar os exports para o arquivo local de engine, sem trocar os módulos.

```sh
npm ci
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/articulated*.test.mjs tests/body-actions.test.mjs tests/body-catalog.test.mjs tests/body-intent*.test.mjs tests/npc-contact-response.test.mjs tests/studio-body*.test.mjs games/divina-comedia/tests/dizimo-pilot.test.mjs
node tools/actuation/verify.mjs
node tools/body-load-audit.mjs dist/control --support > dist/after.json
node tools/actuation/film.mjs
```

Para comparar as 46 tomadas, faça a mesma auditoria em `77144ce5dd7d3d15293385649e699d5dccd8921f` num segundo checkout com `dist/` já criado. Compare os JSON por igualdade profunda. Capturar stdout com outra codificação ou terminação de linhas pode mudar o hash. Para o controle histórico separado em [#347](https://github.com/pytsx/Travessia/pull/347) use o checkout `fe140a2c7ae7e77e0e782d2fde95e2fb2f99dccf` e siga [EQUILIBRIO.md](https://github.com/pytsx/Travessia/blob/fe140a2c7ae7e77e0e782d2fde95e2fb2f99dccf/docs/articulated/handoff/EQUILIBRIO.md). Os dois comandos específicos são `node --import ./tools/test-physics.mjs --test tests/articulated-balance.test.mjs` e `node tools/body-load-audit.mjs dist/piloto --support --preventive`.

## Corpo inteiro

```sh
node tools/actuation/body.mjs
OUT=dist/ablations MODES=catch,load,reach node tools/actuation/body.mjs
OUT=dist/fitted FIT=1 node tools/actuation/body.mjs
OUT=dist/rescue MODES=rescue node tools/actuation/body.mjs
node tools/actuation/body-film.mjs
node tools/actuation/cost.mjs
node tools/actuation/cost.mjs --draw
```

Para iterar em uma única dupla use `OUT=dist/check CASES='^oblique$' MODES=observe,reach node tools/actuation/body.mjs`. O filtro é uma expressão regular. O ensaio principal usa 1.000 ticks a 60 Hz, sem sorteio. Todos os comandos estão em `body.mjs`. Os dois filmes ficam em `dist/actuation/A.mp4` e `dist/body-film/B.mp4`. Os registros de vídeo têm relógio próprio por cena e contêm apenas a janela executada até o último quadro. A bancada de duas massas usa `axes.json.gz` e `movie.json.gz`. Os ensaios de corpo usam `body.json` e um JSON comprimido por modo e tomada. O custo isolado e o custo com submissão gráfica vêm de processos diferentes.

## Editor, exportação e jogo

Use apenas conteúdo produzido pelo próprio checkout. `roundtrip.mjs` lê o mesmo Blob antes da transferência para o sistema operacional, pois o ambiente de prova cancelou a transferência nativa. Executa as verificações de `tools/body-npc-browser.mjs --live`. O início livre tem uma surpresa aleatória, depois o roteiro fixo é autorado e salvo separadamente. Confirme a igualdade de `degraus.json`. O exportado experimental habilita apenas a variante `catch` no pacote descartável. O HTML normal segue independente do experimento.

```sh
node tools/build.mjs
node tools/actuation/roundtrip.mjs
STUDY_PLAYER=1 node --import ./tools/actuation/hooks.mjs tools/build-studio.mjs
node tools/actuation/roundtrip.mjs --study
node tools/build-studio.mjs
node --import ./tools/actuation/hooks.mjs tools/build.mjs --test --voice-fixture divina-comedia
node tools/actuation/combat.mjs
node tools/actuation/campaign.mjs
node tools/actuation/report.mjs
```

A reconstrução normal do Studio acima restaura `dist/studio.html`. Os exports continuam em `dist/live/` e `dist/live-study/`. O jogo de teste usa o seletor optativo na aquisição e o teste de combate existente. O ganho de performance da máquina do usuário deve ser medido à parte.

A campanha usa a rota de `dizimo-bridge-acquisition-diagnostic.mjs`, com a leitura da aquisição após a publicação do mundo compartilhado. Dois controles negativos independentes conservam suas asserções e devem ser rodados separadamente, pois falharam nesta base. Use `node tools/actuation/campaign.mjs --original` para a rota histórica sem acerto e `node tools/actuation/campaign.mjs --old-witness` para a leitura prematura. Rode novamente `node tools/actuation/report.mjs` para incluir os registros existentes em `dist/report.json`. Uma linha de telemetria por si só não atesta aprovação do teste. Confira o código de saída dos processos.

## Leitura das medidas

- `external` reúne o impacto e `auxiliary` os outros envios explícitos no caminho seco. `linear` é o impulso em N·s. `angular` usa o CM pré-aplicação como origem, em N·m·s. `direct` isola a parcela de torque direto já incluída em `angular`. Para cada campo, `vector` soma vetores e `total` soma normas. Não somar as duas colunas angulares.
- `parts` agrega por segmento a integral normal bruta, sua projeção vertical, o primeiro tick e a maior soma escalar por tick. No jogo, sem relógio de cena, o primeiro tick usa o índice da posse. As forças são médias por passo. A estimativa `support` seleciona apenas pontos de sola com testemunho da pele. `slip99` é o p99 de deslocamento tangencial de vértices acompanhados, em mm por tick. Não substitui distância acumulada.
- `head5` soma os impulsos normais nos cinco ticks físicos iniciados pelo primeiro contato de cabeça carregado. Nulo significa que não se observou esse contato. `lean` mede o azimute do eixo superior da raiz quando sua inclinação chega a 60°, sem inferir o ponto de repouso.
- `axes` registra intenção original, meta final, participação do alcance, ângulo, velocidade relativa, K, D, orçamento e demanda por eixo. No corpo completo não há um torquímetro do motor. A inferência por variação de momento da bancada depende do pivô e das inércias controlados.
- As verificações de integridade detectam duplicação, mudança de observação, erro de sinal, limites e vazamentos. A decisão física e visual é separada. Uma execução verde não promove o piloto.
