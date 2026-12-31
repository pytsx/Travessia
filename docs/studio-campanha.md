# Direção da campanha no Travessia Studio

Base de comparação em `aa2f2b3` (#507). Abra **Projeto → Abrir** e escolha
`games/divina-comedia/projects/Divina-Comedia.json`, ou use o exemplo editável do mesmo menu.
Selecione um guia, arraste um marco ou use o botão direito no terreno. **Campanha**
mostra as relações e leva à cena selecionada. **Jogar** abre o menu, **Ensaiar** parte
da cena. **Salvar** grava os dados de autoria. **Exportar** produz o jogo local.

## De onde vem o jogo

O formato `travessia.adventure` v1 descreve uma aventura em oito regiões.
`tools/adventure-profile.mjs` importa definições, localizações procedurais e referências
de mídia da obra. A versão serializada no repositório é um projeto que o autor pode
alterar. A validação usa o catálogo instalado, verifica estrutura, limites e relações
antes de trocar o documento. Salvar a obra e salvar a partida são operações distintas.
A identidade da revisão separa partidas de versões diferentes. Guarde o HTML e o
perfil do navegador para continuar uma partida local.

`tools/adventure-build.mjs` compila os módulos da simulação e da apresentação em
componentes para o Studio. O adaptador de conteúdo liga as exportações à leitura do
JSON da obra. A mesma classe Game alimenta a cena e o jogo. A mesma View desenha
o mundo. O canvas acrescenta controles de autoria e seleção. O HTML publicado recebe
dados, marcação, estilos, recursos locais, créditos e runtime de produção. A compilação
verifica o grafo de módulos e a ausência das ferramentas de pesquisa no player.

O editor histórico de campanhas, que usa um HTML pronto, continua disponível para
compatibilidade. A aventura editável usa outro caminho de publicação dentro da mesma
interface. O documento livre com grafo ramificado da #507 continua disponível. Ainda
há dois formatos com capacidades diferentes. A aventura carrega as regras dos oito
papéis de capítulo do jogo, inclusive os ritos e classes de inimigos. A neutralidade
da autoria permanece parcial.

## Auditoria por capacidade

| Área e fontes principais | Antes da #508 | Disponível no projeto | Fronteira ainda em código ou sem prova |
| --- | --- | --- | --- |
| Mundo · game.js, mundo.js, relevo.js, terrain-profile.js | Parcial. Selva por dados, rios, vales, pintura e pontes. | Oito perfis, sementes, relevo, raio do rio, densidade, pincel regional, marcos procedurais ou fixados e objetos. | Depósito de areia e reservas da Selva, exceções e parte da distribuição natural. Gênese externa permanece fora desta integração. |
| Atmosfera e matéria · regional-lighting.js, ceu.js, render.js, studio/environment.js | Parcial. Clima, relógio e fábrica já existem. | Hora, duração do dia, tempo, névoa, intensidade do sol, ambiente, recorte e paleta passam ao renderer original. | Lua, HDR, reflexos, nuvens, espaço e sucessão do musgo têm decisões no motor e no jogo. Falta ensaio longitudinal. |
| Corpo · jogo.js, campaign-player-state.js, render.js | Parcial. Perfis e ferramentas corporais. | Primeira e terceira pessoa, câmera, resposta, velocidade e guarda. KCC e Rapier permanecem donos dos contatos. | Troca livre de rig, postura, colisões e controladores por personagem ainda limitada. |
| Dons · gifts.js, dons.js, game.js | Parcial. Ações, atributos e encontro. | Oito dons, escolha inicial, desbloqueio, níveis, custos, recargas e parâmetros de efeito. Usa combate, mãos, luz e projéteis da produção. | Não há composição arbitrária dos estágios de VFX, gesto, contato e espada por dados. Os 16 usos isolados não certificam toda a animação da Brasa. |
| Personagens · guardioes.js, mundo.js, falas.js | Parcial. NPCs móveis, diálogo e estados. | Guia, falas, criaturas, posição, atributos, percepção, memória e ondas. No mundo livre a ficha da instância abre no canvas. | Rigs, decisões de chefes, roteiros de patrulha, quantidades e condições de certos encontros dependem dos arquétipos. |
| Campanha · missao.js, provas.js, campaign-bridge-layout.js | Autorável no grafo livre. Ritos específicos só no jogo. | Oito cenas, objetivos, estrelas, decisões, ligações, câmera de chegada, fala e consequência condicional. | Os sete elos seguem uma ordem fixa. Ritos, parte do texto final e cortes continuam no jogo. Falta combinar o grafo livre com todas as regras da aventura. |
| Interface e som · main.js, audio.js, render.js | Parcial. HUD e sons locais. | Título, menu, indicadores, cores, mixagem, trilha regional, falas e efeitos do catálogo local. | Botões, layout touch, mapa, inventário, pausas e parte da espacialização usam o desenho do jogo. A prova verificou legenda e estados, sem avaliação auditiva. |
| Continuidade · memoria.js, campaign-bridge-state.js | Autorável no mundo livre. Saves nativos e pontes já funcionavam. | Sementes, conquistas, decisões, recargas, efeito pago e posição estável em solo. Retorno após morte e transferência física testados. | Sem snapshot arbitrário de projéteis em voo, toda a IA e todos os contatos. A prova de oito regiões e as sete passagens foram execuções separadas. |
| Experimentos · studio/motor/panel.js, trainer.py | R4 já disponível no painel técnico. | Comparação A/B, trecho, avaliação, consentimento, recibo local e próxima tomada. Acompanhamento, pausa, retomada, reversão e ensaio isolado. | R4 experimental. A seleção de B não troca o controlador de produção. Ainda falta unificar o catálogo de experimentos entre jogos. |

## Verificação reproduzível

Use Node 24, dependências do repositório e Chromium com WebGL 2 em CHROME_BIN.
O treinador local requer Python 3.9 ou mais recente. Os ensaios de navegador pesados
devem ser executados em sequência em máquinas de pouca memória.

```sh
npm ci
npm run build
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/studio-*.test.mjs studio/workspace/model.test.mjs games/divina-comedia/tests/{*campaign*,brasa*,*bridge*,*gift*,*mastery*,*lighting*,*save*}.test.mjs
RIVER_DIR=dist/after RIVER_VIDEO=1 RIVER_RATIO=.48 node studio/workspace/river-direction-browser.mjs canvas
node studio/workspace/adventure-browser.mjs
node --import ./tools/test-physics.mjs tools/adventure-journey.mjs reference dist/proof/ref.json
TRAVEL_SAVE=dist/proof/checkpoint node --import ./tools/test-physics.mjs tools/adventure-journey.mjs dist/proof/original.html dist/proof/studio.json fire dist/proof/ref.json
node --import ./tools/test-physics.mjs tools/adventure-journey.mjs dist/proof/alterado.html dist/proof/edit.json
node --import ./tools/test-physics.mjs tools/adventure-actions.mjs dist/proof/original.html dist/proof/action.json
node tools/adventure-ending.mjs dist/proof/original.html dist/proof/checkpoint-7.json dist/proof/flora
SNAP_DIR=dist/bridges node tools/adventure-bridges.mjs dist/proof/original.json
node tools/adventure-visual.mjs
node tools/adventure-visual.mjs dist/proof/original.html
node tools/adventure-audit.mjs
REVIEW=1 FILM=1 OUT=dist/motor-review node tools/motor/studio-r4-integrated.mjs
```

Para verificar o simulador anterior à extração, use o mesmo condutor nos fontes da
base. O repositório precisa ter o commit de comparação.

```sh
mkdir -p dist/baseline/tools
git archive aa2f2b3 games/divina-comedia | tar -xf - -C dist/baseline
cp games/divina-comedia/tests/traveller.mjs dist/baseline/games/divina-comedia/tests/
cp tools/adventure-{node,journey}.mjs dist/baseline/tools/
node --import ./tools/test-physics.mjs dist/baseline/tools/adventure-journey.mjs reference dist/baseline/main.json
cmp dist/baseline/main.json dist/proof/studio.json
```

A jornada simula comandos e mira a 60 Hz, usa a primeira resposta e chama
Game.advance após a saída. Amostra jogador e oponentes vivos a cada iteração,
incluindo decisões e encerramento. Guarda um hash cumulativo por região, o relevo
em 129 × 129 posições, o depósito da Selva e a distribuição de cenário. O teste
de pontes usa a instrumentação oficial em HTML de QA e prepara cada missão de
origem concluída. Os quadros A/B usam os módulos comuns com dados de referência
e com os dados do HTML exportado, na mesma câmera, hora e aleatoriedade de
apresentação. Estes testes não medem FPS em hardware nem usabilidade com pessoas.
