# Fundamentos compartilhados de personagens

- `@travessia/engine/character-controller`: inicializar uma vez com `await prepareCharacters()`. Cada mapa cria seu próprio `characterWorld(field, options)` e chama `sync(solids)` com colisores identificados, depois `step(body, dt, input)` a cada atualização. O mapa fornece o relevo e os obstáculos, nunca os algoritmos de colisão. Descartar o mundo com `dispose()`.
- O controlador Rapier usa cápsula, heightfield, gravidade, degraus, limite de inclinação, aderência ao piso e contato. A altura representa o pé do personagem acima do relevo; com `splitSupport`, o apoio de obstáculos usa `body.support` e a altura de voo usa `body.y`.
- A presença de MakeHuman CC0 e CMU mocap no pacote não exige download durante a partida. A malha e quatro clipes capturados (andar, correr, salto e aterrissagem) são compactados e retargetados ao esqueleto compartilhado; a primeira pessoa de Divina mantém os clipes de combate específicos, e Titanic mantém animações aquáticas.
- A síntese locomotora aplica correções limitadas de IK e fases distintas de salto/aterrissagem; as pernas não devem executar a passada terrestre durante o voo. A primeira pessoa não deve projetar a cabeça do próprio personagem na câmera.
- Studio testa diretamente o corpo completo com vestimenta, olhos e cabelo 3D; os jogos podem montar os próprios rostos e figurinos. Os jogadores terrestres de Divina e Aurora usam o mesmo controlador; o sistema marítimo do Titanic e os NPCs ainda usam suas simulações específicas. Não é um ragdoll completo, nem uma biblioteca integral de mocap direcional/combate e variantes fenotípicas.

## Construção e licenças

Os arquivos de runtime são versionados, não é necessário instalar as ferramentas de conversão para compilar o jogo. Para reproduzir a malha, obtenha a revisão exata de MakeHuman em `.cache/human/mh` (ver `licenses/MakeHuman.txt`), instale NumPy e SciPy e execute `python engine/tools/human-models.py` e `node engine/tools/compact-humans.mjs`. Para recompilar a captura, use a revisão e arquivos BVH citados em `licenses/CMU.txt` e execute `node engine/tools/mocap.mjs`. Rig e clipes complementares continuam creditados a Quaternius.

## Validação

`npm test` cobre pele, clipes, contato, salto, degraus e colisores. `npm run e2e` valida os três jogos offline e o Studio. Desempenho de GPU e qualidade visual requerem homologação em hardware real; o Chrome headless por software não avalia a meta de 30 FPS.
