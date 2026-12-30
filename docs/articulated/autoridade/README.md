# Autoridade física do Dízimo

**Aceite bloqueado.** O relógio fixo e a origem da reação passaram em provas independentes. A subida contínua excedeu 4 mm, a tomada de +11 terminou no chão e a reserva de +19 atingiu o guarda sem adquirir o corpo. A opção **Corpo físico dos Dízimos** continua desligada por padrão.

[Vídeo contínuo](Selva-Aqueronte.mp4) · [Resultados e primeiros desvios](provas.json) · [Telemetria a 60 Hz](telemetria.csv.gz) · [Contatos por sola](solas.csv.gz) · [Comparação por cadência](cadencias.json) · [Travessia por tick](travessia.json.gz)

## Dois relógios e uma única pose de entrada

O guarda nasce no tick global 3.292. No primeiro passo, a cápsula ainda está bloqueada para o piloto. Antes da correção, uma passagem pelo desenho podia avançar a animação da marcha, enquanto um guarda fora da tela continuava sem essa amostra. A aquisição herdava o tempo acumulado pelo desenho. Na primeira ativação física observável, no tick 3.293, a tomada esparsa chegava com 3,133 s e a filmagem com 0 s. O estado das solas também era diferente. Os respectivos picos na subida eram 3,820 e 10,351 mm.

Agora o elenco guarda a pose anterior antes do movimento. Se o piloto não amostrou o guarda naquele passo, o elenco amostra o resultado do movimento no fim do tick. A referência de passada começa na primeira posição resolvida pelo KCC. Um slot reciclado reinicia o histórico. Desenhar interpola somente as matrizes locais, com a fração restante do acumulador de física. As transformações usadas pelo próximo passo e pela aquisição ficam preservadas.

Na tomada atual há uma amostra de 1/60 s no nascimento e outra na primeira ativação. A pose de entrada tem relógio de 1,150 s. O impacto é adquirido no tick 3.361, ou `t=17`. A trilha começa no checkpoint de saída da Selva e passa pela ponte com o jogo, jogador e câmera da campanha. O combate anterior ao checkpoint fica fora da prova.

| Desenho | Chamadas de desenho | Ticks físicos | Poses do guarda | Primeiro desvio em relação a 30 FPS |
|---|---:|---:|---:|---|
| 30 FPS | 2.181 | 4.363 | 1.072 | Referência |
| 60 FPS | 4.363 | 4.363 | 1.072 | Nenhum |
| 120 FPS | 8.727 | 4.363 | 1.072 | Nenhum |
| Irregular, com troca de câmera | 3.031 | 4.363 | 1.072 | Nenhum |

As cadências são agendadas em unidades de 1/600 s e passam pelo desenhador real. Medem independência do desenho, sem estimar desempenho da GPU. A comparação inclui entradas, jogador, capítulo, pose de todo o esqueleto, velocidades lineares e angulares, juntas e contatos do passo nativo. O teste captura os 15 corpos antes de aplicar o impacto. Compara os dados de aquisição diretamente e usa SHA-256 para comparar os vetores grandes em cada tick. Os controles são locais à mesma máquina e versão de Rapier.

## Origem da carga

O teste nativo coloca uma superfície horizontal a 1 mm da sola e uma inclinada a 45° em compressão. O predicado antigo aceitava o ponto horizontal sem carga e a reação da face inclinada porque ambos tinham o mesmo pé. O ensaio reproduz a falha com dois colisores e também com dois triângulos de subformas distintas no mesmo colisor.

O índice do contato geométrico identifica a distância assinada e o impulso positivo da própria reação, junto do colisor, subforma, feição e normal do mesmo manifold. A distância do solver é um veto adicional no manifold. O solver e a geometria têm índices independentes. A remoção do obstáculo invalida a prova de apoio. Os testes de controle usam degrau de 417 mm e plano a 22,5°.

A reação durante a flexão conserva o piso de normal vertical de 0,55 já usado na coleta do Rapier. Para autorizar a entrega ao KCC a própria face fixa com carga deve atingir 0,8, respeitar a distância de contato de 2 mm e continuar presente. Na auditoria intermediária o uso de 0,8 também nos motores eliminou a reação da quina direita no tick 526 de `ledge-132-180-100` (normal vertical 0,641610 e impulso 1,000305 N·s). O primeiro desvio de velocidade foi em 527. A separação entre compressão e piso preserva a reação sem autorizar a adoção pela quina.

