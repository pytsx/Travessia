# Corpo inteiro · transferência de peso, passada e impactos

Piloto optativo. A referência é a #287 (`035bebefe9`, com a queda da #284). A atualização de base `2d6b729b96` incorporou a main sem trocar o controlador. O relatório de 32 casos e as oito saídas do script original foram idênticos byte a byte após essa sincronização. O catálogo da #274, a cena da Divina e as autorizações de combate permanecem fora desta revisão.

## O que observar

| Comparação com a #287 | Momento para pausar |
| --- | --- |
| [Costas, perfil e frente](Travessia-Retomada-AB.mp4) · [transferência a 0,5×](Travessia-Retomada-Lenta.mp4) | No passo 432, A estica os joelhos ainda sentado. Em B a pelve sai do chão, os calcanhares estão sob o corpo e o tronco avança antes de se abrir. |
| [Dois impulsos oblíquos, 1× e 0,5×](Travessia-Obliqua-AB.mp4) | Compare o eixo da pelve na saída do repouso e a nova base no passo 480. |
| [Marcha, parada, curva e escada](Travessia-Passada-AB.mp4) · [marcha a 0,5×](Travessia-Passada-Lenta.mp4) | Na curva, passo 145, a perna em voo atravessa a outra em A. B abre a trajetória enquanto o pé carregado fica no chão. Em perfil, observe quando o calcanhar descola e o braço contrário avança. |

As imagens vêm de `bodyStage` no Chromium, com o mesmo documento, malha, luz, câmera e passo de 1/60 s em A e B. A captura verifica o índice físico e a montagem compara os documentos e matrizes de câmera. O vídeo a 30 fps mostra um quadro a cada dois passos em 1× e cada passo em 0,5×, sem interpolação. No trecho lento, o centro de massa aparece em dourado e os contatos em verde. As margens são de captura durante a dinâmica e da projeção do centro sobre a base no KCC. Uma margem instantânea negativa em apoio único durante a passada pode anteceder o próximo apoio.

## Por que a recuperação de costas parava

No plano, dois pés em contato e uma breve retirada da pelve do chão bastavam, após 0,69 s de transferência, para iniciar a extensão se a inclinação e a velocidade estivessem no intervalo. A massa ainda vinha atrás dos calcanhares. Abrir as articulações nesse momento empurrava os pés para longe. A rotina atingia a estabilização sem ter saído da postura sentada e consumia o restante dos oito segundos.

A primeira diferença nos registros A/B dos casos de costas no plano ocorreu nos passos 370 e 336, já na transferência. A queda, a acomodação e a preparação anteriores coincidem nas variáveis gravadas.

| Costas no plano | Início de extensão e margem A | Início de extensão e margem B | Pior margem na extensão A → B | KCC em B |
| --- | --- | --- | --- | --- |
| 100 + 35 N·s | 370 · −225 mm | 405 · −65 mm | −672 → −290 mm | 525 |
| 172,75 + 107,96875 N·s | 336 · −214 mm | 363 · −71 mm | −616 → −294 mm | 483 |

Em `contactResponse.rise`, a posição prevista é `centro + velocidade × sqrt(altura sobre pressão / gravidade)`. Projetamos o erro relativo à pressão na direção da subida. A transição exige também que o atraso longitudinal caiba no alcance da sola. Essa verificação orientada pode passar ainda com margem negativa no plano completo. Só o teste de estabilidade posterior autoriza o retorno.

