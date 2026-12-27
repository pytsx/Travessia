# Seven physical campaign connections · Selva Escura through Empíreo

The **normal original campaign** declares seven physical connections between all eight real original regions, after their existing mission gates, in production and test builds. This is not the synthetic `bridgePrototype=1` mode. Free exploration, authored Studio campaigns/scenes and the final Empíreo ending are unchanged.

```sh
npm ci
npm run test:divina
node tools/build.mjs --test divina-comedia
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/campaign-bridge-browser.mjs
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/campaign-bridge-checkpoint-browser.mjs
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/all-bridges-browser.mjs
node tools/build.mjs divina-comedia
CHROME_BIN=/absolute/path/to/chrome \
  node games/divina-comedia/tests/campaign-bridge-production-browser.mjs
```

Build production with `node tools/build.mjs divina-comedia` and open
`dist/index.html`, or the existing test build without a URL query. Start
the **normal Campanha**. Complete the three faróis and Fome da Loba; the
visible physical gate opens. Walk through the existing central arch (no E),
follow the curved stone span through rain/mist, defeat its two reserved
native shadows, then walk onto the real Aqueronte map. E interaction, spell
book, movement, camera and combat remain the existing application methods.
Repeat for each actual regional exit. Pressing E at an arch does not open a portal; the HUD shows walking instructions. Caronte’s boat must be disembarked, and the original farewell v10 must finish or be explicitly skipped at Sete Marcas before walking further. The ending remains unchanged.

## Design

- Game declares all seven links and reserved encounters; the reusable engine
  owns continuous zone activation, bounded prefetch, actor-footing retention,
  fail-closed native collider preparation and single daylight-material
  ownership. A generic ribbon provides the exact same walkable triangles to
  graphics and native Rapier.
- Source and destination remain real seeded game maps. The only terrain
  adaptation is a bounded cut through their otherwise steep 72m rims. The
  original mission locations, boat, Caronte and regional trial remain intact.
  The approximately 127.55m curved span runs between the rims; both approaches
  also retain their original terrain outside the narrow road cut.
- Physics uses a single global coordinate frame while crossing. Rendering
  re-expresses the local origin in dense mist to retain the original regions'
  authored local-coordinate weather, terrain, landmarks and lighting. All
  actors, the camera, effect positions and the identical bridge geometry are
  translated together; the player's absolute position never changes in that
  operation. Before arrival the source stage is kept available for reverse
  traversal. After arrival the source native resources are released, and a
  nearest bridge section remains as the destination horizon silhouette;
  collision is no longer available behind the completed chapter's normal
  playable boundary. Return to previous chapters is not yet a campaign feature.
- The destination's actual terrain/scenery and actor pool are staged during
  the initial load, without priming an entire second reflective GPU scene.
  Original region resources are swapped in dense mist. Actual GPU compile
  cost on first arrival, and visual details, still require hardware profiling.
- Checkpoint records bind to both terrain seeds and two stable encounter IDs.
  A cleared gate can never be restored with either encounter still missing.
  Ordinary bridge reload preserves bounded health/mana/energy, equip and
  remaining cooldowns at a safe checkpoint; held input is never replayed.
  Death follows the game's existing full health restart policy. Chapter and
  unlocked gifts advance exactly once at the actual arrival. The real
  protagonist, camera, input state and current ability resources are
  retained; the travelling guide is retained when the original role is the same
  and changes to the real new guide at the original narrative boundary, including the exact live AbilityBook and its in-flight visit-local
  paid-cast practice token registry. A regression proves an accepted token
  can contribute one true rank change after arrival, never twice. Each destination introduction plays its actual two voice lines
  in-world rather than switching camera to a cutscene.
- Intermediate chapters compose both bounded mouth cuts from the canonical
  terrain cache. The next link attaches to the exact resident scene without
  rebuilding the destination or resetting actor/camera/input. All seven IDs
  and encounter IDs are distinct; local stationary NPCs do not travel.
- The original v10 farewell runs on approach to the physical gate and saves
  a one-time acknowledgement before the player can walk through; existing
  moral choices, Caronte's boat and source mission predicates remain required.
  Rank vignette/pause/death cannot trigger a rebase or commit in the same tick.

