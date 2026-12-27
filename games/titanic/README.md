# Titanic · Vigília no Atlântico

Missão fictícia de resgate em uma área compacta do Atlântico. O navio e a lancha têm escala e disposição adaptadas à jogabilidade. O [estaleiro](assets/yard.js) monta os navios usando a geometria de casco da Travessia. Os [náufragos](src/survivors.js) usam os corpos, os rostos e as animações da plataforma com figurinos e coletes próprios. Os sons de motor, vento e sino são sintetizados localmente.

Na raiz, execute `npm ci` e `npm run build -- titanic`. Abra `dist/titanic.html` no Chrome ou Edge.

Cada ponto vermelho no radar identifica uma pessoa na água. Siga a seta relativa à proa. A menos de 6 m do alvo, reduza a velocidade a 2 m/s ou menos e segure E por dois segundos. O nadador se aproxima da lateral e ocupa um assento. Se soltar a tecla, mudar de alvo ou acelerar antes da hora, a ação é interrompida.

O próximo alvo é a pessoa mais próxima. Mantenha E para continuar enquanto houver alguém ao alcance ou use Tab para mudar de alvo. A lancha responde às ondas e afunda um pouco mais a cada embarque. Depois de recolher as nove pessoas, repita a manobra a menos de 10 m do ponto verde. A missão dura quatro minutos. No treino, não há prazo nem danos por colisão.

| Tecla | Ação |
| --- | --- |
| W, S | Acelerar e dar ré |
| A, D | Virar |
| Espaço | Frear |
| E | Resgatar ou desembarcar |
| Tab | Mudar de alvo |
| Mouse ou setas | Olhar sem mudar o leme |
| C | Voltar a olhar para a proa |
| V | Trocar de perspectiva mantendo o rumo |
| P, M | Pausa e som |

[Regras de navegação](src/voyage.js) · [Cena](src/sea.js) · [Testes](tests/)

Quaternius, MediaPipe, Three.js, Inter e Cinzel acompanham o HTML com os respectivos avisos de licença.

### Direção facial opcional

Após carregar a cena, `sea.passengers.express(0, 'focus', { x: 2, y: 1, z: 3 }, 2)` dirige um passageiro por dois segundos. O resultado expõe `capabilities` e `cancel()`. `sea.passengers.clearFaces()` devolve o controle ao piscar original. A cabeça inteira deste figurino não tem mandíbula articulada. Sem chamada explícita os passageiros continuam com a apresentação anterior. O modo dirigido respeita a preferência de movimento reduzido e o nível de detalhe. Não há escolha automática de emoção por resgate ou perigo.
