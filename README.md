# Dynamic Time 1.0.1

Painel UXP para acompanhar o tempo de edição por projeto no Adobe Premiere Pro. A janela do instalador tem três etapas: boas-vindas, licença e instalação.

Requisitos declarados: Windows 10 ou 11 de 64 bits, Adobe Premiere Pro 25.6 ou posterior e Adobe Creative Cloud para registrar o painel. Pause a contagem e feche o Premiere antes de instalar. Depois, selecione **Janela → Plugins UXP → Dynamic Time**.

Esta versão usa o painel da Revisão 2. A atualização mantém o identificador `com.dynamic.time` e o armazenamento local do UXP.

## Código-fonte desta versão

- `plugin/` contém o JavaScript, o CSS, o HTML e os recursos exatos instalados.
- `installer/` contém o assistente para Windows, a lógica de instalação e o script de empacotamento.

No Windows, com Python 3 e o compilador C# do .NET Framework instalado, execute `python installer/build.py`. Os binários são gravados em `dist/`. O executável produzido localmente pode ter metadados de compilação diferentes dos do arquivo publicado.

## Licenças e créditos

Consulte [LICENSE](LICENSE) e [Créditos e dependências](docs/TERCEIROS.md).
