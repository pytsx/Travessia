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

## Primeira prova real (27/12/2026)

Studio de produção compilado da main `f35e57c9e2acd4bad6e3b4126eaa2809f7f3f788`.
O mesmo projeto de 75 entidades/4 GLBs originais foi importado pelos controles
do Studio, salvo, reaberto e exportado pelo botão real. O HTML offline
(6.864.351 bytes) iniciou diretamente em Play, sem laboratório de teste.
As duas jornadas foram executadas por teclado real: 0/3 → 1/3 (empurrar) →
2/3 (checkpoint) → 3/3 (alcançar área). Duas interações aceitas em cada
visita, mesma configuração/bytes GLB após Esc e salvar. Nenhum erro
JavaScript/WebGL ou pedido HTTP. Veja os recibos em `evidence.json`.
Os tempos de commit diferem naturalmente entre os dois navegadores;
não foi usada injeção de estado nem teleportes.

A prova independente em CPU, com campo e collider registrados e o mesmo
host de operações/KCC/Rapier, também completou em 1.162 passos fixos.
O primeiro percurso de automação parou na margem de uma plataforma;
a prova verde mantém a faixa central livre e usa corrida real, sem mudar
a cena, objetivos, alcance ou limites de colisão. O editor ainda tem
nome genérico de cena e HUD de laboratório, não autoria de menu/branding
personalizado; o som está configurado, mas sua ativação não foi medida.
