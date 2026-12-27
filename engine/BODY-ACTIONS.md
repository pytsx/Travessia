# Ações corporais opt-in · 1.0.0

O catálogo acrescenta 23 intenções. A auditoria encontrou 34 clipes (7 de
locomoção CMU, 24 de contexto e 3 aquáticos). Os nove estados de postura
usam idle, crouch-idle, kneel-work e sit-enter/idle/exit. Interact, pickup,
push, talk e hit emprestam exclusivamente canais de coluna e clavícula.
Puxar, carregar, apoiar, soltar, acenar, chamar, apontar, cumprimentar e
reações são composições de pose, gestos digitais e IK. Nenhuma captura nova.
Fontes e créditos permanecem em [Quaternius CC0](licenses/Quaternius.txt)
e [CMU](licenses/CMU.txt). O movimento dirigido pelo host continua sendo
a única fonte de deslocamento.

```js
import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { bodyClips, createBodyActions } from '@travessia/engine/body-actions'
import { groundActionMotion } from '@travessia/engine/humans'

const recipe = compileBodyRecipe({version:'1.0.0', steps:[
  {action:'reach', target:'handle', side:'r'},
  {action:'pickup', target:'handle'},
  {action:'carry', target:'handle', duration:2},
  {action:'wave', side:'l', at:1.8, intensity:.65, priority:20},
  {action:'release', target:'handle', at:3.65}
]})
// No preparo, inclua bodyClips nos contextuais do controlador do ator.
const motion = groundActionMotion(rig, clips, {floor, contextual:bodyClips})
const pose = createBodyActions(rig, clips, motion)
// Uma chamada por quadro, no lugar da chamada direta ao mesmo motion.
const status = pose(dt, body, recipe, elapsed, {
  occupied: [], fade:1,
  resolve(step) {
    const action = interactions.action(actorId)
    if (action?.targetId !== step.target || action.actionId !== step.action) return null
    return {authorized:true, targetId:action.targetId, position:host.anchor(action.targetId)}
  }
})
```

- O host seleciona a ação e mantém a posse, a autorização, a linha de visão
  e o alvo ao vivo. Consulte [worldInteractions](WORLD-INTERACTION.md).
  Um marcador indica fase visual de contato. Efeitos pertencem exclusivamente
  ao commit síncrono. A posição em metros e a orientação opcional (quaternion
  unitário) são mundiais. O alvo da cadeira é a referência da pelve sentada.
  Posicione o ator pelo controlador antes de sentar. Um suporte desalinhado
  não atrai o personagem. O adaptador atende aos dois rigs nativos.
- A receita aceita até 64 passos em 60 segundos. O início at é absoluto e
  por padrão segue o fim da sequência. duration e transition usam segundos,
  intensity e fade vão de 0 a 1. A maior prioridade vence em cada braço e
  no tronco. Empates sobrepostos falham na compilação. Um braço externo
  ocupado bloqueia alterações da coluna e do próprio braço. Reserve também
  braços já controlados por gestos ou equipamentos do jogo.
- Para cancelar gradualmente, mantenha a fase e reduza fade até zero. Ao
  perder autorização, retire o alvo imediatamente. O retorno informa limbs,
  fase, fallback e erro geométrico da palma em metros. aligned (até 15 mm)
  não comprova colisão dos dedos, nem autoriza transferência de propriedade.
  Alvos além da amplitude anatômica podem ficar sem alinhamento.
- Reutilize o controlador do ator durante a vida da instância e descarte a
  referência com ela. O compositor não mantém relógio, câmera, reserva,
  recursos de GPU ou cache global de atores. Aplique a máscara nativa de
  primeira pessoa depois da pose se precisar de contato no espaço do mundo.
- Rode `node --test tests/body-*.test.mjs` e `node tools/benchmark-body-actions.mjs`.
  O comparativo alterna a base e a composição com um objeto, em CPU, depois
  de aquecimento, sem medir renderização ou estimar FPS de hardware.
