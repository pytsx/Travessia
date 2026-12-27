# Efeitos visuais no Studio

No workspace, abra **Animação → Efeitos**. Escolha **Esfera · energia**, **Brasa · emissão v2**
ou **Poeira · fumaça** e clique em **Prévia**.
Use a roda para aproximar a vista. A prévia usa o viewport do mundo,
também com a simulação parada. Pause para avançar um passo de cada vez.

Selecione a camada, ajuste os campos ou combine componentes pelo botão
**Adicionar**. Parâmetros ligados por $nome são compartilhados. Alterar o
início numérico de uma camada substitui a referência ao marcador somente
nessa camada. **Exportar JSON** salva a receita na sua versão atual. **Importar** recompila
o documento antes de trocar a composição. A aba lê a paleta do motor,
filtrada pelos recursos disponíveis no Studio. Arcos e espigões radiais
são camadas suportadas. O operador `textureHalo` permanece disponível na
engine para hosts com texturas autorizadas, mas não é oferecido no Studio
enquanto não houver um registro portátil e confiável de texturas para a
prévia e o jogo offline. Receitas que o exigem recebem uma mensagem
explícita antes de modificar a composição ou o projeto; não há textura
substituta nem efeito aproximado. Esta integração permanece como lacuna #140.
Use **Vínculos e curvas** para editar os sockets da seleção, amostras,
gradientes e curvas de parâmetros v2. **Fixar A** guarda a referência para a comparação local.
O cursor recompõe o efeito desde a semente. Impactos usam o relógio físico.

**Salvar no projeto** registra uma revisão. Em **Receitas do projeto**, vincule
ao jogador, humano, objeto, solo ou impactos. O vínculo de teste não altera
o destino publicado. O mesmo projeto pode usar a receita em uma ação ou
descarga. Remova as dependências antes de excluir uma receita.

- **Percurso de amostra** move apenas a origem da prévia.
- **Solo** usa a altura do terreno na origem.
- **Objeto selecionado** segue a raiz visual, inclusive GLB.
- Para **Mão direita** ou **Mão esquerda**, insira e selecione um humano.
  A prévia consulta o osso já animado. Uma receita com socket explícito
  usa o nó de mesmo nome do objeto selecionado.
- Em **Próximos impactos**, clique em Prévia e em **Disparar na mira**.
  Cada entrada nova de sim.impacts dispara uma vez. O relógio usado
  nesse modo é o da simulação. A prévia não decide acertos ou trajetórias.
- Fechar o painel, reiniciar o mundo ou jogar encerra a prévia e libera
  seus lotes. O pool fica disponível para reuso durante a edição.

O contrato do motor está em [engine/VFX.md](../../engine/VFX.md).
Os limites do painel são 100 partículas compartilhadas, 192 segmentos,
oito esferas e quatro efeitos simultâneos. A soma de descartes aparece
no painel. O jogo compartilha o orçamento de 100 partículas entre vínculos, ações e descargas. O painel do jogo informa os descartes.

## Reprodução

Com as dependências instaladas, a suíte completa de navegador inclui a
prova. Para executá-la isoladamente, configure CHROME_BIN com o executável
local do Chrome e rode os seguintes comandos na raiz do projeto.

```sh
node tools/build.mjs --test
node tools/build-studio.mjs --test
node tools/studio-vfx-browser.mjs
node tools/benchmark-vfx.mjs
```

O teste salva os quadros e as contagens do renderer em dist/vfx-proof.
A captura fixa a resolução só no build de teste. A comparação usa a mesma
cena e câmera, semente 31415, amostras de 1/60 s e o relógio do mundo
parado. A medição de CPU relata custo de atualização e escrita dos lotes
por amostra, em 30 janelas de 240 passos após cinco aquecimentos.
