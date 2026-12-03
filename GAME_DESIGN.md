# Game Design — documento curto

*Nome provisório: "Vilarejo". Documento vivo: no máximo 2 páginas.*

## Fantasia e pilares

Você observa e conduz uma sociedade que **se conta sozinha**. As histórias não são roteirizadas: nascem de pessoas imperfeitas tentando sobreviver e prosperar.

1. **Pessoas, não números.** Todo número da economia é a soma de decisões individuais. A comida acabou porque *alguém* a escondeu, *alguém* não trabalhou, *alguém* comeu demais.
2. **Defeitos têm dentes.** Ninguém é perfeito, e os defeitos pesam de verdade. Uma sociedade funcional é uma conquista, não o padrão.
3. **Causa legível.** O jogador sempre consegue descobrir *por que* algo aconteceu ("Rui roubou de Marta porque estava há 2 dias sem comer e sabia que ela guardava comida em casa").
4. **Influência indireta.** O jogador mexe nas condições (quem faz o quê, regras, políticas) e as pessoas decidem como reagir, cada uma do seu jeito. Controle direto de uma pessoa só no futuro modo "jogar como alguém".

## Loop central

**Observar → Antecipar → Intervir → A sociedade reage → Ler a história → repetir.**

- *Observar:* mapa, recursos, estação, pessoas e o log de eventos.
- *Antecipar:* a pressão vem do calendário (o inverno chega) e das pessoas (o ganancioso está acumulando).
- *Intervir:* realocar trabalho; mais tarde, políticas, leis, punições, alianças.
- *Reagir:* cada civil interpreta a intervenção pela própria personalidade. Ninguém obedece como peça de xadrez.
- *Ler:* o log conta o que aconteceu e por quê, e isso alimenta a próxima decisão.

A tensão básica é **escassez sazonal × pessoas imperfeitas**. O inverno cria a crise e os defeitos decidem como a sociedade lida com ela.

## Os primeiros 5 minutos (experiência-alvo da Fatia 1)

| Tempo | O que acontece |
|---|---|
| 0:00 | O jogo abre **pausado**: um vilarejo de ~50 pessoas, campos, floresta, armazém e casas. Barra do topo com comida, madeira, estação e "dias até o inverno". |
| 0:30 | O jogador clica em pessoas: *"Bento, lenhador; trabalhador e honesto; **glutão**. Paixão: agricultura. Com fome."* Cada uma é uma pequena promessa de problema. |
| 1:00 | Despausa em 2x. Gente indo para o campo e para a floresta; o log mostra pequenas coisas. |
| 2:30 | O log destaca: *"Marta levou 12 de comida do armazém para casa (gananciosa)."* O jogador percebe um padrão. |
| 4:00 | Outono: a projeção mostra que a comida não chega até o fim do inverno. O jogador tira lenhadores da floresta e põe no campo, mas aí falta madeira para aquecer as casas. **Primeira decisão de verdade: comida × calor.** Quem foi tirado da sua paixão rende menos. |
| 5:00 | O inverno começa. A tensão está montada; as consequências virão sozinhas. |

## Roteiro de fatias

Cada fatia termina jogável, testada e com commit. A ordem pode mudar conforme o que aprendermos.

- [ ] **1. Vilarejo vivo.** Civis com profissão, paixão, traços e defeito (JSON); comida e madeira; estações; fome, frio, roubo e morte; tempo real com pausa e velocidades; mapa, painel do civil, log; realocar profissão como única alavanca do jogador; simulação headless.
- [ ] **2. Laços e memória.** Opinião entre pessoas (esparsa), memória de eventos ("ele me roubou"), amizade, rivalidade, famílias, nascimentos. Primeiras cascatas: roubo → rancor → vingança. Exportar e importar replay (seed + comandos).
- [ ] **3. Autoridade e regras.** Um líder ou conselho, legitimidade, primeiras políticas (racionamento, punição de roubo, divisão do trabalho) e reação das pessoas conforme a personalidade. Save/load.
- [ ] **4. Economia de vilarejo.** Mais recursos e ofícios, construções, ferramentas, trocas entre famílias, desigualdade.
- [ ] **5. Vizinhos e cultura.** Várias aldeias com culturas em JSON, comércio, mapa regional, primeiras relações entre comunidades.
- [ ] **6. Geopolítica e diplomacia.** Reinos, personagens com ambição, alianças, reivindicações, traição política; guerra como consequência, não como foco.
- [ ] **7. Jogar como alguém.** Escolher qualquer pessoa, de plebeu a governante, e viver por ela.
- [ ] **Futuro.** Surgimento de novas espécies e civilizações.

## Decisões adiadas de propósito

- **Framework de UI (React/Preact):** adiado até os painéis ficarem complexos (provavelmente Fatia 3).
- **ECS / otimização para milhares de civis:** adiado até medirmos lentidão de verdade.
- **Pathfinding com obstáculos:** a Fatia 1 usa movimento em linha reta.
