# Dízimo na campanha da Divina

**Estado para homologação.** Há um recorte jogável em Aqueronte. Uma Brasa pode derrubar o guarda, levá-lo a buscar apoio, levantar e retomar a patrulha. A tomada inédita ficou no chão. A travessia filmada recuperou o guarda, mas excedeu o teto de penetração. A opção continua desligada por padrão.

Abra o build da Divina. Em **Opções**, marque **Corpo físico dos Dízimos** antes de iniciar a campanha. Atravesse a saída da Selva, encontre o primeiro guarda comum em terreno seco em Aqueronte, lance uma Brasa e recue para que os aliados parem de atacá-lo. Se o grupo continuar atacando, a morte pode interromper a recuperação. Chefes e aquisição em água acima de 8 cm ficam de fora.

[Travessia contínua, 72,73 s](Selva-Aqueronte.mp4) · [Seis impactos em paralelo, 17 s](Impactos.mp4) · [Resumo por tomada](provas.json) · [Telemetria a 60 Hz](telemetria.csv.gz) · [Índice dos quadros](quadros.csv) · [Vetos da tomada nova](reserva.json.gz) · [Ensaios, custos e integridade](VALIDACAO.md)

## Da Selva ao retorno à patrulha

O jogo parte de um checkpoint válido depois do chefe da Selva. A campanha está ativa, com dois aliados, controle habitual de mira e disparo, preferência persistida e sem URL de prévia. O teste injeta entradas em tempo fixo. O ramo da ponte inclui combate. A mesma instância de jogo, o mesmo jogador e a mesma câmera atravessam para Aqueronte. Nenhuma junta do Dízimo é criada na ponte. A Brasa custa 12 de mana, tira 36 de vida e produz 110,56 N·s no corpo. Há outro dano de 14 no encontro com os aliados.

Na gravação completa, a ponte começa em 12,13 s e Aqueronte em 51,87 s. O disparo ocorre perto de 55,72 s. A janela de detalhe usa outra câmera sobre a mesma cena, sem atualizar o corpo outra vez. A imagem principal continua visível. São 1.091 imagens do canvas a cada quatro atualizações. Não há cortes, áudio ou interpolação. Os vídeos usam legendas de telemetria e clareamento nos detalhes. Os 15 quadros por segundo são a cadência de amostragem.

Os passos abaixo começam em zero na primeira atualização depois do disparo. A medida de penetração é o pior contato do solver durante a subida. O pico de toda a queda fica separado no JSON. Retorno significa uma adoção com zero juntas. Patrulha exige intenção de patrulhar, KCC executado uma vez e velocidade acima de 0,1.

| Travessia | Primeira queda | Início da subida | Liberação | Retorno | Patrulha | Pico na subida |
|---|---:|---:|---:|---:|---:|---:|
| Referência com recuo | 22 | 256 | 412 | 671 | 691 | 3,820 mm |
| Disparo reservado, 11 passos depois | 14 | 155 | — | — | — | 1,992 mm |
| Sem recuo, morte em 648 | 22 | 256 | 412 | — | — | 3,820 mm |
| Filmagem contínua, produção | 22 | 254 | 442 | 665 | 685 | **10,351 mm** |
| Filmagem contínua, controle B | 22 | 254 | 442 | 665 | 685 | **10,351 mm** |

- **Referência.** A repetição com leitura da intenção registrou 30 atualizações de patrulha antes do alerta. Proteção em 23, transferência em 328, extensão em 592. No último passo físico as solas esquerda e direita receberam 506,46 N e 186,50 N. O KCC retomou com zero juntas. Foram 329 passos de patrulha. A repetição teve diferença de posição de até 1,52 × 10⁻¹⁴ m e os mesmos eventos e penetrações.
- **Tomada nova.** O atraso foi fixado em 215a4f3 antes da mudança de decisão. O guarda entrou na transferência em 227, gastou o orçamento de subida em 634 e voltou ao repouso em 713, com 14 juntas até o fim. Na releitura instrumentada, com as mesmas posições nos 1.020 passos, a projeção longitudinal impediu a extensão nas 406 avaliações. Para liberar o pé, faltou primeiro recolhimento em 67, carga bilateral em 26 e autocontato dominante em 313. A política permaneceu congelada.
- **Morte.** Com os aliados presentes e sem recuo, o guarda morreu ainda com 14 juntas. O descarte terminou sem segmentos nem juntas, sem adoção ou patrulha.
- **Falha na gravação contínua.** O teste de 4 mm permaneceu ativo e falhou. B, produção e produção com câmera de detalhe repetiram as posições, autoridade, estados de transferência e pico acumulado em todas as 1.020 atualizações. A referência com desenho esparso usa outra pose de entrada. O relógio na primeira ativação foi de 3,133 s na referência e 0 s na filmagem. Essa diferença acompanha a mudança de resultado. A independência em relação ao desenho continua em aberto.