* As mãos e antebraços apoiam a preparação. A etapa de pressão precede a flexão, a transferência e a extensão. Ao começar a estender, ainda se exigem as duas solas carregadas, ausência de apoio baixo, inclinação abaixo de 1,05 rad e velocidade abaixo de 0,8 m/s na escala nativa. Perder carga suspende o avanço da extensão quando não há pé ou quando o apoio baixo reaparece.
* Se a transferência de costas estagnar por mais de 1,4 s com a captura atrás do alcance, o controle recruta flexão de joelho e tornozelo e libera o quadril ao longo de 0,48 s. O recolhimento cede no primeiro terço da extensão. Em decúbito ventral, passar à frente das pontas admite flexão adicional de quadril e tornozelo. Essas respostas usam os motores e os limites da anatomia. A tentativa continua no relógio original.
* Quando a rotação de costas excede os cones dos joelhos, o eixo de pressão acompanha o eixo transversal da pelve em repouso, reservando parte da rotação para a direção inicial. Nenhum giro instantâneo do personagem. O KCC permanece suspenso enquanto o Rapier tem autoridade.
* Mantivemos a proteção, o amortecimento ao tocar, o relaxamento e os ganhos da queda. A assistência angular externa existente requer alavancas ativas e respeita o menor teto entre orçamento articular, limite postural e 45% de peso × altura da raiz, com recrutamento progressivo. A divisão continua em 55% na raiz e 45% no tórax. O pico em extensão nos dois casos acima foi de 226,78 N·m em A e B. Continua uma recuperação assistida. Não há força translacional nova.
* O Rapier exige 12 passos consecutivos com apoio, margem ≥ −20 mm na escala nativa, inclinação < 0,18 rad, velocidade < 0,16 m/s e rotação < 2,5 rad/s. O passo seguinte entrega ao KCC. A verificação de espaço, a recusa de recuperação e o limite de oito segundos continuam ativos.

### Matriz original

O [script recebido](../../../tools/Max-matriz-recuperacao-8-casos.mjs) usa `actor()`, a malha masculina nativa, 69,1 kg, perfil ajustado, orientação inicial zero e 1.000 passos. Entradas nos passos 40 e 140, sem movimento. Cada retorno de B consumiu os dois eventos uma vez. Consulte [saída A](matriz-287.jsonl) e [saída B](matriz-revisao.jsonl).

| Terreno e direção local | 100 + 35 N·s · A → B | 172,75 + 107,96875 N·s · A → B |
| --- | --- | --- |
| Plano · 0° | 414 → 414 | 408 → 408 |
| Plano · 180° | expirou em 735 → 525 | expirou em 701 → 483 |
| Rampa +10° em X · 0° | 461 → 461 | 419 → 419 |
| Rampa +10° em X · 180° | 481 → 481 | 492 → 492 |

Nos dois reimpactos precoces de costas (passos 1 e 11), o teste exige o recolhimento adicional. Nos azimutes oblíquos fornecidos, calculados com `atan2(x,z)` e heading zero, A falhou no plano e a 10°. B retornou em 550, 549, 574, 570, 572 e 522 para 0°, 2°, 3°, 4°, 5° e 10°. As quatro rampas intermediárias são variantes da superfície do host de teste. Esses ensaios isolam os vetores. A validação em Aqueronte com armadura, deslocamentos e combate pertence à frente do Guarda Dízimo.

## Passada, autocolisão e reação local

O ciclo da referência e o planejador de apoios podiam divergir. A projeção reta da passada cortava o interior da curva e herdava a abertura inicial da bota. Com os dois destinos de tornozelo já fixados, o ajuste do plano dos joelhos da #258 ficava sem alcance. A trava de tornozelo também deixava escorregar o calcanhar com pesos mistos de canela e pé.

1. A fase de apoio informa a referência e evita um segundo posicionamento dos pés. A duração depende de comprimento do membro, velocidade e giro. O planejador antecipa o meio do apoio, integra a curva, inclui frenagem e testa as bordas do piso. Só a perna sem carga muda a orientação de pouso. A separação usa os raios das canelas já ajustados à anatomia.
2. A velocidade residual do centro em relação ao KCC orienta o próximo pouso. O avanço entre os tornozelos e a perna carregada orientam rotação e inclinação da pelve. A reserva de flexão, a contrarrotação do tronco e o balanço das mãos livres usam essa fase. Mantêm-se os gestos autorais quando há uma ação na faixa.
3. O IK nativo ajusta o contato entre calcanhar e ponta conforme a geometria da sola. Até duas correções tangenciais no mesmo IK acompanham o vértice material carregado. O resolvedor #258 recebe os cones anatômicos e as extremidades livres. Não se ampliaram os volumes.
4. Para um impulso horizontal que cabe no apoio previsto, o KCC recebe uma vez a variação de velocidade por massa. O braço de alavanca do impacto gera uma resposta angular local criticamente amortecida da referência, limitada pela inércia, geometria e orçamento da junta. O tronco segue o ombro com um passo de atraso. Até oito contribuições coexistem. Essa resposta de baixo custo aproxima a reação. Em dinâmica, o mesmo evento usa o ponto anatômico no corpo do tórax do Rapier. Os reimpactos reutilizam a mesma articulação.

