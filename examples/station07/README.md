# ESTAÇÃO 07 — Sinal perdido

Uma experiência curta de exploração e recuperação de um retransmissor
em uma estação de campo. Não é um novo motor nem uma adaptação de
Divina Comédia: o projeto é um documento neutro do Studio.

## Jogar
Abra o HTML exportado no navegador. A jornada começa na área de suprimentos.
- **WASD**: caminhar; **Shift**: correr; **V**: trocar câmera.
- **E**: empurrar suprimento, depois reativar o retransmissor próximo ao alvo.
- Siga para a marca de extração entre as balizas. O objetivo termina quando
  o jogador entra fisicamente na área.
- **Esc** para editar; exporte novamente no próprio Studio.

## Editar
Abra o Studio de produção e importe `estacao07.json` como mundo.
O documento contém os objetos e quatro modelos GLB originais incorporados
(sem downloads, sem bibliotecas ou assets de terceiros além dos catálogos
existentes da Travessia). O perfil de exploração evita combate/esquiva.
As interações, física, câmera, clima, relevo, material, água, vegetação,
rig humano, áudio local e percurso de objetivos são capacidades já
existentes. A trabalhadora é um ator de animação nativa, não IA autônoma.
O texto de cada objetivo é configuração; nenhum script particular
da estação é executado no jogo. Não há história ramificada, inventário,
puzzles complexos, save de quest completo ou música adicional.

`generate.py` é a receita pública de conteúdo, não código do runtime.
Regenera deterministicamente quatro GLBs originais e o documento.
Não altera a engine, Studio, Divina ou Titanic.

## Reproduzir
- `python examples/station07/generate.py`
- `node examples/station07/verify.mjs`: valida documento, GLBs, campo,
  spawn e ordem de ações usando contratos reais.
- `npm run build` e `CHROME_BIN=... node examples/station07/proof.mjs`:
  usa Studio de produção, importação, save/reopen, export real, teclas,
  conclusão e reedição do HTML offline (sem hooks de teste).