| Link | Reserved native encounters |
|---|---|
| Selva → Aqueronte | guarda, arauto |
| Aqueronte → Vendaval | guarda, arauto |
| Vendaval → Cócito | arauto, guarda |
| Cócito → Sete Marcas | guarda, arauto |
| Sete Marcas → Éden | guarda, loba |
| Éden → Esferas | loba, onça |
| Esferas → Empíreo | arauto, guarda |

## Evidence and limitations

Native tests now include all 7 connections and a second Selva seed, actual native round-trip capsule movement (5,306–5,361 fixed ticks, max observed 0.070011m step), all narrative and chapter adoption gates, stable adapted terrain identity, and repeated shader/material ownership transfer across two daylight rigs.
Production invariants remain tested in the default build paths.

Optionally set SEAM_FRAMES=/absolute/output for a continuous sequence of actual
renderer samples across the origin change at five samples per simulation
second. This is an offline deterministic capture, not a runtime FPS measure.

The Chromium test begins with the real persisted completed-Selva mission
checkpoint (it does **not** claim to replay the Selva boss in this browser).
It walks from its original start to the existing gate, walks through the actual
mission-conditioned arch without E, crosses the bridge, defeats both actual native enemies and
reaches the actual Aqueronte. It asserts same Game/player/camera identity,
automatic entry only at the central arch after mission completion, maximum physical displacement <0.42m/fixed tick, exactly zero camera origin
jump, both encounter IDs, exactly one arrival, chapter 1, and no loading
screen or browser/GL error. The final local native proof observed 100HP,
max 0.12985m physical step, camera rebase delta 0, and source/bridge release.
It saves actual renderer captures in both first and third person, including
the real Aqueronte arrival; HUD composition is not included in these raw
canvas readbacks. This is software Chromium at low quality, not a FPS claim.
The browser fixture freezes automatic rAF only after real loading and drives
actual fixed-step input and rendering, never forcing actor coordinates or HP.
Preliminary compositor screenshot crashes and a duplicate cross-scene
daylight shader hook were detected; the latter is corrected with a focused
native engine ownership test.

A separate actual browser proof restores a valid persisted low-health entry
checkpoint with no defeated bridge enemies, then suffers genuine combat
death, presses the original retry modal button, and verifies normal health
restoration and exactly one persisted death. It wins the real reserved
encounters, reads the browser's persisted cleared save, performs page
navigation/reload and resumes it; both IDs remain defeated, no kill/assist
is counted again, and actual Aqueronte is committed once. Observed death
at 795 fixed ticks, one death persisted, final 92.9HP; actual renderer image
after the native six-second fog fade shows the real boat, river, braziers
and red Aqueronte landscape. No JS/GL errors.

The first connection was accepted on the user's machine. The remaining six use the same approved visual language. All six additional actual menu/Chromium journeys passed independently from original completed-mission saves: each physically approached the exit, won both live encounters, reached its actual next chapter without a loading screen, preserved player/camera/AbilityBook, and observed zero camera displacement at origin rebase. The Sete Marcas approach used one ordinary keyboard jump on its existing steep slope, then acknowledged the real v10 farewell once and changed to Beatriz; the last link changed to Bernardo. The native harness uses a fresh Chromium process per region to bound software-renderer resources (`BRIDGE_CASES=1,2,...,6`, default all 7). Earlier first three new links used the prior equivalent route build, last three including both guide switches used the final corrected fog/resource-life-cycle build. These are independent actual completed-mission checkpoints, not a full uninterrupted eight-chapter playthrough or a GPU/FPS claim. GPU performance/appearance of the six new passages remains subject to the user's hardware review.

Use `BRIDGE_CASE=4` with the checkpoint browser script to exercise the persisted farewell, death/retry and reload path on Sete Marcas; default is the original first-link checkpoint proof.

## #137: preparação e liberação cooperativas

A engine oferece `sceneTaskQueue({budget,maxSteps,now})` em `@travessia/engine/scene-transition`, com tarefas geradoras canceláveis, prioridade por alternância, p95/maior tarefa/fatia e contadores de excedentes. O budget é cooperativo, **não** um limite garantido para uma chamada nativa indivisível. `terrainGridSteps`, `generateWorldSteps` e `disposeSteps` mantêm a mesma amostragem triangular, RNG e ownership; os wrappers síncronos conservam os consumidores existentes. Não há novo passe gráfico ou carregamento remoto.

