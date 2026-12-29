# Materiais da engine no Studio

No workspace nativo, abra **Conteúdo**, filtre **Materiais** e pesquise pelo nome,
família, chave, `Ambientais`, `Acabamentos` ou `Vegetais`. A fonte pública
`@travessia/engine/material-catalogue` oferece as onze receitas (dez originais e casca de árvore) de
`engine/assets/materials/{biomes,distinct-finishes,wood-bark}-v1.json`, normalizadas pelo
mesmo `surfaceRecipe`. Não há cópias de texturas/receitas nem importação manual.

- Os cartões mostram a amostra **de albedo** gerada pelo `surfacePool` a 128².
  Apenas cartões visíveis solicitam a miniatura por meio da porta existente do
  workspace, uma geração por tarefa ociosa; os mapas são liberados de imediato,
  e os onze PNGs ficam em cache na sessão. Não há outro WebGL renderer ou viewport.
- Clique no cartão para abrir o editor Material procedural existente, com os
  parâmetros da receita original. A seleção não modifica a cena. O nome sugerido
  nunca sobrescreve um material de projeto diferente com a mesma chave.
- Selecione um bloco, uma esfera, uma plataforma ou um alvo e clique **Aplicar à
  seleção**. O host salva e vincula em uma revisão atômica, usa o PBR nativo no
  objeto (normal, rugosidade, metalicidade e opacidade conforme receita), e
  Desfazer/Refazer opera na mesma história. A amostra albedo não representa
  brilho, transmissão ou relevo completos; o próprio objeto é a amostra PBR real.
- **Salvar material** sem alvo permite vinculá-lo depois, inclusive no acabamento
  de uma construção paramétrica existente. O documento continua `studioRecipes`
  v1; JSON, reabertura e HTML jogável conservam receitas normalizadas e vínculos.
- O contrato existente de superfícies geométricas é respeitado: não aplicar a rigs,
  GLB, vegetação, água ou ao shader de terreno automaticamente. O material nunca
  muda geometria, física, clima ou qualquer campanha de jogo.
- Na família Madeira, o campo Casca (0–1) conserva a receita procedural v1
  original quando omitido; um valor positivo produz fissuras, normal e
  rugosidade de casca. Densidade das placas (0,5–2) muda a escala das mesmas
  fissuras; a omissão preserva a densidade 1 e a identidade original. É
  acabamento óptico, não alteração do colisor.

## Prova local

`node --import ./tools/test-physics.mjs --test tests/{studio-material-library,studio-authoring,pbr-biome-catalog,pbr-distinct-finishes,pbr-bark,bark-morphology}.test.mjs studio/workspace/model.test.mjs`
(inclui os testes da receita nova). `node tools/build.mjs` gera o Studio de produção e seus payloads reais;
`CHROME_BIN=/caminho/chrome node studio/workspace/material-catalogue-browser.mjs`
verifica a interface do Studio offline: as três coleções, 11/11 miniaturas
nativas, acentos e favoritos, colisão de nomes, aplicação de todos os onze em
objetos, histórico, acabamento de parede, reabertura exata e HTML que inicia
o jogador com os onze materiais residentes. A prova exige GL/JS/rede sem erros. Nenhuma
medição de desempenho de hardware ou ampliação de suporte a outros alvos.
