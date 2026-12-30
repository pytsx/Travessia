# Consolidação da #452

A arquitetura e os resultados originais estão preservados em 83239b5. Na primeira revisão, a decisão é a da #420. Em transferência sentada, com ambas as solas carregadas, recolhimento esgotado, captura atrasada e contato dominante entre os pés, abrir o joelho do pé com menor reação. Manter a escolha até reiniciar. A seleção F e o passo alternativo são exclusivos de pesquisa.

## Reserva prospectiva

Antes de alterar o predicado, fica fixada uma aquisição nova. Partir do checkpoint de Selva 234890, atravessar para Aqueronte 234891 com o elenco intacto e aguardar 11 atualizações adicionais após a primeira oportunidade de tiro, mantendo a mira por entrada normal. Uma Brasa no guarda 100 e recuo entre 36 e 179. Registrar o primeiro resultado mesmo sem impacto ou retorno. Não ajustar a partir dele. A pose, o relógio e as reações devem vir da partida, sem recortar a aquisição bilateral. Réplica 26/27 e reserva 22 são controles exploratórios já conhecidos.

## Paridade na sincronização com 5e3fa94

Os 35 campos de cada uma das 104 linhas B foram reproduzidos exatamente, inclusive as janelas de assistência, cargas, profundidades e falhas. Foram 18/24, 12/32 e 6/48. A perturbação de 15° da calibração continua sendo um fracasso de B. Para repetir na raiz com Node 24, executar em PowerShell.

```powershell
foreach ($split in 'reference','validation','replication') { node tools/body-campaign/matrix.mjs B $split dist/parity }
node tools/body-campaign/parity.mjs
```

## Onde o movimento parava

Cada atualização em transferência registra, antes da atuação, o par dominante, profundidade, reações normais em N, distâncias das solas em m, apoio fixo, margem de captura, atraso longitudinal, alcance e vetos de extensão. A análise usa a primeira condição falsa por atualização e, por tomada, a condição mais avançada atingida. O número de quadros bloqueados em cada teste de extensão não é aditivo. A ausência de decisão não implica que a única saída seria soltar um pé. Nove das 59 falhas sem decisão chegaram à estabilização.

| Último requisito que faltou a B | Reserva | Réplica |
|---|---:|---:|
| Recolhimento completo | 2 | 5 |
| Dois pés em contato com reação | 8 | 21 |
| Atraso longitudinal acima do alcance | 0 | 2 |
| Autocontato dominante | 4 | 4 |
| Par bota–bota, embora houvesse bota–canela | 4 | 9 |

Na réplica 26 a bota direita estava presa com 154 N contra 98 N na esquerda. A direita continuou mais carregada nas 99 oportunidades. A política mantém o bloqueio. Na 27 a esquerda passou de 237 N no quadro 460 para 181 N no 465, contra 190 N na direita. Só então o motor pôde abrir o joelho esquerdo. A estabilidade chegou em 692. O movimento preserva a duração, os limites e a assistência angular existentes.

No novo caso bota–canela, a bota presa precisa ser a mais leve, tocar o piso sem folga positiva e ter reação num apoio fixo. Ambas as solas precisam estar na faixa de 2 mm do contato, agora limitada também do lado da penetração para admitir esta manobra. O caso 22 da reserva tinha o outro pé 2,9 mm dentro do piso no primeiro bloqueio e a bota presa ainda 0,81 mm acima. A nova manobra ficou vetada durante toda a tomada. O pico de 7,700 mm foi preservado. O controle exploratório G anterior tinha alcançado 8,188 mm. Não se altera o pareamento de colisão do Rapier.

Dos 80 casos conhecidos fora da calibração, P passou de 18 para 20 estáveis com ganhos nas réplicas 24 e 27 e nenhuma perda. Houve sete liberações novas. A reserva 18/19 e as réplicas 28/29/42 chegaram à estabilização sem completar os requisitos. Nas outras 97 das 104 tomadas, toda a série de assistência e os demais resultados físicos exportados foram iguais. Nenhum aumento individual de penetração máxima, penetração na subida, autocontato dominante, erro de âncora, pico de impulso na cabeça ou demanda máxima. Estes são casos reabertos, não uma estimativa de generalização. Máximos de 23,17 e 26,02 mm continuam sendo defeitos conhecidos do conjunto reservado.

Também foram descartadas as tentativas locais de abrir o joelho oposto à bota presa e de antecipar a rolagem do tornozelo. A primeira não estabilizou nenhum dos 13 casos. A segunda aumentou em 0,805 mm a penetração na subida da réplica 27.

[Comparação individual, inclusive falhas](transferencia.csv) · [Condições decisivas e contagens](bloqueios.json). A coluna B é o controle histórico. P usa o código de produção sem injeção. Para reproduzir com as leituras completas por quadro, use um terminal sem filtros de casos.

```powershell
$env:TRANSFER_TRACE='1'
foreach ($split in 'reference','validation','replication') {
  node tools/body-campaign/matrix.mjs B $split dist/baseline
  node tools/body-campaign/matrix.mjs P $split dist/current
}
node tools/body-campaign/parity.mjs dist/baseline
node tools/body-campaign/transfer-report.mjs
```

