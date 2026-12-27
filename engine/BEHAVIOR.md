# Comportamento contextual · v1

Base b8df32e8a77ac7e07bafbbd1f0ab739dcd1375ae. Integração em ordem
★ contrato → runtime → portas → laboratório → pilotos opt-in.

## Auditoria e decisões

* #133 (#153). agent-brain.js e awareness.js já ordenam visão, dano,
  alerta e som, copiam posições, aplicam TTL e cone horizontal (proximidade
  abaixo de 1,6 m é omnidirecional). Usar o scheduler de prazos e um alvo
  candidato por ator. Só o host pode fornecer eventos e visibilidade.
  Onde já há percepção, injetar a observação existente. Falta restaurar
  prazo e rastreio junto com as evidências.
* #139 (#154/#168). createObjectiveRun, encontros, Mission e Waves
  continuam donos de sequência, cap, RNG, spawn e visita. Uma intenção
  não concede progresso, resgate, contato, recompensa ou dano.
* navigation.js já fornece malha Detour, routePlanner (alvo por identidade,
  limite por lote e fallback direto) e advanceAgent. Adaptar o fallback
  para aguardar ou recusar caminho. characterWorld faz KCC, apoio e
  clearSegment. Não escrever posição na decisão. Nesta base não há export
  público /locomotion. Gait e footPlacement em locomotion.js chegam pelo
  pipeline de movimento do rig. Não importar o solver na política.
