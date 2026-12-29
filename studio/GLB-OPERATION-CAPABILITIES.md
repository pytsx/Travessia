# GLB estático interativo — fronteira de autorização do Studio

Fatia isolada com montagem no Studio existente. Motivação comprovada em Vigília: o alvo do marco
ainda usa uma geometria nativa genérica, enquanto o modelo original é
decoração. Queremos autorar o próprio objeto importado como alvo sem
ganhar uma segunda simulação, sem inferir ação pela aparência e sem
converter qualquer asset em alvo executável.

## Contrato e limites

O catálogo/ação existentes continuam os mesmos: **checkpoint-switch**,
com seu alcance, ângulo, altura, instante fixo de commit, exclusividade,
cancelamento, LOS pelo collider e estado aceito do host. A receita de
operações continua referenciando o ID estável da entidade e o ID da
ação. Não há ação adicional, script, porta articulada, pickup, dano,
recompensa, alteração automática de material, cue ou save de gameplay.

- Native block/target estáticos sólidos mantêm checkpoint-switch e
  blocos dinâmicos/esferas sólidas mantêm push. Legacy v1/v2 têm a
  mesma forma e comportamento, inclusive cena sem operações.
- GLB é candidato estrutural apenas se sólido, estático, sem vento
  visual autorado, ID de asset válido. **Candidato não autoriza**.
- A validação de capacidade recebe o registro efetivamente carregado
  pelo Studio: entrada `{model, bytes}`, lookup por ID do asset.
  O carregador GLB já existente entrega geometria normalizada e
  `model.userData.collider` quando os bytes fornecem
  `asset.extras.travessia.collider` (box ou cylinder com dimensões
  validadas). Não inventamos um collider pelo bounding box, nome do
  arquivo, escala/default ou estética. O resolver usa o parser
  público `validateGLB` para conferir os bytes já carregados uma vez
  por entrada/modelo/identidade dos bytes; compara os campos canônicos
  com o collider decodificado em cada autorização. Cache fraco por
  entrada, não uma segunda carga de geometria. O registro interno
  é dono dos bytes carregados e não os muta; uma substituição de
  entrada, modelo ou bytes revalida. O colisor esperado é congelado.
- Modelo ausente, bytes inválidos, decoração sem collider explícito,
  metadados incompatíveis, wind, não sólido, dinâmico e ação push
  em GLB são recusados. Asset decorativo **não vinculado** segue
  válido. Não se usa a decisão do cliente ou o JSON como evidência
  de uma ação confirmada.

## Integração real

1. `validateStudioOperations` usa `declaredOperationActions` para
   a validação estrutural da receita. O inspector/edição usa
   `resolvedOperationActions` com o lookup do registro real, para
   oferecer apenas modelos efetivamente elegíveis.
2. `lab.loadWorld` separa models antes de validar o documento e
   decodifica com o carregador existente no map incoming. Chama
   `requireOperationModelBindings(world, resolverIncoming)` **antes**
   do history/commit e da publicação no registro; a chave antiga do
   map incoming é legítima até remapear para seu novo ID. Em falha,
   preservar doc/history/registro ativos e descartar recursos staged
   ainda não admitidos. Depois do remapeamento, conferir o mesmo
   vínculo na associação final. IDs de entidade/objetivo nunca mudam
   por remapeamento de asset.
3. `lab.change` valida o novo documento inteiro e
   `requireOperationModelBindings` com o registro real, mesmo sem
   studioRecipes, antes do history. Revalidar defensivamente ao
   iniciar a sessão e publicar. Undo/redo usa o registro mantido
   pelo editor, não cria nem redecodifica modelo. O painel existente recebe apenas o resolver opcional.
4. `world.openOperationSession.canActivate` reusa
   `canActivateCheckpoint(item.entity, resolverReal)` além das
   guardas existentes de sessão, solid/active, estático e ativação
   única. A forma nativa de collider continua sendo a que simulate
   recebeu do decoded model; `interactionSocket` e
   `worldInteractions` fazem focus/LOS/tick/claim/commit. Nenhum
   efeito/animacão gera fato de objetivo. O host ainda revalida antes
   de aceitar. Autoria não muda após Play/exit.
5. Prova nativa final: importar GLB originalmente sólido com
   collider, autorar o switch diretamente, negar asset decorativo/
   sem collider (inclusive import remapeado, history ausente),
   observar prompt e foco real, parede física bloqueando LOS, E e
   cancelamento no marker antes do commit, única ativação aceita,
   salvar/reabrir e repetir no HTML publicado. A mesma cena legado
   com block/target e um GLB decorativo não muda.

## Prova isolada

`tests/studio-operation-model-capabilities.test.mjs` usa o container
GLB de teste existente, modelo tridimensional real carregado pelo
loader native, registro, colisores Rapier com as dimensões explícitas
e o mesmo authoredOperations/worldInteractions. Testa:
- equivalência de tipos legados, GLB apenas candidato na validação
  estrutural, nenhuma autorização na falta de modelo;
- GLB decorativo adulterado com collider em userData, bytes inválidos,
  falta, metadata incompatível e substituição de registro rejeitados;
- registrar/remapear a mesma entrada, cache preservado; editar asset,
  tornar não sólido ou wind, ou remover alvo, falha antes de history;
  undo/redo preserva IDs;
- LOS física negada por parede, cancelamento e perda de metadata após
  claim negam commit. Quarto tick aceito de uma tentativa válida
  registra exatamente um fato; repetir não concede outro.

Além do host isolado, o teste usa `validate`, `makeWorld`, `simulate`,
`studioInteractions` e o KCC Rapier do Studio de produção: registro
real obrigatório antes da física, parede, cancelamento, perda de
metadados antes do quarto tick, ativação única e documento intacto.
23/23 testes focados passaram. A prova visível do editor e do HTML
publicado em `studio/workspace/glb-operation-browser.mjs` passou
no bundle de produção: Chromium 141/SwiftShader, escolhas #1 GLB e
#3 bloco legado (decoração #2 fora do seletor), import inválido
recusado com documento anterior idêntico, save/reopen com bytes
remapeados, parede bloqueou E durante 12 ticks, switch aceitou uma
única vez, repetição negada e export offline repetiu a operação com
documento idêntico. Zero GL/JS/network. A prova passa a integrar o
workflow existente de progressão, sem retirar os checks anteriores.

Outras lacunas observadas em Vigília, mantidas para fatias separadas:
cue de apresentação ligado a qualquer commit aceito; iluminação
pontual/spot autorada com limites de sombra; patrulha contextual com
autoridade KCC/nav; perfil de publicação sem métricas de diagnóstico
e progresso de jogo persistente. Não são parte desta entrega.
