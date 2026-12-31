# Studio | ciclo C01

A amostra usa o Studio da revisão 781f78c252daf4653870ea9e323553a0befd6c15,
base aa2f2b3 (#507), após a primeira versão da #508. O ajuste posterior de
substrato preserva o acabamento ao iniciar a pintura e corrige o material
rochoso. A comparação de custo permanece na revisão medida.

## Como abrir e mudar a história

Em **Projeto → Abrir mundo**, escolha
[Divina-C01.json](../games/divina-comedia/projects/Divina-C01.json).
Esse arquivo saiu do botão de salvar do Studio. Em **Na cena**, escolha
o primeiro farol, mude a condição para **Oferecer mana** e o custo para
25. Salve como outro projeto e exporte. A indicação do jogo passa a exigir
a oferta. Com 24 o farol não acende. Com 25 acende e a recompensa do
local recompõe a mana. A verificação isolada está em
[tools/studio/c01-offer.mjs](../tools/studio/c01-offer.mjs).

Para começar do zero, abra um mundo vazio e clique com o botão direito
no solo. Um alvo pode ganhar uma interação e um guia pode receber voz,
aparência e uma escolha. O comando de acontecimento marca o ponto clicado.
A faixa da cena cria e liga o destino na mesma edição da missão. A vista
da campanha e a faixa leem a mesma coleção. As ligações rápidas entre
cenas são discretas. Para usar o perfil da aventura de oito regiões,
monte oito cenas em linha e abra **Projeto → Criar aventura a partir das cenas**.
A nova aba deriva os títulos e objetivos e usa o catálogo de recursos por
região. Guarde o arquivo de cenas separadamente. A conversão não leva o
mundo livre, suas entidades e ramificações para a geografia do perfil.

## Medição

A planilha [Controle de experiência](https://docs.google.com/spreadsheets/d/1XiPBmtZriP9YTpWPEQxNGyNyIoBDZmyTbXVmRIkzLu0/edit)
conserva o C00. Com as mesmas 40 operações, foram 96 interações contra 140,
com meta de 107. Houve 18 reduções e 22 empates. O relógio de cada sessão
inclui espera de carregamento, capturas e gravação em SwiftShader. O teste
é roteirizado. Não estima tempo humano, descoberta espontânea ou FPS em GPU.

| Fluxo | C00 | C01 | Como conferir |
|---|---:|---:|---|
| C01 | 8 | 2 | Nome e escolha de lugar já criam o destino |
| C05, C06 | 4 + 2 | 2 + 1 | Botão direito, alvo e arraste |
| F00, F04 | 5 + 8 | 4 + 4 | Início, condição e objetivo na cena |
| D02 a D07 | 42 | 24 | Objetivo, saída, nome e lugar por ligação |
| J01, J04 | 4 + 7 | 2 + 4 | Guia, nome e fala, escolha com duas respostas iniciais |
| E01, E02 | 4 + 4 | 3 + 3 | Pincel, traço, volta à paisagem |
| M01 | 3 | 2 | Material e amostra |
| N02, N03 | 2 + 7 | 1 + 4 | Reinício e seleção de intervalo em um gesto |
| Demais 22 | 40 | 40 | Inclui salvar, exportar e validar |

São 50 cliques (dois direitos), 31 preenchimentos, cinco arrastes, cinco
teclas, quatro escolhas e um arquivo. Um preenchimento, seleção, tecla ou
gesto conta uma vez. Há 45 ações com origem e destino diferentes contando
menus e caixas de diálogo. As confirmações visuais têm peso zero. O HTML
de teste é aberto pelo navegador como condição inicial de jogo. Movimentação,
preparo de cenas, verificações adicionais e o percurso longo da aventura
ficam fora das 40. A interface de arquivos do sistema, foco e rolagem
automática do navegador ao alcançar controles não são medidos.
E05 levou duas seleções. F01 levou quatro ações frente à meta de três.

## Fronteiras das capacidades

A [matriz de integração](https://docs.google.com/spreadsheets/d/1PVmf_XCV0IfhYPKIVe18U_9oQfwX0mLrun5NGRD8-2E/edit)
permanece inalterada.

| Lacuna | Prova e limite |
|---|---|
| UX-001 a 005 | Projeto ou personagem → tomada A/B. Reinício, intervalo 438–850, motivo e autorização expressa. A validação depende do par e do caso. A política para JS e o estudo com recibo Python são arquivos separados. O ensaio é isolado. Sem promoção. |
| L01, L03 • QUEST × CAMPAIGN | O objetivo usa as etapas da cena. Um clique direito cria um marcador em chão livre. O grafo avançado ainda requer o inspetor. |
| L02, L04 a 06 • GENESIS × AUTHOR / PLAY / PUBLISH | O mapa promove a árvore sob o cursor a entidade protegida. Corrente regional e rajadas continuam na meteorologia. A validação só aceitava solo procedural. A fábrica agora combina o substrato com a base da camada sem remover a umidade. Ainda não há contrato de Gênese nesta base. |
| L07 | Vestimenta e comportamento do guia estão acessíveis no mundo. O elenco da aventura usa registros existentes. O catálogo livre de corpos e espécies continua incompleto. |
| L08 a 10 • RIGID × QUEST / AUTHOR | O centro do cilindro podia ficar fora do cone mesmo com o jogador encostado de costas. A superfície usa o volume rotacionado, com altura, visada e alcance reais. Sem outro foco, E oferece girar em contato e revalida o mesmo alvo. O editor sonda 24 direções e quatro folgas no KCC. O aviso é local e não garante uma rota desde o início. O alvo continua sólido. |
| L11, L12 • CAMPAIGN × PUBLISH | Os faróis, a ameaça e as feras usam o jogo. As pontes se provam separadamente do percurso de simulação. O molde rápido de margem continua uma transição discreta. |
| L13 a 19 | O jogo publicado executa os oito cenários. O documento carrega encontros, falas, requisitos e composição de recursos. A ordem, a topologia, parte da geografia, ritos, reações, golpes e finais permanecem no perfil e nos módulos do jogo. |

**T05 permanece bloqueada para autoria livre.** O percurso visual parte de
um mundo vazio, cria e salva as cenas, combina os recursos, reabre, publica,
altera e ensaia. São 156 gestos da jornada mais três de P02. O resultado
executa o jogo real a partir do documento. O compositor ainda usa uma ficha
longa por região e lugares fixos. A igualdade dos cenários medidos não
prova criação livre de outro jogo equivalente.

## Reprodução local

Use as dependências do repositório, Node 24, Python e Chromium com WebGL 2.
Defina CHROME_BIN caso o navegador não esteja no caminho do Playwright.
Os arquivos de autor saem de controles visíveis. As condições artificiais
de teste de combate, saves e pontes ficam nos programas de QA separados.

```sh
node tools/build-studio.mjs
node --import ./tools/test-physics.mjs --test --test-concurrency=3 tests/*.test.mjs games/*/tests/*.test.mjs
python3 -B tools/motor/test_trainer.py
mkdir -p dist/c01qa dist/c01n4
node tools/studio/c01-browser.mjs editor dist/c01e
node tools/studio/c01-browser.mjs environment dist/c01a
node tools/studio/c01-browser.mjs cast dist/c01j
node tools/studio/c01-browser.mjs neural dist/c01n
cp dist/c01n/Politica.json dist/c01n4/
HEADLESS_REVIEW=1 FILM=0 node tools/studio/c01-browser.mjs candidate dist/c01n4
node tools/studio/c01-browser.mjs author dist/c01d2
C00=Divina-Exploratoria-C00-escala1.json node tools/studio/c01-browser.mjs previous dist/c01x2
for d in Divina-C01 Oferta; do
  node --import ./tools/test-physics.mjs tools/studio/c01-offer.mjs dist/c01d2/$d.html dist/c01d2/$d.json dist/c01qa/$d-actions.json
done
p=dist/c01d2/Divina-C01.html
TRAVEL_SAVE=dist/c01qa/volta node --import ./tools/test-physics.mjs tools/adventure-journey.mjs "$p" dist/c01qa/c01.json fire
for gift in ice pull; do
  node --import ./tools/test-physics.mjs tools/adventure-journey.mjs "$p" dist/c01qa/$gift.json $gift
done
node --import ./tools/test-physics.mjs tools/adventure-actions.mjs "$p" dist/c01qa/acoes.json
node tools/adventure-ending.mjs "$p" dist/c01qa/volta-7.json dist/c01qa/flora
CHAPTERS=0,1,2,3,4,5,6,7 node tools/adventure-visual.mjs "$p"
SNAP_DIR=dist/c01qa/travessias node tools/adventure-bridges.mjs dist/c01d2/Divina-C01.json
```

Use o arquivo original da auditoria no comando C00. No ensaio de Aqueronte
a opção HEADLESS_REVIEW configura o dispositivo nativo de áudio silencioso e
o modo de mouse do teste de supervisão. A autoria não usa essa opção.
O jogo de QA das pontes habilita instrumentação e uma missão de origem
preparada por ligação. O percurso lógico usa o viajante e a passagem de
capítulo da simulação. A retomada final usa o save antes da última interação.
Veja [o procedimento da referência anterior à extração](studio-campanha.md)
para repetir a comparação com a main em árvore separada.

## Conferência do ciclo a partir dos registros

A medição pertence a 781f78c. A compilação b4526c2 reproduziu o mesmo HTML e
foi testada também nos dois solos restaurados. A sincronização b06ca6d com a
main eaa5e15 (#509) mudou a apresentação da casca na Selva. O projeto manteve os
mesmos bytes e foi publicado de novo pela interface. Mantenha os resultados
de cada revisão em pastas distintas. Os 51 IDs medidos incluem os 40 da
base e mais 11 IDs em 21 ações. O roteiro não atribui zero às tarefas bloqueadas.

Depois dos comandos acima, execute `node tools/studio/c01-check.mjs` para
recalcular os custos, verificar os resultados de cada sessão e cotejar os
dois HTMLs com seus projetos. O verificador espera as capturas e os JSONs
gerados pelas sessões indicadas. Com o pacote de evidências extraído,
execute na raiz do repositório
`node tools/studio/c01-check.mjs /caminho/das/provas c509 c509`.
O segundo e terceiro argumentos indicam as pastas, relativas à primeira,
dos resultados da oferta e das publicações. Nenhum arquivo é alterado.
