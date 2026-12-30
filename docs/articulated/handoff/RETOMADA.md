# Recuperação com as botas em contato

Base `4a6096089580bf186484960680ce64b729a823da` (main, #411). A árvore da #396 (`4fdf92b11d61567e7ad503de7a47d60dc832884c`) ainda não estava em main. Esta revisão reaproveita a parte necessária de atuação, medição e opt-in daquela frente. A e B usam esses mesmos motores. A mantém a política da #396. B habilita apenas `recovery.bilateralReplant`. Não aplicar simultaneamente as duas versões do controlador.

[Comparação próxima](retomada.mp4) · [Combate com aliados e patrulha](patrulha.mp4) · [Medições da ponte](retomada.json) · [Outras direções e pisos](direcoes.json)

## Decisão e reprodução

Campanha com a preferência marcada em Opções, sem parâmetros da URL. Partida a partir do marco de Selva concluída, sementes 234890 e 234891, gelo, dificuldade 0,57. O teste percorre a ponte até o Aqueronte, acompanha o guarda 100 em movimento e dispara a ação primária do jogo. Custo 12, um projétil, vida 90 → 54, impulso 110,56 N·s. Jogador em (−3,7790, 40,2194), alvo em (−8,4297, 35,0400). Distância 6,961 m, marcha a 2,4321 m/s. Sem reposicionar o alvo. Chão seco. A tomada de referência do gestor isola o combate após a chegada, retirando outros atores e projéteis. Não é um percurso do começo da Selva com todos os encontros.

**Com elenco intacto**. Ambos os lados preservam o guarda e os dois aliados. O guia também causa dano em t32 (HP 40), sem segundo impulso do jogador. O jogador recua usando corrida de t36 a t179. As posições dele, os danos e as 213 câmeras gravadas coincidem entre os dois lados. Os indicadores físicos da tabela se repetem até a adoção. A segue no chão. Em B, o primeiro passo do KCC em patrulha acontece no t672, a 1,353 m/s. São 348 passos consecutivos em patrulha e 7,777 m no total. A tocha e a neblina reduzem a nitidez no plano distante. O vídeo ampliado usa o mesmo recorte nos dois lados, sem reposicionar o observador.

O estado físico passa a repouso em t232 e a política de controle lê essa mudança em t233. Amostragem a 60 Hz. O cronômetro de campanha e os detalhes dos predicados em `near` vêm da repetição com preferência explicitamente marcada, sem filmagem. Na primeira filmagem, com a mesma preferência já ativa, o observador ainda não registrava os predicados internos. Os dois recibos históricos da ponte reproduzem o travamento nas 1.020 amostras, com diferença máxima abaixo de 10⁻¹³ nos dados físicos verificados (centro, velocidade, inclinação, rotação, erro de âncora e margem). A posição e o estado de A e B coincidem até t411. O disparo, a aquisição e a queda são anteriores à intervenção. Na comparação próxima a câmera é a mesma nas 192 amostras de t0 a t764. A partir de t768 há resposta do jogo à nova ação do guarda. O trecho está identificado. A repetição usa o mesmo recorte ampliado nas duas colunas. Poses a 15 Hz, reprodução a 30 fps.

| Comparação próxima na ponte | A | B |
|---|---:|---:|
| Entrada Rapier / queda / decisão de repouso | 17 / 22 / 233 | 17 / 22 / 233 |
| Preparação / transferência | 256 / 328 | 256 / 328 |
| Extensão / equilíbrio estável | expira em 735 | 592 / 670 |
| Adoções pelo KCC | 0 | 1 em 671 |
| Primeira marcha > 0,1 m/s | nenhuma até 1019 | 720, a 2,402 m/s |
| Pico de interpenetração na recuperação | 7,411 mm | 3,820 mm |
| Pico de interpenetração em toda a posse | 8,288 mm | 6,965 mm |
| Erro máximo das âncoras | 0,869 mm | 0,869 mm |
| Cápsulas de coxas e pernas | 3,276 mm | 3,276 mm |
| Impulso angular auxiliar acumulado | 1.519,21 N·m·s | 1.191,34 N·m·s |
| Cabeça, pico por contato / soma | 2,38 / 497,76 N·s | 0 / 0 N·s |

O total da cabeça em A inclui a sustentação prolongada no chão após a falha. Os impulsos auxiliares são a soma dos módulos dos comandos externos diretos (inclui stance-root e recuperação). As janelas de posse são diferentes. O motor PD mantém os limites de comando anteriores. Seu pedido não mede o torque transmitido. Os impulsos normais dos contatos vêm do Rapier. Atrito tangencial não é medido. A pressão usada como alvo é a projeção geométrica do centro sobre a base disponível.

## Por que mudar o apoio

A projeção longitudinal continuava atrás da base mesmo depois de recolher os pés. Somente após o recolhimento completo, com reação nos dois pés e a maior penetração física entre as próprias solas, B escolhe o lado menos carregado (direito aqui). Mantém a decisão durante a inversão das cargas. Usa a curva de recrutamento da flexão existente para abrir o joelho em direção à postura de apoio e fazer os tornozelos rolarem em sentidos complementares. A extensão continua exigindo os predicados físicos anteriores e passa a exigir também a margem bidimensional no alcance da sola para esse caso. Conforme o corpo se ergue, o alvo sobre os pés deixa de ser o ponto médio entre bases assimétricas e acompanha a projeção apoiada do centro de massa. Reiniciar a procura limpa a escolha. Sem nova força na raiz, mudança de junta, nova tentativa de posse ou prorrogação do limite de oito segundos.

- A abertura sem verificar a margem completa começou a estender em t542 e perdeu o equilíbrio. Com a verificação e sem ajustar o centro, iniciou a extensão em t592 e ficou inclinado cerca de 0,29 rad, fora do limite de 0,18. São ablações da reprodução nativa, sem adoção de host.
- O quadril original é uma dobradiça com limites de −2 a 2 rad no perfil medido. O plano da cadeia de perna tem abertura de 0,22 rad. Não há segundo eixo motorizável nessa junta em execução. Experimentar novas liberdades desde a aquisição modificou a queda inteira. Uma esférica com cones de ±0,22 e ±0,44 rad não chegou à extensão e piorou a colisão mão/coxa no flanco. A configuração de dois eixos (limite transversal de ±0,22 rad, repartição de demanda 80/20) chegou à extensão em t608, sem concluir, com penetração global de 9,45 mm. Permanecem fora do produto. A tentativa anterior que reportou 14,56 mm e 1,179 m/s também está rejeitada. Os dois recibos enviados registram 7,411 mm e zero retornos, por isso 14,56 não é uma nova medição nesta revisão.
- A política de equilíbrio da #347 continua apenas como comparação. A dinâmica inversa da #352 falhou na recuperação e não entra no runtime. Permanecem a antecipação limitada pelo tempo de contato da #353 e a leitura dos apoios da #358 conforme a revisão #396. Não se obriga o braço a intervir para obter retorno.

### O que o controlador de fato leu

O observador de teste identifica o quadro de entrada, antes de solver e animação. Em t23, o plano de varredura usa o direito, com 1.050 N à direita e zero à esquerda. Em t24, enquanto o direito ainda recebe 799 N, o esquerdo recebe 1.870 N. Passaram 16,7 dos 108 ms de latência. O segundo pé cancela o plano. Zero recrutamento antecipado nessa tomada. É um cancelamento válido, independente do problema para levantar.

O predicado longitudinal de A falhou em todas as 407 avaliações. Em 257 havia contato baixo e em 127 faltavam dois apoios de pé. Essas contagens se sobrepõem. Mesmo com dois pés e sem apoio baixo, o menor atraso longitudinal foi 400,8 mm para um alcance de 140,2 mm. No t412 o detector nativo encontrou o par de solas a −1,777 mm, 337,8 N à esquerda e 36,6 N à direita, atraso longitudinal 428,7 mm. No t592 de B a distância caiu para 123,1 mm com 402,6 N e 283,0 N respectivamente. São as reações normais do passo anterior divididas por Δt. A margem de captura tem outro sinal e outra origem geométrica. No t670 estava em +35 mm. Foram 12 avaliações consecutivas dentro dos critérios originais de equilíbrio, 14 juntas e zero chamadas ao KCC durante a posse. O host aceitou uma adoção. Ao longo da janela, 151 passos do KCC acima de 0,1 m/s, 6,086 m somados em movimento. É marcha em combate. Isso não mede retorno à rotina de patrulha depois de perder o alvo.

**Custo físico da mudança.** Na mesma janela t17–670 a assistência acumulada cai de 1.308,40 para 1.191,34 N·m·s. A velocidade tangencial relativa média ponderada pelo impulso normal vertical nas duas solas foi de 0,203 para 0,202 m/s. O lado que procura novo apoio acelera (direito 0,169 → 0,297), o de sustentação desacelera (esquerdo 0,230 → 0,169). Os picos são iguais. A amostragem independente da pele é escassa. Em A apenas uma correspondência válida (0,65 mm), em B 37 (máximo 12,97 mm). Não há base para afirmar melhora do deslizamento visual dos dois pés. O contato do colisor não garante coincidência da pele.

## Regressões

- Os 46 registros, incluindo 31 devoluções, preservaram o SHA-256 `6294656363fd08a9b58ce29897272b524cd5c434a0f11fed110aa6b5d03d33dd`. A referência é o resultado anterior, serializado sem telemetria temporal. Outros dois conjuntos de controle deram 21/21, incluindo dois sem cair, e 12/12. No oblíquo, âncora 0,44 mm. Em `rearSide`, retorno em 657, pernas 1,884 mm, p99 da pele 3,22 mm. O aumento histórico de 448,43 para 521,10 N·s acumulados de cabeça na #396 continua uma limitação dessa referência.
- No início direto de capítulo, com a posição do observador preparada para cada ângulo, foram preservadas as posições físicas do guarda, orientação, autoridade e indicadores durante toda a posse. É uma campanha com elenco e dano reais. Os offsets são do jogador. A comparação usa a Brasa por clique e verifica o checkpoint gravado. O ensaio de ponte acima usa a ação primária do jogo.

| Tomada | Semente | Δx / Δz do jogador | Preparo | Retorno / marcha A e B | Penetração máxima mm | Cabeça, pico / total N·s |
|---|---:|---:|---:|---:|---:|---:|
| front | 234891 | 5,65 / 0 | 20 | 356 / 413 | 6,53 | 5,78 / 112,90 |
| flank | 234891 | 0 / 3,2 | 1 | 460 / 509 | 5,10 | 9,20 / 183,97 |
| back | 234891 | −3,2 / 0 | 1 | 340 / 398 | 5,19 | 3,27 / 52,98 |
| step | 237802 | 4,85 / −2,05 | 20 | 473 / 522 | 7,39 | 11,21 / 250,03 |
| stone | 237802 | −1,95 / 3,65 | 7 | 456 / 505 | 13,66 | 0 / 0 |

A inclinação medida no início do golpe foi 10,73° e 11,52° nos dois grupos. `step` é proximidade, sem reação medida no obstáculo. `stone` registrou 289 contatos com impulso positivo no obstáculo de degrau, sem afirmar que todos sejam apoios de pés. O ensaio extremo da borda da pedra é outro e continua reprovado. Água não foi homologada. O limite de 8 s, a exigência de apoio e a recusa de retomada do personagem continuam válidos.

### Verificações locais

- Os quatro controles secos da frente anterior mantiveram os pares de retorno e marcha 357/428, 461/532, 416/487, 444/515. O terceiro recrutou o braço por 15 ticks. Esses quatro usam a rota histórica de diagnóstico. A prova da travessia com a preferência persistida é separada.
- O teste de morte com Brasa confirma posse exclusiva até o descarte, 14 → 0 juntas e um abate. O Studio reabriu o projeto e repetiu os estados no HTML offline em oito amostras da tomada de degraus e seis da lateral. Builds de Divina, Titanic e Studio concluídos. A bateria focada passou 56 testes. O primeiro ensaio geral encontrou um alias de workspace local desatualizado para `water-bed-light`. Após sincronizar a resolução de exports, a bateria completa deu 1.552 testes, zero falhas, zero pulados.
- As PRs de céu e alcance de projéteis #412/#414 avançaram em main durante a prova. Nenhum ajuste nessas frentes está incluído. A comparação parte da mesma base para os dois lados. A recuperação é uma candidata optativa para revisão visual, sem ativação geral.

### Custo e limites

[Percentis por ator e por grupo](custo-retomada.json). Chrome 159.0.8154.113, 1/60 s. Três passagens alternadas por grupo de 360 passos e uma cena com 15 corpos e 14 juntas por participante. A cena de escala usa o impacto oblíquo de 79 N·s a −118° em solo plano para exercitar o caminho comum de proteção e recuperação. Ela não representa 8 guardas simultâneos no mesmo ponto de travamento. Os 120 corpos e 112 juntas do teste de oito foram liberados. Nenhum ator extra é admitido ao esgotar a capacidade. As diferenças brutas do heap JS entre a entrada e a aquisição incluem coleta de lixo, não medem memória nativa nem demonstram ausência de vazamento.

O campo `runs` contém as três execuções sem renderizar em ordem temporal, seguidas das duas execuções com submissão. Cada tripla abaixo expressa p50 / p95 / p99 em milissegundos do grupo inteiro, nas últimas execuções de cada tipo. O cronômetro inclui decisões, Rapier, atualização das matrizes e esqueleto. A coluna com desenho acrescenta a chamada ao renderizador. Não inclui uma espera explícita pela conclusão da GPU.

| Ativos | Física A | Física B | Com desenho A | Com desenho B |
|---:|---|---|---|---|
| 1 | 0,9 / 1,4 / 1,9 | 0,8 / 1,3 / 1,6 | 1,1 / 30,0 / 33,8 | 0,9 / 7,6 / 9,6 |
| 4 | 3,3 / 4,8 / 5,8 | 3,5 / 5,0 / 6,0 | 5,7 / 38,1 / 47,7 | 9,3 / 41,6 / 51,9 |
| 8 | 7,5 / 9,5 / 10,4 | 7,4 / 9,9 / 11,1 | 10,9 / 96,5 / 138,9 | 10,3 / 99,4 / 135,7 |

Na ponte, o cronômetro de recibo do host, da solicitação até a publicação no mundo compartilhado, com observação ligada, mediu 1,9 / 12,9 / 15,8 em A e 2,1 / 13,1 / 16,5 em B entre t17 e t670. São tempos decorridos. O custo do desenho da campanha não está nessa leitura. Nas rodadas de oito sem desenho o p99 foi 15,9 → 8,5, 242,7 → 77,4 e 10,4 → 11,1 ms. Com SwiftShader a primeira rodada de oito chegou a 851,6 → 659,6 ms de p99 incluindo submissão. Esses resultados são instáveis. Não demonstram aceleração consistente nem permitem homologar a GPU do jogador. A preferência continua optativa.

## Como integrar e repetir

**Dependência de aquisição**. Neste conjunto, como no código da #396, a preferência de campanha é lida na criação da sessão e o Cast monta o piloto ao iniciar o Aqueronte. O padrão fica desligado. Opções → Corpo físico dos Dízimos, marcar, voltar e iniciar ou carregar uma partida no Aqueronte. Modo livre e visita descartável não são essa partida. O teste direto verifica a opção no menu limpo, recarrega o HTML, usa o capítulo real e confere o save. O modo do Studio fica no documento do NPC, em proteção lateral e apoio alternado.

**Na travessia sem recarga, o mesmo Cast é criado antes do capítulo 1.** Para os dois lados da prova da ponte foi usada localmente a correção de aquisição da frente do gestor. Essa dependência não está publicada neste diff. Aplique a revisão do gestor em ambos os lados antes de construir a ponte. A verificação falha explicitamente se chegar sem o piloto. Antes da correção do gestor, a abertura direta de um checkpoint já no Aqueronte é o caminho independente. O controle do corpo não toma decisões de capítulo. A escolha de Dízimos continua em `selectedDizimo`. A opção da campanha não liga `dizimoBodyEnabled` nem muda os saves. Recomenda-se integrar a aquisição e esta revisão juntas antes de homologar campanhas que vêm da Selva.

Node 24, Chrome em `CHROME_BIN`, FFmpeg com libass em `FFMPEG`, shell POSIX na raiz. O benchmark requer o objeto Git da #396. Nesta máquina Windows o sandbox impediu criar o link de workspace do npm. A cópia local das dependências do mesmo lockfile e a resolução local dos exports de `engine/package.json` foram usadas para teste e build. Não entram na distribuição.

```sh
npm ci
npm run build
node --import ./tools/test-physics.mjs --test tests/articulated-bilateral.test.mjs
node --import ./tools/test-physics.mjs --test --test-concurrency=4 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/body-load-audit.mjs dist/audit --support --reach > dist/after.json
MODES=integrated OUT=dist/series node tools/body-campaign/body.mjs
MODES=integrated OUT=dist/extra EXTRA=1 node tools/body-campaign/body.mjs
node tools/body-npc-browser.mjs --live --reach --blob
```

A fixture nativa contém a pose de aquisição e referências somente até o tick da queda, sem metas nem transformações de recuperação. O teste reconstrói relevo, corpos e contatos nativos e verifica o descarte. A adoção exige a prova em navegador.

```sh
build_pair() {
  for v in A B; do
    c=''
    if [ "$v" = A ]; then c=396; fi
    CONTROL="$c" node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia || return 1
    cp dist/test-index.html "dist/opt$v.html"
  done
}
build_pair
for v in A B; do
  while read -r name seed x z ticks; do
    HTML="dist/opt$v.html" TICKS=650 OUT="dist/angles$v/$name" \
      node tools/body-campaign/campaign.mjs "$seed" "$x" "$z" "$ticks" || exit 1
  done <<'TAKES'
front 234891 5.65 0 20
flank 234891 0 3.2 1
back 234891 -3.2 0 1
step 237802 4.85 -2.05 20
stone 237802 -1.95 3.65 7
TAKES
done
node tools/body-campaign/directions.mjs dist/anglesA dist/anglesB
for k in drySame drySeed lateDrySame published; do
  script=brasa-browser
  if [ "$k" = published ]; then script=bridge-acquisition-diagnostic; fi
  TRACE_LOADS=1 DIZIMO_PILOT_ONLY=1 DIZIMO_CASE="$k" DIZIMO_REACH=1 SNAP_DIR="dist/proof/$k" \
    node "games/divina-comedia/tests/dizimo-$script.mjs"
done
node games/divina-comedia/tests/dizimo-death-browser.mjs
```

Para a travessia com a aquisição do gestor, refazer `build_pair` após compor essa dependência. O controle A precisa reproduzir a falha, inclusive seu pico de penetração. O observador só carrega em build de teste. `decision` registra a entrada dos testes e `patches` os impulsos após a resolução. Remover `FILM_TICKS` permite registrar sem as imagens.

```sh
build_pair
for v in A B; do
  c=''
  if [ "$v" = A ]; then c=396; fi
  DIZIMO_CAMPAIGN_PREFERENCE=1 CONTROL="$c" TRACE_LOADS=1 HTML="dist/opt$v.html" \
    FILM_TICKS=852 SNAP_DIR="dist/Film$v" node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
done
node tools/body-campaign/compare.mjs dist/FilmA dist/FilmB
node tools/body-campaign/film.mjs dist/FilmA dist/FilmB
for v in A B; do
  c=''
  if [ "$v" = A ]; then c=396; fi
  DIZIMO_CAMPAIGN_PREFERENCE=1 CONTROL="$c" TRACE_LOADS=1 HTML="dist/opt$v.html" \
    FULL_ROSTER=withdraw FILM_TICKS=852 SNAP_DIR="dist/All$v" node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
done
node tools/body-campaign/compare.mjs dist/AllA dist/AllB
node tools/body-campaign/film.mjs dist/AllA dist/AllB
DIZIMO_CAMPAIGN_PREFERENCE=1 TRACE_LOADS=1 HTML=dist/optB.html FULL_ROSTER=stay \
  SNAP_DIR=dist/intact node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
git fetch origin pull/396/head
for k in first second third; do
  node tools/body-campaign/cost.mjs --compare-396 || exit 1
  cp dist/body-campaign/paired-physics.json "dist/body-campaign/$k.json"
done
node tools/body-campaign/cost.mjs --compare-396 --draw
node tools/body-campaign/cost.mjs --compare-396 --draw --repeat
node tools/body-campaign/percentiles.mjs dist/FilmA dist/FilmB \
  dist/body-campaign/first.json dist/body-campaign/second.json dist/body-campaign/third.json \
  dist/body-campaign/paired-render.json dist/body-campaign/paired-render-repeat.json
```
