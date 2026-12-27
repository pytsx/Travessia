# Estudo de passada de uma raposa

O piloto é opcional. Apenas este laboratório e os testes importam os módulos de criaturas. Não há registro global, seleção automática de modelos ou alteração do build dos jogos. A pele de 4.064 vértices, as 21 articulações, o cenário e o movimento da raposa são originais, feitos por código e medidas locais. O arquivo offline incorpora as licenças das dependências.

## Reproduzir

Na raiz do repositório, com Node 24 e as dependências instaladas por `npm ci`, execute os comandos abaixo.

```sh
node tools/creatures/build.mjs
node --import ./tools/test-physics.mjs --test tests/creature-rig.test.mjs
node tools/creatures/measure.mjs
```

Abra `dist/Travessia-Quadrupede.html` em um navegador com WebGL 2. Em **Ciclo completo**, escolha a subida de 18% e marque **Ver apoios**. Os anéis indicam patas em contato. Pause no trote e avance quadro a quadro para observar os pares diagonais. Cancele durante a corrida e observe o pouso antes do repouso. O ensaio de equilíbrio aplica uma inclinação visual transitória. A câmera mantém posição, orientação e campo de visão. A mudança de terreno ou de ensaio reinicia explicitamente a sessão.

Para reproduzir a captura no Chrome, defina `CHROME_BIN` com o caminho do executável. Em máquinas sem GPU, `TRAVESSIA_SOFTWARE_GL=1` seleciona SwiftShader para a prova. A compilação de prova habilita a captura de quadros somente nessa página.

```sh
node tools/creatures/build.mjs --proof
node tools/creatures/proof.mjs
node tools/creatures/proof.mjs --film --slope --feet
ffmpeg -framerate 30 -i dist/fox-frames/%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 16 dist/raposa.mp4
```

O primeiro ensaio de navegador salva oito vistas e testa controles. O filme amostra uma imagem a cada dois ticks reais do mundo de 60 Hz, inclusive quando a leitura do framebuffer leva mais tempo. O benchmark cronometra a pose e a atualização do esqueleto em CPU, com mil amostras de aquecimento e cinco mil medidas por velocidade. Não inclui renderização, leitura dos vértices, navegação ou física. O contador de chamadas do laboratório vem de `gl.info.render` na passagem principal.

## Integração explícita

```js
import { createQuadruped } from './engine/src/creatures/quadruped.js'
import recipe from './tools/creatures/fox.json' with { type: 'json' }

const pose = createQuadruped({ recipe, floor: (x,z) => field.height(x,z) })
scene.add(pose.rig.root)
// O hospedeiro fornece uma pele compatível. Veja foxSkin em skin.js.
// Após o controlador resolver o movimento, a cada tick fixo do mundo:
const result = pose.apply({ actor, yaw, gaze, posture: 'alert', dt })
// Ao desmontar, descarte também a geometria e o material que o hospedeiro criou.
pose.dispose()
```

- `engine/src/creatures/rig.js` cria uma hierarquia Three.js com `Bone` e `Skeleton`. A versão 1 usa de 1 a 128 linhas `[nome, pai, x, y, z]` em ordem de parentesco. Os deslocamentos são locais, em metros. O primeiro pai é nulo. Os índices da pele seguem a ordem da receita.
- `fox.json` define tronco, pescoço, cabeça, cauda opcional e quatro cadeias. O primeiro membro de cada par é o esquerdo. Os nomes dos slots herdados de `quadrupedGait` identificam os apoios anteriores e posteriores. Não há dependência de ossos de dedos, mãos humanas ou clipes CMU. Cada cadeia tem uma raiz no tronco, duas translações em −Y e um segmento terminal até a sola. A receita usa +Y vertical e +Z à frente, com a raiz visual diretamente na cena, sem transformação ancestral.
- O hospedeiro escolhe as metas. Em `session.js`, `drills.json` comanda o ensaio em ticks. `createWorld`, `advanceAgent` e `characterWorld` executam relógio, navegação local e colisões. O módulo visual somente lê `actor.x` e `actor.z` finais, em metros. O ângulo do tronco é `yaw` em radianos e pode diferir da direção de marcha. O olhar `gaze` é relativo ao tronco. As posturas solicitadas são `stand`, `alert` e `rest`. A entrada `imbalance` varia de −1 a 1 e deve retornar a zero para recuperar o equilíbrio.
- A fase acumula distância horizontal dividida pela passada de cada andamento e o arco de giro das patas. A receita escolhe passo, trote ou corrida pelo módulo da velocidade observada e suprime oscilação de contato abaixo de 0,025 m/s. O agendamento usa as janelas de `quadrupedGait`. Cada pata retém a posição e a direção de apoio em coordenadas de mundo durante a fase plantada. A inclinação do segmento distal é independente da sola. `limbSolver` resolve cotovelo ou joelho, com polos opostos, após a correção de alcance do tronco.
- O resultado e as quatro entradas de `legs` são reutilizados. Copie os valores para guardar histórico. Cada entrada oferece `contact`, `planted`, `lift`, `error` em metros e os ossos resolvidos. `cancel` retira a solicitação de pose e olhar. O hospedeiro interrompe a intenção de deslocamento. Havendo movimento físico residual, o passo continua a acompanhá-lo. Pausar o mundo preserva a fase. `rebase(dx,dz)` soma o mesmo deslocamento aplicado pelo hospedeiro às coordenadas e âncoras. `reset()` reinicia a leitura para um novo ator ou reposicionamento explícito.

## Alcance da prova

Os testes percorrem os 957 ticks da sequência no plano e em rampas de ±18%, conferindo os vértices reais de todas as patas depois do skinning, a fixação dos apoios, os comprimentos e a continuidade das juntas. A margem intencional da sola é 0,30 mm. Há testes independentes de reversão, giro em ±π, velocidades, parede do Rapier, cancelamento, recuperação e repetição após reset.

O piloto pressupõe apoio terrestre contínuo, com altura consultável por XZ. A sola amostra centro e cantos sobre o plano tangente local. Degraus abruptos dentro da pegada, superfícies móveis, saltos, quedas e cadeias que excedem o alcance não foram validados. Não há retargeting automático de GLB. A aproximação de equilíbrio redistribui o peso visualmente e não calcula forças físicas.

## Avaliação aquática

Uma prova isolada de cinco juntas no teste usa `AnimationMixer` e trilhas de quaternion para propagar uma onda lateral ao longo de uma coluna e da cauda. Confere os comprimentos, a reversão lateral da ponta, o fechamento do ciclo e a raiz imóvel. A hierarquia e a amostragem de clipes servem para essa experiência. O modelo de apoio em terra não representa natação. Ainda faltam uma malha validada em movimento, profundidade, velocidade relativa à água, orientação tridimensional e transições com a superfície. Nenhum controlador ou suporte aquático é publicado.
