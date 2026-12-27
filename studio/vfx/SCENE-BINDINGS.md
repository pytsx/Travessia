# Studio · referências de VFX na cena (núcleo experimental de integração #140)

Este **núcleo puro não está conectado ao Laboratório ou ao exportador**. O
painel atual permanece intacto e temporário; as receitas e o renderer de
VFX continuam os da engine. Não é uma promessa de mundo jogável com efeitos
novos. O próximo recorte, com um único dono do schema/host, deve conectar
esta declaração opcional ao histórico, inspector e HTML offline.

A cena declara somente referências a receitas confiáveis existentes, não
código, comandos, colisões, efeitos de dano ou nova simulação:

```json
{
  "version": 1,
  "bindings": [
    {"id":"hand","recipe":"energy","parameters":{"tint":"#ff8044"},"target":{"id":1,"mode":"follow","socket":"hand_r"},"trigger":"start"},
    {"id":"dust","recipe":"dust","target":{"id":2,"mode":"event-position"},"trigger":"impact"},
    {"id":"spark","recipe":"energy","target":{"id":"spawn","mode":"position"},"trigger":"marker"}
  ]
}
```

- `validateSceneVfxBindings(value,{recipes,targets})`: sem campo mantém legado
  ausente; até 32 vínculos; IDs estáveis positivos (entidades) ou nomes
  limitados; campos extras, IDs duplicados/desconhecidos, versão, modo,
  parâmetros e sockets inexistentes falham **antes** do commit de história.
  O host fornece `Map` de IDs para documentos de receita confiáveis, usando
  `compileVfx` da engine (mesmas cores, dimensões, limites, markers e tipos);
  a cena pode referir uma receita, não trocar seu catálogo. O registro de
  alvos é `Map<id,{kind:'entity'|'position',sockets:string[]}>`. Não buscar
  qualquer nó arbitrário por nome no scene graph.
- `createSceneVfxSession({document,recipes,targets,resolveTarget,fx,mode})`:
  `fx` é o **único** pool `createVfx` da fase, entregue exclusivamente ao
  adaptador pelo host. Não atualizar o mesmo pool em outro callback nem
  manter um segundo mixer visual. O host resolve handles atuais
  `{root:Object3D,sockets:Map<name,Object3D>}` para atores/objetos ou
  `{position:{x,y,z}}` para âncoras autoradas. Component sockets vêm apenas
  do registro explícito; follow acompanha a pose atual. `event-position`
  só aceita `impact`, usa a posição física copiada do evento aceito e requer
  alvo registrado/resolvido. O host chama `stopTarget` quando remove o alvo
  antes de reutilizar visual. Não ressuscitar partículas ao recarregar tile.
- `step(nextTick, facts, observer)`: somente um `fixedStep` compartilhado,
  após as ações/fatos autoritativos do host; não usa tempo de render nem
  catch-up. O lote (até 64) vem do host e é íntegro antes do consumo: `{id:
  inteiro positivo monotônico, tick:nextTick, kind:'start'|'impact'|
  'interaction'|'marker', targetId, position?}`. Só o host decide se o fato
  aconteceu. O JSON não cria fatos nem callbacks. Sequências antigas ou
  repetidas, pool cheio e alvo ausente não reexecutam uma emissão; não há
  fila atrasada. Um vínculo pode ouvir um fato e alimentar exclusivamente
  apresentação. O host deve drenar fatos uma vez e não enviar gameplay em
  pausa. Modo `preview` não aceita fatos; `preview(id)` é interação explícita
  do editor, sem fabricar impacto. Não há autoplay/loop implícito.
- `pause` congela pool e passo local; `rebase(delta)` só desloca o histórico
  visual da engine, mesmo congelado, e o host move os próprios handles uma vez.
  `stop/stopTarget`, `reset` (novo visit, reinicia contador; host descarta
  fatos da visita anterior), `dispose` encerram os leases; 128 handles
  rastreados no máximo, orçamento do pool continua autoritativo. Stats são
  projeção de diagnóstico, nunca prova de contato/dano. O adaptador não
  grava runtime, partículas ou IDs de evento no documento autorado.

## Evidência focada

`node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/studio-vfx-scene-bindings.test.mjs tests/vfx.test.mjs tests/studio-vfx.test.mjs`

A prova usa `Three.Scene/Object3D` reais e `createVfx` nativo, incluindo
receitas existentes `energy.json` e `dust.json`. Checa a matriz do lote
instanciado em posição física conhecida, seguimento de socket e rebase,
pausa, falta de alvo, IDs duplicados, erro de schema, falta de capacidade,
descarte e cleanup. Não é prova de render em GPU, UI, save/export HTML ou
integração com o relógio real de um jogo. Próximo DoD: uma referência criada
pela interface e validada junto ao registro de entidades, edição e
preview reais, evento de impacto/marker aceito no tick, JSON reaberto
igual, HTML release offline aciona o mesmo binding, sem efeito em dano,
sem rede/erros/leaks, legado inalterado. Não implementar segundo renderer,
novo sistema de combate ou receitas privadas da Divina.
