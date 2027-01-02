# Voz neural e articulação oral

Abra [a sala de escuta](index.html) no navegador a partir da cópia local.
A página funciona sem servidor. O [vídeo com áudio](articulacao.mp4) acompanha seis
falas em três vistas simultâneas. As duas primeiras isolam consoantes bilabiais
e labiodentais. Nos diálogos a câmera frontal abre o enquadramento para mostrar
também o olhar, a piscada e o sorriso.

| Personagem e fala | A · #575 | B · Piper |
| --- | --- | --- |
| Virgílio · Mapa, bolo, pipa. | [Ouvir](mapa-A-formantes.wav) | [Ouvir](mapa-B-faber.wav) |
| Beatriz · Fábio viu a lua. | [Ouvir](fabio-A-formantes.wav) | [Ouvir](fabio-B-faber.wav) |
| Virgílio · Não suba a colina. Há três feras entre você e o sol. | [Ouvir](v0-A-formantes.wav) | [Ouvir](v0-B-faber.wav) |
| Beatriz · Respire. Agora você pode voltar. | [Ouvir](b6-A-formantes.wav) | [Ouvir](b6-B-faber.wav) |
| Virgílio · Cuidado! À sua esquerda! | [Ouvir](v11-A-formantes.wav) | [Ouvir](v11-B-faber.wav) |
| Virgílio · Beatriz me pediu que viesse. Para sair da selva, teremos de descer. | [Ouvir](v1-A-formantes.wav) | [Ouvir](v1-B-faber.wav) |
| Virgílio · Lívia, siga o farol. Virgílio e Beatriz esperam por você. | [Ouvir](nomes-A-formantes.wav) | [Ouvir](nomes-B-faber.wav) |
| Beatriz · Leve os nomes, Lívia. Há coisas que sobrevivem porque alguém se lembra. Diga o seu nome. Quero ouvir a sua voz. | [Ouvir](longa-A-formantes.wav) | [Ouvir](longa-B-faber.wav) |

## Como comparar

A usa o sintetizador de formantes da base `0f2ff608` e a duração original das
falas de campanha. B usa o worker de produção com Piper Faber. O texto de entrada,
o identificador do personagem, a taxa de reprodução e o ganho são iguais por par.
Os diálogos v0, b6, v11 e v1 vêm de `recordings`. Os WAVs são mono a 22.050 Hz.
O grafo de reprodução da Divina é renderizado em `OfflineAudioContext` sem som
ambiente. Os diálogos incluem a cauda de eco de 86 ms. O relatório registra os
picos antes da conversão para PCM de 16 bits, sem normalização independente.

Na escuta de A, os nomes e consoantes se perdem entre pulsos isolados. Em B é
possível seguir os nomes próprios e a última oração da fala longa. A fonemização
de B separa enumerações curtas e trata a exclamação interna como pausa para evitar
a junção das sílabas em “Cuidado! À sua esquerda!”. Faber tem um único locutor.
A variação entre personagens vem do ritmo da síntese e da taxa do jogo.
Essa apreciação não substitui uma avaliação cega com ouvintes de português brasileiro.

## O que foi medido

Chrome 159.0.8154.113 em Windows, GPU Intel Arc 140T, viewport de 1280 × 720.
A medição de quadros usa o Chrome acelerado, com a Divina em qualidade 0 e
resolução adaptativa. Um dispositivo diferente pode ter outros resultados.

| Medida | Resultado |
| --- | --- |
| HTML de produção | Divina 41,20 MiB · Studio 65,25 MiB |
| Pesos comprimidos versionados | 16.025.426 bytes · 15,28 MiB |
| RAM do Chrome na coleta de voz | 1.003 MiB antes da primeira fala · máximo observado de 1.390 MiB após as falas |
| Primeira fala, incluindo inicialização | 4,40 s |
| Outras sete falas sem cache | 0,85 a 5,32 s · áudio de 1,49 a 7,17 s |
| Repetição com cache | 0,2 a 0,6 ms |
| Reprodução | 8 de 8 até o fim · diferença máxima de 5,25 ms · pico neural máximo de 0,814 |
| Visemas do worker e do relógio | 319 de 319 em ordem · atraso máximo de leitura de 13,1 ms no tempo da fonte |
| Studio durante a fala | 60,0 FPS · área renderizada de 794 × 342 |
| Divina durante síntese e fala | 59,6 e 56,7 FPS · área renderizada de 1074 × 604 |
| Guia na Divina | 326 desenhos com fala · 19 com selo · 106 acima de 10 mm · zero divergências de mandíbula |
| Vídeo | 1440 × 636 · 610 quadros · 20,333 s em ambas as faixas · abertura máxima de 17,54 mm |

