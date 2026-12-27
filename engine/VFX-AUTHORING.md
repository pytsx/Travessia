# Autoria e substituição de VFX

Auditoria em b9e2830, com #207/#208 integradas. Li também as propostas de piloto e adoção de ações (#210/#212, b824196) e de atributos (2eb3263). A prova de ações aciona uma faixa de faíscas e testa pagamento e emissão. Ela não desliga magia.js. O critério aqui é remover toda a apresentação antiga do caminho B/C na amostra isolada.

## Inventário de migração

Caminhos relativos a games/divina-comedia/src. O jogo possui os eventos, perfis e valores de gifts.js, dons.js (applyGift, giftFeedback, releaseRankGift) e spell-presentation.js. A engine possui o desenho, a resolução espacial e os históricos. Cada linha cobre I, II e III, toque, carga, adicional pesado e a liberação de grau quando autorizada. Subníveis usam masteryVisualScale apenas na apresentação onde já se aplica. I–III têm três subníveis cada. A matriz é de escopo, não atestado de equivalência.

|Caso|Evidência e variação|Decisão e dono|
|---|---|---|
|Brasa / Meteoro|spell-hand-effects.brasa, magia.weapon/projectile/sparks, jogo.js avanço de shots. I entre as palmas, II foco dominante, III arco amplo. Raio visual de voo .45 ou 1.16. Pesado e III explodem, gelo rompe.|Extrair convergência, filamentos, histórico, pulso e luz. Reusar o centro da interação. Contato, ruptura e explosão ficam no Game.|
|Geada / Nevasca|geada, drawNova, burst, 36 faíscas. I bilateral, II e III escalonados. Raios 7/8/9 m mais 4 pesado, III prolonga congelamento.|Adaptar cristais e onda. Reusar height do terreno. Congelamento, interrupção e alcance no host.|
|Laço / Vórtice|laco, tether, pullLinkEndpoint. Mão dominante, alvo aceito por id, fallback no ponto, .36 s. Alcances 16/20/24, grupo e combo III.|Extrair tensão e fluxo. Seleção, resistência e deslocamento no host.|
|Alento / Renascença|weapon genérico, 40 centelhas holy, restauração 42/55/70, energia III, dano em área pesado.|Adaptar dissipação. Cura e quebra de guarda no host.|
|Véu / Espelho|magia.draw wardUntil, três arcos e 36 faíscas, 3/4/5 s mais 2 pesado, reflexo III ou pesado.|Adaptar aura, arcos parciais são lacuna. Reflexão física e consumo no host.|
|Raio / Tempestade|links bolt, 18 trechos por elo. Dano 28/36/44, condução 3 ou pesada 4.|Extrair arco de vários extremos. Cadeia só dos links do host.|
|Vendaval / Tufão|nova gust 10 m, impulso 5/7/9, cone ou todas direções, estilhaço.|Adaptar onda e fragmentos. Ângulo e combo no host.|
|Eclipse / Colheita|links drain, dupla hélice, dano 24/32/40, drenagem em grupo.|Reusar filamento invertido. Restauração no host.|
|Comum|magia.weapon, solução genérica tem três órbitas e motas. giftFeedback acrescenta 46 centelhas pesadas. rank-vignette.js e render.drawRankVignette usam ator de apresentação e prévia.|Reusar fase e poses. Migração da vinheta e órbitas pendente. Não emitir de novo.|
|Espada, sangue, aliados e hostis|magia.weapon trilha de dez amostras, bloodBatch, projectile enemy/holy. jogo.js sparks, contatos e terminal.|Adaptar trilha e gotas. Fita de duas bordas, sangue com movimento reduzido e sinais hostis dedicados pendentes.|
|Criaturas e NPCs|magia.draw wind/postureFrame, aegis, frozenUntil, boundUntil, elenco.Cast.|Reusar sockets e LOD. Manter exceção de postura e telegraph no host.|
|Chefes e objetivos|magia.duelFX, duelo.js, missao.js, trial.memory, nós, coroa, correntes, anéis em terreno, discos e emblemas.|Adaptar feixes e pulsos. Símbolos, fases e visibilidade continuam no jogo.|
|Cenário e objetos|cenarios.js, luminares.js, ceu.js, campaign-bridge.js, world-interactions.js, render.warning e engine/src/area-markers.js.|Reusar clima, luz solar, vegetação, marcadores projetados e interações aceitas. Poeira local é candidata. Não trocar sistema de chuva nem aviso de área.|
|Editor e outros hosts|studio/vfx/{panel,preview}.js, energy.json, dust.json e testes studio-vfx. Engine scene, animação e rigs não são propriedade do editor.|Manter documentos v1, importar módulo de prévia opcional sem mexer no shell.|

## Fronteiras

* engine/src/vfx.js é o único pool, vfx-recipe.js o compilador público. streaks.js projeta cápsulas testadas em profundidade. vfx-batches.js compartilha lotes por blend. graphics.Display, post.js e reflection.js controlam HDR, bloom, exclusão de reflexão e saída. Sem amostra segura de cor de fundo por efeito. Refração fica pendente de uma entrada de cor opaca por vista, teste de profundidade, custo e realimentação.
* engine/src/spell-hands.js resolve fase e âncora depois da pose. body-actions, hand-sequence e facial são produtores de pose. gameSpec e spellState escolhem perfil. Em 1P a projeção passa da câmera das mãos para a câmera de mundo. Sem novo IK.
* actions/native.js adquire o slot, escolhe play/stop e seed. A ação detém o marcador. Apenas apresentação lê os canais. projectile-runtime.js, combat-effects.js, Game, livro e atributos detêm autoridade, RNG e save. Não inferir acerto por distância, fim de vida ou sumiço do socket.
* O original usa Math.random em magia.sparks. Comparações devem isolar o aleatório visual da simulação, jamais substituir o RNG da campanha.

## Orçamento anterior à implementação

node tools/benchmark-vfx.mjs em Node 24.24 Linux, 30 clipes medidos após cinco aquecimentos, 240 passos cada. Medianas e p95 de médias por passo em ms. Máquina compartilhada, não é GPU.

|v1|p50|p95|pico de partículas|segmentos|lotes|
|---|---:|---:|---:|---:|---:|
|vazio|.0041|.0694|0|0|0|
|energia|.0686|.2238|98|140|2|
|poeira|.0391|.4244|96|96|1|

Manter orçamentos e testes v1. Alvo para v2 por cena de prova normal, até 512 partículas, 1024 segmentos, 128 instâncias extras e 8 lotes por passagem. Carga de estresse separada com 48 instâncias, 2048 partículas e 4096 segmentos, alvo p50 de atualização abaixo de 4 ms. Registrar violações e descarte. Medir desenho por passagem e heap separadamente. Nenhuma previsão de FPS de GPU física.
