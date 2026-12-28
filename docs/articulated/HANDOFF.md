# Corpo procedural · guia de continuidade

**Estudo isolado após a #341** · [Atuação, arbitragem e resultados negativos](handoff/ATUACAO.md). O modo normal continua como referência. As revisões abaixo são históricas.

**Ponto de partida em 28/12/2026** · Um humanoide optativo no Studio. A simulação de jogo continua experimental. Para executar desde um checkout limpo, siga a [ficha de reprodução com as 46 tomadas](handoff/REPRODUCAO.md). Comece por M1, M2 e M3, depois compare a transferência no jogo. Guarde a saída por revisão fora da árvore de fontes.

**Última revisão do controlador** · [8ec2f02](https://github.com/pytsx/Travessia/commit/8ec2f025ebc40edcece65855566d54f6818c619c) acrescenta recolhimento ventral quando a primeira estratégia esgota o apoio. Leia [combate, medições e reprodução na #300](handoff/COMBATE.md) antes de interpretar os registros históricos. O host experimental continua fora desta branch.

## Identidade das versões

| Referência | Commit publicado | Como usar |
|---|---|---|
| [#287](https://github.com/pytsx/Travessia/pull/287) | `2d6b729b96693bd7cc05a95d9d3df0e1012db6bd` | Controle livre aprovado, com a queda de [#284](https://github.com/pytsx/Travessia/pull/284) e NPC de [#275](https://github.com/pytsx/Travessia/pull/275). Integração `3f4d8a30bc4bccf04d5dadfe2561d943ee551c8b`. |
| [#291](https://github.com/pytsx/Travessia/pull/291) | `3d248f5056d179b5bbb7260b8f4a0f805408a613` | `codex/npc-gait-load`, passada e recuperação supina em repouso. |
| [#298](https://github.com/pytsx/Travessia/pull/298) | `8cad8522361acd730c70f6711b7dfbe4bfe3205b` | `codex/npc-arm-support`, sobre #291. Fonte dos vídeos e medidas de apoio. |
| [#299](https://github.com/pytsx/Travessia/pull/299) | `e786237fb9901100228b53ddaabea7e8ba7f7eae` | `integration/body-controller-298-current-main`, candidata cumulativa sobre `ee9b0a544ea77d5457889678aba5ed1f03d188db`. Os 38 arquivos da série conferem por blob com #298. |
| [#300](https://github.com/pytsx/Travessia/pull/300) | `bd81bb1af6922d583b0bd8824b3c188196beef47` | `research/dizimo-body-298-runtime`, bancada da outra frente sobre #299. Adapta o host e extrai a calibração. Mantém `response.js` da #298. Exclusiva para pesquisa. |

Na consulta a `main` em `08a8d2d7d8db2e54fe6b6851c9732fa87e089e7e`, a base integrada era a série até #287. As #291, #298 e #299 estavam abertas. Não integrar a pilha duas vezes. Depois dessa medição a #299 avançou a `53f287f47560def5fd30a1754a2e19704a80c464` com mudanças de Display e testes e sem mudanças em `response.js`. A auditoria local usou a árvore Git `e96d37353ff528095e4aea564896213c5dd1547c` da #299. A branch `codex/procedural-body-handoff` documenta esse recorte. As pastas locais de build, capturas e logs são descartáveis. O sucessor não precisa de arquivos privados para rodar os comandos. Confira a situação das PRs antes de escolher a base de publicação. O estado de CI não foi presumido.

## Ordem de leitura e responsabilidades

1. [Documento e adaptador](../../studio/body-npc.js), [exemplo](../../examples/npc-fisico.json), [inspector](../../studio/body-inspector.js), [palco](../../studio/body-stage.js), [mundo de prévia](../../studio/body-preview.js) e [player exportado](../../studio/body-player.js). `npcDocument → compileNpc → driveNpc`. O editor e o HTML usam o mesmo modelo. O formato de NPC e o perfil anatômico têm versão 1. No modo livre padrão são 30 s e até 192 mudanças estritamente ordenadas nos ticks 1–1799. `move` e `turn` valem −1, 0 ou 1. `speed` de 0,55 a 1,55 m/s é mantida. `force` em (0,180] N·s e `angle` em [−180,180]° formam um evento. `site` opcional identifica `pelvis`, `chest`, `shoulder_l` ou `shoulder_r`.
2. [Porta pública](../../engine/src/articulation/public.js) de `@travessia/engine/articulated-body`, [anatomia](../../engine/src/articulation/recipe.js) e [intenção](../../engine/src/articulation/intent.js). O host prepara física e personagem, autoriza o evento e chama `createIntentBody(...).step(input,reference)` uma vez antes do avanço compartilhado. Fornece velocidade desejada X/Z, giro, distância, permissão `recover`, veto `locked` e `impact` opcional com `serial`, `segment`, `impulse` mundial e, se aplicável, `point` ou `anchor`. A borda é gasta até em recusa. Dano, mana, seleção, IA e câmera ficam no jogo.
3. [Compositor](../../engine/src/body-actions.js), [referência](../../engine/src/humans.js), [controle de pose](../../engine/src/articulation/controller.js), [passada](../../engine/src/articulation/stride-contacts.js), [apoio](../../engine/src/articulation/support.js) e [autocolisão #258](../../engine/src/articulated-contacts.js). O KCC varre a raiz. No Studio livre a aceleração é limitada a 3,4 m/s². A referência informa cargas por nome de extremidade. A passada planeja a curva e reserva a perna de apoio antes do IK. O IK ajusta pelve, cadeia, rolagem da sola e deslizamento tangencial. O resolvedor usa cones e extremidades livres. Preservar máscaras e prioridade dos gestos. `freeHands` só libera os braços quando não há gesto autorado.
4. [Mundo rígido](../../engine/src/rigid-bodies.js), [posse e contatos](../../engine/src/articulation/dynamics.js), [motores](../../engine/src/articulation/motors.js) e [resposta](../../engine/src/articulation/response.js). A trajetória física é integrada uma vez a 60 Hz. `contactHz:120` ajusta a frequência natural de contato. A referência ainda pode ser amostrada em buffer separado. A posse dinâmica exibe a pose integrada e recusa alvos na perda comprometida, queda, repouso e subida. Nunca rodar IK corretivo sobre a saída de Rapier.
5. [Adoção no KCC](../../engine/src/character-controller.js) e [testes de fronteira](../../tests/body-intent-ports.test.mjs). Ler `model.state.owner` e `model.frame` juntos. `locked` veta aquisição. Uma posse ativa exige devolução confirmada ou descarte pelo ciclo de vida. `dispose()` libera a posse. `sectors` e `rebase` participam da barreira do host junto com terreno e KCC.

## Calibração e limites

- `humanoidBody` define o bípede. `fitNpcProfile` usa a malha em bind e inversas dos ossos. Influência individual ≥ 0,6 em Head ou foot/ball. O raio craniano usa 0,54 da maior extensão Y/Z e a meia sola 0,52 da extensão Z. `driveNpc` deriva `protectiveBody` sem mudar o documento. A esfera acompanha Head com pivô no pescoço. Centraliza a sola na largura e mede o contorno em incrementos de 0,05 rad. A autocolisão usa peso agregado ≥ 0,65, região axial de 15 a 85% e percentil 80 do raio. O Rapier optativo reaproveita raio e recorte nas pernas, respeitando o raio mínimo declarado.
- A prova de pele atualiza matrizes do host, malha e esqueleto. Use `mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)`. Siga o mesmo índice e a mesma superfície com folga absoluta < 4 mm nas duas amostras e meça a componente tangencial. A troca de calcanhar por ponta não conta como escorregamento. Esse filtro mede pele deformada de influência forte. Não testa oclusão, todos os triângulos, capa ou capacete. Diferencie distância assinada da pele ao chão, profundidade das cápsulas #258 e `frame.penetration` dos manifolds.
- Perfil padrão de 69,1 kg, 15 corpos e 14 juntas. Pelve e tórax recebem 13,2 e 16,8 kg dos 30 originais. Cabeça 5. Por lado, coxa 7, perna 4, pé 1,15, braço 2,5, antebraço 1,7 e mão 0,7 kg. Inércia do colisor salvo declaração conjunta de `com` e `inertia`. Atrito 0,95, mão e antebraço até 0,5. Amortecimento angular de entrada 1,25, linear 0,32. Controle 0,85.
- Limites em radianos no perfil do Studio. Quadril e ombro X ±2, ombro Y ±0,72 e Z ±0,78, cabeça X ±0,58, Y ±0,45 e Z ±0,40, tórax −0,28 a +0,52, cotovelo local −X de −0,18 a 2,40, punho e tornozelo ±0,85. Joelho físico de 0,01 a 2,65 com zero relativo à flexão adquirida. IK de 0,075 a 2,55 e plano 0,22.
- Rapier JS 0.19.3 usa `ForceBased`. Nas esféricas o adaptador verifica a versão e relê os limites WASM nos índices angulares 3/4/5. O par K/D base é 2450/120, orçamento 190 N·m. `driveAxis` limita a demanda PD e reparte o orçamento entre eixos. `effort` é estimativa de comando, não torque interno medido nem limite rígido do solver. A resposta modula K/D por fase e segmento. Valores nominais de quadril 640/48, joelho 460/34, tornozelo 160/12, tórax 620/48, cabeça 95/7, ombro 165/12, cotovelo 62/5 e mão 12/1.
- LOD padrão 12/36 m. Longe e sem importância, o host mantém referência barata se ainda não há posse. O orçamento padrão de 120 corpos e 115 juntas comporta oito desses perfis sem outros ocupantes. Consultar `canAttachBody` e tratar recusa. Um teto de admissão não comprova tempo de quadro para oito atores.

## De impulso a retorno

Com `planSteps`, `walkingResponse` e `loadGait` no livre, o alcance compara o deslocamento extra `|J|/m · √(h/g)` ao apoio possível. Um golpe leve horizontal pode gastar J/m uma vez no KCC e ceder localmente pelo braço de alavanca. Um golpe admitido em dinâmica usa `applyImpulse` ou `applyImpulseAtPoint`. Reimpactos usam a mesma posse. Nunca somar deslocamento legado ao evento aceito.

`balancing/stepping → falling → resting → rising → controlled` é o percurso de queda. Uma reação menor pode estabilizar diretamente. A proteção recruta após 0,108 s, cresce em 0,245 s, cede em 0,24 s, depois reduz o tônus. O repouso exige contato e 24 leituras quietas. O host espera 24 leituras de repouso e autorização. Testar espaço sobre o centro e os apoios alcançáveis, normal Y mínima 0,8, sem mover o corpo para a sonda.

- Separar testemunha próxima de apoio carregado. Somar por manifold externo os impulsos positivos projetados em Y com normal Y ≥ 0,55 e distância ≤ 2 mm. Em subida exigir também contato do solver ≤ 2 mm do mesmo segmento. `frame.reactions[].ns` vem do último passo concluído. Divida por `dt` para N médios. Os índices dos dois conjuntos de contatos não coincidem.
- `supportBase` projeta sobre os apoios, com um ponto por pé e raios ponderados. Captura = centro de massa + velocidade × √(altura acima da base / 9,81). Margem horizontal negativa indica captura fora da base. Em `brace → press → gather → transfer` a mão atrás do ombro pode sustentar a subida supina. A carga filtrada retarda a soltura. Se a passada foi interrompida, reconstruir apoio a partir do comprimento, flexão e normal. Na #291 o recolhimento supino começava após 1,4 s e crescia em 0,48 s. Na #298 são 0,46 e 0,68 s. Se perder a base por mais de 0,24 s nas condições de `lost`, reler orientação e juntas e tentar a pressão novamente no mesmo relógio.
- `extend` exige ≥ 0,69 s de transferência, duas solas carregadas, ausência de pelve/coxa/joelho em carga, captura longitudinal no alcance orientado, inclinação < 1,05 rad e velocidade < 0,8 m/s à escala da prova. Abrir ao longo de 1,10 s e estabilizar em `settle-up`. Existe assistência angular externa explícita, 55% na raiz e 45% no tórax. O limite usa as juntas carregadas e até 45% do peso × altura da raiz, 40% na extensão e 32% no início supino. `assistNm` mede esse comando separado.
- Exigir 12 passos com apoio, margem ≥ −20 mm, inclinação < 0,18 rad, velocidade < 0,16 m/s e giro < 2,5 rad/s. `controlled` ainda pertence ao Rapier. `handoff(adopt)` requer uma varredura aceita, aterrissagem e erro horizontal ≤ 12 mm. `descent/ramp` só autorizam a descida contínua validada ou o degrau permitido. Aplicar `place(body,headingDelta)` uma vez antes de reexpressar a raiz mundial e interpolar por 0,32 s. Na recusa manter a posse.
- O limite é 8 s. A tentativa pode expirar ou ser revogada. `attempted` impede uma sequência infinita de tentativas automáticas até novo impacto aceito. Antes de expirar, reavaliar pressão, alcance e progresso da captura, liberar a perna sem carga e procurar outro apoio alcançável com motores limitados. Se não houver apoio ou espaço, repouso físico é válido. Não fabricar pressão, congelar ossos, ampliar o relógio ou forçar adoção.

## Evidências a preservar

| Prova | Diagnóstico e critério visual |
|---|---|
| [Queda](response/Travessia-Corpo-AB.mp4) e [contatos](response/Travessia-Queda-Contatos.mp4) · [#284](response/README.md) | Na frontal antiga, K já era zero após 55. Ombro uniaxial e tronco único limitavam a defesa. Manter soltura, cotovelos cedendo e mãos antes da cabeça quando houver tempo. Na tomada B, mãos em 75/78 e esfera em 81. |
| [Controle livre](free/Travessia-Controle-Studio.mp4) e [lenta](free/Travessia-Livre-Lenta.mp4) · [#287](free/README.md) | 106,064 mm era salto entre amostras ao cruzar a quina. No plano, 45,245 mm era penetração do pé. Dobrar iterações ainda deu 42,517 mm e desligar o tornozelo 35,494. Com a resposta da #284 o mesmo empurrão mediu 10,051 mm. O máximo de 17,896 mm naquela bateria foi da mão na rampa. |
| [Passada](gait/Travessia-Passada-AB.mp4), [retomada lenta](gait/Travessia-Retomada-Lenta.mp4) e [oblíqua](gait/Travessia-Obliqua-AB.mp4) · [#291](gait/README.md) | A corda da curva cortava a outra perna. Corrigir só o joelho após prender os tornozelos não dava alcance. Pico em zigue-zague 146,935 → 0 mm. Pesos mistos de perna/pé deixavam o calcanhar deslizar com o tornozelo imóvel. Preservar a oposição de braços, gestos #274 e dedos. |
| [Apoios A/B](support/Travessia-Apoios-AB.mp4) · [#298](support/README.md) | Restaurar o zero da passada reproduzia joelhos a 0,896 e 0,294 rad. Impor a antiga direção após cair de lado gerou 119,965 mm de cruzamento persistente. Observar no filme a mão no passo 315 a 24,4 s. Na oblíqua, impulso vertical dos braços em subida 82,774 → 310,902 N·s. |

## Combate real

[Protocolo do host #300](https://github.com/pytsx/Travessia/blob/bd81bb1af6922d583b0bd8824b3c188196beef47/docs/articulated/dizimo-pilot.md) · [adaptador](https://github.com/pytsx/Travessia/blob/bd81bb1af6922d583b0bd8824b3c188196beef47/games/divina-comedia/src/dizimo-pilot.js) · [teste](https://github.com/pytsx/Travessia/blob/bd81bb1af6922d583b0bd8824b3c188196beef47/games/divina-comedia/tests/dizimo-brasa-browser.mjs). Usar um checkout isolado dessa PR. O jogo mantém deslocamento nativo em `resolveMove`, admite na testemunha anterior com `impactFirst` e fornece a pose de combate. O piloto limita a 24 corpos e 23 juntas. A engine não deve selecionar inimigos.

```powershell
git fetch origin pull/300/head
git switch --detach bd81bb1af6922d583b0bd8824b3c188196beef47
npm ci
node tools/build.mjs --test --voice-fixture divina-comedia
$env:DIZIMO_PILOT_ONLY='1'
foreach ($case in 'drySame','drySeed','wet') {
  $env:DIZIMO_CASE=$case
  $env:SNAP_DIR="dist/prova-$case"
  node games/divina-comedia/tests/dizimo-brasa-browser.mjs
}
```

Aqueronte livre, id 0 em (−7,2, 8,8), observador deslocado de (+3,5, −4) em `drySame` e (+3,5, +4) nos demais. 16 + 4 ticks de preparação, primeira pessoa, Brasa rank 1 real, um projétil, 12 de mana, cooldown 0,4 s, HP 90 → 54, 110,56 N·s, 1.000 ticks após disparar. O ensaio isola outros ataques. Exigir 14 juntas enquanto dinâmico, KCC zero nessa posse, no máximo uma chamada nos demais ticks, retorno com zero juntas e locomoção > 0,1 m/s. Conferir erros e água em `report.json` antes de interpretar o teste. O caso molhado também pode falhar na asserção de retorno.

| Registro original da integração | Observação histórica, distinta da sonda M5 |
|---|---|
| #291 seca, 234891 | 2,4465 m/s. Primeiro apoio em transferência t251, margem −0,175 m. Expirou t656, −0,155 m, inclinação 0,749 rad. Sem KCC em 999. |
| #291 margem, 234891 | Observador (+3,5, +4), 2,45 m/s. Em t8 solo seco a 19,62°. Em t26 chegou a 28,94°, água em 71, repouso em 197 a 0,614 m de profundidade. Subiu em 221 e expirou em 700. Profundidade 0,69055 m em 999. Relato externo, sem reexecução desse host antigo. |
| #300 seca, 234891 | `drySame`, 2,4465 m/s. A frente de integração registrou t233, −0,292 m, 1,520 rad e expiração perto de 650. A cópia local também apresentou uma trajetória que já retornava em 357. Não atribuir esse sucesso ao próximo patch. |
| #300 seca, 234898 | `drySeed`, cerca de 2,45 m/s. Entrada t9, transferência t344, −0,347 m, 1,079 rad. Expiração t648, sem retorno em 999. Reproduzido localmente. |

## Fila e publicação

1. **Primeira tarefa** · repetir o [protocolo de combate](handoff/COMBATE.md) na máquina da integração. A primeira trajetória da seed 234891 variou entre execuções em ambientes diferentes. Identificar a primeira divergência por passo antes de mexer nos ganhos. Exigir 2/2 secos com marcha posterior, M1 8/8, M2 6/6 e M3 8/8. Separar a varredura de adoção recusada em água de uma mudança efetiva de dono. Faltam política ambiental, empuxo e arrasto.
2. **Interpenetração** · [medidas](support/medidas.json). Na #298 persistem 15,186 mm de pico de pernas no Rapier em repouso inicial e dois passos acima de 0,01 mm após o blend em `slope-0-100`. A dupla precoce piorou no solver de 6,043 para 14,235 mm. O envelope fora das pernas chegou a 69,635 mm em marcha. Identificar o par e medir pele indexada antes de tocar nos volumes. Evitar ampliar rigidez para esconder contato.
3. **Desempenho** · [CPU](support/cpu.json), `node tools/body-response-cost.mjs --free`. Um ator por vez, ABBA #291/#298, 19.326 passos por execução. Na #298 p50 0,946/0,999 ms, p95 2,138/2,190, p99 3,103/3,045. Subindo, p95 2,615/2,771 contra 2,295/2,620. Sete e oito passos acima de 16,67 ms, 24 descartes por execução, zero recursos restantes. Medir 1/4/8 perfis protetores no host com diagnóstico #266 e GPU real. Node e SwiftShader não medem FPS do usuário.
4. **Entrega** · criar branch pequena da base verificada, manter #300 em checkout separado, transportar só a mudança compartilhada para prova no jogo. Rodar a ficha, `npm test`, revisar `git diff --check`, `git status --short` e os arquivos do commit. Abrir PR com SHAs de A/B, comandos, dados e falhas. Não publicar builds experimentais como produto. Faltam revisão visual do editor e HTML em máquina alvo, combate longo, ponte, morte, streaming e outra anatomia. `quadrupedBody` e as [provas de continuidade](continuity/README.md) não homologam a estratégia de subida do humanoide.
