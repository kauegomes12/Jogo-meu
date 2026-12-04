# Game Design — documento curto

*Nome provisório: "Vilarejo". Documento vivo: no máximo 2 páginas.*

## Fantasia e pilares

Você observa e conduz uma sociedade que **se conta sozinha**, num mundo grande onde vilarejos nascem, crescem e um dia viram cidades. As histórias não são roteirizadas: nascem de pessoas imperfeitas tentando sobreviver e prosperar.

1. **Pessoas, não números.** Todo número da economia é a soma de decisões individuais.
2. **Tudo é feito por alguém.** Cada pão, machado, sabão ou óculos foi produzido por um NPC, a partir de insumos produzidos por outros NPCs. As cadeias de produção se cruzam, e os subprodutos de uma alimentam outra (a cinza da lareira vira vidro e sabão).
3. **A geografia move a economia.** Os recursos estão em lugares concretos do mapa. Distância custa trabalho; mais adiante, regiões diferentes dão comércio, especialização e cidades.
4. **Defeitos têm dentes, e traços criam demanda.** O míope precisa de óculos, o maníaco por limpeza de sabão, o alcoólatra de cerveja. Uma sociedade funcional é uma conquista, não o padrão.
5. **Causa legível.** O jogador sempre consegue descobrir *por que* algo aconteceu ("os míopes estão sem óculos porque o único vidreiro é maníaco por limpeza e não sai de casa sem sabão").
6. **Influência indireta.** O jogador mexe nas condições (quem faz o quê; mais tarde, regras e políticas) e as pessoas reagem cada uma do seu jeito. Uma ordem ruim pode ser recusada.

**Filtro de conteúdo:** um item só entra no jogo se alguém precisa dele **e** se a falta dele gera uma história visível.

## Loop central

**Observar → Antecipar → Intervir → A sociedade reage → Ler a história → repetir.**

A tensão básica é **escassez sazonal × cadeias frágeis × pessoas imperfeitas**. O inverno cria a crise, as cadeias decidem o que falta e os defeitos decidem como a sociedade reage. A população nunca basta para todas as profissões, e escolher onde especializar é a decisão central.

## Os primeiros 5 minutos (experiência-alvo da Fatia 1)

| Tempo | O que acontece |
|---|---|
| 0:00 | Jogo **pausado**. Um mundo gerado por seed (rios, florestas, colinas) e um vilarejo de ~100 pessoas num vale. Barra do topo: data, estação, comida, combustível. |
| 0:30 | O jogador clica em pessoas: *"Bento, ferreiro (paixão: carpintaria). Trabalhador, honesto. **Alcoólatra**. Míope, sem óculos."* |
| 1:00 | Despausa em 2x. Lenhadores vão à floresta, mineradores às colinas, o padeiro busca farinha no armazém. |
| 2:30 | No painel de economia: *"Óculos: falta vidro. O vidreiro está em casa, sem sabão."* O jogador segue a cadeia até a causa. |
| 4:00 | Outono: a meta de comida para o inverno não vai ser atingida. Mover gente para o campo tira gente do carvão, e sem carvão não há ferro nem ferramentas. **Primeira decisão de verdade.** |
| 5:00 | O inverno começa. As consequências virão sozinhas. |

## Roteiro de fatias

- [x] **1. Mundo e primeiro vilarejo.** Mundo procedural (512×512), vilarejo de ~100 civis, ~20 profissões, ~28 itens, ~22 traços em JSON, economia de receitas com armazém e metas, estações, fome, frio, roubo e morte, tempo real, painéis, simulação headless.
- [ ] **2. Ver a vila de perto.** Mapa local do vilarejo (gerado a partir do mundo), casas com paredes, portas e móveis, árvores cortadas que rebrotam, pessoas andando com desvio de obstáculos, pixel art própria, alertas, log agrupado. O mapa do mundo continua para as fases seguintes.
- [ ] **3. Necessidades e humor.** Sede, saúde (doenças, curandeiro, ervas), conforto, lazer (taverna), companhia, segurança, fé, status; humor somando tudo; **crises de humor conforme o defeito** (bebedeira, briga, greve, roubo, ir embora).
- [ ] **4. Dinheiro, salários e guarda.** Carteiras, oficinas com dono que paga salário, mercado com preços pela falta, dinheiro conservado (nunca surge do nada), troca de emprego por salário conforme a personalidade. Impostos pagam a **guarda** (armas do ferreiro), que pega ladrões; guarda corrupto ou covarde.
- [ ] **5. Vários vilarejos.** 4 a 6 vilarejos, carroceiros, comércio com dinheiro, migração, rotas. **Bandidos** surgem de expulsos e famintos; milícia de civis, feridos.
- [ ] **6. Laços e famílias.** Opinião e memória, amizade, rivalidade, traição em cascata, casamentos, nascimentos, envelhecimento. Replay exportável.
- [ ] **7. Construção e crescimento.** NPCs constroem; aldeia → vila → cidade por limites em dados: **cidades emergem**.
- [ ] **8. Autoridade e leis.** Líderes, legitimidade, políticas (imposto, racionamento, punição), reação conforme a personalidade. Save/load.
- [ ] **9. Reinos, diplomacia e guerra.** Culturas, reinos, diplomacia; exércitos tirados da economia (soldado não planta), abastecimento, guerra como consequência.
- [ ] **10. Invenção e eras.** Inventores destravam receitas; a indústria chega e, com ela, o plástico.
- [ ] **11. Jogar como alguém.** De plebeu a governante. **Futuro:** novas espécies e civilizações.

## Decisões tomadas na Fatia 1

- **Tempo:** 1 dia = 12 s em 1x, estação = 10 dias (2 min), ano = 8 min. Em 10 minutos o jogador vê um ano inteiro.
- **Bico:** quem fica sem trabalho no próprio ofício só ajuda em coleta (campo, floresta, mina) ou no ofício da paixão. Assim comida e lenha se ajustam sozinhas no inverno, mas as cadeias especializadas (vidro, óculos, ferro) dependem do jogador.
- **Mão de obra disputada:** a produção por pessoa foi calibrada para que ~100 pessoas mal deem conta; tirar um grupo de ofício derruba cadeias inteiras (sem lenhador não há pão).
- **Comida de emergência:** em desespero, come-se grão e caça crus (rendem pouco). Evita o absurdo de morrer de fome com o celeiro cheio quando faltam moleiros.
- **Crises só quando são reais:** "passando fome", "trancado em casa" e "sem cerveja" só aparecem no log quando não há o recurso no vilarejo.
- **Abstração aceita:** a cinza das lareiras volta ao armazém quando alguém leva lenha para casa.

## Decisões adiadas de propósito

- **Dinheiro e mercado:** a Fatia 1 usa um armazém comunitário com metas calculadas pelas necessidades (Fatia 4).
- **Nível de detalhe na simulação** (detalhar só onde o jogador olha): adiado até medirmos lentidão real.
- **Pathfinding:** a Fatia 1 usa linha reta e só escolhe locais de trabalho alcançáveis sem cruzar água; A* entra na Fatia 2.
- **Construção:** as casas e oficinas iniciais já existem; tudo que é consumido ou se desgasta é produzido.
- **Framework de UI, ECS:** só quando uma fatia provar a necessidade.