## Mundo compartilhado e adoção pelo KCC

O host compara a geometria numérica de cada obstáculo com o último colisor aceito antes do passo. Inclui os guardas ativos que saíram do raio de entrada e os que morreram. Uma edição próxima acorda os segmentos, invalida os contatos e a autorização de transferência e reinicia a verificação de estabilidade. A edição preserva as velocidades e as juntas. O KCC também recebe os sólidos atualizados. Se houver mais de 120 sólidos necessários, o host suspende o passo e sinaliza `static-capacity` até caber a vizinhança completa. Essa pausa pode ser visível. A troca integral de campo ou personagem encerra o mundo anterior.

A sondagem do KCC é somente leitura. Para o perfil da Divina, a adoção exige apoio com impulso normal positivo em piso fixo e inclinação aceitável. Um personagem articulado vizinho não substitui o piso. A posição é aplicada após a liberação das juntas do próprio guarda. Os testes removem um pedestal com o corpo em cima, editam um obstáculo no mesmo array com dois guardas ativos, verificam a pausa por capacidade e conferem a autoridade dentro da chamada de posicionamento. A bateria de transferência foi executada novamente após essas mudanças. O diagnóstico conta apenas os quadros elegíveis antes da seleção.

## Custo de 1, 8 e 32 residentes

Windows, Intel Core Ultra 9 285H, Chrome 159.0.8154.113, ANGLE D3D11 na Intel Arc 140T. Os comandos com `--native` rejeitam o renderizador de software. A comparação com 215a4f3 usa a mesma carga de rigs em três rodadas alternadas de 360 passos. O programa reusa as transformações resolvidas e as massas dos segmentos, descarta pares separados e evita buscas sem possibilidade de melhora. Os recibos detalhados do jogo são montados sob demanda.

| Residentes | Dinâmicos | CPU de B por passo | CPU atual por passo | CPU atual por residente |
|---:|---:|---:|---:|---:|
| 1 | 1 | 0,680 ms | 0,605 ms | 0,605 ms |
| 8 | 8 | 4,350 ms | 4,071 ms | 0,509 ms |
| 32 | 8 | 6,650 ms | 7,062 ms | 0,221 ms |

CPU é a soma de ThreadTime do processo de renderização na thread principal, dividida por 1.080 passos. Inclui montar e desmontar a cena a cada rodada. Com 32 residentes, 24 continuam na animação comum e a CPU piorou 6,2%. Há variação entre as passagens. As médias de tempo de parede de oito residentes foram de 5,464 para 4,469 ms na preliminar com outros trabalhos em execução, de 4,548 para 5,187 ms na repetição isolada e de 4,348 para 4,017 ms na rodada com ThreadTime. Não há ganho consistente em todas as cargas.

Na campanha, em outro ensaio, o elenco é ampliado artificialmente em Aqueronte e os impactos são aplicados pelo sistema de efeitos. Abaixo estão 120 passos por tamanho do elenco, janela de 1152 × 728, qualidade 1. A primeira coluna de tempos vem de uma execução sem desenho. As demais vêm da execução com desenho e leitura síncrona de um pixel. As medianas não são aditivas.

| Residentes | Jogo sem desenho p50 | Jogo com desenho, só tick p50 | Envio de desenho p50 | Espera p50 | Total p50 / p95 / p99 |
|---:|---:|---:|---:|---:|---:|
| 1 | 2,6 ms | 3,4 ms | 7,9 ms | 9,2 ms | 21,0 / 27,8 / 41,2 ms |
| 8 | 16,6 ms | 18,1 ms | 13,5 ms | 9,5 ms | 40,9 / 53,5 / 61,4 ms |
| 32 | 50,0 ms | 51,8 ms | 23,3 ms | 10,9 ms | 86,7 / 110,4 / 117,5 ms |

A espera inclui driver e sincronização. O teste avança um passo fixo por desenho. Não mede FPS de apresentação, nem tempo exclusivo de GPU. A meta sustentada de 30 FPS continua sem comprovação. O limite de 120 segmentos impede que os 32 residentes tenham física dinâmica simultânea. Um mundo por cena, até 112 juntas em uso, todas liberadas no encerramento.

[Distribuições e rodadas](desempenho.json) · [Amostras em ms](tempos.json). Cada linha dos rigs contém série, quantidade, versão e tempos. Para o jogo os vetores depois da quantidade são tick, envio acumulado, espera e total. O modo sem desenho só registra tick. A passagem preliminar é opcional. Para repetir, use o Chrome do equipamento em `CHROME_BIN`, um clone com histórico e o identificador de CPU local em `BENCH_CPU`.

```powershell
$base='215a4f3ecf52cdf8e7f7267ce034215e088d0c2e'
node tools/body-campaign/cost.mjs --native --base=$base
node tools/body-campaign/cost.mjs --native --base=$base --thread
node tools/build.mjs --test --voice-fixture divina-comedia
$env:HTML='dist/test-index.html'
node tools/body-campaign/game-cost.mjs --native
node tools/body-campaign/game-cost.mjs --native --draw
node tools/body-campaign/performance.mjs $base
```
