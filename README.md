<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="plugin/assets/logo.svg">
    <img alt="Dynamic Time" src="docs/imagens/logo-claro.svg" width="244">
  </picture>
  <p><strong>Acompanhe o tempo de edição de cada projeto.</strong></p>
  <p><a href="https://github.com/eusouored/dynamic-time/releases/download/v1.0.2/Instalar-Dynamic-Time-1.0.2.exe"><img alt="Baixar instalador do Dynamic Time 1.0.2 para Windows" src="https://img.shields.io/badge/Baixar_instalador-1.0.2-5FD38D?style=for-the-badge"></a></p>
  <p><a href="https://github.com/eusouored/dynamic-time/releases/tag/v1.0.2"><strong>Ver a versão 1.0.2</strong></a> · <a href="https://github.com/eusouored/dynamic-time/releases">Todas as versões</a></p>
  <p>Adobe Premiere Pro para Windows · versão mínima declarada: 25.6</p>
</div>

O Dynamic Time é um painel UXP que conta o tempo do projeto ativo salvo no Premiere. Ele mostra o total acumulado e o tempo da sessão, com histórico no armazenamento local do plugin.

- **Contagem.** Inicie, pause e retome pelo painel. Quando o plugin deixa de detectar atividade pelo intervalo configurado no código, entra em estado de inatividade.
- **Histórico e ajustes.** Consulte os totais por dia, incluindo tempo trabalhado, pausas e ajustes manuais. O menu também tem a opção de desfazer ajuste e de exportar o relatório em CSV.
- **Painel responsivo.** O painel reorganiza os controles quando fica baixo ou estreito. No menor formato, só o cronômetro fica visível. Amplie o painel para voltar aos controles.

## Interface

<div align="center">
  <img src="docs/imagens/painel-normal.png" width="360" alt="Painel normal do Dynamic Time com Projeto Demonstração, estado Contando, total de 01:23:52 e botão Pausar">
  <p><sub>Painel normal · 360 × 300 px</sub></p>
  <img src="docs/imagens/painel-compacto.png" width="486" alt="Painel compacto em uma linha com nome do projeto, estado, cronômetro, botão Pausar e menu">
  <p><sub>Painel compacto · 486 × 105 px</sub></p>
</div>

Capturas reais do painel da versão 1.0.0 renderizado no Chrome com o UXP simulado e dados fictícios. As dimensões mostram a área interna do painel. O tamanho mínimo de encaixe depende do Premiere.

## Instalação

Baixe o [instalador do Dynamic Time 1.0.2 para Windows](https://github.com/eusouored/dynamic-time/releases/download/v1.0.2/Instalar-Dynamic-Time-1.0.2.exe). Pause a contagem e feche o Premiere antes de executá-lo. Depois de reabrir o aplicativo, acesse **Janela → Plugins UXP → Dynamic Time**. [Como instalar plugins UXP no Premiere](https://developer.adobe.com/premiere-pro/uxp/plugins/distribution/install/)

O manifesto declara Premiere Pro 25.6 ou posterior. Os fluxos de contagem, persistência e interface foram exercitados no Chrome com o UXP simulado. A instalação, o encaixe e os eventos nativos ainda estão em validação no Premiere.

## Como funciona

| Parte | Função |
| --- | --- |
| `plugin/` | Painel UXP, manifesto e recursos. |
| `src/` | Contagem, persistência, integração com o Premiere e interface. |
| `styles.tokens.css` e `palette.json` | Estilos e paleta usados para gerar o CSS do painel. |
| `tests/` | Testes de persistência, interface simulada e estresse. |
| `installer/` | Código do instalador para Windows e agente Adobe simulado para testes. |

O armazenamento UXP e os relatórios ficam locais. O CSV pode incluir o nome e o caminho do projeto, então revise o arquivo antes de compartilhá-lo.

## Desenvolvimento

Para gerar o JavaScript e o CSS, use Python 3. Os testes unitários usam uma versão LTS do Node.js com `node:test`.

```powershell
python build.py
python compile-styles.py
python build.py --check
node --check plugin/main.js
node --test tests/core.test.cjs
```

Para testes em navegador, use Chrome e Playwright para Python. Pillow é opcional para a comparação visual. A compilação do instalador de teste exige Windows e o compilador do .NET Framework. A primeira instalação real depende do agente Adobe instalado pelo Creative Cloud. Veja [desenvolvimento e testes](docs/DESENVOLVIMENTO.md).

## Licenças e créditos

O código é disponibilizado sob [MIT + Commons Clause 1.0](LICENSE). O logo, a ampulheta e os ícones têm autorização de distribuição separada. Consulte [créditos e dependências](docs/TERCEIROS.md) e [segurança](SECURITY.md).

Ao propor uma correção, informe a versão, o comportamento esperado e um exemplo reproduzível com dados fictícios. Sempre que possível, inclua um teste para o comportamento alterado.