O ensaio `shoulder` aplica 8 N·s parado e 12 N·s em marcha sem alocar o corpo articulado. Em `cascade`, 95 N·s na pelve e 22 e 18 N·s nos ombros nos passos 40, 68 e 78 devolvem a autoridade no 371. Retirar o último impulso mantém a trajetória anterior ao 78 e muda a posição da cabeça no 140 em mais de 15 mm.

### O que foi medido

[Casos de referência](contato-287.json) · [Casos da revisão](contato-revisao.json). As primeiras 11 rotas têm as mesmas entradas. A duração sob KCC varia porque a rota com impacto na curva voltou no passo 683 em A e 698 em B. O limiar para contar sobreposição é 0,01 mm entre volumes de coxa e canela da #258, após a resolução.

| Grandeza | #287 | Revisão |
| --- | ---: | ---: |
| Passos KCC com sobreposição nas 11 rotas | 1.016 de 5.039 | 0 de 5.024 |
| Pico em zigue-zague | 146,935 mm | 0 mm |
| Maior sequência nas 11 rotas | 48 passos, 800 ms | 0 |
| Passos sem sola carregada nessas rotas KCC | 0 | 0 |
| Deslizamento p99 por passo na reta | 0,047 mm | 0,008 mm |
| Deslizamento p99 por passo na escada com giro | 0,056 mm | 0,008 mm |
| Braço e pé opostos à frente na reta | 69 de 120 | 122 de 125 |

O deslizamento é o deslocamento tangencial do mesmo vértice mais baixo, no mesmo piso, enquanto permanece a menos de 4 mm dele. Exclui a troca de ponto no rolamento. A oposição compara mãos e pés com separação longitudinal dos pés acima de 20 cm entre os passos 60 e 214. Na revisão, o limite do plano dos joelhos medido foi 0,22 rad. Na escada com giro, o máximo de separação vertical da pele carregada caiu de 8,317 para 5,716 mm. Também não houve cruzamento medido nas quatro rotas a 0,62 e 1,55 m/s no plano e nos degraus.

**Limites observados.** A janela de marcha não inclui todas as poses de repouso ou de transferência. Na matriz, a sobreposição das aproximações da #258 chegou a 5,064 mm no KCC e 29,514 mm durante a dinâmica. No ensaio precoce chegou a 39,486 mm em B, contra 33,124 mm em A. A profundidade máxima dos contatos nativos do Rapier na matriz foi 20,462 mm em ambas, na queda frontal forte no plano. Essa grandeza inclui pares internos e externos. Nenhuma das duas medidas prova a distância exata entre triângulos da pele. No oblíquo plano, a margem de captura foi +32 mm antes da troca. No primeiro passo do KCC a nova base ainda tinha só um pé e margem projetada de −96 mm. No 571 eram dois apoios e +42 mm. A tomada livre do editor com 100 N·s no ombro esquerdo sobre degraus ainda estava em recuperação no passo 1.000.

## Contratos e operação

Em **Corpo inteiro → NPC físico → Controle livre**, escolha terreno, ritmo, alvo, força e ângulo. W/S avançam e recuam, A/D giram e Espaço aplica o impulso. Surpresa grava os valores sorteados. Voltar no tempo e intervir substitui apenas o trecho futuro. Salve no projeto, reabra e use **Exportar NPC em HTML**. O ensaio offline cobre teclado, desfazer, reabertura e igualdade dos indicadores do Studio e player.

