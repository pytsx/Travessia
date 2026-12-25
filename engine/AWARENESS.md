# Percepção e direção local

O módulo não importa física, IA dos jogos ou gráficos. Cada personagem recebe um estado de percepção e um de navegação, recriados junto com o personagem. O jogo mantém as decisões de ataque, resgate e movimento, além das unidades de ruído. As funções não movem o ator.

```js
import { awareness, observe, steer, blocked } from '@travessia/engine'
const mind = awareness({ range: 12, halfAngle: 1.4, memory: 4 })
const route = {}
function decide(seconds, actor, target, obstacles, noise) {
  const mode = observe(mind, seconds, actor, target, {
    noise, clear: (a,b) => !blocked(obstacles,a,b)
  })
  if (mode === 'idle') return null
  return steer(route, seconds, actor, mind.point, actor.r,
    (a,b,r) => blocked(obstacles,a,b,r))
}
```

O relógio é o tempo de simulação em segundos. A orientação horizontal usa radianos e zero aponta para −Z. `track` indica visão direta. `investigate` indica som, alerta explícito ou lembrança. A posição observada é copiada e não acompanha um alvo oculto. Depois da expiração, `idle` devolve o controle à patrulha. Para ataques o jogo ainda testa a linha de visão no momento do impacto. Um ruído é um raio audível em metros, independente do volume de reprodução.

Abaixo de 6 m são feitas até 20 observações por segundo, até o limite de visão são 8 e fora do alcance são cerca de 3. Um alerta de dano ou reforço pode antecipar a próxima avaliação. A navegação testa o segmento direto e até 12 desvios com verificação do trecho seguinte. Memoriza o lado por 320 ms para reduzir oscilações. É navegação local para obstáculos convexos, sem garantia de saída de labirintos. Não introduz malha de navegação nem binário Recast nos arquivos offline.

Execute `node tools/benchmark-ai.mjs` para medir a atualização dos atores da floresta e o custo total do passo náutico.