## Campanha no jogo

Os ticks `t` começam em zero na primeira atualização após o disparo. Um tick vale 1/60 s. Na rota contínua, o tick global é `3.344 + t`. O pico abaixo é a maior penetração informada pelo solver enquanto o estado era `rising`, inclusive entre partes do próprio corpo. O limite é aplicado ao valor em metros antes de arredondar.

| Tomada | Pico B (mm) | Pico atual (mm) | Primeiro excesso atual | Adoção B → atual | Patrulha atual em movimento | Resultado atual |
|---|---:|---:|---:|---|---:|---|
| Selva → Aqueronte, contínua | 10,351 | 5,283 | 375 | 665 → 648 | 352 | Excesso |
| Mesma rota, desenho esparso | 3,820 | 5,283 | 375 | 671 → 648 | 352 | Excesso |
| Impacto +11 | 1,992 | 2,075 | — | — → — | 0 | Sem retorno |
| Reserva +19 | — | — | — | — → — | 0 | Sem aquisição |
| Sem recuo | 3,820 | 5,283 | 375 | — → 648 | 0 | Morte no tick da adoção |
| Frontal | 4,485 | 2,872 | — | 356 → — | 0 | Sem retorno |
| Lateral | 5,101 | 5,046 | 389 | 460 → 494 | 285 | Excesso |
| Degrau | 4,878 | 6,481 | 246 | 456 → — | 0 | Excesso e morte |
| Dois frontais | 3,869 | 4,691 | 261 | — → 340 | 660 | Excesso |
| Dois laterais | 4,025 | 4,525 | 363 | 503 → 394 | 385 | Excesso |
| Borda | 6,228 | 4,662 | 409 | 485 → 525 | 475 | Excesso |

**Travessia com recuo.** A Brasa foi paga com 12 de mana. O primeiro impacto produziu 36 de dano e 110,56 N·s. O guarda entrou em queda em 22, iniciou a subida em 255 e transferiu peso em 327. O primeiro excesso foi em 375 entre `calf_l` e `calf_r` (4,101515 mm). O máximo veio em 383 entre `foot_l` e `foot_r` (5,283470 mm). Ambos antecedem a escolha do pé em 435. A extensão começou em 569. No tick 647 houve controle com 14 juntas e reações verticais de 506,29 N à esquerda e 186,08 N à direita. O KCC assumiu em 648, com zero juntas. A patrulha em movimento voltou em 668 e continuou até 1.019. A execução esparsa repetiu os mesmos estados. O pico contínuo caiu 48,96% frente a B, enquanto o esparso ficou 1,463 mm maior.

**Localização da divergência.** Na rota principal a velocidade de entrada coincidia com B, mas as articulações de entrada diferiam. O primeiro desvio de posição e velocidade resolvida apareceu em 17 (global 3.361). Com +11 apareceu em 13 (global 3.368). A comparação com B e a comparação entre cadências atuais respondem a perguntas diferentes. O segundo teste não encontrou um primeiro tick divergente.

**Impacto +11.** Subida em 155, transferência em 227, sem extensão. Nas [406 avaliações de 228 a 633](transferencia.json.gz) a projeção do centro de massa em movimento permaneceu fora do alcance longitudinal em todas. Na decisão de liberar a perna, o primeiro requisito ausente foi o recolhimento em 67 avaliações, carga bilateral em 26 e autocontato dominante em 313. O tempo da subida acabou em 634. Voltou ao repouso em 709 e terminou com 14 juntas. A leitura instrumentada reproduziu os 1.020 estados da primeira execução.

**Reserva +19.** O [protocolo](reserva.json) foi fixado antes da mudança física, com as duas sementes, os aliados e a janela de recuo originais. A [primeira execução](reserva-inicial.json) ficou na amostra. A [releitura](entrada.json) localizou a preparação de ataque em 9 (global 3.372), antes do contato da Brasa em 10. A vida passou de 90 para 40 no mesmo tick, com 76 no recibo imediatamente anterior ao dano da Brasa. A primeira solicitação de aquisição foi em 11, com o pé direito plantado, profundidade zero e `wind` positivo (0,7667 s). A regra de `takePush` recusou as 16 solicitações. O movimento do empurrão seguiu o caminho comum. O guarda morreu em 702. As duas versões falharam antes de criar as juntas. Não há pico de subida nessa amostra.