A distância central nos 19 quadros de pressão total do vídeo foi zero.
“Mapa, bolo, pipa” conservou cinco fechamentos e “Fábio viu a lua” conservou
dois contatos F/V e um B nas quatro taxas amostradas. Compare o
[fechamento](MBP.jpg), a [abertura](AA.jpg), o [arredondamento](O.jpg),
o [estiramento](I.jpg), o [contato F/V](FV.jpg) e a [língua em L](LN.jpg).

RAM é a soma dos conjuntos de trabalho dos processos do Chrome, que pode
contar memória compartilhada mais de uma vez. A amostragem ocorreu antes da
inicialização e após cada reprodução. Não isola o heap do modelo nem captura
o pico instantâneo. A latência vai da chamada até o agendamento da fonte,
sem o tempo de saída do dispositivo. A carga da máquina variou. Em
[duas coletas anteriores](carga.json), a mesma frase longa levou 2,00 s e
11,52 s para sintetizar. A segunda coincidiu com várias suítes concorrentes.
As duas frases cuja pontuação foi ajustada ficaram fora desse comparativo.
A fala só começa com o buffer completo.

A rodada da matriz Node executou 3.045 testes sem falhas ou omissões.
A suíte de durações foi repetida após a inclusão do terceiro caso de
pontuação. Os testes de navegador cobriram síntese, troca e cancelamento,
a prévia facial e corporal do Studio e a edição e persistência na Divina.

O [relatório de áudio](voz.json) contém o tamanho de cada buffer, os tempos
previsto e observado no evento `ended`, as mudanças de visema vistas pelo
relógio WebAudio e os contatos amostrados a 24, 30, 60 e 144 Hz. O alinhamento
parte das durações internas do grafo VITS. A divisão do ditongo e a antecipação
do contato são estimadas. As diferenças entre leitura e marcador incluem a
granularidade do relógio e da consulta de 5 ms. Não medimos o atraso físico de
alto-falantes e tela nem usamos uma transcrição fonética humana como referência.

Os [quadros do vídeo](abertura.json) trazem a distância central entre bordas
em milímetros. Cada quadro ocupa 735 amostras e cada fala reserva 12 quadros
adicionais para repouso e eco. A renderização usa as duas cabeças procedurais
detalhadas e o compositor da engine, com câmeras de inspeção. Os
[FPS](fps.json) vêm de execuções separadas do Studio e da Divina em tempo real.
No jogo foram inspecionados os vértices deformados do guia durante o desenho.
No Studio foi conferida a pose entregue pelo compositor durante a prévia.

O [teste de anatomia](../../tests/oral-anatomy.test.mjs) verifica quatro rostos,
incluindo a cabeça compacta e uma pele de corpo inteiro. Em 15 poses por rosto
confere o selo, a união nas comissuras, a continuidade com a mucosa e a ordem
vertical das bordas. Testa o raio através da abertura, a rotação da arcada
inferior, a estabilidade do crânio e distância inferior a 0,45 mm em F/V.
Nas poses abertas procura interseções da pele com o interior, da língua com os
dentes e entre arcadas. O teste não cobre toda edição livre possível. A mucosa
se encontra com os dentes na base das coroas. As proporções são
[estimadas pela fábrica](../../engine/FACIAL.md) até haver marcos anatômicos medidos.

## Reproduzir

Use Node 24, as dependências do lockfile, Chrome com WebGL 2 e FFmpeg no PATH.
Defina `CHROME_BIN` para o executável local. Rode na raiz, sem `--voice-fixture`.

```sh
npm ci
node tools/build.mjs
node tools/build.mjs --test
node tools/build-studio.mjs --test
node games/divina-comedia/tests/native-voice-smoke-browser.mjs
node tools/voice-review.mjs
node tools/voice-video.mjs
node tools/voice-performance.mjs
node tools/studio-facial-browser.mjs
node tools/studio-body-browser.mjs
node games/divina-comedia/tests/body-editor-browser.mjs
npm test
```

Os três scripts de revisão gravam em `output/playwright/faber/`. A leitura de
RAM requer PowerShell 7 no Windows. A inferência tem variação estocástica. Use
o WAV e os quadros de uma mesma execução. A compilação normal verifica o SHA-256
do pacote local versionado. Só a regeneração explícita com
`node games/divina-comedia/tools/pack-faber.mjs` busca o ONNX original quando
ausente no cache. Consulte as [atribuições do modelo e dos componentes](../../games/divina-comedia/docs/licencas/Componentes.txt)
e a [licença do eSpeak NG](../../games/divina-comedia/docs/licencas/eSpeak-NG.txt).
