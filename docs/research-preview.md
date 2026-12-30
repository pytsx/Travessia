# Pesquisa separada da Divina normal

`npm run build:divina` gera `dist/index.html` com Campanha, Modo livre, Opções e Créditos. URLs experimentais de voxel, materiais, Dízimos, Brasa física e escavação por impacto não ativam novas experiências nesse HTML. Perfil/FPS, diagnósticos F8/F9 e preferências gráficas não mudam.

`npm run build:research` gera `dist/research-preview.html`, sem a interface de teste, com os mesmos três atalhos de pesquisa anteriores e parâmetros conhecidos (`?dizimo-body=1`, `?heightfield-impact=1`, `?brasa-impact=1`, `?voxelSelvaFar=1`, etc.). O HTML é a mesma campanha e engine, com as entradas explícitas de estudo; não é outro motor. Os builds dedicados de Dízimos/voxel continuam disponíveis; `--voxel-preview` agora escreve `dist/voxel-preview.html` para não sobrescrever o jogo normal. `--test` continua com todas as provas anteriores.

A separação estrutural usa um módulo de runtime de pesquisa carregado somente em uma visita explicitamente admitida. A build normal falha se o metafile indicar bytes dos módulos exclusivos de voxel/Dízimo ou do worker distante. O leitor do terreno antigo, os pequenos perfis de interface e a configuração de controle permanecem compartilhados por compatibilidade; não há exclusão de APIs da engine. Veredas e Studio continuam com voxel como capacidade normal.

Nenhuma receita, progresso ou evidência é descartada. Os nomes e chaves de saves continuam iguais. Ao abrir na versão normal um checkpoint antigo de terreno editado, a malha, colisão e etapa de ponte são reconstruídas sem novos impactos de escavação; somente o artifact de pesquisa pode continuar editando. Visitas voxel e Dízimos mantêm suas regras de armazenamento originais. Ao mudar entre HTMLs, o acesso a localStorage em file:// depende da política do navegador; não prometer que arquivos distintos compartilham a mesma origem. Nunca converter ou apagar saves automaticamente.

## Provas
- `npm run test:divina` inclui autorização de pesquisa e restauração somente leitura do terreno já salvo.
- Compile normal e pesquisa; execute `node games/divina-comedia/tests/research-release-browser.mjs`, `node games/divina-comedia/tests/dizimo-menu-entry-browser.mjs` e `node games/divina-comedia/tests/dizimo-ordinary-optin-browser.mjs` com Chrome e ambiente offline.
- As provas antigas da Selva 24 m em `tools/commit8-voxel-homologation.mjs` e `tools/selva-magic-terrain-browser.mjs` agora usam por padrão o HTML research sem lab. As variáveis de caminho continuam aceitas.
- TCC, catálogos, corpo articulado e engine genérica não foram removidos nem redefinidos. Outros parâmetros de A/B permanecem para classificação separada.
