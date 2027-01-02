# Controle físico experimental · FI e CO

**Atualização da #567** · A [transferência das mãos aos pés](transfer.md) já resultou em uma recuperação do chão com marcha no Aqueronte dentro de 4 mm. A candidata permanece optativa. As medições abaixo são a referência histórica de `64d7b1de`, anterior a essa mudança.

Base `aba8d4f686f8d4f777b3e4132822d116eb6e7685`. A [#452](https://github.com/pytsx/Travessia/pull/452) preserva a pesquisa de transferência. A [#488](https://github.com/pytsx/Travessia/pull/488) e a [#505](https://github.com/pytsx/Travessia/pull/505) mantêm o laboratório R4–R6 em um backend independente. Ele não participa desta candidata. Nenhum arquivo de treino, pesos ou perfil de projeto foi substituído.

## Autoridade na base

| Fase | Quem decide e quem aplica |
| --- | --- |
| Marcha | O host fornece intenção. O KCC varre o deslocamento. O compositor e o IK do suporte resolvem a planta e o esqueleto. |
| Impacto | O piloto consome um empurrão autorizado uma vez. A recusa devolve o empurrão ao host. A aquisição usa a postura carregada e a velocidade anterior. |
| Posse dinâmica | O pool de corpos cria uma única cadeia Rapier. O sampler de referência mantém o relógio e cede a pose ao corpo físico. O mundo avança uma vez por passo de 1/60 s. |
| Queda e subida | A resposta escolhe os alvos dos motores. A base também aplica momentos externos à raiz e ao tronco. O orçamento de PD mede esforço pedido, não o torque exato do solver. |
| Adoção | Depois de estabilizar, uma consulta sem movimento testa o KCC. Só a confirmação preserva a pose em coordenadas mundiais e libera a cadeia. A marcha comum pode então prosseguir. |

## Diagnóstico da base

Os seis casos de marcha com 110,56 N·s retomaram no passo 539, 449 e 406 em piso plano e 571, 542 e 434 em rampa de 19,615°, respectivamente a 180°, 150° e −150°. No painel de nove visitas do jogo, o piloto físico retornou em seis. Só o duplo lateral ficou abaixo de 4 mm no episódio inteiro. O pior par foi coxa direita e mão direita na borda, 57,156 mm. A revisão não parte de 0/6.

Na base, a margem de equilíbrio pode usar proximidade sem reação. Além disso, os índices geométricos e os pontos do solver não têm correspondência garantida. Para a candidata, cada manifold fixo exige impulso vertical positivo e ponto do solver no próprio manifold a até 2 mm. A leitura agrega pontos por membro, sem transformar sondagens no ar, paredes ou outro ator em apoio. A posição é o centro dos pontos próximos ponderado pela carga por manifold, não um centro de pressão exato.

## Resultado da candidata em `64d7b1de`

**Não promover.** A locomoção anterior ao impacto continua no KCC e no compositor de marcha. A malha de controle ativo começa na aquisição física, após um impacto autorizado. O padrão, o laboratório neural e a calibração de produção continuam selecionados como antes. A candidata não resolve a subida completa.

Em 60 tomadas pareadas, 45 adquiriram o corpo dinâmico. As outras 15 exercitam a rota cinemática. A primeira série preserva as 46 entradas históricas e acrescenta 14 casos, entre eles corrida, parede de 1,20 m, barreira de 19 cm e terreno irregular. Os seis casos de validação adicional ficaram separados. A contagem de retornos abaixo exige devolução efetiva da posse. Ela não implica aprovação de contato, naturalidade ou continuidade.

| Versão acumulada | KCC em 45 | Do chão | Cabeça com carga, episódios / passos | Pico total, mm | KCC no jogo em 9 | Pico no jogo, mm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Padrão A | 42 | 42 | 44 / 6.386 | 20,194 | 6 | 57,156 |
| B2 · sensores e equilíbrio, sem momento externo | 1 | 0 | 43 / 23.348 | 18,695 | 0 | 21,483 |
| B3 · alcance e proteção | 1 | 0 | 37 / 9.210 | 31,257 | 0 | 46,787 |
| B4 · aquisição, apoio e transferência | 4 | 0 | 30 / 7.251 | 47,949 | 0 | 32,239 |
| B · alvo de passo e corredor do braço | 4 | 0 | 30 / 8.939 | 36,716 | 0 | 25,027 |

Os pares usam a mesma entrada, geometria, rig, orçamento de atualização e passo fixo. Cada linha combina as mudanças descritas no respectivo commit. A diferença entre linhas mede o efeito do conjunto de mudanças daquele commit. A duração da exposição também muda quando a pessoa permanece caída. A última alteração reduziu o maior cruzamento no painel, mas aumentou a duração total de carga na cabeça em relação à B4. A carga na cabeça é a reação do colisor ligado ao pescoço, inclusive em repouso.

### De onde vêm os quatro retornos

| Ensaio | Primeiro passo com sola carregada em B | A retorna no passo | B retorna no passo | Pico A / B, mm |
| --- | ---: | ---: | ---: | ---: |
| Parado, 24 N·s | 41 | 423 | 67 | 5,011 / 3,686 |
| Marcha, 180°, plano | 41 | 539 | 104 | 11,598 / 8,148 |
| Marcha, 180°, inclinação lateral de 19,615° | 40 | 571 | 123 | 4,589 / 4,733 |
| Marcha com intenção mantida | 41 | 550 | 100 | 11,653 / 8,021 |

O impacto ocorre no passo 40. O primeiro retorno da candidata demorou 0,45 s a partir dele. A marcha mantida prosseguiu por 207 passos consecutivos com velocidade acima de 0,1 m/s e acumulou 4,91 m após a devolução. Nos quatro retornos, o salto da pelve ficou abaixo de 0,001 mm e o desvio angular abaixo de 0,000011 rad. O componente tangencial da velocidade do centro de massa passou para o estado de movimento. A diferença vetorial registrada na adoção ficou em até 0,0063 m/s pela remoção da componente vertical. Na base, o estado de velocidade do host pode estar desatualizado durante a posse dinâmica, por isso o mesmo campo não mede uma descontinuidade física real da referência.

Só a tomada de 24 N·s da candidata combinou retorno e pico de até 4 mm no painel. Nenhum retorno de A passou por esse recorte integral. A aprovação histórica das 46 tomadas usa outros testes específicos, preservados e verificados separadamente. O relatório original do padrão foi idêntico byte a byte após as mudanças. As contagens de marcha foram 6/6 em A e 2/6 em B. Nos degraus com impacto foram 8/8 e 0/8. Nos seis terrenos irregulares reservados, A retomou em três e B em um. A única retomada desse lote dentro de 4 mm ocorreu em B, com 2,777 mm na seed 405173.

### Diagnóstico da transferência

Na queda de costas de 100 N·s, o contato do braço veio no passo 87 e a subida iniciou no 168, após repouso físico. O corpo apoiou as duas solas em 35 passos da tentativa. Em nenhum deles sustentou todo o peso só nos pés. A melhor margem de captura continuou negativa em 263 mm. A inclinação mínima da pelve foi 0,693 rad e a altura máxima do centro de massa foi 0,351 m sobre o plano. Na queda frontal de 100 N·s houve 22 passos com as duas solas carregadas e nenhum sem outro apoio. A melhor margem foi −293 mm.

O problema físico restante é deslocar a massa sobre os pés sem perder o apoio intermediário. O controlador reconsiderou o apoio em 29 dos 45 episódios. Sob rotação, ainda pode prender o antebraço entre o solo e a pelve. O maior excesso ocorreu entre pelve e antebraço direito na rampa a −150°, passo 381. O maior erro de âncora nativa em B foi 3,154 mm. A posição relativa das âncoras e a penetração de colisores são medições distintas.

### Controle e limites

- O testemunho de carga vem do último passo resolvido. Na aquisição, o pé previamente plantado informa a inicialização das velocidades. A correção distribui o momento linear residual entre os demais segmentos uma única vez. Não representa uma medição completa de momento angular da marcha.
- A posição de captura combina centro de massa, velocidade e altura sobre a base. A reserva de atrito desconta a inclinação. O tornozelo reage à normal e ao erro de captura. A perna livre usa o alcance dos dois elos e uma sondagem do ponto de destino. A sonda nunca concede carga.
- O tronco, o pescoço e os dois braços respondem à orientação e à aproximação do solo. O apoio ajusta a flexão do cotovelo. A projeção do momento de compressão usa os braços de alavanca reais. Somente as linhas dos motores recebem o pedido. A candidata desativa os momentos externos de postura e elevação.
- Os alvos são limitados e as parcelas de esforço compartilham o orçamento da junta. O máximo de demanda PD por junta foi 161,5 N·m nos dois ramos. A limitação de ganho não comprova torque instantâneo no solver. O pico de assistência externa registrado durante a subida foi 276,553 N·m em A e zero em B. O registrador de assistência da base cobre a subida.
- A recuperação começa após o testemunho de repouso e a verificação de espaço. O acúmulo de demanda sem progresso em uma configuração de carga estável aciona a troca de diagonal. Três replanejamentos sem saída ou a expiração do orçamento de segurança encerram a tentativa sem liberar o corpo. Não há garantia de saída do chão. A liberação exige estabilidade consecutiva, ambas as solas, consulta nativa e preservação da pose mundial. Durante a subida, outro apoio carregado impede a transferência.

### Aqueronte e cadência

Na campanha com elenco completo, A retornou em seis de nove visitas e voltou a caminhar por pelo menos 120 passos consecutivos em cinco. Só o duplo lateral cumpriu o critério integral original. B não retornou. Houve sobreposição já na aquisição de diagonal e outra rota. A repetição em relevo imutável também separou os três casos secos de um caso com água. Nos três secos, A retomou em todos e B em nenhum.

O vídeo registra o jogo no Chromium com WebGL via SwiftShader, câmera de observação comum e o guarda isolado na seed 234898. Uma Brasa consumiu 12 de mana e causou 36 de dano, com impulso aceito de 110,56 N·s. Em 1.000 passos, A retornou no 461 e B não retornou. Os picos foram 6,637 e 5,521 mm. Houve no máximo uma consulta ou movimentação do KCC por passo e nenhuma movimentação do controlador durante a posse dinâmica. O vídeo mostra os primeiros 660 passos a 15 imagens por segundo, sem interpolação.

No Studio, sete casos por ramo tiveram registros físicos idênticos nas apresentações a 30, 60 e 144 Hz. Na seed 234891, o navegador executou o Cast real em cadência virtual, com 500, 1.000 e 2.400 apresentações em 1.000 passos fixos. A física durante a posse Rapier coincidiu nos três ritmos. Em A, depois do retorno no passo 440 e de uma ação sob autoridade do host, o centro de massa do esqueleto divergiu a partir do passo 511. O desvio máximo contra 60 Hz foi 30,624 mm a 30 Hz e 36,329 mm a 144 Hz. Houve troca de classificação no passo 512, sem divergência nas coordenadas e na orientação do ator. B não chegou à retomada. Esta medição não certifica taxa de renderização WebGL sustentada nem desempenho na Intel Arc.

Na medição alternada de CPU, a janela de 24 passos desde o impacto pequeno teve medianas de 1,261 ms em A e 1,176 ms em B, com p95 de 4,039 e 3,689 ms. Na janela de 110 passos da queda de costas, as medianas foram 0,995 e 1,004 ms, com p95 de 2,555 e 2,098 ms. O custo inclui a atualização do host de ensaio e do mundo nativo. Ambiente compartilhado, oito rodadas após aquecimento. Os dados não sustentam uma conclusão de ganho geral.

## Reprodução

Use o lockfile do projeto, Node 24, Chromium e FFmpeg com libass. Os arquivos de ensaio ficam em `dist/physical`. Use dois arquivos de saída separados para a referência e a candidata. O parâmetro de controle só é lido no piloto de teste ou pesquisa. Para a prévia descartável, abra `dist/research-preview.html?dizimo-body=1&active-control=1`. O Studio normal mantém a seleção original.

```sh
npm ci
npm test
npm run build
npm run build:research
mkdir -p dist/physical
node tools/body-load-audit.mjs dist/physical/approved --support >dist/physical/approved.json
node tools/body-bank-audit.mjs >dist/physical/bank-A.json
node tools/body-bank-audit.mjs --active-control >dist/physical/bank-B.json
CADENCE=1 node tools/physical/panel.mjs dist/physical/approved.json
HOLDOUT=1 OUT=dist/physical/unseen node tools/physical/panel.mjs dist/physical/approved.json
ACTIVE=0 OUT=dist/physical/game/A node tools/physical/game.mjs
ACTIVE=1 OUT=dist/physical/game/B node tools/physical/game.mjs
node tools/build.mjs --test divina-comedia
# CHROME_BIN aponta para o executável do Chromium local.
CASE=drySeed EVERY=4 FILM=660 node tools/physical/browser.mjs
for hz in 30 60 144
do
  CASE=drySame PRESENT=$hz EVERY=60 OUT=dist/physical/cadence/$hz node tools/physical/browser.mjs
done
node tools/physical/measure.mjs
node tools/physical/compare.mjs
node tools/physical/film.mjs
node tools/physical/review.mjs
```

Para repetir as ablações, use cópias isoladas dos commits `3addce44`, `4e320770` e `bdfed70e` com suas próprias dependências do workspace. Copie apenas os adaptadores finais `episode.mjs`, `panel.mjs` e `game.mjs` para essas cópias. Rode o painel com `PAIR=B` e as visitas com `ACTIVE=1`. Reúna as saídas em `panel/B2`, `panel/B3`, `panel/B4` e nas pastas correspondentes de `game`. O comparador inclui automaticamente as ablações presentes. As versões B2 e B3 ainda não tinham a instrumentação de carga no recibo do jogo.

Os resultados consolidados estão em [results.json](results.json). O relatório e as trilhas brutas distinguem contato, pressão, erro de âncora, penetração, devolução e marcha posterior. Falhas permanecem visíveis.
