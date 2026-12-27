# Fundamentos compartilhados de personagens

- `@travessia/engine/character-controller`: inicializar uma vez com `await prepareCharacters()`. Cada mapa cria seu próprio `characterWorld(field, options)` e chama `sync(solids)` com colisores identificados, depois `step(body, dt, input)` a cada atualização. O mapa fornece o relevo e os obstáculos, nunca os algoritmos de colisão. Descartar o mundo com `dispose()`.
- O controlador Rapier usa cápsula, heightfield, gravidade, degraus, limite de inclinação, aderência ao piso e contato. A altura representa o pé do personagem acima do relevo; com `splitSupport`, o apoio de obstáculos usa `body.support` e a altura de voo usa `body.y`.
- A presença de Quaternius CC0 e CMU mocap no pacote não exige download durante a partida. As malhas nativas são preservadas. Sete clipes derivados de captura (andar, correr, recuar, passos laterais, salto e aterrissagem) são compactados e retargetados ao esqueleto compartilhado; as duas câmeras usam a mesma locomoção, e Titanic mantém animações aquáticas.
- A síntese locomotora aplica correções limitadas de IK e fases distintas de salto/aterrissagem; as pernas não devem executar a passada terrestre durante o voo. A primeira pessoa não deve projetar a cabeça do próprio personagem na câmera.
- Studio testa diretamente o corpo completo com vestimenta, olhos e cabelo 3D; os jogos podem montar os próprios rostos e figurinos. Jogadores e NPCs móveis terrestres da Divina usam Rapier. Os atores estáticos do Studio são posicionados pelo editor. Titanic usa busca de pose nas transições aquáticas e preserva a flutuação marítima. Não é um ragdoll completo, nem uma biblioteca integral de mocap direcional/combate e variantes fenotípicas.

## Construção e licenças

Os arquivos de runtime são versionados, não é necessário instalar as ferramentas de conversão para compilar o jogo. Para reproduzir as malhas, copie os quatro arquivos Superhero para `.cache/rig` (ver `licenses/Quaternius.txt`) e execute `node engine/tools/atores.mjs --models-only`. O importador verifica a origem por SHA-256. O empacotamento reorganiza os índices e atributos com Meshoptimizer. Para recompilar a captura, use a revisão e arquivos BVH citados em `licenses/CMU.txt` em `.cache/human/` (nome simples de cada arquivo) e execute `node engine/tools/mocap.mjs`. Rig e clipes complementares continuam creditados a Quaternius.

## Validação

`npm test` cobre pele, clipes, contato, salto, degraus e colisores. `npm run e2e` valida os dois jogos offline e o Studio. Desempenho de GPU e qualidade visual requerem homologação em hardware real; o Chrome headless por software não avalia a meta de 30 FPS.


## Busca de movimento

A base compartilhada indexa quadros de cinco passadas. Cada consulta compara direção relativa, velocidade, fase e orientação de seis articulações com a pose anterior. Há histerese e mistura temporal. A busca roda a cada 90 ms e antecipa a consulta em curvas bruscas. O relógio acompanha a distância após colisões. No ar a fase é congelada. A transferência lateral de peso usa o apoio diferencial dos pés e a IK corrige o contato no terreno.

A tomada CMU 41_02 fornece recuo e deslocamento lateral. A direção lateral oposta usa reflexão e troca dos membros. A rotação do quadril preserva a orientação anatômica. Não há gravações distintas de corrida lateral, diagonais ou virada parada. No Titanic a busca de entrada compara 24 amostras da ação aquática com as orientações do esqueleto atual.

A API de deslocamento em lotes permite aos agentes distantes interpolar o segmento varrido pelo Rapier em até dez atualizações (máximo 180 ms). Perto da câmera, em alerta ou em voo, o controlador consulta a cada atualização. A colisão com veículos que cruzem o segmento entre consultas distantes pode sofrer atraso.

## Revisão visual no Studio

Escolha o manequim na seção Simulação antes de jogar. Use V para inspecionar a terceira pessoa, WASD para movimentar, Shift para correr e Espaço para saltar. Repita o percurso em plano e relevo. Observe a soltura das mãos, o apoio das plantas, a flexão dos joelhos e a transição ao parar contra um obstáculo.

Com CHROME_BIN apontando para o Chrome, rode `node tools/character-review.mjs`. A captura offline em `dist/characters.png` usa os dois modelos e cinco vistas em tempos fixos. O teste rejeita alteração dos vértices pelo traje. Compare a imagem com a referência abaixo e revise também o movimento em jogo antes de aprovar uma mudança.

![Referência dos dois manequins em repouso, caminhada e corrida](docs/characters.png)

## Controlador de pose e cobertura de movimentos

A partir deste controlador comum, cada rig usa `humanMotion` para amostrar
clipes, restaurar e salvar a pose-base antes/depois da mistura, avançar a
passada por distância e contato, e resolver a anatomia. Os estilos
`landMotion` (Studio), `groundActionMotion` (Divina Comédia) e
`aquaticMotion` (Titanic) são adaptadores **na engine**, não implementações
paralelas nos jogos. A aplicação fornece estado físico, ação/intenção,
progresso normalizado, olhar, apoio e alvos de contato. Não fornece rotação
manual de ossos nem movimenta a cápsula via clipe. Cada estilo conserva sua
resposta temporal, câmera, compensação de sola e suporte móvel. Novas ações
podem entrar na biblioteca e no estilo sem recriar o mixer ou a IK por jogo.

`humanMotionCatalog` declara os 34 clipes existentes (não inclui gestos
procedurais como mocap independente):

| Grupo | Clipes empacotados | Origem |
| --- | --- | --- |
| Locomoção | walk, run, back, right, left, jump, land | CMU, retarget; lateral oposto refletido |
| Contexto terrestre | idle, talk, attack, guard, cast, prepare, death, hit; crouch-idle, crouch-walk, drive, kneel-work, torch, interact, pickup, push, sit-enter, sit-idle, sit-exit, sit-talk, walk-formal, dance, roll, hit-head | Quaternius CC0 |
| Aquático | tread, swim, sit | Quaternius CC0 |

Os 16 novos clipes vêm do **mesmo** arquivo `UAL1_Standard.glb` já
referenciado e validado por SHA-256 no compilador. Os dados dos onze clipes
Quaternius anteriores foram comparados exatamente após a conversão; não
mudaram. Reproduza só as animações com `node engine/tools/atores.mjs --animations-only`.
Estas são animações CC0, não novas capturas CMU.

O jogo pode declarar seu conjunto de ações, por exemplo:

```js
const pose = groundActionMotion(rig, clips, { contextual: ['interact', 'torch'] })
pose(dt, body, { action: 'interact', progress: 0.5, grounded: true })
pose(dt, body, { action: 'torch', loop: true, grounded: true })
```

A lista opt-in não cria ações desnecessárias por NPC. A API entrega a pose;
agachar, rolar, sentar ou empurrar no mundo continua exigindo regras de colisão,
input e contatos da aplicação. Não são novas mecânicas físicas por si só.
A origem não contém clipes separados de partida, parada, giro parado, corrida
lateral/diagonal, escada ou puxar. Partida/parada/giro continuam usando a síntese
de mistura, relógio por distância e contatos.
