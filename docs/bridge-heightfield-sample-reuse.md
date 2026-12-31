# Reuso das amostras de chegada na ponte

Na campanha contínua, o destino já gera uma malha nativa por faixas de
12 linhas (288×288 células), com valores obtidos da mesma autoridade de
altura usada na chegada. A preparação do controlador repetia 83.521
avaliações do campo, na ordem de colunas do Rapier, durante um callback
síncrono. A nova porta da engine guarda uma única amostra de altura
Float32 por vértice em ordem X-major; não cria uma segunda malha, um
segundo controlador ou um novo terreno.

O recibo é descartável, não um cache global: identidade do campo,
função, resolução, extensão, coordenadas da grade, deslocamento das
faixas e continuidade exata das costuras são requisitos. A campanha só
admite as duas (ou três) autoridades conhecidas da linhagem da boca da
ponte, compara todos os bits das grades e identidades de funções e
metadados antes de finalizar e antes de consumir. Em caso de alteração,
geometria não reconhecida, amostra incompleta ou recibo já consumido,
mantém a amostragem nativa original. Em descarte ou falha, libera o
recibo e os buffers; memória transitória limitada a menos de 0,8 MiB
para as grades da campanha. A física continua a usar a mesma shape,
diagonal e flags Rapier. Não modifica o solo, o save, o progresso,
inimigos, clima ou a qualidade visual.

## Checagem determinística

`node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/bridge-heightfield-reuse.test.mjs`:
- descritores completos byte a byte para os sete destinos;
- amostragem independente após troca de campo, resolução, grade
  delegada, descarte ou recibo consumido;
- rejeição de costura inconsistente, coordenada transladada, offset
  inconsistente e grade incompleta;
- seis contatos nativos e 180 ticks de marcha com o mesmo estado
  físico, sem diferença entre a amostragem original e o recibo.

## Microbenchmark causal

`node tools/benchmark-bridge-heightfield.mjs`: 35 pares alternados
(cinco por destino, mesma seed, malhas preexistentes comuns aos dois
caminhos). Medição CPU local, não FPS da Arc, não atribuição de GPU.
Um ensaio em ambiente compartilhado:

| Etapa | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|
| Criação original do controlador | 6,94 | 27,01 | 38,63 |
| Criação usando recibo já preparado | 0,61 | 3,14 | 3,62 |
| Nova coleta/validação das amostras | 1,16 | 14,16 | 16,03 |
| Total das novas etapas | 1,82 | 14,91 | 19,65 |

Economia mediana dos pares incluindo a cópia: 3,33 ms. A cópia
normalmente se distribui pelos callbacks de preparação já existentes.
Não se afirma que todos os pares ou todas as máquinas melhoram.
O teste de navegador com `BRIDGE_ARRIVAL_ONLY=1` registra os tempos
reais de preparação/adoção e o recibo consumido; a exigência
`BRIDGE_REQUIRE_REUSE=1` distingue ativação real de fallback.

## Prova nativa em composição após #478

Base `71e09661e4848adb5a25844ad8315fe76058e156`, HTML de teste
SHA-256 `1849962574198ecd48dd0dcd4bcda28d9b39b2b70ad00b116fa34ce693509907`.
Candidato de produto `d9b5ee40b5143968a78a4942e32efea2663b6ad5`,
HTML de teste SHA-256
`e6ea65f0e8f1cd1f31f84219b04a6ab49b6810f3ca744e867ea0f154d661da59`.
O complemento de documentação/fixture não altera os bytes do produto.

Quatro navegadores independentes, em ordem A1/B1/B2/A2, sem benchmarks
concorrentes: Chromium/ANGLE SwiftShader, 1024×640, q2, seeds iguais
234890/234891/234892 e checkpoint legítimo de ponte já vencida. Entrada
pelo menu e percurso com teclado confiável. Nenhuma alteração de
simulação, pose, câmera, renderer ou terreno durante a execução.
O teste começa na estação 58% da ponte; a preparação nativa já aparece
na primeira leitura após carregamento. Ele comprova o reuso pelo
controlador de produção, não mede uma nova batalha desde a entrada.

