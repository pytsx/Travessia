# Colisões no plano XZ

A API pública de `@travessia/engine` resolve discos sem rotação em metros e segundos. Este módulo não importa outros subsistemas. O jogo escolhe dano, aparência, áudio e significado de cada sensor. Posições verticais, ondas e flutuação continuam independentes.

```js
import { createPhysics } from '@travessia/engine'
const physics = createPhysics()
const cargo = physics.addBody({ x: 0, z: 0, r: 0.49, mass: 34 })
physics.addBody({ x: 2, z: 0, r: 0.25, sensor: true, mass: 0 })
physics.applyImpulse(cargo, 68, 0)
const events = physics.step(1 / 60)
physics.removeBody(cargo)
physics.dispose()
```

- Cada instância possui seus corpos. O retorno de `addBody` é o próprio estado físico. Massa zero indica movimento comandado por velocidade, sem resposta aos impulsos. Atrito tangencial limitado pela força normal, restituição `bounce` de 0 a 1 e cabo opcional `tether: {x,z,length}` de comprimento máximo.
- `step(dt)` varre o deslocamento relativo, resolve primeiro o contato mais cedo e recalcula o caminho restante. Devolve uma lista reutilizada no próximo passo. Cada evento traz corpos `a` e `b`, instante em segundos, impulso e indicador de sensor. Colisões sólidas também trazem a normal `nx,nz`. Sensores não alteram o movimento e registram o par uma vez por passo.
- `raycast(start,end,radius)` retorna o primeiro impacto ou null. `castDisc(start,end,targets,radius,slab)` também aceita alvos externos com x, z, r. A função opcional slab devolve limites verticais min e max ou null para ignorar um alvo. A fração do impacto varia de 0 a 1.
- O custo de pares é quadrático, para pequenos grupos locais. Após 24 contatos por passo o tempo restante é descartado para evitar atravessar obstáculos. O cabo é uma correção final, sem resolução conjunta de pilhas. A cena do Titanic usa três discos para transferir movimento do casco a oito caixas. Gelo e margens continuam no índice espacial existente.
- Um adaptador de física 3D com WASM acrescentaria um módulo binário ao HTML offline. Esta etapa mantém o caminho em JavaScript e não adiciona dependências. Antes de ampliar o escopo para corpos com rotação e juntas articuladas, compare novamente com `node tools/benchmark-contacts.mjs`.
