# Apoio ventral após impacto em marcha

[Guia do modelo](../HANDOFF.md) · [Matrizes do Studio](REPRODUCAO.md) · [Mudança isolada](https://github.com/pytsx/Travessia/commit/8ec2f025ebc40edcece65855566d54f6818c619c)

**Status** · Recuperação e volta à marcha em 2/2 trajetórias secas do protocolo de combate local. A queda até a primeira mudança de apoio continua igual nos pares observados. A água segue sem solução. A revisão é optativa e depende de avaliação visual. Nenhum arquivo da Divina faz parte da alteração.

## Resultados no jogo

Usamos a [#300](https://github.com/pytsx/Travessia/pull/300) em `bd81bb1af6922d583b0bd8824b3c188196beef47` para A. Em B, apenas [response.js](../../../engine/src/articulation/response.js) foi substituído pelo blob `68e1fc2cffd6b800e2b37eca3c9fad02239152eb`. Rodamos o teste original em Chromium offline com o combate da Divina e repetimos com observação de carga e câmera externa. O HTML normal 1.19.0 foi aberto em Modo livre → Escolher destino → Aqueronte. A captura determinística usa o build de teste da PR e a ação real do jogador. O roteiro posiciona o observador, conserva o spawn do guarda e isola os outros ataques.

| Prova | Velocidade anterior em B | Entrada Rapier | Retorno A | Retorno B | Primeira marcha B |
|---|---:|---:|---:|---:|---:|
| `drySeed`, 234898 | 2,45120 m/s | 9 | nenhum | 461 | 510 |
| `drySame`, 234891 | 2,44650 m/s | 12 | 357 | 357 | 406 |
| `drySame` mais um tick antes de disparar | 2,44651 m/s | 12 | nenhum | 445 | 494 |

Os ticks começam no zero do laço após a Brasa. Marcha exige posse KCC após a devolução e `moving > 0.1`. Em cada caso seco houve profundidade zero, 69,1 kg, 110,56 N·s, um projétil e um impacto aceito, HP 90 → 54, mana −12, recarga 0,4 s. Em B, 14 juntas na posse Rapier, zero chamadas KCC durante ela, nenhuma chamada duplicada, zero juntas no retorno e nenhuma falha de página, rede ou GL observada. O teste original de 1.000 passos passou nos dois casos secos sem instrumentação extra.

**Divergência relevante** · O relato da integração para 234891 descreve falha em t233, margem −292 mm e inclinação 1,520 rad. No Chrome local a base original já passava, com entrada em transferência t232, −305,28 mm e 1,474 rad. A revisão não acionou o novo controle nessa tomada. A variação de um tick é uma prova adicional e muda ligeiramente o vetor do impacto. Não substitui a repetição do caso original no ambiente que o registrou. Em 234898 o relato traz 2,45158 m/s e a amostra imediatamente anterior à aquisição local mede 2,45120. A falha de transferência em 344 coincide.

## O que mudou

- O Studio livre regula a passada, faz IK e usa o compositor. Na sonda M5 o KCC acelera a partir da origem rumo ao observador, com o golpe disparado por distância. No jogo a pose e a velocidade vêm do ator de combate antes da varredura, com obstáculos e o campo de colisão do capítulo. Em ambos há rig masculino, perfil calibrado, tronco dividido, duas solas e a mesma massa. A #300 conserva as dimensões do perfil mesmo com roupa, elmo e espada. As velocidades de 1,55 m/s da M2 e de cerca de 2,45 m/s do jogo não determinam sozinhas a resposta. Nesta última o impulso equivale a `J/m = 1,6 m/s`. Um golpe contrário pode deixar movimento para a frente.
- **Sem sola após a dobra** · Em 234898, a base passa 146 passos em `gather` de t198 até a entrada em `transfer` em t344. Inicia a transferência com margem −346,88 mm, inclinação 1,079 rad, 301 N nos pés e 12 N nos braços. Perde a segunda base e fica lateralizada. A tentativa termina em t648. A nova decisão surge em t262 após a flexão completa, sem sola e com pressão de mão/antebraço ou suporte baixo. O tempo de flexão de 0,78 s e a janela de busca de 0,28 s já pertenciam ao controle.
- **Captura além dos dedos** · Na variação de 234891, A e B começam a transferência em t238, margem −259,77 mm. A continua presa mesmo com ambos os pés sob carga. B reage em t344 após esgotar a correção do tronco. A condição exige excesso longitudinal sobre a meia sola com recentramento esgotado, ou uma única sola e a flexão adicional já esgotada. A margem em t444 chegou a +53,31 mm.
- **Comando** · `control.replant` cresce em 0,68 s, reduz o braço de alavanca com flexão do joelho até o limite do perfil, libera quadril com a mesma amplitude do recolhimento supino, desenrola o tornozelo rumo à orientação de apoio e coordena a abertura do tronco. Cede durante a extensão. Não há seleção por nome de personagem, força nova de translação, aumento do teto angular, mudança do passo, da admissão, da checagem de estabilidade ou do limite de 8 s. Sem apoio suficiente pode falhar. A assistência angular externa que já existia continua mensurável.
- **Controle causal** · Na reprodução física da pose de entrada foram comparadas alterações individuais. Apenas aumentar flexão de joelho ou abrir quadril ainda deixava a segunda pose sem controle estável. Desenrolar só o tornozelo derrubou a primeira. O ajuste combinado estabilizou as duas. Esse diagnóstico é local à dupla de estados. O teste de regressão reproduz a política final na posse Rapier, enquanto o teste da PR comprova a devolução no jogo.

### Progressão observada na seed 234898

| Passo B | Estado | Braços N | Pés N | Margem mm |
|---:|---|---:|---:|---:|
| 262 | Reavaliar o recolhimento | 110 aprox. | 0 | Sem base de pés |
| 330 | Pressão do antebraço | 532 aprox. | 0 | Sem base de pés |
| 334 | Transferência | 32 | 896 | −256,96 |
| 376 | Extensão | 0 | 645 | +33,26 |
| 460 | Estável sob Rapier | 0 | 679 | +54,67 |
| 461 | KCC aceitou o deslocamento | — | — | — |

A carga é reação vertical média do passo. Para instrumentar a #300, acrescente `reactions:model.frame?.reactions` à leitura `last` do piloto na cópia de observação. Para cada reação do segmento com um ponto de `contactRows` de mesmo id e `signed <= .002`, acumule `ns × 60` uma vez. Some mãos e antebraços na coluna de braços e as duas solas na de pés. Evite somar por vértice ou usar proximidade como carga. Registre `center`, `velocity`, `margin`, `tilt`, `control`, `joints`, `owner`, `kcc` e `depth` a cada tick. Os picos de `assistNm` foram iguais em A/B, 255,822 N·m em 234898 e 247,535 N·m em 234891 original.

O vídeo **Travessia-Transferencia-AB.mp4** mostra 234898 a 1×, a partir de 8,8 s o segundo ângulo a 0,5×, em 17,9 s a variação de 234891 e em 26,4 s o controle original. Saída a 15 quadros/s, um quadro a cada quatro passos em velocidade normal e a cada dois em lenta. A câmera é igual dentro de cada par. Amarelo indica centro de massa e verde, pontos de segmentos carregados na lenta. A capa esconde parte dos membros e o equipamento acompanha a pose. A renderização não atesta ausência de interseção com tecido e adereços. A pose inicial de queda e o gesto de pressionar o solo foram preservados. Conferir a rotação na saída do chão antes da aprovação.

## Repetir

Na branch desta revisão, use o ambiente da [ficha](REPRODUCAO.md) e execute na raiz.

```sh
node --import ./tools/test-physics.mjs --test tests/articulated-replant.test.mjs
npm test
node tools/body-response-cost.mjs --free
```

A [entrada física](../../../tests/fixtures/impact-stance.json) registra matrizes do pai, transformações locais, impulsos, velocidades, geometria, perfil e somente as referências aceitas até a perda de apoio. Não há pose de queda ou de chegada armazenada. O [teste](../../../tests/articulated-replant.test.mjs) usa Rapier real e termina em `controlled` antes de liberar a posse. Não é uma repetição do jogo inteiro. No Node local com A as duas tentativas expiraram. Com B os estados controlados foram observados em 439 e 460 respectivamente para 234891 e 234898. O primeiro replay físico diverge do navegador antes da transferência. Repetir os dois ambientes.

Para o A/B do jogo, use uma cópia limpa e isolada da #300. Execute a [receita de combate](../HANDOFF.md#combate-real) em A. Para B, na mesma cópia descartável e com o diretório de saída de A preservado, aplique somente o arquivo do controlador. O SHA abaixo é o commit de código sobre a documentação. Defina `CHROME_BIN` como na ficha.

```powershell
git fetch origin codex/procedural-body-handoff
git restore --source=8ec2f025ebc40edcece65855566d54f6818c619c --worktree -- engine/src/articulation/response.js
git hash-object engine/src/articulation/response.js
node tools/build.mjs --test --voice-fixture divina-comedia
$env:DIZIMO_PILOT_ONLY='1'
foreach ($case in 'drySame','drySeed','wet') {
  $env:DIZIMO_CASE=$case
  $env:SNAP_DIR="dist/revisao-$case"
  node games/divina-comedia/tests/dizimo-brasa-browser.mjs
}
```

Para variar a fase, mantenha os 16 passos iniciais de `dizimo-brasa-browser.mjs`. No bloco `launch` troque somente a contagem de 4 para 5 ou 3 antes de `g.action('primary')` e use diretórios novos. A filmagem foi separada da execução de aceite. Em paridade de câmera, use campo vertical de 54° e tela 760 × 650. Para o primeiro plano de 234898, câmera (−3,18, 2,22, 9,74) mirando (−6,23, 1,30, 10,68). No detalhe, câmera (−7,55, 2,18, 13,60) mirando (−6,35, 1,39, 10,84). Para 234891, câmera (−4,40, 2,07, 9,02) mirando (−6,98, 1,17, 7,89).

## Cobertura e pendências

- 972/972 testes locais, incluindo as duas novas regressões. 53/53 focados. Build e `body-npc-browser.mjs --live` concluídos, com salvar, reabrir e exportar. M1 8/8, M2 6/6 e M3 8/8. Resumos de todas as 46 tomadas e JSONL Max idênticos aos da base auditada. M5 seca retornou em 505, 555 e 567, antes 505, 555 e 581.
- Node 24.16.0, um ator, 19.326 passos. p50/p95/p99 de 0,313/0,810/1,271 ms. Na subida 0,598/1,192/1,492 ms. Pico de 15 corpos e 14 juntas, 24 descartes sem resíduos. No teste nativo B, percentis de `stepMs` 2,3/4,4/21,6 ms em `drySame` e 2,3/4,2/18,7 ms em `drySeed`. Processo e carga variam. O p99 excedeu 16,67 ms nas duas execuções de navegador. Não inferir orçamento total nem FPS de GPU.
- **Água em aberto** · Na prova `wet` com B, profundidade acima de 8 cm em t72, máxima de 0,698 m. Sem retorno em 999, 14 juntas ainda em uso, falha esperada na asserção de retorno. Na variação com um passo a menos de preparação em 234891 o caminho também entrou na água em t54. Na tentativa de adoção havia 0,662 m. A e B chegaram a `controlled` em 466 e o host recusou a varredura nos passos 467 e 468. O teste de exclusividade acusa chamadas KCC nesses dois passos com dono Rapier. Nenhuma adoção foi confirmada. Investigar no host como diferenciar a consulta de adoção de um deslocamento aplicado, sem enfraquecer o teste. Não usar esses casos para aprovar suporte aquático.
