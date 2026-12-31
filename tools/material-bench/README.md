# Bancada de matéria

Base de comparação em `269e0a9c64903f35818f155be3444b1f87a0681f`. Use Node 24, dependências do lock e `CHROME_BIN` apontando para o Chrome. Execute na raiz.

```sh
node tools/material-bench/run.mjs dist/A
node tools/material-bench/run.mjs dist/B casos.json
```

O segundo argumento opcional é um array de objetos com `id`, `recipe` normalizada ou `family` (bark, rock, trail ou soil), `size` em pixels, `quality` de 0 a 2 e `samples` para medir quadros sincronizados. O filtro opcional `only` seleciona nomes como `sphere-diffuse-1-full`. Guarde uma execução por revisão, inclusive para o detalhe Ultra. Sem parâmetros são usadas a casca do catálogo e as camadas da Selva, seed 234890. Nenhuma foto entra no bundle.

A esfera mede 2 m na linha do equador. O plano mede 2 × 2 m. Distâncias de 0,35 / 1 / 3 m até a superfície nominal, FOV 32°, luz direcional frontal oblíqua ou rasante e preenchimento hemisférico. A projeção esférica comprime os polos, por isso também há um plano. Todas as comparações usam o mesmo raio, lente, exposição, iluminação e malha por forma. A ablação deslocada move os vértices da bancada conservando a normal analítica para não somar a inclinação duas vezes. Use tiles métricos de direção zero com número inteiro de voltas para não abrir a costura do teste de deslocamento.

## Leitura

- `albedo` é sem luz. `color` recebe luz sem normal, rugosidade ou AO texturizadas. `normal` mostra a inclinação em cinza. `geometry` mede só o contorno deslocado. `full`, `no-ao` e `displaced` isolam o efeito de oclusão e silhueta. Em v1 a altura é reconstruída pelo mesmo detailPixel, com o fator métrico equivalente à diferença central do encoder.
- `report.json` registra os 32 intervalos comuns, extremos e desvio de altura (m), AO e rugosidade. `cold` mede a aquisição sem item residente em ms. `hot` mede 60 empréstimos com a primeira referência viva. Tempos de render com seis aquecimentos incluem readPixels de um pixel. A contagem de samplers usa o programa linkado, incluindo uniforms distintos que apontam à mesma textura. A memória do pool inclui mips e exclui temporários, buffers do renderer e cópias de CPU.
- A fração da potência horizontal em k=58 mede o portador artificial independentemente da fase de cada linha. A energia média é calculada sem a componente DC. Os cinco picos de 8 a 140 usam uma linha em quatro. Essa medida não detecta sozinha repetição do tile no mundo.

## Diagnóstico causal

Na base, woodMicroRelief injeta um seno com 58 ciclos e o shader multiplica a carta por oito, ou 464 ciclos por unidade de UV. O deslocamento pela posição da árvore muda a fase. Na medição do canal de altura Ultra original, 19,42% da potência horizontal está em um único bin. Aumentar resolução conserva o problema.

A casca v1 usa os mesmos sítios que a geometria da árvore, contrato que precisa sobreviver. A terra contém calotas de cascalho e poros, mas detailPixel fixa ORM.r em 255, a fábrica descarta a altura depois de derivar a normal e o material não liga AO. A inclinação não recorta uma silhueta. Um tom de base escuro não substitui uma cavidade sob outra luz. O terreno já empacota rugosidade na normal, recebe umidade regional e tem um depósito discreto com autoridade própria. A exposição do musgo da campanha vem do atlas e das copas, porém a estimativa local de fenda usa luminância. Madeira escura e fenda são indistinguíveis por esse critério.

As dez imagens fornecidas correspondem a oito conteúdos distintos. Usá-las apenas na prancha externa. As fotos têm iluminação, escala, lente e mapas desconhecidos, sem paridade fotométrica com A/B.
