# Retro Soccer: World Edition

![Logo oficial](assets/logo-retro-soccer-world-edition.png)

Jogo de futebol retrô de seleções e clubes, feito em HTML, CSS e JavaScript puro, sem etapa de build. O campo usa proporções oficiais (105 x 68 m em escala própria), com grande/pequena área, marca do pênalti, círculo central e gol na mesma razão do campo real.

**Jogar online:** https://raw.githack.com/rbsaless/retro-soccer-v3/main/index.html

## Controles

- Setas: mover
- S: passe
- D: chute (segure para carregar a força; sem Q ele sobe, carga máxima pode isolar ou buscar o ângulo)
- Q + D: chute rasteiro (segure Q junto da carga: ganha força, mas vai rasteiro; Q fora da carga baixa a mentalidade)
- Lateral, tiro de meta e escanteio: setas miram, S cobra curto e D cobra forte/longe
- E: correr
- A: lançamento (com a bola) / carrinho (sem a bola); a CPU também dá carrinho em último recurso
- ESC: pausar

## Estrutura

```text
index.html        página do jogo
css/              estilos
js/               lógica do jogo
js/data/          dados dos times
squads-data.js    elencos gerados (arquivo grande, fica na raiz)
musicas/          trilhas e sons
assets/           logo oficial e folhas de sprites dos jogadores (assets/sprites/)
tools/            scripts de apoio (não fazem parte do jogo)
```

Para rodar localmente, sirva a pasta com qualquer servidor estático, por exemplo `python3 -m http.server`, e abra o endereço no navegador.

## Jogadores (sprites v2)

Modelo visual do pack de sprites em 8 direções, recolorido por uniforme
(cores, padrão, número real nas costas, pele/cabelo por jogador), com
animações de parado, corrida (8 quadros), chute (4 tempos), passe,
cabeceio, comemoração, carrinho, queda, goleiro pronto e mergulho.
As poses extras foram geradas com o mesmo modelo do pack
(`tools/gerar_poses_extras_v2.py`).
