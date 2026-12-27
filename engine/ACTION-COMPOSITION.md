# Composição de ações v1

Base auditada em dd376d18f8d9a82cd722ce425d69034daa1534c9. Importação opt-in
`@travessia/engine/actions`. Nenhum carregamento automático pelo barrel dos jogos.

## Inventário e decisão

| Decisão | Contrato e motivo |
|---|---|
| Reusar | createWorld / fixedStep e PresentationDirector (#135) para tempo, curvas e consumo de marcadores. |
| Adaptar | compileHandSequence (#185), compileBodyRecipe / createBodyActions (#175, #179), createFacialPresentation (#177), createVfx (#176), createAudioCues (#134), createCameraTension (#136) e ActorPool (#173). |
| Extrair | Validação de trilhas, dependências, propriedade de recursos, identidade por entrada e pedido por marcador. |
| Manter no host | worldInteractions (#132), projectileRuntime (#188), combatEffects e createObjectiveRun com políticas do jogo. Na Divina, Loadout, AbilityBook, castGift, mira, dano e saves continuam sendo a referência. |

| Arquivo a partir de engine/src | Uso e limite |
|---|---|
| core.js, timed-sequence.js | createWorld fornece ticks de 1/60. PresentationDirector herda TimedSequence. Usar advance no passo fixo e takeMarker, nunca frame junto com advance. presentationCurve produz escalares visuais. |
| keyboard-input.js, abilities.js | createControlSession (#190) e createReleaseLatch fecham entradas órfãs. Loadout.hold já trata tecla mantida. Channel invalida troca de alvo. O host fornece uma borda monotônica. |
| humans.js, body-actions.js, body-catalog.js | clipMixer possui o AnimationMixer. groundActionMotion e createBodyActions já resolvem contexto, coluna, IK e pés. A máscara de primeira pessoa vem após a pose. Autoria de referência em studio/body-stage.js (#184). |
| hand-sequence.js, hand-poses.js | compileHandSequence.bind e sample após pose. Os gestos digitais implícitos do corpo exigem reserva do lado. Permitir sobreposição de prioridade apenas dentro do mesmo compositor. |
| facial.js, facial-bindings.js | facialRecipe e createFacialPresentation.play/step usam as features do rig. Um único dono de piscar e mandíbula (#182). |
| vfx.js, acoustics.js, camera-tension.js, camera-effects.js | createVfx compartilhado por cena (#183), spatialAudio e createAudioCues (#201), tensão decorativa. Impactos aceitos continuam em acceptedImpactEvent (#174) e mira no host. |
| actor-pool.js, checkpoint-storage.js | ActorPool pré-aquecido. Checkpoint é do jogo (#192). Nunca persistir token, elapsed, lease, função, instância ou resultado. |
| projectile-runtime.js, contacts.js, combat-effects.js | launch, beginPass, begin, sweep, commitPosition, advanceClock e finish são a cadeia física. createPhysics resolve discos. combatEffects chama portas aceitas. Nenhum hit por partícula. |
| world-interaction.js, rigid-bodies.js, authored-operations.js, game.js | resolve, request, step, commit, cancel e drainEvents. O host revalida LOS e alcance e aplica impulso. Autoria #200 e createObjectiveRun (#139) continuam isolados. |

### Caminho atual em games/divina-comedia/src

- main.js despacha ponteiro e pad, usa clearControls e release. jogo.js Game.action
  rejeita modo, montaria e carga incompatíveis. Primário chama castGift imediatamente.
  No passo de jogo, wait cai antes de Loadout.hold. Secundário depende de rank,
  recarga, montaria, espera e mana. O tick 51 (0,85 s) emite antes da atualização
  de look. Soltar cedo ou mudar slot zera a carga. Não adicionar atraso visual ao tap.
- gifts.js contém ranks de Brasa e prática. dons.js castGift → castGiftEffect →
  AbilityBook.castTracked → applyGift dentro de withDefeatResolution. Multiplicador
  1,6 de custo arredondado para cima e recarga, 1,65 de dano. O ritual pode
  consumir o efeito sem projétil. Game.aim(38, 0.135, true), effectiveAim e shoot
  preservam mira, LOS, origem e velocidade. O percurso em jogo.js decide caixa,
  terreno, alvo, ruptura, volumes, dano e learn. Não reconstruir esse caminho.
- Após aceite, dons.js define castDuration (0,33/0,64 s) e cast (fração 1/0,73),
  wait, prática, feedback e câmera. releaseRankGift é outra via, gratuita.
  spell-state.js, spell-presentation.js, spell-hand-effects.js, magia.js,
  charge-camera.js, cast-camera.js e audio.js leem fases ou reagem a eventos.
  A leitura repetida de carga e término nesses consumidores é candidata à
  composição. Não transferir os valores nem a responsabilidade de gastar mana.
- Lacuna real entre #135, #185 e #179: não há referência comum tipada de trilha,
  política de cancelamento intersistemas ou vínculo entre borda e port consumível.
  A direção de dependências é receita → compilador → instância → adaptadores
  públicos. A instância só pede. A decisão síncrona é do host.

## Esquema executável fechado

`actionRegistry(entries)` cria o registro local de IDs e versões confiáveis. Somente
o programa fornece validate e lanes (funções puras). `compileAction(json,registry)`
devolve um plano congelado. Serialize **plan.recipe** e recompile. O registro
original é exigido no uso. Ver [teste mínimo](../tests/action-contract.test.mjs).
Todos os campos são obrigatórios exceto after e when. Sem valores nulos.

- version 1, id minúsculo com dígitos e hífens (1–47, começa com letra), revision
  inteiro 1–999999, seed uint32. Máximo 4096 valores, profundidade 10.
- inputs é um objeto com nome igual ao tipo. actor é obrigatório. actor, target e
  socket são IDs. hand é l/r/both. position e direction são triplas XYZ finitas,
  a segunda unitária. intensity e charge vão de 0 a 1. duration é dado de entrada
  de 1–3600 ticks, level de 0–100 e flag booleana. Não altera o relógio do plano.
  facts liga até 16 nomes a flag, charge ou level. when compara fact e equals.
- policy contém concurrency (deny ou replace), suspend (pause ou cancel) e release
  (0–120 ticks de retorno visual). phases contém 1–24 objetos id/ticks somando até
  3600 ticks. IDs de fases, trilhas e marcadores são disjuntos.
- tracks contém 1–48 objetos id, phase, offset, ticks, use, version, params, mask,
  priority (0–99), curve (linear ou smooth), fade (até metade em ticks). offset
  inicia na fase ou após o fim de after, sem ciclo. O início pertence à fase,
  o término pode ultrapassá-la até o fim da receita. params aceita literais ou
  $nome tipado, nunca caminhos. when de trilha seleciona a variante na admissão.
  Máscaras e canais válidos pertencem ao adaptador. Conflitos dependentes de
  parâmetros são revalidados antes de adquirir recursos.
- markers contém até 32 objetos id, phase, offset, use, version e when opcional.
  O tick zero pertence a start. O fim da fase é exclusivo. Empates preservam ordem
  do JSON. when de marcador lê os fatos atuais. Só um registro port pode ser pedido.

## Instâncias e adaptadores nativos

`nativeActions({model, effects, cues, ports, acquire})` fornece registry e present.
Os IDs v1 disponíveis vêm do catálogo do rig (gestos 2.1.1), corpo 1.0.0 e face v1.
O prefixo é hand-, body- ou face- com o ID do catálogo em minúsculas separado por
hífens. O host publica efeitos VFX v1 sem socket interno (prefixo vfx-), IDs
semânticos (audio-) e ports permitidos, inclusive intenções de movimento.
Nunca derivar uma permissão da string do ID. Ação física exige o controlador do host.
As trilhas camera-tension e presentation-progress entregam feedback visual normalizado.

A função acquire recebe metadados congelados e devolve null em caso de indisponibilidade
ou uma reserva com release. Disponibilize pose (createBodyActions), base (motion),
body, bones, clips, resolve, occupied, face, sockets, fx, audio, camera, progress,
sound e suspend conforme as capacidades. Reserve antes do início. O host atualiza
o pool de VFX uma vez por mundo, fornece o alvo atual e mantém o corpo animado
após a saída. Uma pausa individual silencia os disparos, sem repetir o áudio na
retomada. Ao pausar o mundo inteiro, congele o pool e o mixer no host.

- hand usa hand e intensity. mask vazio respeita o gesto inteiro. Nomes de dedos e
  canais são validados pelo compositor. body usa hand (lado principal), intensity e
  target para IK que requer contato. A máscara corporal é sempre a do catálogo.
  face usa intensity e aceita a máscara de canais facial. Corpo e face usam smooth.
- vfx recebe socket. Áudio, câmera e progresso recebem intensity. Use fade zero
  nesses quatro tipos. Os envelopes de som e efeito pertencem ao catálogo.
- `actionRuntime({ ...library, mode:'live', session, host, limit:16 })` usa
  `host.inspect(context)` para revogação e `host.request(request)` para decisão
  síncrona, atômica e idempotente. Apenas true aceita. O host verifica de novo o
  estado atual, LOS, preço e autorizações antes de alterar o mundo. Em preview,
  omita host. Não há API para desserializar ou buscar o tempo de uma instância viva.
- `runtime.start(plan,inputs,{edge,facts,occupied})` retorna null por indisponibilidade,
  duplicata ou ocupação. edge é crescente por ator e visita, inclusive após reset.
  A sessão é nomeada pelo dono do mundo, com até 1024 atores distintos e 50
  simultâneos. Reserve os canais camera, trunk, legs, l e r ocupados externamente.
  A substituição exige uma reserva livre antes de encerrar a anterior.
- A cada passo do mundo use `instance.tick()`. Para intervalos, tick(n,readFacts)
  chama o leitor em cada tick. Atualize posições no resolve do host, sem trocar
  a identidade do alvo. Rebase translada o cenário e fx.rebase, nunca o diretor.
  pause, resume, cancel, dispose e inspect completam a API. O histórico conserva
  os últimos 128 eventos. Na perda de foco cancele ou chame pause segundo a política.
  A liberação opcional usa outro trecho do mesmo PresentationDirector sem ports.
  Depois de cancelamento, não reutilize uma autorização anterior para novos contatos.