**Sem recuo.** A tentativa anterior B interrompia a subida com 14 juntas. Agora o guarda chega ao controle em 647. A rotina de IA resolve a adoção antes da atualização dos projéteis. O teste registrou 12 PV na consulta de adoção e zero no fim de 648. A interrupção com o corpo ainda articulado não foi demonstrada. A verificação continuou exigindo morte com 14 juntas e nenhuma adoção.

**Seis visitas diretas.** Apenas o jogador é posicionado no início do teste para estabelecer o ângulo. Não há reposicionamento do guarda. A adoção nessas visitas é inferida pela passagem de 14 a zero juntas com incremento de retorno. Na ponte, o teste observa a consulta e a aceitação do KCC. O frontal simples perdeu a subida em 632. No degrau, a perda foi em 525, a morte em 694 e o primeiro tick sem recibo em 763. O teste de degrau com contato positivo da sola é o ensaio nativo específico. A visita ao capítulo não prova uma passada da sola sobre o degrau.

Nenhuma tomada teve um passo KCC com juntas ainda ativas. A opção permanece experimental. A matriz de jogo não autoriza a ativação automática.

## Controle histórico e testes

A [matriz de 104 condições](matriz.csv) usa a pose gravada no ensaio original para manter exatamente a mesma entrada nas duas versões. Mede chegada ao estado `controlled`. A campanha também exige adoção, patrulha real e limite na subida.

| Conjunto | Controle B | Versão atual | Estabilizações com pico ≤ 4 mm em cada versão |
|---|---:|---:|---:|
| Calibração | 18/24 | 18/24 | 2 |
| Validação anterior | 12/32 | 12/32 | 5 |
| Réplica anterior | 6/48 | 8/48 | 2 |
| Total | 36/104 | 38/104 | 9 |

O controle coincidiu com os 35 campos das 104 linhas históricas. As réplicas 24 e 27 estabilizaram, acima de 4 mm. Nenhum pico da subida na matriz aumentou diante de B. As comparações da matriz usam entradas antigas já conhecidas. Na campanha os estados iniciais mudaram com o relógio. A primeira alteração não se deve a uma troca da política de seleção.

A suíte geral registrou 1.763 testes aprovados. Após a correção da reação na quina, 148 testes de corpo, personagem, núcleo e campanha foram repetidos com sucesso. Os [46 relatórios de apoio, 21 movimentos e 12 casos extras](estudio.json.gz) coincidiram com os relatórios anteriores. Os builds de distribuição e de teste foram gerados. A distribuição abriu sem rede, sem os observadores do diagnóstico e com a preferência desligada em perfil novo.

## Reprodução

Para conferir os arquivos publicados sem iniciar o jogo, execute `node tools/body-campaign/verify-authority.mjs`. O verificador recalcula os hashes do trajeto, confere a ordem das juntas, os picos e a patrulha no CSV e devolve código 1 quando o aceite continua bloqueado.

Node.js 24.16, Rapier 0.19.3, PowerShell 7, Chrome, FFmpeg e FFprobe. A execução registrada usou Intel Arc 140T via ANGLE e D3D11. Use a raiz do repositório e diretórios de saída novos. Os testes de campanha escrevem a tomada antes das asserções. Um código de saída 1 é esperado nas verificações reprovadas. Execute os comandos de análise mesmo após essa saída.