## Visitas diretas ao capítulo

As seis janelas do segundo vídeo são tomadas independentes e simultâneas na tela. O teste posiciona apenas o jogador para obter a direção desejada em Aqueronte. O guarda, a IA, o terreno, os obstáculos e as colisões do projétil são do capítulo. A inclinação é a do terreno no ponto de surgimento do guarda. O ângulo é a diferença entre as orientações do guarda e do jogador no primeiro passo físico. A origem frontal equivale a aproximadamente 180°. O segundo disparo usa a ação primária no passo 36 e paga outros 12 de mana.

| Tomada | Inclinação | Primeiro e segundo impactos físicos | Retorno | Patrulha | Pico na subida |
|---|---:|---:|---:|---:|---:|
| Frontal, 180,0° | 10,73° | 17 | 356 | 376 | 4,485 mm |
| Lateral, 89,6° | 10,73° | 7 | 460 | 701 | 5,101 mm |
| Contato com degrau, 144,3° | 11,52° | 10 | 456 | 476 | 4,878 mm |
| Dois frontais | 10,73° | 17 e 51 | — | — | 3,869 mm |
| Dois laterais | 10,73° | 7 e 45 | 503 | 744 | 4,025 mm |
| Aproximação da borda, 135,4° | 11,52° | 8 | 485 | 505 | 6,228 mm |

O controle B foi repetido com o mesmo desenho nos seis encontros. Nos 6.120 pares de passos, a diferença de posição foi zero. Coincidiram vida, juntas, fase, estágio, execução do KCC, autoridade, retornos, impactos e pico acumulado na subida. O frontal duplo falhou nas duas versões. A seção `paired` de `provas.json` detalha os pares.

A passagem por `protect` ocorreu nas seis visitas. Só o frontal simples e o duplo frontal acionaram o alcance adaptativo dos braços, por 15 e 8 passos. Nos dois impactos, os dois pagamentos geraram projéteis, e a segunda reação preservou o mesmo corpo com 14 juntas. O frontal duplo chegou à estabilização em 538, perdeu o equilíbrio em 564 e terminou no chão. Em cinco tomadas houve retorno à marcha com pico acima de 4 mm. O teste de locomoção dessas visitas pode passar mesmo com esse problema.

No caso do degrau, 289 registros positivos de contato coincidem com o cilindro de 417,32 mm do capítulo. Foram 7 no ombro, 150 no cotovelo e 132 no tronco. A outra aproximação não produziu reação nesse obstáculo. **Não foi comprovada uma passada com a sola sobre o degrau.** As duas solas carregadas antes de uma adoção podem estar no terreno vizinho. A validação de dois Dízimos articulados simultâneos usa o teste do host compartilhado. Na travessia normal atuaram um guarda e dois aliados.

## Como interpretar os arquivos

O arquivo desta revisão registra 19.380 linhas de telemetria, distribuídas em 19 séries de 1.020 atualizações, incluindo controles e repetições. No CSV, `t` é o passo do encontro. As distâncias são em metros e as cargas são somas das reações normais por sola em newtons. Células vazias indicam informação indisponível ou uma etapa inaplicável. Nas travessias, a sonda registra a aceitação do KCC. Nas visitas diretas, a coluna de adoção é inferida pela mudança de 14 para zero juntas com incremento de retorno. O teste unitário verifica a ordem dentro da própria aplicação da posição. Os tempos em `reserva.json.gz` começam no primeiro passo físico da aquisição e os predicados leem os contatos anteriores à atuação.

