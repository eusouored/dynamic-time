# Dynamic Time

Painel para acompanhar o tempo de edição por projeto no Adobe Premiere Pro. Exibe o total acumulado, permite iniciar, pausar e retomar a contagem e exporta relatórios CSV.

**Status do projeto.** Código em revisão final antes da publicação. O manifesto permanece em 1.0.0. Este pacote inclui o código do instalador para Windows, e uma versão executável correspondente ainda está pendente.

## Uso

- O painel identifica o projeto ativo salvo e guarda o tempo no armazenamento local do Adobe UXP. O histórico inclui tempo trabalhado, pausas e ajustes manuais, com totais por dia.
- Use **Iniciar**, **Pausar** e **Retomar**. O menu reúne ações de ajuste, desfazer, relatório e exportação. A contagem entra em estado de inatividade quando o painel deixa de detectar atividade pelo período configurado no código.
- Em proporções baixas, o painel reorganiza os controles. No menor formato fica só o cronômetro. Amplie o painel para acessar novamente as ações. A área de encaixe efetiva depende do Premiere.
- O CSV pode incluir nome e caminho do projeto. Trate o arquivo exportado e o armazenamento UXP como dados locais potencialmente particulares.

## Requisitos

| Finalidade | Requisito |
|---|---|
| Executar o painel | Adobe Premiere Pro no Windows. O manifesto declara mínimo 25.6. A validação nativa desta revisão segue pendente. |
| Gerar JavaScript e CSS | Python 3. Os scripts de build usam a biblioteca padrão. |
| Testes unitários | Node.js em uma versão LTS atualizada com `node:test`. |
| Testes no navegador | Chrome local e Playwright para Python. Pillow é opcional na comparação de imagens. |
| Compilar o instalador de teste | Windows e compilador do .NET Framework. Uma primeira instalação real depende do agente Adobe instalado pelo Creative Cloud. |

## Estrutura e build

| Caminho | Conteúdo |
|---|---|
| `plugin/` | Painel UXP, manifesto, CSS e JavaScript gerados e recursos visuais. |
| `src/` | Seções editáveis de núcleo, plataforma, interface e entrada. |
| `styles.tokens.css` e `palette.json` | Estilos e paleta compilados para o painel. |
| `tests/` | Testes de persistência, interação, regressão, edição simulada e estresse. |
| `installer/` | Código do instalador para Windows e agente Adobe de teste. |

```powershell
python build.py
python compile-styles.py
python build.py --check
node --check plugin/main.js
node --test tests/core.test.cjs
```

O build não precisa baixar pacotes. A geração do painel não abre o Premiere nem lê os dados dele.

## Teste, instalação e privacidade

As regressões imitam a API do Premiere no Chrome usando dados fictícios. O navegador exercita o JavaScript e o CSS do painel. O encaixe, eventos e diálogo de arquivos do host ainda dependem de teste no Premiere. Consulte [desenvolvimento e testes](docs/DESENVOLVIMENTO.md) para os comandos, a validação isolada do instalador e os limites.

O instalador da Revisão 2 antecede este código. Uma instalação limpa, quando houver pacote aprovado, usa o fluxo de CCX do Adobe Creative Cloud. A atualização preserva o ID e o diretório de dados. [Instalação de plugins UXP para Premiere Pro](https://developer.adobe.com/premiere-pro/uxp/plugins/distribution/install/)

## Licenciamento e contribuições

O código usa **MIT com Commons Clause 1.0** e é disponibilizável com acesso ao fonte. A condição restringe a comercialização nos termos definidos em [LICENSE](LICENSE). A distribuição do logo, da ampulheta e dos ícones com o projeto foi autorizada separadamente. Consulte [créditos e dependências](docs/TERCEIROS.md) e [segurança](SECURITY.md).

Para propor uma correção, descreva a versão, o resultado esperado e um caso reproduzível com dados fictícios. Adicione um teste para o comportamento alterado quando a infraestrutura existente permitir.
