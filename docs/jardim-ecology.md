# Evolução ambiental do Jardim do Éden

A autoridade de evolução da Selva (#474) é reutilizada no Jardim (capítulo 5). As células de habitat de 10 m existem em coordenadas reais das árvores autoradas; o Jardim não adquire um segundo corpo físico para a vegetação. A distribuição e as colisões existentes são preservadas.

- A mesma fila determinística visita até dez células por passo ambiental de 1 s; nenhuma física, entidade ou ação imediata entra nessa fila.
- O clima e a umidade de solo do estado regional são as fontes, e a predisposição habitual do habitat permanece separada da alteração observada no tempo. A apresentação usa o mesmo caminho de musgo e arquivo de materiais, com aumento real de recurso por habilitá-lo no Jardim. Não assume crescimento fora da área observada.
- O estado do Jardim é salvo em `levels[5].mossEvolution` por seed; o registro legado da Selva permanece no topo. Na ponte a preparação do destino usa sua climatologia de habitat explicitamente, e a apresentação do tempo continua com a climatologia compartilhada da travessia. A transferência conserva o mesmo buffer, pausa o intervalo sem observações e não cria outro conjunto de colisores.
- O porto explícito `habitatClimate` é apenas para preparação do destino; a autoria normal continua consultando `game.climate`. O teste anterior de clima autorado permanece e foi estendido para distinguir as duas autoridades.

## Ensaios reproduzíveis

`node --import ./tools/test-physics.mjs --test tests/surface-colonization.test.mjs games/divina-comedia/tests/campaign-jardim-ecology.test.mjs`

`MOSS_PROOF_DIR=dist/jardim-ecology-proof node --import ./tools/test-physics.mjs games/divina-comedia/tests/jardim-ecology-history-proof.mjs`

`node tools/build.mjs --test divina-comedia`

`MOSS_PROOF_DIR=dist/jardim-ecology-proof CHROME_BIN=... node games/divina-comedia/tests/jardim-ecology-native-proof.mjs`

A prova compara o mesmo tronco e clima visual, com os registros de histórias genuínas da campanha (seca/tempestade); para o baseline de apresentação do Jardim sem musgo usa as opções de teste que desabilitam tanto a evolução como a apresentação de musgo. As variações de ganho são consequência de histórias de simulação, não um valor desenhado para a foto.

Em 180 s de simulação real, 181 árvores em 101 células: 1.656 callbacks contra 18.180 de um modelo novo que consultasse todos os residentes a cada passo ambiental (90,9% menos chamadas). Ganhos médios de colonização .87477 em tempo seco e 1.11790 sob tempestade, por célula. Isso não é uma economia sobre o Jardim anteriormente estático, nem uma medição de FPS Intel Arc. A prova visual/memória e o custo gráfico devem acompanhar a promoção.
