# Alcance de magia: percurso, não tempo apenas

Brasa anteriormente viajava até 80,5 m (23 m/s × 3,5 s) em
todos os ranks, embora a assistência de mira já usasse 38 m.
A regra de distância é uma capacidade genérica do runtime, não
uma segunda simulação. O host fornece a receita no lançamento
real pago ou na liberação conquistada. Tap e hold possuem
campos autorais independentes, inicialmente iguais; não há razão
de design comprovada para penalizar o Meteoro com menos alcance.

| Dom | Rank 1/2/3, metros, antes → depois | Carregado / observação |
|---|---|---|
| Brasa | 80,5/80,5/80,5 → 24/31/38 | Meteoro 24/31/38, explosão de impacto existente 5 m, rank 3 tap 3,5 m |
| Geada | 7/8/9 → igual | Nevasca +4 m; extração térmica mantém seus 7/11 m próprios |
| Laço | 16/20/24 → igual | Vórtice mesma área |
| Raio | 22/22/22 → igual | 8 m entre alvos por salto, até 4 alvos carregado, 3 em condução |
| Eclipse | 22/22/22 → igual | Colheita até 10 m a partir do jogador |
| Vendaval | 10/10/10 → igual | Tufão 10 m em todas as direções; empurrão 5/7/9 distinto do alcance |
| Alento | pessoal → igual | Renascença área 8 m |
| Véu | pessoal → igual | Espelho área 7 m, empurrão 6 m; retorno de disparo retém teto 80,5 m |

Os valores novos de Brasa são pilotos ajustáveis: rank básico
alinha aos atuais alvos de 22–24 m, rank máximo à anterior mira de
38 m, rank intermediário entre os dois. Os subníveis internos continuam
visuais; não são novos ranks físicos. Não há mudança a dano, mana,
recarga, velocidade, carga ou área de impacto. As outras magias não
viram projéteis: alvo, área, salto, auto e ritual mantêm sua regra
existente e os limites próprios; os números já definidos deixam de
ser constantes dispersas onde aplicável. Ritual de Brasa usa seu
alcance autoral anterior de 24 m, não desbloqueia objetivo distante.

O último segmento é truncado antes das consultas de todos os grupos.
Um contato real dentro do segmento ganha da expiração. Em ausência
de contato, `reason=range`, `contactId=null`, sem alvo, impacto
mecânico/térmico, dano, combo ou treino; a apresentação reutiliza
apenas dissipação de expiração. O alcance é do centro da esfera
varrida; o raio físico mantém-se. O orçamento é fraco, visit-local,
sem save, e segue a instância ao rebase. A ponte já descarta shots
ao aposentar capítulo. Retornos continuam únicos por geração.

Provas: `node --import ./tools/test-physics.mjs --test tests/projectile-runtime.test.mjs games/divina-comedia/tests/projectile-runtime.test.mjs games/divina-comedia/tests/cast-anytime.test.mjs`. Inclui os seis lançamentos reais pagos de Brasa/Meteoro, caminho 3D em quatro passos, rebase, curva, vida, contato final antes da fronteira, alvo e parede além do limite, e todas as 8 magias sem alvo. O cenário isolado não substitui navegação real no navegador.
