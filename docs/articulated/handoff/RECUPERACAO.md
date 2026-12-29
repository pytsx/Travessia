# Recuperação em combate no Aqueronte

[Filme frontal](front.mp4) · [Flanco](flank.mp4) · [Costas](back.mp4) · [Medições por caso](recuperacao.json)

Esta é a continuação da [#396](https://github.com/pytsx/Travessia/pull/396). A primeira entrega e a triagem de #347, #352, #353 e #358 estão em [CAMPANHA.md](CAMPANHA.md). Resultados locais em Chrome e Node 24, Rapier JS 0.19.3 a 60 Hz.

## Usar e delimitar a mudança

Abra ou carregue a campanha no Aqueronte. Em um perfil limpo, **Opções → Corpo físico dos Dízimos** já vem marcado. Um valor falso salvo é respeitado no próximo início. A opção de campanha fica restrita aos guardas elegíveis. A visita de diagnóstico e o modo livre comum continuam distintos. O Studio mantém **NPC físico → Proteção lateral adaptativa**, com o mesmo `npc.adaptiveReach` no documento e no HTML offline. Perfis da engine sem a opção preservam o controlador anterior.

O jogo continua autorizando o gasto, o dano e o empurrão. O host converte o deslocamento autorizado em impulso na raiz com o limite já existente. Não estima um ponto de impacto no peito ou ombro. Não houve mudança em `elenco.js`, na seleção por visita nem na aquisição durante Selva → Aqueronte. Para usar em uma travessia contínua, a aquisição dessa opção depende da correção separada do gestor. O teste de ponte abaixo é da visita histórica, não valida esse caminho novo.

## Diagnóstico

Código testado sobre a main `b3a54b6cbbc7e484e773410e18020e68074cc13c` com as mudanças da #396 reaplicadas. N mantém o host e a física sem alcance adaptativo. A corresponde ao controlador em `94b0161844bce4cfad8b66ba920097e875c7e7a6`. B é a revisão. As três execuções usam o mesmo rig, arma, câmera, mapa, passo e entrada. Os ticks de campanha começam após o clique. Índices físicos começam na aquisição do Rapier.

1. **Pivô obsoleto.** No flanco e nas costas, o segundo pé recebeu carga no passo físico 7. O tempo mínimo do reflexo já tinha passado, mas o braço só começou a responder nos passos 18 e 10. O plano ainda pressupunha uma perna livre. Em B, `arm-reach.js` reconfirma o apoio até o primeiro recrutamento do movimento de varredura. Se o pivô mudou, a proteção habitual continua. Para esses dois casos o verificador exige igualdade, passo a passo, com N nas velocidades, centro, momento, energia, comandos dos motores, impulsos, contatos, sobreposição de pernas, âncora e penetração.
2. **Cabeça carregada.** Na frente, o pivô segue válido no passo 26. Contato de braço no 40 e de cabeça no 50. A proteção dos ombros sozinha deixava o pescoço ceder mesmo com o tórax apoiado. Agora a reação normal na cabeça dividida pelo peso desse segmento, saturada em 1 e filtrada pela latência do reflexo, preserva parte do tônus cervical existente durante a acomodação. A contribuição depende da reação no tórax. A junta mantém o alvo, a rigidez máxima e o limite de demanda. Não há nova força de raiz.
3. **Quadril em recuperação.** A assistência de subida aplica impulso angular antes da leitura dos amortecedores. A pelve já recebe sua parte quando a perna ainda não respondeu pelo vínculo. Depois de um alcance iniciado com uma única sola carregada, `dynamics.js` usa a velocidade angular da pelve da última solução para as dobradiças de quadril durante a subida. Mudar todos os alcances perdeu a recuperação em `crossSteps` (11/12). A variante foi descartada. O segundo impacto zera a memória do alcance. O restante do corpo conserva o fluxo IK e autocolisão na entrada, um comando por eixo, um passo compartilhado do Rapier e devolução após a sonda normal do KCC.

A alteração exclusiva do pivô devolveu flanco e costas aos tempos N e manteve a frente em t499. Somar o tônus cervical levou a frente a t469 com 872,58 N·m·s. A leitura coerente de velocidade levou a t413 com 716,63 N·m·s. A assistência angular direta de postura e de recuperação permanece mensurada. A demanda PD limitada não é torque efetivo medido.

## Campanha persistente

Build de teste com o conteúdo da campanha, emissão de recibos e vozes de teste. Entrada direta por `begin` em um save de capítulo 1, sem parâmetro de ativação. O teste enquadra o jogador e fixa a mira antes de disparar. O primeiro guarda da onda (id 100) mantém spawn, cérebro, ações, HP, aliados e terreno. As gravações originais A acionaram a ação primária do jogo e marcaram a opção da #396. B usa o clique do canvas num perfil limpo. O comparador confere a câmera, o elenco inicial, a marcha e o impulso. A reprodução atual também usa clique em A. Cada Brasa custou 12, HP 90 → 54, um impulso de 110,56 N·s, 14 juntas e zero passos KCC durante a posse física. Retorno e primeira marcha (velocidade acima de 0,1) são eventos separados.

| Seed 234891, 10,73° | N | A | B | Assistência A → B (N·m·s) | Pico na cabeça A → B (N·s) | Acumulado na cabeça A → B (N·s) |
|---|---:|---:|---:|---:|---:|---:|
| Frente em marcha | 451 / 508 | 442 / 499 | 356 / 413 | 768,66 → 716,63 | 5,78 → 5,78 | 161,74 → 112,90 |
| Flanco | 460 / 509 | 493 / 542 | 460 / 509 | 674,85 → 628,75 | 8,63 → 9,20 | 205,28 → 183,97 |
| Costas | 340 / 398 | 343 / 401 | 340 / 398 | 600,51 → 586,32 | 2,35 → 3,27 | 57,65 → 52,98 |

| A → B | Penetração máxima nativa (mm) | Âncora máxima (mm) | Percurso tangencial estimado E / D (mm) | Velocidade tangencial p99 (m/s) |
|---|---:|---:|---:|---:|
| Frente | 6,53 → 6,53 | 2,48 → 2,48 | 461 / 320 → 431 / 166 | 1,95 → 1,97 |
| Flanco | 4,40 → 5,10 | 0,82 → 2,32 | 430 / 298 → 343 / 281 | 1,09 → 1,17 |
| Costas | 4,55 → 5,19 | 1,50 → 0,51 | 262 / 252 → 285 / 186 | 0,76 → 0,66 |

No flanco e nas costas os picos de cabeça e penetração voltam ao controle N, maiores que em A. A contribuição adicional dos ombros em B dura 15 passos na frente e zero nos outros dois. A assistência somada passa de 2.044,02 para 1.931,70 N·m·s. Sobreposição das cápsulas calibradas entre pernas de 0 mm nas três tomadas. O percurso integra a velocidade tangencial dos contatos de cada pé, ponderada pelo impulso normal vertical, durante toda a posse. Inclui o movimento na queda. Não equivale à distância líquida do pé, ao escorregamento da pele nem a impulso de atrito. O teste de vértice contínuo da sola não obteve pares válidos na bota dessas três tomadas.

Em uma quarta execução, o jogador corre de t30 a t239. Após o alerta, o guarda realmente volta à intenção de patrulha em movimento com KCC no t462 → t376. A diferença visível principal é a menor permanência recolhido no solo antes da subida. Na frente a aproximação dos braços é comum às duas versões. De costas, três ticks de diferença são difíceis de perceber.

## Controles e limites

* Nos 46 registros herdados, JSON idêntico (SHA-256 `6294656363fd08a9b58ce29897272b524cd5c434a0f11fed110aa6b5d03d33dd`). São 31 aquisições com retorno e 15 tomadas KCC/IK. Na repetição das 31 físicas, os máximos de 15,19 mm entre pernas e 20,19 mm de penetração nativa permanecem iguais. Nenhum limite alterado. As 21 tomadas de proteção tiveram 21 retornos e duas sem queda. A âncora oblíqua permanece em 0,438 mm. O máximo de pernas nessa série inteira continua em 4,19 mm.
* Nos 12 adicionais, 12 recuperações e máximo de pernas 4,200 → 2,862 mm. A única trajetória alterada é `rearSide`, 79 N·s a −118°. No t675 de A, 4,20 mm entre cápsulas de coxas e 3,83 mm no par nativo. Em B o pior valor das cápsulas é 1,884 mm no t52. A velocidade relativa usada pelo amortecedor do quadril atingia 16,22 rad/s na extensão e agora lê 2,24 rad/s. Isso compara entradas do controle em instantes diferentes, não força medida. Retorno t707 → t657, assistência 1.294 → 1.034 N·m·s e deslizamento p99 no rig do Studio 8,62 → 3,22 mm. **Custo da troca**. O pico de cabeça ficou em 14,12 N·s, mas o acumulado passou de 448,43 para 521,10 N·s. O excedente está no apoio durante a preparação e o recolhimento, antes da transferência. A referência N não recuperava e acumulou 714,95 N·s nessa janela. Essa variante não resolve a descarga da cabeça em todas as posturas.
* Na seed 237802 a pedra de 41,73 cm é um cilindro do host. Com o jogador em (−1,95, +3,65) relativo ao spawn, disparo após sete passos, 289 amostras de impulso normal no cilindro foram associadas à posição e altura do obstáculo. Braço esquerdo, ambos os antebraços e tronco em contato, 126,37 N·s verticais nos antebraços em faces com normal ascendente de pelo menos 0,55. Retorno t456, marcha t505, igual a A. Não contar as passagens próximas de t522 e t426 como apoio sobre a pedra.
* Na mesma seed, (+3,10, −1,25), após 32 passos, a mão recebe carga na borda. Sem retirada, o guarda morre no t653. Com retirada, sobrevive com 40 HP, mas esgota a recuperação e repousa sem KCC até t899, margem final −0,689 m. Em ambos, máximo nativo de 79,38 mm e entre pernas de 16,22 mm. Estes máximos incluem a queda. O braço apoiado não garante uma base para extensão. A e B mantêm a mesma falha. Em (+3,80, −1,75) e (+4,20, −2,30) também não há retorno na janela. A proteção adicional não atuou nesses casos. Não há solução geral para a borda ou para água. O próximo teste deve comparar descarga da cabeça e direção da reação da mão com a aquisição de uma sola alcançável antes da extensão.
* Exploração adicional em 237802, sem o par A, janela de 720 passos. Houve marcha em (−2,65,+3,55,1), (−2,50,+4,25,1) e (+3,30,−1,30,31). Sem marcha em (−3,15,+2,35,4), (−2,50,+3,35,15) e (+3,20,−1,30,30). A terceira coordenada é a preparação. Não usar esses disparos para inferir uma taxa geral de recuperação.

## Verificação local

1.499 testes, zero falhas e zero pulados. Builds da Divina, Titanic e Studio. Na versão de distribuição da Divina, o seletor em um perfil limpo veio ligado e preservou desligar e religar após recarga. O objeto de testes não está exposto. A reprodução de combate acima usa o build instrumentado da campanha. No Studio, o HTML exportado reproduziu o estado do editor nos passos 80, 130, 300, 460, 555 e 950. Os quatro controles secos antigos preservaram retorno KCC / marcha em 357/428, 461/532, 416/487 e 444/515. No terceiro houve alcance por 15 passos.

O ensaio de escala usa Chrome 159 e um mundo compartilhado a 60 Hz com 15 segmentos e 14 juntas por ator. Medimos 360 passos a partir da aquisição, impacto oblíquo de 79 N·s a −118°. O ensaio anterior pré-aquecia a pose por 24 passos antes do impacto. Isso resultou em zero recrutamentos com esta entrada e os custos daquela configuração foram excluídos. O aquecimento agora usa instâncias descartáveis. A cada repetição todos os atores devem acionar a proteção e a subida precisa ser exercitada. É um ensaio de escala de corpos ativos separado do tempo do quadro da campanha.

Mediana dos percentis de três rodadas, ms por grupo. Cada célula compara A → B na ordem p50/p95/p99. A segunda série repete somente a simulação em um navegador novo. Desenho inclui a submissão do grupo e atualizações do esqueleto com SwiftShader.

| Atores | CPU | CPU, repetição | Com desenho |
|---:|---|---|---|
| 1 | 0,5/1,0/1,1 → 0,5/1,0/1,3 | 0,5/0,9/1,2 → 0,6/1,0/1,2 | 1,0/7,5/8,7 → 1,1/8,0/10,1 |
| 4 | 1,7/3,4/4,3 → 2,2/3,7/4,2 | 2,7/3,5/4,3 → 2,9/3,8/4,4 | 19,9/45,4/61,0 → 17,7/44,0/58,3 |
| 8 | 5,1/7,5/8,2 → 5,8/7,3/7,7 | 6,2/7,6/8,4 → 5,8/7,7/8,7 | 8,6/125,4/162,5 → 8,7/122,7/160,2 |

Com oito atores, os percentis da primeira série de B correspondem a 0,725/0,913/0,963 ms por ator por divisão. Nenhum corpo ou junta permaneceu após descarte. O maior delta do heap JS da página entre a leitura inicial e a aquisição de oito atores foi 16,25 MiB em A e 17,91 em B. A coleta de lixo interfere, sem atribuição de WASM ou VRAM.

Como o p95 com quatro atores subiu 0,3 ms nas duas séries, repetimos 12 pares alternando a ordem. Medianas p50/p95/p99 de 3,30/4,20/4,65 → 3,30/4,20/4,80 ms. O p95 empatou. O p99 subiu em oito pares, empatou em dois e caiu em dois, com mediana das diferenças de +0,20 ms por grupo. Não há prova de custo neutro na cauda. A inversão entre séries com oito atores e as filas de renderização por software impedem concluir FPS na GPU do proprietário.

## Reprodução

Na raiz da integração com Node 24, `npm ci`, Chrome em `CHROME_BIN` e FFmpeg com libass em `FFMPEG`. Os comandos são para shell POSIX. O comparador precisa do objeto Git `94b0161844bce4cfad8b66ba920097e875c7e7a6`. Os comandos de build abaixo usam o workspace do npm. No ambiente Windows desta verificação um hook local resolveu os mesmos exports de `engine/package.json` por caminho por falta de permissão para criar o link do workspace.

Guardar em `dist` da revisão os insumos históricos descritos em [CAMPANHA.md](CAMPANHA.md). Gerar `before.json` pelo controle antigo e `extra-A/body.json` com MODES=observe. Na #396 original gerar `series-B`, `extra-B`, `reference-B` com MODES=integrated, mais os quatro diretórios em `real/` com a função dry de lá. Copiar também os arquivos gz da tomada traseira. Os testes da primeira entrega que exigem alcance no flanco pertencem ao histórico. Agora o comparador exige o cancelamento e a trajetória N completa.

```sh
npm run build
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/body-npc-browser.mjs --live --reach --blob
mkdir -p dist/c2
node tools/body-load-audit.mjs dist/c2/historic --support --reach > dist/c2/after.json
MODES=integrated REFERENCE=1 OUT=dist/c2/G/reference node tools/body-campaign/body.mjs
MODES=integrated OUT=dist/c2/G/series node tools/body-campaign/body.mjs
MODES=integrated EXTRA=1 OUT=dist/c2/G/extra node tools/body-campaign/body.mjs

build_body() {
  node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia &&
    cp dist/test-index.html "dist/c2/$1.html"
}
CONTROL=1 build_body N
PRIOR_MOTORS=396 build_body P
build_body B
# P troca só os três módulos de atuação pela revisão inicial.
shot() {
  HTML="dist/c2/$1.html" OUT="dist/c2/$2/$3" TICKS="$4" \
    node tools/body-campaign/campaign.mjs "$5" "$6" "$7" "$8" "${9:-0}"
}
for k in N P B; do
  dir=Film$k
  frames=556
  if [ "$k" = N ]; then dir=N; frames=0; fi
  shot "$k" "$dir" front 630 234891 5.65 0 20 "$frames"
  shot "$k" "$dir" flank 630 234891 0 3.2 1 "$frames"
  shot "$k" "$dir" back 630 234891 -3.2 0 1 "$frames"
done
for k in P B; do
  shot "$k" "extra$k" left 720 237802 -1.95 3.65 7
  shot "$k" "rock$k" step 900 237802 4.85 -2.05 20
  shot "$k" "rock$k" low 900 237790 -3.4 1.6 32
  WITHDRAW=1 shot "$k" "rock$k" leave 900 234891 5.65 0 20
  # Cada controle negativo grava os dados antes de sair com erro de retorno.
  shot "$k" "rock$k" rim 900 237802 3.1 -1.25 32 || echo "rim sem marcha"
  WITHDRAW=1 shot "$k" "rock$k" rock 900 237802 3.1 -1.25 32 || echo "rock sem marcha"
  shot "$k" "rock$k" edge 900 237802 3.8 -1.75 32 || echo "edge sem marcha"
  shot "$k" "rock$k" off 900 237802 4.2 -2.3 36 || echo "off sem marcha"
done

for c in drySame drySeed lateDrySame published; do
  script=brasa-browser
  if [ "$c" = published ]; then script=bridge-acquisition-diagnostic; fi
  DIZIMO_PILOT_ONLY=1 DIZIMO_CASE=$c DIZIMO_REACH=1 TRACE_LOADS=1 \
    SNAP_DIR="dist/c2/dry/$c" node "games/divina-comedia/tests/dizimo-$script.mjs"
done
node tools/body-campaign/recovery.mjs
for k in front flank back; do node tools/body-campaign/film.mjs "$k"; done
node tools/body-campaign/cost.mjs --compare-396
node tools/body-campaign/cost.mjs --compare-396 --draw
# Guardar paired-physics.json antes da repetição em outro Chrome.
cp dist/body-campaign/paired-physics.json dist/c2/cpu-first.json
node tools/body-campaign/cost.mjs --compare-396
cp dist/body-campaign/paired-physics.json dist/c2/cpu-second.json
node tools/body-campaign/cost.mjs --compare-396 --four
```

O relatório fica em `dist/c2/comparison.json`. Nos vídeos há uma amostra a cada quatro passos físicos. A velocidade normal mostra 15 estados distintos por segundo. A câmera lenta repete amostras, sem interpolação ou mudança no relógio da simulação. Os valores em N representam a soma vertical dos impulsos normais nos quatro passos dividida pelo tempo, sem componente tangencial. O primeiro plano é a mesma câmera de jogo e os recortes de revisão usam a mesma exposição nos dois lados.
