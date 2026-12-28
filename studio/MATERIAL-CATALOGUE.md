# Materiais da engine no Studio

No workspace nativo, abra **Conteúdo**, filtre **Materiais** e pesquise pelo nome,
família, chave, `Ambientais` ou `Acabamentos`. A fonte pública
`@travessia/engine/material-catalogue` oferece as dez receitas existentes de
`engine/assets/materials/{biomes,distinct-finishes}-v1.json`, normalizadas pelo
mesmo `surfaceRecipe`. Não há cópias de texturas/receitas nem importação manual.

- Os cartões mostram a amostra **de albedo** gerada pelo `surfacePool` a 128².
  Apenas cartões visíveis solicitam a miniatura por meio da porta existente do
  workspace, uma geração por tarefa ociosa; os mapas são liberados de imediato,
  e os dez PNGs ficam em cache na sessão. Não há outro WebGL renderer ou viewport.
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

## Prova local

`node --import ./tools/test-physics.mjs --test tests/{studio-material-library,studio-authoring,pbr-biome-catalog,pbr-distinct-finishes}.test.mjs studio/workspace/model.test.mjs`
(19/19). `node tools/build.mjs` gera o Studio de produção e seus payloads reais;
`CHROME_BIN=/caminho/chrome node studio/workspace/material-catalogue-browser.mjs`
comprova a interface do Studio offline: as duas coleções, 10/10 miniaturas
nativas, acentos e favoritos, colisão de nomes, aplicação de todos os dez em
objetos, histórico, acabamento de parede, reabertura exata e HTML que inicia
o jogador com os dez materiais residentes. GL/JS/rede sem erros. Nenhuma
medição de desempenho de hardware ou ampliação de suporte a outros alvos.