As visitas frontais, laterais, ao degrau e com segundo disparo frontal foram repetidas com a câmera de detalhe. As séries dos campos em comum repetiram os registros iniciais. O conjunto guarda as falhas e identifica repetições. Não é uma estimativa de probabilidade de sucesso em mundos arbitrários.

## Reprodução

Use o repositório com o histórico da PR, Node 24.16, Chrome, FFmpeg e FFprobe com libass e libx264. No Windows, a coleta de hardware exige uma GPU D3D11. Os comandos abaixo usam um diretório novo para compilar o controle B. A compilação de produção usa a voz do projeto. As capturas automatizadas usam o build de teste e a voz de teste para manter o navegador offline. O modo de campanha e a preferência de corpo são os mesmos. O observador adicional só é carregado nas visitas e na releitura dos vetos.

```powershell
$env:CHROME_BIN=Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
npm ci
node --import ./tools/test-physics.mjs --test --test-concurrency=6 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/build.mjs
node tools/build.mjs --test
node tools/body-campaign/release.mjs

git worktree add --detach ../travessia-controle-b 215a4f3ecf52cdf8e7f7267ce034215e088d0c2e
Push-Location ../travessia-controle-b
npm ci
node tools/build.mjs --test --voice-fixture divina-comedia
Pop-Location
Copy-Item ../travessia-controle-b/dist/test-index.html dist/before.html
node tools/build.mjs --test --voice-fixture divina-comedia
Copy-Item dist/test-index.html dist/candidate.html
$env:CONTROL='current'
node --import ./tools/body-campaign/observe.mjs tools/build.mjs --test --voice-fixture divina-comedia
Copy-Item dist/test-index.html dist/current-obs.html
Remove-Item Env:CONTROL

node tools/body-load-audit.mjs dist/auditFinal --support --reach > dist/final46.json
$env:MODES='integrated'
$env:OUT='dist/motion'
node tools/body-campaign/body.mjs
$env:OUT='dist/motion-extra'
$env:EXTRA='1'
node tools/body-campaign/body.mjs
Remove-Item Env:EXTRA
```

As séries seguintes executam todos os casos mesmo após uma falha. Cada série termina com código diferente de zero se alguma asserção falhar. O lançamento de uma série não depende da aprovação da anterior. Execute em PowerShell 7 com redirecionamento UTF-8. Os relatos e as imagens são gravados antes das asserções de recuperação.

```powershell
node tools/body-campaign/crossings.mjs
node tools/body-campaign/encounters.mjs
node tools/body-campaign/encounters.mjs --baseline
node tools/body-campaign/proof.mjs
node tools/body-campaign/footage.mjs
```

Para repetir uma travessia específica, informe o nome depois de `crossings.mjs`, por exemplo `reserva-nova`. Os nomes correspondem aos diretórios em `dist`. O gerador de provas precisa de todas as tomadas. Se os diretórios opcionais `dist/v-*` das primeiras visitas existirem, também verifica as séries anteriores à câmera de detalhe. A evidência histórica de A e F continua no [estudo original](RESULTADOS.md).

## Verificação local

- A bateria de Node passou em 1.757 de 1.757 testes, sem testes ignorados. Os builds de Divina, Titanic, Veredas e Studio foram gerados. Também passaram o build de teste dos jogos e a verificação offline de preferência.
- Os 46 registros de marcha e os campos históricos dos 33 impactos integrados coincidiram com o estudo original. Os diagnósticos da campanha acima têm critérios próprios e permanecem vermelhos onde indicado.
- O teste do documento corporal no Studio passou com uma pasta temporária gravável após o Chrome cancelar o primeiro download. Passaram ainda as duas execuções de navegador do corpo. Esses três testes funcionais usam SwiftShader e estão fora das medições de hardware.

```powershell
$local=New-Item -ItemType Directory -Force dist/local-chrome
$env:TEMP=$local.FullName
$env:TMP=$local.FullName
node tools/articulated-document-browser.mjs
node tools/build.mjs --test --trials --voice-fixture divina-comedia
node tools/articulated-browser.mjs
node tools/articulated-browser.mjs --live
```
