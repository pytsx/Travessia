# Locomoção animal opcional

Referência integrada da #205 em `dd376d18f8d9a82cd722ce425d69034daa1534c9`. O teste reproduz os 957 ticks do ensaio original e compara a assinatura obtida antes da mudança. Ela cobre as 21 matrizes, as âncoras, os apoios e a fase por tick, arredondados a seis casas. A chamada sem perfil mantém o comportamento original.

| Responsável | Contrato |
|---|---|
| Hospedeiro | Escolhe meta, velocidade solicitada, orientação, alvo autorizado e eventual salto. |
| Travessia | `createWorld` avança em passos fixos. `advanceAgent` encaminha o movimento ao controlador Rapier. O estado resolvido alimenta a apresentação uma vez. |
| Rig v1 | `createCreatureRig` permanece responsável pela hierarquia e pelas matrizes de ligação. `quadrupedGait` fornece as janelas. `limbSolver` preserva comprimentos. |
| Perfil v1 | Modula espaçamento de passadas, distribuição de apoios, resposta inercial aparente, torção e limites. A mesma rotina atende as duas receitas. |

```js
import {createQuadruped} from '../../engine/src/creatures/quadruped.js'
import recipe from './mountain-dog.json' with {type:'json'}
import profile from './dog-motion.json' with {type:'json'}

const view = createQuadruped({recipe, profile, floor:field.height})
scene.add(view.rig.root)
const state = view.apply({actor, yaw, gaze, shift, imbalance, posture, cancel, dt})
```

Use `../creatures/fox.json` e `fox-motion.json` para a anatomia leve. Metros, segundos e radianos, +Z à frente. A pose recebe o XZ final e um yaw independente da direção do percurso. O olhar é relativo. `shift` de −1 a 1 desloca o peso lateralmente em apoio. `imbalance` é a perturbação visual que retorna a zero. Posturas são `stand`, `rest` e `alert`. Cancele a intenção no hospedeiro. A apresentação retira postura, carga e olhar com amortecimento e continua a seguir o movimento real. Pause o mundo para congelar a pose. Ao reativar um ator use `reset`, ao deslocar a origem use `rebase(dx,dz)` e ao encerrar use `dispose`.

A fase soma a distância horizontal dividida pela passada e o arco de giro dividido por `0.65 × gaits.walk.stride`, como na #205. A partir da correção da #222, `timing.turnStride` limita o arco de previsão da pata no ar em metros. O campo anteriormente controlava a frequência do giro. Veja o [ensaio A/B/C](GIRO.md). Há uma zona morta para ruído de contato. A fase de passos para durante o voo físico. A entrada `actor.y` é a altura relativa do controlador sobre o terreno, com `grounded` resolvido. A extensão e a flexão acompanham a altura disponível e a aterrissagem comprime o corpo. A suspensão natural da corrida é separada desse estado. Não há integração balística visual.

| Medida | Raposa | Cão de montanha |
|---|---:|---:|
| Altura do tronco (m) | 0,602 | 0,536 |
| Distância entre eixos (m) | 0,658 | 0,749 |
| Largura anterior (m) | 0,218 | 0,302 |
| Passada normal / trote / corrida (m) | 0,62 / 0,86 / 1,24 | 0,56 / 0,81 / 1,13 |
| Resposta aparente (1/s) | 10 | 6 |
| Limite lateral / recuo (m/s) | 0,38 / 0,96 | 0,40 / 0,75 |
| Limite frontal (m/s) | 2,9 | 2,45 |
| Envelope vertical (m) | 0,35 | 0,26 |

O resultado reutilizável informa `supports`, `loadShift`, `transition`, `forward`, `sideways`, `airborne`, `clearance` e `outsideEnvelope`. O último sinaliza excesso de velocidade ou elevação, sem impedir movimento físico. Os limites são de autoria. Não garantem todas as combinações de curva, desnível, impulsos e velocidade. O apoio consulta a planta tangente descrita abaixo. Depressões ou saliências menores que a amostragem, plataformas móveis e quedas grandes exigem validação própria. O ensaio antigo de coluna aquática não valida natação.

## Apoio, ação e ensaio

`course.json` conduz o ensaio externo por 1.600 ticks. A e B observam o mesmo ator, a mesma altura triangulada de `terrainGrid`, uma única chamada de `advanceAgent` e o mesmo salto encaminhado a `characterWorld.step`. Os modelos são originais. A segunda malha reaproveita as seções da #205 e altera o volume no espaço de ligação, orelhas, focinho, cauda, cor e pés. A marcação visual é local ao laboratório e não instala materiais novos.

Os dois perfis agora fornecem `sole`, o contorno XZ em metros das doze amostras inferiores da pele. A correção considera o centro e esses pontos orientados no plano tangente. Sem um contorno declarado, o perfil usa a grade 5×5. A referência sem perfil conserva o centro e os quatro cantos. A medição independente lê todos os vértices das patas após o skinning.

`engine/src/creatures/action-view.js` oferece a entrada `animalCapability` para `actionRegistry` e a fábrica `animalPresentation` para `present(meta)` da #208. A trilha opcional `focus.json` usa as máscaras `gaze` e `shift`. O consumidor associa a identidade do ator a uma capacidade, autoriza o alvo, a prioridade e a máscara, adquire um destino visual e converte o alvo aceito nos valores locais. A autorização é revalidada a cada amostra. A revogação devolve false ao runtime. O destino libera suas contribuições em `release()`. O runtime do compositor continua responsável por tempo, propriedade das faixas, pausa, cancelamento e substituição. Nenhuma operação de jogo é emitida.

Prova executada contra `a2351efe80d9b037e5b6df0da6d14baa0a6f5a7b` da #208, com a #207 incluída. Para repetir, execute na raiz com o caminho do checkout de referência. Não há dependência das PRs para usar o piloto.

```sh
node tools/animal-motion/check-actions.mjs ../checkout-208
node --import ./tools/test-physics.mjs --test tests/animal-motion.test.mjs tests/animal-contacts.test.mjs
```
