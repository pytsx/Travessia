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
