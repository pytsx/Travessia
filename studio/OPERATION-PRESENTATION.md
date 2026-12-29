# Cue de apresentação para interação autorada aceita

## Escopo da primeira capacidade

Vigília tem um marco que já pode ser confirmado com a ação
`checkpoint-switch`; o estado do objetivo vem do host. O som de
confirmação não deve ser um evento de tecla, de proximidade ou da
animação. A capacidade é neutra: qualquer operação autorada que o
host adote pode receber uma cue de apresentação, sem conhecer Vigília,
Divina, narrativa, magia ou recompensa.

Já existem:
- `worldInteractions` em `engine/src/world-interaction.js`, que
  consume requests, resolve autoridade/LOS, reivindica alvo, revalida
  ao marker e só emite `phase:'committed'` depois de o host retornar
  true. Token, tick, targetId, actionId, sourceId e position são do
  motor. Denial, cancel e ended não são commit.
- `authoredOperations`, que registra progresso a partir do retorno
  do host autorizado, separado da fila de eventos de apresentação.
- `studio/world-interaction.js` drena essa fila uma só vez por tick;
  atualmente `push` pode chamar `sim.acceptedPushAudio`, mas a
  operação autorada em geral ainda não possui cue.
- `studio/world.js` tem uma fila limitada (128) de áudio factual,
  ID monotônico por simulação e tempo da mesma clock fixa.
- `studio/audio-host.js`, `audio-scene.js` e `createAudioCues`
  já têm mixer espacial único, catálogo de sons locais não musicais,
  cue, emissor, deduplicação, orçamento de vozes, mute/suspend,
  cancelamento de preview e ciclo de vida. Não há motivo para outro
  player, bus, temporizador ou motor de VFX.
- A UI de áudio edita declarativamente e persiste `doc.audio` no
  histórico existente. Som de zona/manual/push/contact mantém
  exatamente as semânticas já aprovadas.

## Contrato puro

`operationPresentationTargets` recebe a autoria validada e projeta
IDs estáveis de **alvos de operações**, distintos de IDs de entidades
ou assets GLB. O contrato de dados adiciona ao emissor de áudio existente o
trigger opcional `operation`, apontando para esse ID e uma cue
existente não-loop. A validação do documento já recusa referência inexistente/remoção
do alvo vinculado antes do history, não permite script nem evento
arbitrário. O esquema v1 conserva a mesma forma, com o novo valor
opt-in para trigger; não há migração nem alteração para antigos
projetos. Som sem essa configuração
permanece inalterado. Um checkpoint estático válido não depende de
haver corpo dinâmico na cena.

`operationPresentation` tem uma instância por visita/sessão do
jogador. Recebe exclusivamente as saídas drenadas do resolver de
operação real e aceita somente `committed`, com fonte,
ação/alvo correspondentes, token crescente, tick monotônico e posição
finita. Retorna uma projeção congelada do fato; memória constante,
sem relógio próprio e sem afetar progresso. Um mesmo token não é
reproduzido por troca de câmera, repetição de input, re-render,
mute/suspend, falha, cancelamento ou HUD. Um novo Play inicia uma nova
visita e só novo commit legítimo pode emitir. Eventos descartados por
capacidade de apresentação não alteram gameplay.

A montagem usa a fila factual da própria simulação:
`world-interaction.collect` encaminha a projeção ao host de áudio,
que aloca a identidade monotônica de simulação e o tempo fixo já
existentes. O mixer resolve as cues ligadas àquele target ID e usa a
posição real do evento (não a posição de autoria do emissor). Cada
emissor ligado recebe uma vez; deduplicação nativa do mixer continua.
A escuta só tem efeito se ativada pelo usuário; não há replay tardio
quando ativar áudio depois do commit. Audição explícita de uma cue
em edição segue sendo apenas preview de áudio, isolado da operação,
sem criar fato ou avançar objetivo.

## Provas

`tests/studio-operation-presentation.test.mjs`: a API real
`authoredOperations` nega LOS, cancela antes do marker, recusa host,
e emite exatamente uma projeção no quarto tick quando aceita. A
mesma projeção não pode ser repetida; novo visit com autoridade real
é independente. IDs e autoria permanecem idênticos ao roundtrip.
Fatos incorretos/preview/stale são rejeitados sem consumir token
válido. Sem nova dependência, música ou regra de gameplay. Os testes
dos contratos de áudio também validam cue one-shot, vínculo estático
por ID, undo/redo, rejeição de alvo removido, mixer existente com
posição real, âncora de ouvinte, emissão por emissor vinculado,
duplicação recusada, consumo em mute e preview explícito isolado.
25/25 testes focados de operações, histórico e mixer passaram.
O teste adicional com KCC/Studio reais confirma: parede e cancelamento
sem áudio, pressões repetidas sem novo fato, uma cue no evento aceito
com a posição exata do resolver e nova visita com ID/tempo novos da
mesma simulação. Legado push/contact permanece verde.

A montagem no Studio e o seletor da UI estão implementados. A prova
visível `studio/workspace/operation-audio-browser.mjs` do HTML de
produção/export passou (Chromium 141/SwiftShader, WebAudio nativo
com silent sink). Autoria pelo painel, save/reopen, tentativa de
remover objetivo vinculado recusada; audição explícita peak 0,03178.
Parede: nenhum commit, nenhuma emissão e peak 0. Cancelamento de
claim real: cancelled 1, committed 0, emitted 0, peak 0. Commit sob
mute: checkpoint 1, sem emissão; após restaurar áudio continua
peak 0 (sem replay). Nova visita aceita uma vez no editor (peak
0,01623) e no export offline (peak 0,04368); input repetido/retido
não repete cue. GL/JS/HTTP zero. Primeira prova não capturou E após
foco no botão mute; a fixture repete com foco do canvas observado
e três ticks do contexto real antes da tecla confiável. Não houve
alteração de produto/tempo/tolerância entre as duas provas. O
resultado prova o grafo nativo, não equipamento físico de áudio.
Vigília não é alterada neste recorte.
