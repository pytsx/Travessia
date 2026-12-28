# Reprodução do corpo por intenção

[Handoff, revisões e contratos](../HANDOFF.md) · [dados A/B](../support/medidas.json) · [limites da prova](../support/README.md)

## Fixar a revisão

Referência executada neste levantamento em Windows, Node 24.16.0, Three 0.186.0, Rapier 0.19.3, esbuild 0.25.11 e playwright-core 1.56.1. Na raiz de um checkout limpo use Node 24 e o lockfile. O espelho da auditoria reutilizou dependências instaladas e resolução local de workspaces. A instalação limpa é a receita do repositório.

```sh
git fetch origin pull/299/head
git switch --detach e786237fb9901100228b53ddaabea7e8ba7f7eae
npm ci
npm run build
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/articulated-contacts.test.mjs tests/articulated-dynamics.test.mjs tests/articulated-motion.test.mjs tests/articulated-recovery.test.mjs tests/articulated-support.test.mjs tests/articulated-surface.test.mjs tests/body-actions.test.mjs tests/body-catalog.test.mjs tests/body-intent-ports.test.mjs tests/body-intent.test.mjs tests/npc-contact-response.test.mjs tests/studio-body-npc.test.mjs tests/studio-body.test.mjs
node tools/Max-matriz-recuperacao-8-casos.mjs
node tools/Max-recuperacao-impacto-em-marcha.mjs
node tools/body-load-audit.mjs dist/handoff299/ticks --support
node tools/body-bank-audit.mjs
node tools/body-npc-browser.mjs --live
```

O último comando precisa de `CHROME_BIN` apontando ao executável Chromium/Chrome. Em PowerShell, por exemplo, `$env:CHROME_BIN='C:\Program Files\Google\Chrome\Application\chrome.exe'`. Para outra revisão troque de checkout antes do build e dê outro diretório ao observador. Não reutilize uma pasta de provas. O log do Node pode avisar sobre inicialização do WASM em stderr.

**Observado no SHA acima** · build concluído, 51/51 testes focados, 46 tomadas do observador, dois scripts Max, quatro trajetórias de relevo e ida e volta offline Studio → HTML. As saídas das duas matrizes e da sonda de relevo coincidiram com `node.B` de [medidas.json](../support/medidas.json) após leitura JSON. Os números de #287 e #291 abaixo são arquivos históricos, não novas execuções. Asserções têm precedência sobre coincidência de ticks entre motores JS.

## Condições comuns

[Ator](../../../tests/body-rig.mjs) `actor()`, masculino, `data.man`, `humans.skin`, `fitNpcProfile(humanoidBody(rig),rig,data.man)`, 69,1 kg. Sem sorteio ou seed nas tomadas sintéticas. `npcDocument` livre com recuperação habilitada, origem em repouso, orientação 0, mundo a 1/60 s. `compileNpc → previewHost → groundActionMotion + createBodyActions → driveNpc → sim.advance(dt,apply)`. Índices de passo iniciam em 0. Retorno é o primeiro passo novamente no KCC. Traço indica ausência de retorno, inclusive quando o teste não exige queda. Azimutes locais em graus, 0 para +Z, 180 para −Z, X por seno. Impulso J em N·s na pelve salvo indicação. Rampa `y=x·tan(α)`, α padrão 10°. Os scripts Max imprimem JSONL, sem decidir aprovação. Verifique `impacts`, `returns`, `firstReturn`, transições e duração junto ao [teste de contato](../../../tests/npc-contact-response.test.mjs).

## M1 · oito quedas a partir do repouso

[Max-matriz-recuperacao-8-casos.mjs](../../../tools/Max-matriz-recuperacao-8-casos.mjs) · 1.000 passos, comandos sem movimento em 40 e 140 na mesma direção. Em cada par de resultados vêm primeiro 100 + 35 e depois 172,75 + 107,96875. Exigir dois eventos, uma retomada e nenhum retorno forçado. O pico testado em `extend` é inferior a 235 N·m nesta matriz. Não aplicar esse teto ao restante da tentativa.

