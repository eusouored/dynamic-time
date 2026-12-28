# Dynamic Time 1.0.5

Painel UXP para acompanhar o tempo de edição por projeto no Adobe Premiere Pro. A janela do instalador tem três etapas: boas-vindas, licença e instalação.

Requisitos declarados: Windows 10 ou 11 de 64 bits, Adobe Premiere Pro 25.6 ou posterior e Adobe Creative Cloud para registrar o painel. Pause a contagem e feche o Premiere antes de instalar. Depois, selecione **Janela → Plugins UXP → Dynamic Time**.

Esta versão usa o painel da Revisão 2. A atualização mantém o identificador `com.dynamic.time` e o armazenamento local do UXP.

## Código-fonte desta versão

- `plugin/` contém o JavaScript, o CSS, o HTML e os recursos exatos instalados.
- `installer/` contém o assistente para Windows, a lógica de instalação e o script de empacotamento.

No Windows, com Python 3.10 ou posterior e o compilador C# do .NET Framework instalado, execute `python installer/build.py`. Os binários são gravados em `dist/`. O executável produzido localmente pode ter metadados de compilação diferentes dos do arquivo publicado.

## Validação local

- Sintaxe do painel: `node --check plugin/main.js`.
- Regressões sem dependências: `node --test tests/persistence.test.cjs`, a partir da raiz.
- Simulação UXP com Chrome e Playwright Python instalados: `python tests/uxp_simulado.py --stress`.
- Teste do instalador após o build: `python tests/installer_test.py` cria perfis temporários com dados fictícios e um agente simulado.
- Instalador: `python installer/build.py`. O registro do plugin depende do agente Adobe e deve ser confirmado no Premiere.

O JavaScript distribuído é editado em `plugin/main.js` e contém os módulos em um único arquivo. O CSS efetivo está em `plugin/styles.css`.

Após uma suspensão detectada, a contagem do projeto já iniciado retoma quando a timeline volta a avançar de forma contínua ou quando há edição. Um intervalo longo sem atualizações não é somado ao total. Pause manualmente antes de sair se o host não sinalizar a mudança de visibilidade. A pausa manual permanece até você escolher **Retomar**.

A opção **Retomar ao dar play** para a troca de projeto vem desligada. Ela espera três avanços consecutivos próximos de 1× na mesma sequência em um projeto já iniciado na sessão. A verificação aguarda consultas simultâneas de projeto e aceita leituras espaçadas em até 3,2 segundos. A posição da timeline é um indício de reprodução. O Premiere precisa ser usado para conferir esse comportamento, incluindo a troca para outro aplicativo.

As consultas do projeto e da posição da sequência têm limite de 2,5 segundos. Se uma consulta expirar, o painel tenta de novo e ignora a resposta antiga. Esse limite não cancela a operação interna do Premiere.

Se o painel avisar que não pode salvar após falhas de leitura, preserve a pasta de dados e confira o acesso antes de reiniciar o painel. Enquanto a leitura estiver bloqueada, o tempo novo fica apenas na memória.

A gravação verifica `dados.tmp.json` antes de substituir `dados.json`. Falhas permanecem visíveis no painel e a próxima gravação pode recuperar um temporário previamente verificado. As cópias de versões anteriores do plugin feitas pelo instalador ficam em `Adobe/UXP/DynamicTimeBackups`, separadas da instalação ativa e dos dados de contagem.

## Licenças e créditos

Consulte [LICENSE](LICENSE) e [Créditos e dependências](docs/TERCEIROS.md).