* Catálogos body-actions/body-catalog, hand-poses, facial e creatures
  permanecem no apresentador. actions (#207–212) já reserva canais,
  controla markers, interrupção e entrega request ao host. attributes
  (#211–219) disponibiliza inspect e attributePort. Usar leituras escalares
  permitidas e planos pré-compilados do host. climate.js expõe rain,
  storm, flash e thunder no relógio do mundo. Adaptar sinais externos
  autorizados, sem supor um barramento meteorológico concluído.
* Divina, jogo.intentions e npc-memory. Guarda e arauto usam #133,
  investigam, patrulham sem pista, perseguem, recuam à distância e
  respeitam windup. Amigos olham para inimigo ou jogador, seguem a
  formação, curam e disparam sob regra própria. O recall existente fica
  no jogo. elenco.js já aplica o olhar para fala ou amigo perto do
  jogador. Piloto no olhar do guia, preservando fala e autoridade.
* creatures.js, posture-controller.js e personagens.js. A fera patrulha
  14 s, descansa 8 s de cócoras, acorda antecipadamente só por contato
  ou alerta, passa por alerta, perseguição, ataque ou elevação e retorno.
  Perda de percepção retoma patrulha. Recuo de impacto pertence ao host.
  Não há fuga universal de feras. Morte lateral fetal, quadrúpede, giro
  da raposa, duelos e guardiões ficam intocados.
* Titanic, voyage.drift. Nove nadadores têm visão marítima e ruído da
  lancha. Aproximação/evitação, deriva, reboque, separação do casco e
  resgate permanecem marítimos. Comparar uma receita sobre a leitura
  existente contra agentIntent. Studio tem sondas de observação e rota,
  sem autoria geral de autonomia. Laboratório próprio sem alterar shell.

A FSM plana com condições conjuntas, transições globais e uma escolha
por tick basta para estes casos. Uma árvore exigiria semântica paralela
de execução e cancelamento já fornecida pelo compositor. Hierarquia fica
para uma versão que demonstre necessidade de estados aninhados. Ciclos
de patrulha com condição ou tempo são úteis. Ciclos imediatos sem guarda,
destinos ausentes, estados inacessíveis e campos desconhecidos são erros.

## API v1 e migração

Importe compileBehavior, createBehavior, behaviorBatch, behaviorSchema,
behaviorCommands, observationFields, behaviorActions e behaviorInputs de
`@travessia/engine/behavior`. O adaptador opcional behaviorMovement vive em
`@travessia/engine/behavior/navigation` para não carregar Recast em todo jogo.

```js
const plan = compileBehavior(json)
const b = createBehavior(plan, {actor:'guard', visit:'east01', home:body, seed:205})
const batch = behaviorBatch({budget:8})
const move = behaviorMovement({actor:b.actor,visit:b.visit,body,controller,planner,index:0})
// No sistema do createWorld, uma vez por tick, compartilhar planner e batch.
planner.begin()
const [i] = batch.step([{behavior:b,frame:{self:body,target,clear,events,inputs,capabilities}}])
if(i) {
  const result = move.step(i)
  if(result.status !== 'running') b.feedback(i,result.status,result.reason)
}
```

1. O schema exportado descreve tipos, limites e unidades. compileBehavior
   aplica também as restrições de grafo, combinações de parâmetros e IDs.
   Compartilhe o plano imutável entre atores. Cada instância tem memória
   própria. Não envie entidades inteiras como fatos. Use IDs textuais
   estáveis e exclusivos por nascimento, sem reutilizar handles físicos.
2. Passe o lote em ordem estável. O host escolhe um candidato com id, x,
   z e um callback de visibilidade. Use clearSegment com alturas físicas
   ou a política autorizada do jogo. O scheduler limita amostras. Um
   consumidor com #133 ativo fornece observation em vez de fazer outra
   consulta. Origem temporal da observação em segundos da mesma visita.
   events admite até 32 ocorrências já aceitas pelo host no tick, de
   tipo sound, alert ou damage, com sourceId, position e radius opcional
   em metros. Não reenfileire o mesmo evento. invalid expurga IDs.
3. Cada transição exige todas as condições. Prioridade maior vence,
   depois ID ascendente. from '*' exclui o próprio destino. hold é o
   tempo mínimo no estado, after é a idade mínima para a aresta e
   cooldown limita a próxima ativação da mesma aresta em ticks de 1/60 s.
   Use limiares diferentes para entrada e saída. Fatos ausentes não
   satisfazem ne. mode vale idle, track ou investigate. kind é a pista,
   age mede segundos, distance mede metros, elapsed conta ticks.
   Para clima e atributos, projete apenas os campos públicos necessários
   com behaviorInputs. warning é um aviso booleano do host.
4. rest, wait, alert e observe solicitam postura ou atenção. capabilities
   ordena alternativas. patrol percorre points, explore escolhe metas em
   region.min/max com seed. Use regiões transitáveis. return busca home.
   search, approach e investigate usam a última evidência. follow, escort
   e chase exigem visão vigente. radius define parada. avoid, retreat e
   flee solicitam afastamento até distance. speed em m/s. abandon apaga
   a memória local. Uma observação externa precisa ser invalidada na fonte.
   Sem rota ou com bloqueio persistente, trate status rejected (no-route,
   blocked ou lost) com outra aresta. deferred aguarda a cota. Não há
   planejador tático de refúgios nem nova malha para obstáculo móvel.
5. request exige capacidade conhecida do host. Instancie behaviorActions
   por ator, passe seu interrupt a createBehavior. resolve escolhe plano,
   input, facts e occupied confiáveis, nextEdge vem da sessão do compositor
   e canInterrupt autoriza a troca. Chame apply uma vez por tick ativo,
   repasse o resultado ao feedback da intenção corrente. Quando há uma saída com duração positiva, a reserva
   continua durante recovering e o resultado é entregue ao terminar a curva.
   O compositor retém os canais e o host revalida cada marker. A operação pode usar
   attributePort, jamais credenciais ou valores vindos da receita.
   committed suspende propostas em favor do host. Uma ação encerrada não
   redispara até uma nova entrada no estado. inspect mostra decisão,
   motivo, posição lembrada e as últimas 32 mudanças.
6. Pause o mundo para pausar tudo ou b.pause(true) para congelar a
   decisão individual. Salve b.checkpoint() no unload, libere os
   adaptadores e b.dispose(). Na mesma visita, passe checkpoint junto aos
   parâmetros de criação e à origem home vigente. A idade congela fora da
   região. Rebase com b.rebase(dx,dz) e move.invalidate() ao traduzir
   coordenadas do mundo. O host restaura posição, relógio e dados de
   navegação, ou consulta nova rota. Uma ação externa em andamento volta
   cancelada. Checkpoints são dados privados do host, sem autorização para
   efeitos. Morte, reinício, despawn e pool descartam a instância.
7. Para migração, mantenha o caminho anterior como padrão, compare as
   entradas por seed e tick, prove paridade dos fatos de jogo e só então
   decida a adoção. Não serialize métodos ou o estado do controlador no
   save da campanha.

## Laboratório e medidas

```sh
node tools/behavior/build.mjs
node tools/behavior/reopen.mjs
node tools/behavior/build.mjs --proof
node tools/behavior/proof.mjs --video
node --expose-gc tools/behavior/bench.mjs
```

Defina CHROME_BIN para as verificações de navegador. A versão de uso é
dist/Travessia-Comportamento.html. O teste instrumentado grava cinco ticks
por quadro (12 quadros por segundo de simulação). patrol.json liga o
commit revalidado de worldInteractions à audição. avoid.json liga a
visão da raposa à fuga. Mesmo palco, sino e seed 205. A desliga somente a
entrega do som e B ativa. O sinal é semântico, a página não toca áudio.
Em 660 ticks, A fez 5 buscas e B fez 6, duas com desvio. B fez 9 raios
visuais. Rota, decisão e ciclos dos rigs coincidiram em cada um dos 660 ticks
a 30/60/144 Hz. Para mudar a dinâmica usando apenas o editor de JSON,
mantenha o modo B, carregue explore.json no cão e escort.json na raposa.
O primeiro explora a região, ouve o sino e investiga. A segunda observa
e acompanha. O custo aumenta com o alvo em movimento, com 14 buscas e
166 raios na mesma janela. A visualização não alimenta a decisão.

Amostra Node 24 local, 660 ticks, primeiros 60 fora dos percentis,
mediana de três execuções por célula. Comparação de #133 + agentIntent
com o plano compartilhado avoid, mesmo alvo, distribuição e oclusão
Rapier, limite 64. Não mede renderização ou navegação no lote sintético.
Heap é delta aproximado de criação com GC explícito, antes do aquecimento.
A máquina também executava capturas de software. Resultados variam.

| Atores | p50 ms por lote base → v1 | p95 ms base → v1 | µs/ator p50 v1 | Heap bytes base → v1 | Raios em ambos |
|---|---|---|---|---|---|
| 20 | 0,025 → 0,083 | 0,129 → 0,492 | 4,17 | 35.632 → 92.376 | 2.579 |
| 100 | 0,087 → 0,317 | 0,501 → 2,410 | 3,17 | 196.416 → 464.600 | 12.053 |
| 500 | 0,480 → 2,283 | 1,202 → 6,909 | 4,57 | 1.206.992 → 2.467.016 | 38.281 |

O custo de decisão aumentou. Medir o orçamento do host antes de ativar
multidões. Compilar individualmente havia custado cerca de 4,45 MB para
500 atores. Não há meta ou estimativa de FPS de hardware.

## Consumidores opcionais

O comportamento padrão permanece habilitado sem query. As variantes
abaixo não dependem de instrumentação e não alteram o formato de save.

* Divina, index.html?behavior=guide. Na presença de Virgílio, a receita
  guide-behavior.json escolhe observar o companheiro dentro dos mesmos
  quatro metros. A fala mantém precedência. A condição usa a proximidade
  já autorizada do acompanhante, sem buscar inimigos ou consultar uma
  posição oculta por meio de uma segunda percepção.
* index.html?behavior=guide-weather usa a mesma receita e acrescenta
  um olhar para o alto por 52 ticks diante de um clarão ou aviso. O teste
  ativa storm no clima existente. A ligação ao aviso opcional da PR #247
  lê somente stormPresentation.warning.phase quando presente. Não depende
  de #247 nem habilita o seu impacto. Arquivos reservados na #244.
  Em jogo.js o vínculo ocorre na criação do guia e depois do KCC. Essas
  linhas ficam fora dos trechos do agendador de tempestades. O export em
  package.json foi adicionado junto a actions, separado de attributes.
* Titanic, titanic.html?behavior=swimmers. A receita boat-response.json
  lê a amostra marítima já obtida e as condições de reboque e casco.
  Solicita follow ou retreat. A direção de nado, velocidade de deslocamento,
  transferência e vitória seguem no host. O objetivo aqui é equivalência.
  O teste da viagem compara os nove nadadores, movimentos da lancha,
  transferência, integridade e objetivo nos 4.384 ticks até o porto.
* Com CHROME_BIN definido, execute node tools/behavior/guide-proof.mjs
  para gravar dist/guide-proof. A prova isola três slots de Cast em
  fundo neutro, usando jogo, cápsulas, relógio, figurino, animação e
  iluminação de estúdio fixa para ler a pose. Câmera de teste idêntica
  nos três casos. A e B devem coincidir no osso Head. C deve diferir no
  pico e voltar ao estado companion. Não é uma captura da campanha inteira.
* Para comparar os dois percursos em primeira pessoa no Titanic, rode
  node tools/behavior/swimmers-proof.mjs com CHROME_BIN. A captura usa
  Voyage e Sea lado a lado com comandos iguais. Verifique os 44 quadros
  de dist/boat-check e titanic.json. Cada quadro representa três ticks,
  para reprodução em câmera lenta com ffmpeg -framerate 20/3.


### Contrato do consumidor de ações
O host deve encaminhar **toda intenção não nula** de uma entidade vinculada a
`behaviorActions.apply(intent)`, inclusive `wait`, rejeições e compromissos
que interrompam a capacidade residente. Filtrar exclusivamente `request`
mantém a reserva antiga sem avançar ou liberar o compositor. Para novas
solicitações, retornar o resultado via `behavior.feedback`; uma espera
ordinária não é uma nova solicitação. A perda de residência/compromisso
libera o handle antes do teardown, e somente uma nova borda de decisão
válida pode reservar novamente. O host deve descartar a porta quando encerra
a visita, e não interpretar ausência de intenção em pausa como nova ação.
