# Efeitos visuais no Studio

Na aba de laboratório, abra **Efeitos visuais** no Mod menu. Escolha
**Esfera · energia** ou **Poeira · fumaça** e clique em **Prévia**.
Use a roda para aproximar a vista. A prévia usa o viewport do mundo,
também com a simulação parada. Pause para avançar um passo de cada vez.

Selecione a camada, ajuste os campos ou combine componentes pelo botão
**Adicionar**. Parâmetros ligados por $nome são compartilhados. Alterar o
início numérico de uma camada substitui a referência ao marcador somente
nessa camada. **Exportar JSON** salva a receita v1 e **Importar** valida
o documento antes de trocar a composição. O vínculo de teste é local ao
editor. O arquivo do mundo e o HTML jogável mantêm seu formato original.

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
no painel. Os dois exemplos usam até duas chamadas adicionais por passagem.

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
