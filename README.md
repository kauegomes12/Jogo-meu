# Vilarejo

Jogo de estratégia e simulação no navegador: um vilarejo de 100 pessoas, cada uma com ofício, paixão, personalidade e um defeito pesado. Tudo é produzido por alguém, em cadeias que se cruzam (trigo → farinha → pão; areia + cinza + carvão → vidro → óculos).

## Como jogar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
git clone https://github.com/kauegomes12/Jogo-meu.git
cd Jogo-meu
npm install
npm run dev
```

Abra no navegador o endereço que aparecer (normalmente http://localhost:5173).

### Controles

| Ação | Como |
|---|---|
| Pausar / continuar | Espaço ou ⏸ |
| Velocidade 1x / 3x / 6x | Teclas 1, 2, 3 |
| Mover o mapa | Arrastar |
| Zoom | Roda do mouse |
| Ver uma pessoa | Clicar nela no mapa, no nome no log ou na aba **Gente** |
| Mudar o ofício de alguém | Painel da pessoa → seletor **Ofício** (ela pode recusar) |
| Centralizar no armazém | C |
| Mapa do mundo / voltar à vila | M ou botão no canto do mapa |
| Ir até quem está com problema | Clicar num alerta (canto do mapa) |
| Mundo novo | Campo **seed** + **Novo mundo** (mesma seed = mesmo mundo) |

### O que observar

- **Aba Economia:** estoque, meta e situação de cada item. "Falta X", "faltam padeiros" ou "ninguém é oculista" mostram onde uma cadeia travou.
- **Log de acontecimentos:** roubos, flagrantes, bebedeiras, gente trancada em casa sem sabão, faltas no armazém.
- **Alertas** no canto do mapa: fome, frio, gente trancada, doentes sem remédio, gente infeliz ou em crise, comida acabando, cadeias travadas. Clique para ir até as pessoas.
- **Humor:** na ficha da pessoa, a barra de humor e cada motivo (+ e −). Abaixo da linha vermelha ela pode entrar em crise, e o tipo depende do defeito: o preguiçoso faz greve, o briguento parte para a briga, o covarde pode ir embora. A aba **Gente** lista os mais infelizes primeiro.
- **Doenças:** gripe no inverno, disenteria com sujeira (sem sabão). O erveiro colhe ervas, o curandeiro faz remédio e visita quem está de cama.
- **Convívio:** à noitinha o povo vai à **taverna** (lazer e uma caneca, se a cerveja não estiver em falta). Quem fica perto de gente conversa: boas conversas viram **amizades**, discussões viram **rivalidades** (o briguento discute três vezes mais). A ficha mostra amigos e rivais; a morte de um amigo pesa no humor.
- **Fé:** o sacerdote celebra missa na **capela** de manhã e à noitinha (com velas, feitas de gordura, a missa é mais bonita). Devotos precisam mais dela; céticos, nada.
- **Conforto:** o carpinteiro faz **móveis**; cada casa quer 3. Casa vazia tira humor, casa mobiliada dá. Os móveis quebram com o tempo.
- **O tempo:** 1 dia = 1 minuto em 1x. O inverno chega no 30º dia (≈ 5 min em 6x): sem lenha e sem comida estocada, as pessoas sofrem.

## Para desenvolvedores

Veja `CLAUDE.md` (arquitetura e regras) e `GAME_DESIGN.md` (design e roteiro).

```bash
npm test                                   # testes
npm run sim -- --seed 42 --minutos 10      # simulação sem interface, imprime o log
```