| Piso | Ângulo | [#287](../gait/matriz-287.jsonl) | [#291](../gait/matriz-revisao.jsonl) | #298 e #299 |
|---|---:|---|---|---|
| Plano | 0 | 414 / 408 | 414 / 408 | 400 / 423 |
| Plano | 180 | — / — | 525 / 483 | 485 / 485 |
| Rampa | 0 | 461 / 419 | 461 / 419 | 452 / 443 |
| Rampa | 180 | 481 / 492 | 481 / 492 | 495 / 450 |

## M2 · golpe em marcha

[Max-recuperacao-impacto-em-marcha.mjs](../../../tools/Max-recuperacao-impacto-em-marcha.mjs) · 1.000 passos. Avançar a 1,55 m/s em 1, parar e aplicar 110,56 em 40. Nas colunas, 180°, +150°, −150°.

| Piso | #291 | #298 e #299 |
|---|---|---|
| Plano | — / — / — | 539 / 449 / 406 |
| Rampa 19,615133305549055° | — / — / — | 571 / 542 / 434 |

Um impacto e um retorno por tomada. No teste automatizado, conferir duas solas distintas com impulso positivo e distância ≤ 2 mm no quadro anterior à extensão. Até 481 passos entre a primeira leitura de subida e a adoção, incluindo a troca de dono. O orçamento do motor continua 8 s. Não admitir cruzamento de pernas > 0,01 mm após a interpolação na janela de verificação.

## M3 · escada e pressão dos braços

[body-load-audit.mjs](../../../tools/body-load-audit.mjs) com `--support` produz `<nome>.json` e `<nome>.jsonl` por tomada. Os patamares de 0,10 e 0,20 m ocupam Z de 0,56 a 1,16 e de 1,16 a 4,80 m, meia largura 2,20 m. `ledge-parada-ângulo-J` dura 1.000 passos. Parada 0 parte imóvel. Nas demais, andar no passo 10 a 1,12 m/s, parar no passo indicado e bater 45 passos depois.

| Parada | Ângulo | J | Golpe | #291 | #299 | Transferência com braços >10 N em passos | Pernas mm | Solver mm |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 | 100 | 45 | — | 366 | 10 | 1.944 | 12.982 |
| 0 | 0 | 145 | 45 | — | 353 | 9 | 2.218 | 17.686 |
| 52 | 180 | 100 | 97 | — | 551 | 57 | 0 | 8.263 |
| 95 | 180 | 100 | 140 | — | 639 | 52 | 2.595 | 5.49 |
| 132 | 180 | 100 | 177 | — | 762 | 48 | 1.915 | 7.986 |
| 140 | 0 | 100 | 185 | 618 | 527 | 1 | 0.914 | 13.353 |
| 92 | 0 | 100 | 137 | 546 | 482 | 0 | 0.95 | 13.263 |
| 88 | 90 | 100 | 133 | — | 754 | 65 | 0 | 6.495 |

Exigir um evento e um retorno em até 481 passos desde a subida. De costas, o teste requer mais de 10 amostras de pressão nas mãos e mais de 10 atrás do centro em Z. O contador de amostras por contato difere da coluna por passo acima, que agrega mão e antebraço. Em M2 e M3 exigir `afterReturn = crossed = 0`, menos de 0,32 s de falhas no blend e no máximo dois passos sem apoio fora dele. Houve uma leitura ausente por rampa íngreme, quatro na interpolação lateral e duas antes do golpe na parada 92.

## M4 · oblíquas, eventos locais e locomoção

Mesmo observador. Oblíquas estáticas de 1.000 passos, comandos 40/140 com o par forte de M1. Converter os vetores horizontais (−0,65844452, −0,75262927) e (−0,66487436, −0,74695521) com `atan2(x,z)·180/π`. Esperar dois eventos, um retorno, assistência em toda a subida ≤235 N·m. Piso de 0°, 2°, 3°, 4°, 5° e 10° nessa ordem. [#291](../gait/README.md) deu 550, 549, 574, 570, 572, 522. #299 deu 482, 469, 470, 469, 470, 521. `early` usa M1 moderada de costas nos passos 1 e 11 por 800 passos, retorno 584 → 550. O teste também exercita o par forte precoce.

Cada comando abaixo segue `passo(mover,virar)`, com velocidade `v` em m/s mantida e evento `J@ângulo` pontual. A velocidade inicial é 1,12. A tabela completa as 46 tomadas de #299. O p99 acompanha um vértice em mm por passo válido de apoio KCC.

| Nome | Piso | Passos | Comandos | Retorno | p99 |
|---|---|---:|---|---:|---:|
| straight | flat | 440 | 10(1,0) 238(0,0) | — | 0.008 |
| pivot | flat | 440 | 5(0,1) 158(0,-1) 280(0,0) | — | 0 |
| left | flat | 440 | 1(1,1) 295(0,0) | — | 0.001 |
| right | flat | 440 | 1(1,-1) 295(0,0) | — | 0.001 |
| reverse-turn | flat | 440 | 10(1,1) 80(1,-1) 191(-1,1) 240(-1,-1) 370(0,0) | — | 0.002 |
| curve | flat | 810 | 20(1,0) 77(1,1) 201(1,0) 274(0,0) 340(0,0)J95@22 | 686 | 0.003 |
| stairs | steps | 524 | 15(1,0) 140(0,0) 172(0,1) 262(0,0) 304(1,0) 450(0,0) | — | 0.008 |
| back | steps | 448 | 16(1,0) 141(0,0) 190(-1,0) 371(0,0) | — | 0.004 |
| grade | slope | 520 | 5(0,1) 50(0,0) 76(1,0) 188(0,0) 218(0,-1) 308(0,0) 341(1,0) 462(0,0) | — | 0.005 |
| landing | steps | 440 | 1(1,0) 96(0,0) 135(0,1) 220(0,0) 260(1,0) 390(0,0) | — | 0.007 |
| zig | flat | 440 | 8(1,0) 48(1,1) 128(1,-1) 202(1,0) 258(0,0) | — | 0.002 |
| flat-speed-0.62 | flat | 440 | 12(1,0)v0.62 250(0,0) | — | 0 |
| flat-speed-1.55 | flat | 440 | 12(1,0)v1.55 188(0,0) | — | 0.007 |
| steps-speed-0.62 | steps | 440 | 12(1,0)v0.62 250(0,0) | — | 0.001 |
| steps-speed-1.55 | steps | 440 | 12(1,0)v1.55 188(0,0) | — | 0.007 |
| shoulder | flat | 260 | 22(0,0)J8@0/shoulder_r 49(1,0) 103(1,0)J12@-76/shoulder_l 172(0,0) | — | 0.008 |
| cascade | flat | 900 | 40(0,0)J95@0 68(0,0)J22@64/shoulder_r 78(0,0)J18@-54/shoulder_l | 443 | 0 |

Esperar um evento por impulso. Nos percursos com entrada de marcha ou giro desta tabela exigir zero falhas de apoio e zero passos KCC com penetração entre pernas > 0,01 mm, plano do joelho ≤ 0,221 rad, p99 < 0,05 mm e erro plantado < 8 mm. `straight` registrou oposição braço/perna em 122 de 125 passos elegíveis. `shoulder` fica no KCC. O teste isolado usa 0,75 m/s a partir de 49 e exige deslocamento local direito > 1 mm e mais que triplo do esquerdo. `cascade` exige três eventos e uma única posse, repetição determinística e diferença de aterrissagem > 15 mm na comparação sem o último evento. [Cobertura de autocolisão](../../../tests/articulated-contacts.test.mjs) e [histórico da passada](../gait/README.md).

## M5 · relevo e jogo

[body-bank-audit.mjs](../../../tools/body-bank-audit.mjs) usa `relief(1,seed)`, o humano do Studio sem equipamento e sem projétil. Partir de (−7,2, 8,8), pedir 2,45 m/s rumo a (0,6585411173, ±0,7525447474). Aplicar 110,56 na primeira distância ≥ 1,17 m, observada no passo 50. Até 1.060 passos, encerrar na devolução ou recusa. Todos falharam na #291.

| Seed | Sinal Z | Vetor do impulso normalizado pelo script | Velocidade observada #299 | Retorno #299 |
|---|---|---|---:|---|
| 234891 | − | (−0,263715, +0,321730) | 2,43216 | 505 |
| 234891 | − | oposto | 2,43216 | 555 |
| 234898 | + | oposto | 2,44968 | 581 |
| 234891 | + | oposto | 2,43260 | — |

Esperar um evento por linha e uma retomada por trajetória seca. Na última houve água acima de 8 cm em 335 e bloqueio em 372, profundidade máxima 0,723 m. Profundidade é observacional. Ver [protocolo de combate](../HANDOFF.md#combate-real) para o caso equipado.

## M6 · navegador

Depois do build, `dist/studio.html` → Corpo inteiro → NPC físico → controle livre. W/S andam, A/D giram, espaço aplica o impulso. Salvar o projeto, reabrir e exportar o HTML. O [teste offline](../../../tools/body-npc-browser.mjs) registra a surpresa no documento e testa a volta do JSON. A parte repetível usa a rota `stairs` até 450 e impulso no ombro esquerdo em 484. Compara amostras do editor e player em 88, 160, 222, 346, 520, 555, 735 e 1.000. A revisão testada concluiu o percurso. Não comparar o primeiro tick de vídeo amostrado a cada dois passos com o tick de CPU como se fossem o mesmo relógio. Repetir manualmente antes de aprovar a qualidade.