* Mesmo documento v1. Em `commands`, `speed` opcional mantém o último ritmo (0,55 a 1,55 m/s, padrão 1,12). `site` apenas junto de `force` e `angle` aceita `pelvis` (padrão), `chest`, `shoulder_l` ou `shoulder_r`. Os campos antigos continuam válidos. Leitores antigos com validação estrita precisam da atualização para consumir os novos campos. Mantêm-se 192 comandos e um impulso por passo.
* `createIntentBody` acrescenta `loadGait` e `freeHands`, ambos desligados por padrão. O Studio habilita a passada no controle livre e libera as mãos só em faixas de repouso. `impact.anchor` opcional identifica o segmento do ponto dentro da cadeia de proteção do tórax e exclui `point` explícito. A referência é amostrada antes de resolver a posição do impacto. O host continua autorizando os eventos. O ajuste de recuperação atua na estratégia compartilhada de contato. Nenhuma ativação nova em jogos.
* `previewHost(spec,{slopeDegrees})` parametriza ensaios de CPU. A rampa salva continua a 10°. A física permanece em um passo compartilhado. O nível distante dispensa leitura da sola e articulação detalhada.

## Custo e reprodução

[CPU A](cpu-287.json) · [CPU B](cpu-revisao.json). Um personagem no Node v24.16.0, Core Ultra 9 285H, um aquecimento e três rodadas, 19.326 passos por versão. Tempos em ms por passo.

| Recorte | p50 | p95 | p99 | Máximo |
| --- | ---: | ---: | ---: | ---: |
| Todos A | 0,359 | 1,120 | 1,511 | 8,804 |
| Todos B | 0,602 | 1,251 | 1,694 | 6,135 |
| Caminhada A | 0,159 | 0,467 | 0,750 | 3,317 |
| Caminhada B | 0,473 | 0,873 | 1,298 | 4,845 |

O custo da marcha aumentou com o acompanhamento da pele e os refinamentos do IK e da autocolisão. Nenhuma amostra ultrapassou 16,67 ms. Pico de 15 corpos e 14 juntas, 24 descartes e zero corpos ou juntas residuais por versão. Não há medição de FPS de GPU, orçamento de jogo completo ou prova de escala nesta revisão. A suíte local sincronizada passou em 931 testes.

Com dependências do projeto instaladas, execute na raiz. Para o A, use uma cópia da #287 e copie para o seu diretório `tools` apenas o script da matriz e o observador `body-load-audit.mjs`, acrescentando `--base` ao fim do comando do observador. Os arquivos JSONL de cada tomada registram autoridade, estado, eventos, contatos, centro e margem em mm, velocidade em m/s, profundidade, assistência em N·m e os vetores `[id,K,D,esforço]`. K e D são ganhos solicitados. O esforço estimado do PD não mede nem garante o torque efetivo do solver. A assistência angular é contabilizada separadamente.

```sh
node tools/Max-matriz-recuperacao-8-casos.mjs
node tools/body-load-audit.mjs dist/ticks
node tools/body-response-cost.mjs --free
node tools/body-npc-sampling.mjs --push --free
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/build-studio.mjs
node tools/body-npc-browser.mjs --live
```

Para captura defina `CHROME_BIN`, disponibilize FFmpeg e indique o checkout A como primeiro argumento. O capturador usa os módulos de cada checkout.

```sh
node tools/body-motion-capture.mjs ../base287 dist/abA flat-side:0:194:1 flat-front:0:194:1 flat-turn:68:238:1 steps-side:0:376:2 flat-sit:0:550:1 flat-heavy:150:520:2 flat-oblique:0:590:1
node tools/body-motion-capture.mjs . dist/abB flat-side:0:194:1 flat-front:0:194:1 flat-turn:68:238:1 steps-side:0:376:2 flat-sit:0:550:1 flat-heavy:150:520:2 flat-oblique:0:590:1
node tools/body-motion-film.mjs dist/abA dist/abB dist/films --rise --gait --oblique
```

### Referências de projeto

[SIMBICON](https://www.cs.ubc.ca/~van/papers/simbicon.htm) motivou separar estado de apoio e realimentação de velocidade. [Physics Driven Animation](https://dev.epicgames.com/documentation/en-us/unreal-engine/physics-driven-animation-in-unreal-engine) orientou a distinção entre referência e corpo sob impacto. [Soft Contacts](https://sites.cc.gatech.edu/graphics/projects/Sumit/homepage/projects/softcontacts/index.html) orientou a observação da acomodação da sola. [DeepMimic](https://arxiv.org/abs/1804.02717) e [MaskedMimic](https://research.nvidia.com/labs/par/maskedmimic/) serviram para discutir intenção parcial e liberdade dos demais membros. O piloto usa o controlador determinístico existente, sem treino, novos clipes ou dependências.
