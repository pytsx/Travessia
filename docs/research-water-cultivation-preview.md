# Veredas — prévia de água física e cultivo

## Limite explícito

A prévia jogável `node tools/build.mjs veredas --water-cultivation-preview`
é uma evolução isolada de `--water-preview`, não uma troca do cantil normal.
O domínio do protótipo é a mesma bacia residente, seed 4172 / climatologia
regional-v1, delimitada em [1,5] × [1,6] m. O rio existente é **uma fronteira
externa de entrada verificada** pela mesma autoridade geométrica do cantil;
não é um rio finito simulado. Não há cobrança de teste de 40 L no artefato
jogável. Cada captação tem recibo e volume em m³, limitado a 0,001 m³ (1 L).

O slot `research:water-cultivation:v1:` é separado tanto do Veredas normal
quanto da prévia v1 do recipiente. O build normal não embute nenhum solver
de pesquisa e não pode habilitar a prévia por parâmetro de URL. O save do
cantil de três cargas e os campos meteorológicos antigos do cultivo não
são migrados ou reinterpretados como litros.

## Contrato da Travessia

`surface-basin.js` conserva o mesmo volume triangulado de superfície e o
mesmo recipiente opcional. Com `soilEnabled:true`, o checkpoint v3 possui
reservatórios subterrâneos de capacidade declarada, identificados pelo
host, e saídas explicitamente registradas. Em todo passo:

```
fontes externas medidas = superfície finita + recipiente
                         + água retida no solo
                         + evaporação superficial + evaporação do solo
                         + drenagem para fora da zona modelada
                         + absorção pela cultura
```

O volume infiltrado é uma **transferência**, não mais uma fonte. Uma
irrigação direta retira do recipiente precisamente o volume admitido pelo
reservatório. Se o recipiente está vazio ou o solo saturado, não há
recibo nem mutação de volume. O mínimo da medida na UI é 1 mL; o solver
conserva em precisão de microlitros. A captação lê exclusivamente a água
livre cuja coluna molhada é real; não retira água de um reservatório
subterrâneo. Recibos de entrada e custódia são identificados, ordenados,
deduplicados; cada compartimento também reconcilia as transferências
diretas e infiltradas com suas saídas. Uma recusa de armazenamento
retrocede a transação. Invalidar um receptor ou taxa de evaporação
rejeita a etapa acoplada inteira, antes da publicação de fluxo.

A infiltração limita a retirada pela interseção **real** do polígono
molhado nativo e da zona radicular, quantidade de água livre, capacidade
remanescente e taxa de permeabilidade. A elevação da água frente à
zona radicular limita e reduz o fluxo capilar. A evaporação de superfície
usa a área molhada, não a área total do terreno; os sinais meteorológicos
locais modulam as taxas. Não há teleporte de água para um canteiro distante.

O host de Veredas usa a mesma autoridade de cultivo em solo seco:
identidade da cama, material, apoio e residência da região. A geometria
conceitual do reservatório ativo é uma faixa rasa de 0,4 × 0,4 × 0,05 m,
com fração disponível nominal de 0,15 (terra franca; 1,2 L) ou 0,10 (areia;
0,8 L). A área de chegada inclui o canteiro de 1,24 m e uma faixa capilar
lateral de 0,27 m. As taxas e alcance capilar são **parâmetros de pesquisa**
de escala jogável, não constantes de campo homologadas por um agrônomo.
Não existe aquífero volumétrico, pressão subterrânea 3D ou simulação
do rio inteiro nesta prévia. Drenagem sai contabilizada da zona local;
chuva e a rega antiga continuam fontes externas da umidade normalizada,
não geram litros fictícios no ledger.

A rotina existente de clima calcula a base normalizada do canteiro.
A contribuição física é a fração de volume realmente retida:
`umidade efetiva = min(1, umidade-base + volume-retido/capacidade)`.
A avaliação de crescimento do trigo consome essa umidade efetiva, em
seu próprio relógio de 60 ticks, sem escrever a umidade-base com litros.
A mesma leitura aparece no indicador de água e no material visual do
canteiro. O scheduler existente continua disponível; a fase física dos
poucos canteiros efetivamente hidratados respeita a fronteira fixa do
cultivo e não altera inimigos, KCC ou trabalho normal.

Ao descarregar a bacia, o solver não inventa evolução hidráulica que não
pôde observar: guarda o ledger exato, pausa fluxo/evaporação/absorção
física e só retoma sobre a mesma malha nativa certificada. O relógio
normal do clima/cultivo mantém sua regra existente. Não reaplica
retroativamente a contribuição física nos ticks ausentes. O recurso é
uma primeira prova local conservativa, não a homologação de toda uma
hidrologia aberta.

## Operação

1. Colete galho, pedra e sementes; fabrique uma pá/enxada e escave a
   depressão perto da origem (aprox. 3, 4,5).
2. Prepare um canteiro seco próximo (aprox. 3, 3,725); semeie trigo.
3. Escolha **Captar água** e clique na água real do rio; o recipiente
   indica os litros. Clique no ponto molhado da bacia para recapturar
   somente o volume disponível, se desejar.
4. Escolha **Depositar água** e clique no fundo da depressão para
   depositar água livre, ou clique no canteiro para irrigação direta.
   A linha de saldo distingue superfície, solo e saídas. Uma nova rega
   em solo saturado é recusada e conserva o restante no recipiente.
5. Salve ou afaste-se e volte; as quantidades medidas são persistidas.
   O cantil antigo permanece disponível e separado.

## Provas

- `node --import ./tools/test-physics.mjs --test tests/surface-basin*.test.mjs games/veredas/tests/conserved-cultivation.test.mjs`
  verifica preservação das versões, capacidade, saturação, contato,
  interseções espaciais, conservação, evaporação, atomicidade, reabertura
  e crescimento contra o mesmo relógio/clima sem contribuição física.
- `node tools/build.mjs veredas --water-cultivation-preview --test`
  e `node games/veredas/tests/conserved-cultivation-browser.mjs` usam
  a interface real, com probes exclusivamente de leitura; o smoke final
  abre o HTML público sem probes e o normal sem pesquisa. É possível
  gravar o percurso com `VEREDAS_RECORD=1`.
