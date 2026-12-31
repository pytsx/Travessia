# Ambiente no Travessia Studio

## Ensaio de autoria

Abra **Ambiente** na barra da cena. Pinte em metros, com o norte para cima. O triângulo indica o início e os pontos laranja marcam objetos manuais. Um gesto corresponde a uma entrada no histórico. **Apagador** atua sobre a intenção escolhida. Ao apagar um rio, remove-se o curso conectado correspondente. **Reserva** exclui a regeneração e protege o relevo da área.

A primeira pintura em um terreno de superfície ativa exterior e material procedural. **Árvore narrativa** coloca um carvalho do catálogo, com ID da cena, tronco sólido e transformações editáveis no inspetor. O início, os objetos manuais, as construções e os caminhos autorados fornecem exclusões. O autor pode retirar a camada, preservando os objetos e as configurações de ambiente.

Trace o rio da nascente à saída. Se o traço obrigar a escavação excessiva, invadir uma proteção ou impedir uma saída, a edição é recusada antes de entrar no histórico. Um vale com travessia ou bacia existente continua dono do leito. Em **Paisagem 3D**, alterne **Margem** e **Vista alta**. Mude a observação para umidade ou colonização, avance uma seca e depois um período de chuva. Salve o projeto, reabra e exporte o HTML.

No jogo, use WASD para explorar, H para recolher uma pedra gerada até 3,2 m e J para depositá-la 1,9 m à frente em uma posição livre. O HTML usa armazenamento local do navegador. A retomada requer a mesma origem e perfil com acesso ao armazenamento. Em arquivo local, a política do navegador pode variar. As ações do jogador não reescrevem o JSON do autor.

## Dados e autoridade

- A propriedade opcional `ecology` v1 contém seed, bioma, densidade, traços em X/Z e períodos. Mundos antigos continuam no caminho original. Os limites de entrada são 192 traços, 4.096 pontos, 8 rios e 730 dias de cenário. O raster de 32² ou 64² células é derivado, assim como os IDs da distribuição em grade com deslocamento por semente.
- A climatologia regional precede a geração. O relógio espacial alimenta a evolução local. Insolação é uma aproximação de horizonte, orientação e copa. Drenagem agrega contribuição descendente em quatro vizinhos. Rocha, porosidade, fissuras, retenção e coesão condicionam a ocupação e o desgaste. Os índices são normalizados, sem calibração meteorológica.
- O rio usa busca com custo de desvio, comprimento e subida. Liga a saída à borda ou tenta uma confluência compatível. O perfil longitudinal desce, e o talude converge para o terreno original. A ocupação visual e a imersão usam a mesma diagonal dos triângulos físicos. A variação do nível responde à água retida. A aproximação não conserva vazão e não resolve cheias.
- O agendador compartilhado atende uma das 16 parcelas a cada 120 ticks. O cenário acelera um dia ecológico em 1.920 ticks. O relógio de iluminação permanece independente. Os períodos autorais são reexecutados na ordem declarada. Estações alteram a forçante de água e temperatura. A vegetação responde por cobertura, vigor e altura do capim. Os troncos mantêm sua identidade durante a partida.
- A projeção regional opcional empacota umidade, colonização, cobertura e sedimentos em RGBA8. Os modos R8 e RG8 dos demais consumidores permanecem disponíveis. A fábrica PBR usa a ocupação do musgo sobre o sinal do substrato e a cache de bakes. Pedras usam folhelho fraturado. A vegetação compartilha catálogo, vento e buffers por LOD. A camada não cria um passe de reflexão.
- A distribuição inicial é calculada para toda a área autorada. Chunks de 16 m indexam a seleção local. Os limites de desenho são 62 m para árvores, 39 m para o estrato intermediário e 22 m para capim. O personagem sincroniza obstáculos próximos em 12 m. A colisão é uma aproximação cilíndrica para a cápsula. Corpos rígidos independentes e NPCs não receberam um mundo florestal de colisão próprio.
- O terreno voxel conserva a malha, o datum do personagem, a paleta e o snapshot nativos. A consulta de habitat indexa apenas as faces expostas da revisão montada. Escavar reconstrói a consulta. O volume aceita pintura vegetal e reservas. A edição de cursos e os objetos manuais seguem as restrições do editor volumétrico. A camada PBR espacial do solo aplica-se aos terrenos de superfície.
- O checkpoint retém quatro campos float32, o cursor do agendador, os relógios individuais, os IDs retirados e os pontos de reposição. O jogo avulso guarda o clima e a matéria no armazenamento versionado, após ações, ao mudar de dia e ao sair da página. O armazenamento recusa um escritor concorrente desatualizado. A campanha usa o próprio save. No jogo avulso a posição de partida continua sendo a do projeto.

## Como reproduzir

Com as dependências do repositório e Chrome com WebGL2, execute na raiz do projeto.

```sh
npm test
npm run build
node --test tests/living-environment.test.mjs
CHROME_BIN=/caminho/do/chrome node studio/workspace/ecology-browser.mjs
CHROME_BIN=/caminho/do/chrome node studio/workspace/ecology-voxel-browser.mjs
node studio/workspace/ecology-cost.mjs
node studio/workspace/ecology-example.mjs
```

Os arquivos vão para `dist/ecology`. O ensaio usa gesto real no mapa, duas exportações pelo Studio, rede desligada e uma recarga entre ações do jogador. O controle conserva o carvalho manual, o relevo original, o bioma, o histórico climático e a posição inicial. Só a lista de traços fica vazia. Os tempos representam intervalos entre quadros que emitiram comandos WebGL, incluindo o trabalho do navegador. Os contadores incluem comandos instanciados e passes de sombra. Samplers e atributos são máximos por programa usado. A contagem de texturas acompanha criação e descarte no contexto observado.

A prova de reutilização consulta o terreno e a umidade de origem da Selva, além do terreno, materiais, rio e climatologia de Veredas. A Selva complementa os canais ausentes com os valores do bioma do ensaio. Os dois consumos são de leitura. A campanha e o mundo padrão dos jogos mantêm sua direção visual atual. Os resultados de SwiftShader servem para identificar custo e regressões. A homologação de desempenho na GPU de destino permanece aberta.