- Antes do arco: o mundo Rapier da ponte é separado do controlador fonte, com as duas margens e obstáculos montados durante a preparação inicial. O arco continua fechado até todos os recursos necessários existirem. Na travessia o tick só adota o mundo preparado e revalida obstáculos reais. Após a primeira chegada o próximo link usa faixas de 12 linhas com os mesmos vértices e diagonais; não altera resolução física. O teste de cápsula percorre todos os sete links nos dois sentidos com malhas inteiras e faixas.
- Por volta de 50%: preparar o controlador normal do destino e o plano de dados/layout do link N+2 em fatias, sem mudar save, capítulo ou posição. Após o rebase existente a 64% e sob névoa, liberar exclusivamente buffers geométricos GPU da cena fonte, mantendo atributos/grafo CPU, colliders e referências compartilhadas. Ao voltar abaixo de 51%, cancelar a evacuação; Three recria os atributos necessários ao renderizar. Não descartar footing/collider nem bloquear retorno. Não montar três mundos visuais completos.
- No arco de chegada: adoção atômica mantém mesmo jogador/câmera/book/loadout; checkpoint continua no mesmo tick. Dispor as antigas malhas/atores exclusivos fora da chegada, em lotes, e só após essa liberação montar o cenário seguinte por tarefas. Shader programs de rigs são preparados sem limpar framebuffer ativo. Se a travessia terminar antes do plano, o plano continua como tarefa, não se refaz inteiro no tick. O gate de saída seguinte abre apenas quando pronto, e cancelamento limpa staging parcial.

### Diagnóstico comparativo local (Chromium offline, software)

Baseline `14bf4be` com diagnóstico-only `d87375b` e candidato de mesma fixture Selva→Aqueronte, seed original. Trabalho CPU observado, não é estimativa de FPS do hardware do jogador.

| Fase | Baseline | Candidato revisado |
| --- | ---: | ---: |
| entrada/ativação do arco | 505.6 ms | 11.8 ms |
| rebase no interior | 24.3 ms | 9.5 ms |
| despacho/preparo síncrono do próximo link na chegada | 1116.1 ms | 0.2 ms |

No baseline, os dois colliders trimesh consumiram 189.5 e 195.9 ms na entrada. Na revisão são construídos antes da navegação, não escondidos em uma etapa extra após cruzar. A medição revisada observou 25 geometrias exclusivas evacuadas e a fila durante a ponte p95 2.5 ms, máximo 5.6 ms, 0 tarefas acima de 50 ms. A fila inteira até a seguinte ponte estar pronta: 487 steps, 138 frames, p95 7.6 ms, máximo 49.4 ms por step; uma fatia cumulativa 50.9 ms, 96 fatias excedentes do alvo cooperativo de 3 ms (nenhuma tarefa individual acima de 50 ms), 129 geometrias/42 texturas reportadas pelo renderer após staging. Esses counters não medem memória GPU em bytes. O plano escalonado isolado em Node para seis próximos links teve p95 2.58–8.29 ms e máximo 4.59–16.86 ms por step. Ainda há chamadas de criação/compilação/render indivisíveis. O first draw após rebase mediu 544 ms em software, portanto não prometer ausência absoluta de hitch; rAF medido na CPU software tem grande variância (entre ~1–2 s de cauda). O objetivo medido aqui é remover criação de física e próxima cena do tick crítico. A prova nativa mantém cenário/encounters e identidade, sem abrir loading.

Reprodução: `node tools/build.mjs --test divina-comedia` e `BRIDGE_CASES=0 BRIDGE_PROFILE=1 CHROME_BIN=/caminho/chromium node games/divina-comedia/tests/all-bridges-browser.mjs`. Em PowerShell, defina as variáveis com `$env:BRIDGE_CASES='0'`, `$env:BRIDGE_PROFILE='1'` e `$env:CHROME_BIN`. A fase de aproximação usa driver determinístico original e o trecho final usa teclado real; `ENTRY PROFILE`, `BRIDGE PROFILE`, `STAGING PROFILE` imprimem medidas sem confundir tempo de callback com GPU. `BRIDGE_TEST_HTML` pode apontar a build instrumentada baseline offline para comparação. Sem profile, a prova Selva em CI também percorre o rebase de volta após evicção e retorna uma vez à chegada. Para todos, `BRIDGE_CASES=all` em uma sessão separada. O histórico dos sete links acima continua evidência da versão anterior, não reivindicação de novo aceite visual do usuário.