| Etapa real (CPU wall, ms) | A1 | B1 | B2 | A2 |
|---|---:|---:|---:|---:|
| Preparar física chegada | 7,30 | 1,50 | 1,60 | 8,70 |
| Copiar amostras | — | 2,80 | 2,20 | — |
| Validar amostras | — | 2,40 | 2,00 | — |
| Criar/adotar física destino | 0,30 | 0,30 | 0,30 | 0,40 |
| Total | 7,60 | 7,00 | 6,10 | 9,10 |
| Maior etapa isolada | 7,30 | 2,80 | 2,20 | 8,70 |

Mediana dos controles/candidatos: criação direta 8,00→1,55 ms, total
8,35→6,55 ms, maior etapa isolada 8,00→2,50 ms. Uma etapa isolada
não é um callback completo. A cópia inicial non-progressive desta
prova é uma única faixa de 288 linhas. A preparação progressiva N+2
usa as 24 faixas existentes de 12 linhas: a cópia precede os mesmos
colisores/yields. Validação final e criação nativa são síncronas.
A soma inclui os novos custos observados, não só a etapa favorecida.

Ambas as chegadas B confirmaram `terrainPrepared:true` (o controlador
consumiu o recibo válido, não mero pedido de reuso). Nas duas A o
campo não existe. Quatro chegadas reais ao Aqueronte em apoio, HP100,
3 derrotas de inimigos já registradas, 0 mortes próprias, zero erros
JS/GL e requisições externas. O oráculo independente compara bytes,
testemunhos de contato nativo e 180 ticks de marcha; os 33 testes
focados também preservaram a ecologia e a adoção do Jardim.

| Medida de travessia/F9 | A1 | B1 | B2 | A2 |
|---|---:|---:|---:|---:|
| Tempo simulado (s) | 11,13 | 11,07 | 11,15 | 11,05 |
| Wall software (s) | 51,36 | 52,75 | 57,29 | 57,15 |
| Quadros contabilizados | 98 | 98 | 100 | 98 |
| Wall p95 (ms) | 1199,9 | 1266,5 | 1200,0 | 1316,6 |
| Pior wall (ms) | 2016,6 | 2183,3 | 2333,3 | 2266,5 |
| Callback do pior wall (ms) | 12,5 | 8,2 | 19,5 | 14,0 |

O F9 foi exportado por teclado após a travessia. Ele reteve a adoção,
mas não a criação inicial, medida pelo port de etapas existente.
O custo global nesta máquina é dominado pela apresentação em software;
as caudas variam, não há ganho global de frame comprovado. Não
extrapolar para FPS do hardware Intel Arc ou para os stalls do driver.

Reproduzir (mesmo checkout do runner, dois HTMLs imutáveis):
```sh
BRIDGE_ARRIVAL_ONLY=1 BRIDGE_HTML=/caminho/base-test-index.html SNAP_DIR=dist/arrival-a1 node games/divina-comedia/tests/bridge-preparation-profile-browser.mjs
BRIDGE_ARRIVAL_ONLY=1 BRIDGE_REQUIRE_REUSE=1 SNAP_DIR=dist/arrival-b1 node games/divina-comedia/tests/bridge-preparation-profile-browser.mjs
```
Repetir B2/A2 em diretórios diferentes, sem outra carga. Cada execução
salva `proof.json` e `f9-native-arrival.json`. Sem
`BRIDGE_ARRIVAL_ONLY`, o runner original continua medindo a montagem
progressiva do próximo link.

**Conclusão:** elimina trabalho redundante e reduz a maior etapa
isolada da criação da física, com custo total das etapas menor nos dois
pares observados. Não resolve os grandes stalls de shader ou estabelece
economia de frame global. O ganho é uma redução localizada do trabalho
síncrono, com os guardas e fallbacks da autoridade nativa preservados.
