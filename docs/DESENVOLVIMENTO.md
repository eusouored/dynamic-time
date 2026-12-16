# Desenvolvimento e testes

Use um ambiente Python separado e ferramentas atualizadas. Instale Playwright para os testes no Chrome e Pillow se usar comparação visual. Essas dependências são de desenvolvimento e ficam fora do painel.

```powershell
python -m pip install playwright
python tests/regressao.py
python tests/regressao.py projeto
python tests/regressao.py exportacao
python tests/regressao.py exportacao_reaberta
python tests/regressao.py exportacao_corrida
python tests/regressao.py descarregar
python tests/testar-payload.py simulado
python tests/testar-payload.py stress
```

O harness carrega somente os arquivos do painel numa rota fictícia interceptada pelo Playwright. As demais requisições da página são bloqueadas. `DYNAMIC_TIME_CHROME` permite escolher o executável do Chrome. `DYNAMIC_TIME_PLUGIN` seleciona a pasta do painel. Para comparação visual, instale Pillow, informe outra cópia via `DYNAMIC_TIME_BASELINE` e use `python tests/regressao.py visual`. Use `DYNAMIC_TIME_EVIDENCE` com uma pasta de saída existente para deixar as capturas fora da árvore do código.

## Instalador isolado

Gere o instalador apenas em uma cópia de trabalho. O pacote contém 13 arquivos de execução e licença; ferramentas, backups e dados do usuário ficam fora. O verificador usa somente um perfil temporário e um agente Adobe fictício.

```powershell
Push-Location installer
python prepare.py
$csc = Join-Path $env:WINDIR 'Microsoft.NETFramework644.0.30319csc.exe'
& $csc /nologo /target:winexe /optimize+ /debug- /platform:anycpu /out:Instalador-teste.exe /win32icon:DynamicTime.ico '/resource:DynamicTime.ccx,DynamicTime.ccx,private' /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll Installer.cs PayloadInfo.cs
& $csc /nologo /target:exe /out:FakeAdobeAgent.exe /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll FakeAdobeAgent.cs
python verify.py --exe Instalador-teste.exe --fake-agent FakeAdobeAgent.exe
Pop-Location
```

Pare ao primeiro erro de build. Em uma atualização real aprovada, feche o Premiere antes de instalar. O instalador preserva o diretório de histórico e mantém a cópia anterior do código fora da pasta ativa. Depois de uma interrupção, ele pode restaurar a cópia e pedir uma segunda execução. O teste com o agente fictício não valida o registro no Creative Cloud, a assinatura, a compatibilidade nativa ou o encaixe no host.
