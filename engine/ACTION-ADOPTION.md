# Adoção opcional e medições de ações v1

Base dd376d18f8d9a82cd722ce425d69034daa1534c9. Pilotos e comparador são
opt-in. Consulte [inventário e contrato](ACTION-COMPOSITION.md) e
[ensaio neutro](../tools/actions/README.md).

## Migração proposta

1. Revisar contrato (#207), depois instâncias e adaptadores (#208), pilotos
   (#210) e por último este comparador. Os deltas estão empilhados. Ao integrar
   uma base, conferir o novo alvo da seguinte e validar novamente o SHA resultante.
2. Testar em modo sombra somente de apresentação. Limitar a Brasa paga. O jogo
   deve mapear a borda aceita a uma única instância. Na emissão revalidar no
   mesmo ponto de Game.tick e chamar castGift uma única vez. Manter o caminho de
   ritual e releaseRankGift separados. Não aplicar uma segunda câmera ou áudio.
3. Habilitar a substituição somente em outra PR após validar os casos abaixo.
   Tratar rearmamento por slot, pausa, foco e retarget pelo controle do jogo.
   O custo, os ranks e o alcance continuam nos registros da Divina.
4. Para o Studio, consumir o subpath actions com a biblioteca do ator e entrada
   do controle do editor. Editar somente plan.recipe. Na prévia excluir host,
   salvar apenas JSON e aplicar A/B em dois atores reservados do mesmo perfil.
   Encaminhar a autoria detalhada de dedos à ferramenta #185 e corpo a #184.
   Não expor operações do host no registro de preview. Usar identidade de visita
   nova e registro idempotente no host em cada sessão física.

## Comparador da Divina

Os arquivos brasa-tap.json e brasa-hold.json em games/divina-comedia/examples
são receitas de dados. No ensaio neutro abra o JSON após selecionar Disparo
direto ou Carregar respectivamente. O host neutro conserva a própria autoridade
e seus efeitos. No teste da Divina, A e B são Game reais com a mesma seed,
95 passos, alvo e entrada inclusive movimento de mira no tick 51. A usa o
caminho padrão, B insere a instância exclusivamente no teste. A instrumentação
de Loadout.hold conserva seu retorno como fato de autorização e suprime a
chamada duplicada do ramo original. O diretor consome o marcador nessa janela,
ainda antes de atualizar a mira. A resolução completa permanece em castGift.
A máscara do corpo, gesto, rosto e VFX são avaliados em um rig separado,
sem controlar o ator físico. O ensaio de campanha mantém o feedback de áudio
do jogo. No laboratório o áudio independente é medido com Web Audio.

Foram 15 pares, sete por variante (ranks 1–3, parede, derrota, sem mana e em
recarga) mais uma interrupção do secundário. Em cada passo são comparados
mana, cooldown, disparos, posição e velocidade, dano, vida útil, alvo, HP,
estado do jogador, mira efetiva, impactos e progressão. Os perfis serializados
também devem coincidir. A emissão paga ocorre em 0 ou 51, ou nunca nos casos
negados. Parede barra o contato, sem devolver o custo de um disparo legítimo.

**Limites.** O comparador não prova identidade visual com a coreografia de
cada rank ou a mixagem final. Os intervalos gráficos de 0,33 s e 0,64 × 0,73 s
foram arredondados para cima para 20 e 29 ticks na receita. Os temporizadores
do jogo não mudam. Não foram substituídas a lógica de rituais, a carga que
fica elegível no meio de uma pressão mantida, as variantes de maestria ou a
troca de slot durante recuperação. Reabertura de receita só pode gerar prévia.
Os testes de perfil comparam os dados serializáveis em memória, sem gravar
saves pessoais. Não migrar o runtime antes de revisar esses limites.

## Medidas locais

Linux, Node 24.24.0, AMD EPYC 9V74, 9 CPUs lógicas disponíveis, máquina compartilhada
com Chromium/SwiftShader. Medição de tempo decorrido com performance.now em ms.
P50 / p95. O benchmark não inclui renderização, áudio nem física.

| Instâncias | Compilar por receita | Tick médio por instância no lote | Pico de partículas | Heap KiB antes / preparado / ativo / após dispose |
|---:|---:|---:|---:|---:|
| 1 | 0,2842 / 6,5125 | 0,2407 / 0,7186 | 26 | 22383 / 24131 / 24970 / 25637 |
| 10 | 0,1642 / 3,6292 | 0,3124 / 1,3047 | 260 | 25632 / 29819 / 30699 / 26911 |
| 50 | 0,3001 / 3,6458 | 0,2788 / 0,9626 | 1300 | 25244 / 47916 / 50208 / 29006 |

Em todos os lotes, zero reservas, efeitos, partículas e instâncias após cancelar
e concluir a saída. O heap residual inclui caches e referências do benchmark.
Com 50 atores o p95 do lote chega a 48,13 ms. O teto de admissão não é uma
recomendação de carga por quadro. Medir novamente com LOD e hardware de destino.

A prova offline em Chromium mediu até 21 chamadas de desenho por vista,
26 partículas por efeito e 2 vozes simultâneas para as duas vistas.
Os controles de prévia e reabertura produziram zero pedidos físicos. Descarte
e bloqueio foram inspecionados também nas opções parede, negação e distância.
A gravação usa a UI de produção, sem interface de teste no HTML.

## Reprodução independente

Além dos comandos no README do ensaio, na raiz com Node 24 e Chrome local

```sh
npm ci
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/action-adoption.test.mjs
npm test
npm run build
node tools/build.mjs --test
node tools/build-studio.mjs --test
sha256sum dist/{index,studio,titanic,test-index,test-studio,test-titanic}.html
CHROME_BIN=/caminho/para/chrome npm run e2e
```

Executar os mesmos builds em uma segunda árvore da base com o mesmo Node e
lockfile. As seis saídas foram idênticas byte a byte no comparativo local.
A CI padrão de pull request executa os testes comuns e da Divina, build
da Divina e Chrome Windows. A opção full_suite também cobre Titanic e Studio.