```powershell
npm ci
$env:CHROME_BIN = Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
node --import ./tools/test-physics.mjs --test --test-concurrency=3 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/build.mjs
node tools/build.mjs --test
node tools/body-campaign/release.mjs

git worktree add --detach ../controle-b 215a4f3ecf52cdf8e7f7267ce034215e088d0c2e
Push-Location ../controle-b
npm ci
node tools/build.mjs --test --voice-fixture divina-comedia
foreach ($s in 'reference','validation','replication') {
  node tools/body-campaign/matrix.mjs B $s dist/gridB
}
Pop-Location
Copy-Item ../controle-b/dist/test-index.html dist/nativeB.html
Copy-Item ../controle-b/dist/gridB dist/gridB -Recurse
node tools/body-campaign/parity.mjs dist/gridB

node tools/build.mjs --test --voice-fixture divina-comedia
Copy-Item dist/test-index.html dist/physical.html
$env:CONTROL='current'
node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
Copy-Item dist/test-index.html dist/observed.html
Remove-Item Env:CONTROL
node tools/body-campaign/authority.mjs B
node tools/body-campaign/authority.mjs P
node tools/body-campaign/authority.mjs gates
node tools/body-campaign/authority.mjs clock
node tools/body-campaign/check-clock.mjs dist/authority/clock
foreach ($s in 'reference','validation','replication') {
  node tools/body-campaign/matrix.mjs P $s dist/gridP
}
node tools/body-load-audit.mjs dist/check46 --support --reach > dist/check46.json
$env:MODES='integrated'
$env:OUT='dist/verifiedMotion'
node tools/body-campaign/body.mjs
$env:OUT='dist/verifiedExtra'
$env:EXTRA='1'
node tools/body-campaign/body.mjs
Remove-Item Env:EXTRA, Env:MODES, Env:OUT
node tools/body-campaign/footage.mjs authority
node tools/body-campaign/authority-report.mjs
```

Para repetir um só caso, use por exemplo `$env:TRIAL_ROOT='dist/isolado'` e `node tools/body-campaign/authority.mjs P onze`. A ferramenta recusa substituir uma pasta já existente. As opções `B`, `P`, `gates` e `clock` executam o controle histórico, a produção sem instrumentação adicional, a releitura dos bloqueios e as quatro cadências. A compilação observada usa a política de produção com `CONTROL=current`. Em outra plataforma pode-se selecionar `BODY_GPU=software` para depuração. Essa execução não substitui a prova no dispositivo nativo.

Para auditar as duas coletas desta entrega, a primeira compilação de física é a de [181be31](https://github.com/pytsx/Travessia/commit/181be317a05117c2e02d069550d77275a637b36f). A primeira execução de +19 e a instrumentação dos impedimentos ficaram em `dist/authority`. Depois da auditoria de degrau, o binário consolidado repetiu `P` e `clock` com `TRIAL_ROOT=dist/verified`, indicando o HTML correspondente em `TRIAL_BUILD`. A matriz atual ficou em `dist/verifiedGrid`. Para esse modo de comparação, execute a análise de relógio com o prefixo `dist/verified/clock` e defina `VERIFY_ROOT=dist/verified` antes de gerar o vídeo e o relatório. Esse modo também compara o histórico das duas coletas por tick.

## Como conferir os dados

- [Telemetria](telemetria.csv.gz) contém 22.440 linhas, 11 casos por versão, 1.020 ticks por caso. Posições e distâncias em metros, velocidade em m/s. Células vazias indicam medição ausente ou inaplicável. O controle B só publicava o pico acumulado da subida. Na produção, `penetrationM` e `segmentA/B` identificam o contato mais profundo do tick.
- [Solas](solas.csv.gz) guarda uma linha por reação fixa carregada, com o impulso do ponto em N·s, a carga vertical do manifold em N, a normal e a identificação da face. O identificador zero é válido. `pressureY` na telemetria é a estimativa cinemática da base. `surfaceY` é a altura média ponderada dos pontos da superfície fixa.
- [Relógio](travessia.json.gz) contém a série de 30 FPS usada como referência, as entradas, os 15 estados nativos de aquisição e os resumos por tick. Em `acquired.bodies`, as colunas são identificador, posição XYZ, quaternion XYZW, velocidade linear XYZ e velocidade angular XYZ. Os [resumos das quatro cadências](cadencias.json) registram o primeiro desvio e os hashes por campo.
- O [vídeo](Selva-Aqueronte.mp4) tem 1.091 quadros H.264, 960 × 696, 15 FPS e 72,73 s. Um quadro a cada quatro ticks da simulação a 60 Hz, sem cortes nem quadros sintetizados. A janela de detalhe usa a mesma cena e o mesmo instante. A gravidade, os motores, o orçamento de recuperação e as tolerâncias do solver foram mantidos.
