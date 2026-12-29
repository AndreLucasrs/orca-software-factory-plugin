# Software Factory (plugin do Orca)

[English](README.md) | Português

[Abrir no Orca](https://orca.dev/plugins/andrelucasrs.software-factory?catalog=community)

Um painel na barra lateral direita do [Orca](https://github.com/stablyai/orca) para a [orca-software-factory](https://github.com/AndreLucasrs/orca-software-factory). Ele lista os jobs da fábrica, mostra as etapas de cada um, abre os artefatos e o relatório do [delivery-lens](https://github.com/AndreLucasrs/delivery-lens), responde decisões pendentes e começa jobs novos.

## Começando

1. Instale o **Software Factory** pelo catálogo da comunidade do Orca (ou pelo link acima) e aprove.
2. Abra o painel (ícone de martelo). O cartão de configuração confere a CLI `factory`, o Node 24, a orquestração do Orca, o git e o delivery-lens, e instala o que faltar com um clique. O Node você instala por conta própria (nodejs.org, fnm ou nvm).
3. Em **Como começar**, escolha um projeto e clique em **Rodar factory init**.
4. Revise o `factory/checks.sh` e faça commit de `factory/` e do `.gitignore`.
5. Clique em **+**, escolha o tipo, cole o card e comece o job.

Precisa do Orca 1.4.259 ou mais novo, com a orquestração ligada (Settings → Experimental).

## O que dá para fazer no painel

- Acompanhar cada job: etapas, agentes, vereditos, durações e um botão por artefato.
- Abrir o `report.html` no navegador do Orca.
- Responder uma decisão pendente (aprovar, rejeitar, mais uma rodada), mandar a informação que faltava ou tentar de novo um job que falhou.
- Retomar um job cujo processo morreu.

Cada ação mostra antes o comando `factory` exato e roda num terminal do Orca, onde você acompanha. A fábrica precisa de um terminal do Orca porque a Run da orquestração pertence ao terminal que a criou.

O painel segue o idioma do Orca (pt, en, es, de, fr, zh, ja). O formulário de job novo também escolhe o idioma em que os agentes escrevem os artefatos.

## Configurações

| Chave | Padrão | Para que serve |
|---|---|---|
| `factoryCommand` | `factory` | uma CLI fora do PATH, por exemplo `node /caminho/orca-software-factory/bin/factory.js` |
| `setupCommand` | vazio | algo para rodar antes, por exemplo `eval "$(fnm env)" && fnm use 24 >/dev/null` |
| `language` | `auto` | forçar um idioma no painel |

O [docs/development.md](docs/development.md) (em inglês) explica o comportamento do painel, as APIs do Orca que ele usa, o escape de texto para o shell e os comandos de desenvolvimento.

## Licença

MIT
