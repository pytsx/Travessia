# Travessia

Motor 3D para navegador e duas aplicações independentes. O repositório mantém a campanha da Divina Comédia e inclui Titanic como segundo uso do motor. Cada HTML incorpora seu código e seus próprios recursos. Depois do build, abra o arquivo no Chrome ou Edge com WebGL 2, inclusive offline.

| Jogo | Proposta | Arquivo |
| --- | --- | --- |
| [Divina Comédia](games/divina-comedia/) | Oito capítulos de fantasia, exploração, combate e vozes locais | `dist/index.html` |
| [Titanic](games/titanic/) | Navegação e resgate em primeira ou terceira pessoa | `dist/titanic.html` |

## Como funciona

A [API do motor](engine/README.md) define o ciclo de vida, a física e a apresentação. Cada jogo depende de `@travessia/engine` por meio de npm workspaces. O motor desconhece os jogos. [As regras de importação](tools/boundaries.mjs) impedem que o código empacotado leia arquivos de outra aplicação ou importe internals do motor por caminho relativo.

| Responsabilidade | Motor | Aplicação |
| --- | --- | --- |
| Tempo e entrada | Passo fixo, limite de tempo acumulado, captura do mouse | Comandos, menus, pausa e objetivos |
| Mundo | Grade de colisões, movimento, gravidade e ruído | Formas, limites, inércia, velocidade e consequências de um impacto |
| Água | Ondas, amostragem física, reflexos, esteira, espuma e gelo | Geometria, profundidade, paleta, texturas, corrente e luzes |
| Imagem | Renderizador, câmeras de projeção, céu, instâncias e setores | Direção de arte, modelos, posicionamento da câmera e interface |
| Conteúdo | Sem arquivos de jogo | História, personagens, áudio, salvamento e condições de vitória |

Uma mudança no shader de [água](engine/src/water.js) chega aos dois jogos ao recompilá-los. O rio recebe uma malha curva com profundidade variável. O oceano recebe uma malha plana e quatro componentes de onda. As águas congeladas mantêm a superfície imóvel. Os HTMLs distribuídos anteriormente permanecem independentes e precisam ser substituídos para receber atualizações.

## Compilar e testar

Na raiz do repositório, use Node.js 24 e npm. O primeiro build da Divina Comédia baixa e valida o modelo de voz. O Titanic pode ser compilado sozinho sem esse modelo.

```sh
npm ci
npm test
npm run build
npm run e2e
```

Para rodar o teste offline local, defina `CHROME_BIN` com o caminho de um executável do Chrome ou Chromium. Para selecionar um único jogo, use `npm run build -- titanic` ou `npm run e2e -- divina-comedia`. Os testes de navegador usam arquivos próprios com instrumentação em `dist/test-*.html`.

## Adicionar uma aplicação

1. Crie `games/<id>/package.json` com nome único, módulos ES e dependência de `@travessia/engine` compatível com a versão pública. Atualize o lockfile com npm.
2. Mantenha os recursos em sua pasta. Implemente `src/main.js`, `src/game.css` e `src/index.html` seguindo os marcadores do [HTML do Titanic](games/titanic/src/index.html).
3. Exporte `output` com um nome de HTML exclusivo e `configure({root,bundle})` em `build.mjs`. O retorno aceita `head`, `notes` e opções do esbuild. Dependências de empacotamento específicas ficam nesse módulo.
4. Adicione testes de simulação em `tests/*.test.mjs` e a verificação offline em `tests/browser.mjs`. Os comandos gerais descobrem as aplicações por pasta. Cadastre o artefato de distribuição no fluxo do GitHub.
5. Ao precisar de uma capacidade nova, isole os parâmetros que variam entre jogos, escreva um teste do contrato e verifique a compatibilidade das aplicações existentes.
