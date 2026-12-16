using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed class Wizard : Form
{
    private static readonly Color Surface = Color.FromArgb(27, 27, 31);
    private static readonly Color Raised = Color.FromArgb(46, 46, 52);
    private static readonly Color TextColor = Color.FromArgb(246, 246, 249);
    private static readonly Color Muted = Color.FromArgb(181, 181, 194);
    private static readonly Color Accent = Color.FromArgb(93, 211, 141);

    private readonly Func<string> install;
    private readonly Label[] steps = new Label[3];
    private readonly Panel[] pages = new Panel[3];
    private readonly Button cancel;
    private readonly Button back;
    private readonly Button next;
    private readonly CheckBox consent;
    private readonly TextBox license;
    private readonly Label statusTitle;
    private readonly RichTextBox status;
    private readonly ProgressBar progress;
    private int step;
    private bool busy;
    private bool installed;

    internal Wizard(Func<string> install)
    {
        this.install = install;
        SuspendLayout();
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        Font = new Font("Segoe UI", 9.5f);
        ClientSize = new Size(600, 500);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Text = Installer.Title;
        Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
        BackColor = Surface;
        ForeColor = TextColor;

        var mark = new Panel { Bounds = new Rectangle(36, 27, 38, 38), TabStop = false };
        mark.Paint += (sender, e) =>
        {
            e.Graphics.ScaleTransform(mark.ClientSize.Width / 38f, mark.ClientSize.Height / 38f);
            e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using (var brush = new SolidBrush(Accent))
            {
                e.Graphics.FillPolygon(brush, new[] { new Point(10, 7), new Point(27, 7), new Point(18, 17) });
                e.Graphics.FillPolygon(brush, new[] { new Point(9, 29), new Point(28, 29), new Point(18, 18) });
            }
        };
        Controls.Add(mark);
        AddLabel(this, "Dynamic Time", 92, 25, 470, 26, TextColor, true, 15f);
        AddLabel(this, "Versão " + Installer.PluginVersion + " · plugin UXP para o Adobe Premiere Pro",
                 92, 50, 470, 24, Muted);
        string[] captions = { "1  Boas-vindas", "2  Licença", "3  Instalação" };
        for (int index = 0; index < steps.Length; index++)
        {
            steps[index] = AddLabel(this, captions[index], 34 + index * 178, 80, 173, 24, Muted);
            pages[index] = new Panel { Bounds = new Rectangle(34, 123, 534, 295), Visible = false };
            Controls.Add(pages[index]);
        }
        AddRule(34, 110, 534);
        AddRule(0, 434, 600);

        var welcome = pages[0];
        AddLabel(welcome, "Mede o tempo que você passa editando cada projeto do Adobe Premiere Pro. A contagem começa quando você clica em Iniciar e pausa quando você para de editar.",
                 0, 2, 532, 43, TextColor);
        AddLabel(welcome, "O que será instalado", 0, 56, 532, 24, TextColor, true);
        AddBullet(welcome, "Painel Dynamic Time (UXP)", 83);
        AddBullet(welcome, "Contagem salva neste computador, sem internet e sem conta", 110);
        AddBullet(welcome, "Licença (LICENSE.txt) na pasta do plugin", 137);
        AddLabel(welcome, "Requisitos", 0, 176, 532, 25, TextColor, true);
        AddLabel(welcome, "Windows 10 ou 11 (64 bits), Adobe Premiere Pro 25.6 ou posterior e Creative Cloud instalado.",
                 0, 202, 532, 51, Muted);

        var terms = pages[1];
        AddLabel(terms, "Licença do Dynamic Time", 0, 0, 532, 25, TextColor, true);
        string licenseText;
        using (var reader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("LICENSE.txt")))
            licenseText = reader.ReadToEnd().Replace("\r\n", "\n").Replace("\n", "\r\n");
        license = AddTextBox(terms, "Texto da licença do Dynamic Time", licenseText, 32, 203, Raised);
        consent = new CheckBox
        {
            Text = "Li e aceito os termos da licença.",
            Bounds = new Rectangle(0, 243, 532, 28),
            ForeColor = TextColor,
            BackColor = Surface,
            UseVisualStyleBackColor = false,
            TabIndex = 1
        };
        consent.CheckedChanged += (sender, e) => RefreshActions();
        terms.Controls.Add(consent);

        var setup = pages[2];
        statusTitle = AddLabel(setup, "Tudo pronto para instalar", 0, 0, 532, 27, TextColor, true, 12f);
        status = new RichTextBox
        {
            AccessibleName = "Detalhes da instalação",
            ReadOnly = true,
            DetectUrls = false,
            ScrollBars = RichTextBoxScrollBars.Vertical,
            BackColor = Surface,
            ForeColor = TextColor,
            BorderStyle = BorderStyle.None,
            Bounds = new Rectangle(0, 36, 532, 157),
            TabIndex = 0
        };
        setup.Controls.Add(status);
        progress = new ProgressBar
        {
            Bounds = new Rectangle(0, 211, 532, 14),
            Style = ProgressBarStyle.Marquee,
            MarqueeAnimationSpeed = 32,
            Visible = false
        };
        setup.Controls.Add(progress);

        cancel = AddButton("Cancelar", 32, 110, Raised, TextColor, 6);
        back = AddButton("Voltar", 299, 106, Raised, TextColor, 7);
        next = AddButton("Próximo", 418, 150, Accent, Color.FromArgb(19, 36, 28), 8);
        cancel.Click += (sender, e) => Close();
        back.Click += (sender, e) => ShowStep(step - 1);
        next.Click += NextClicked;
        CancelButton = cancel;
        AcceptButton = next;
        FormClosing += (sender, e) => { if (busy) e.Cancel = true; };
        ShowStep(0);
        ResumeLayout();
        Shown += (sender, e) => next.Focus();
    }

    private void ShowStep(int value)
    {
        step = value;
        for (int index = 0; index < pages.Length; index++)
        {
            pages[index].Visible = index == value;
            steps[index].ForeColor = index == value ? TextColor : Muted;
            steps[index].AccessibleName = steps[index].Text + (index == value ? " (etapa atual)" : "");
        }
        if (step == 2)
        {
            statusTitle.Text = "Tudo pronto para instalar";
            status.Text = "Pause a contagem e feche o Premiere Pro antes de continuar.\r\n\r\n" +
                          "O assistente instala ou atualiza o painel no seu perfil do Windows e mantém o histórico local.";
        }
        RefreshActions();
        ActiveControl = step == 1 ? (Control)license : next;
        if (step == 1) license.Select(0, 0);
    }

    private void RefreshActions()
    {
        back.Visible = step > 0 && !busy && !installed;
        cancel.Visible = !installed;
        cancel.Enabled = !busy;
        next.Enabled = !busy && (step != 1 || consent.Checked);
        next.Text = step < 2 ? "Próximo" : installed ? "Concluir" : "Instalar";
    }

    private void NextClicked(object sender, EventArgs e)
    {
        if (busy || (step == 1 && !consent.Checked)) return;
        if (installed) { Close(); return; }
        if (step < 2) { ShowStep(step + 1); return; }

        busy = true;
        RefreshActions();
        statusTitle.Text = "Instalando o Dynamic Time…";
        status.Text = "Verificando o pacote e os arquivos do painel. Aguarde a conclusão do assistente.";
        progress.Visible = true;
        Task.Run(install).ContinueWith(task => BeginInvoke((Action)(() => FinishInstallation(task))),
                                      TaskScheduler.Default);
    }

    private void FinishInstallation(Task<string> task)
    {
        bool failed = task.IsFaulted || task.IsCanceled;
        if (failed)
        {
            statusTitle.Text = "Instalação não concluída";
            status.Text = task.IsCanceled ? "A operação foi interrompida." : task.Exception.GetBaseException().Message;
        }
        else
        {
            installed = true;
            statusTitle.Text = "Instalação concluída";
            status.Text = task.Result + "\r\n\r\nReabra o Premiere e acesse Janela > Plugins UXP > Dynamic Time.";
        }
        busy = false;
        progress.Visible = false;
        RefreshActions();
        if (failed) next.Text = "Tentar novamente";
        next.Focus();
    }

    private Label AddLabel(Control parent, string text, int x, int y, int width, int height,
                           Color color, bool bold = false, float size = 9.5f)
    {
        var label = new Label
        {
            Text = text,
            UseMnemonic = false,
            ForeColor = color,
            Font = new Font(Font.FontFamily, size, bold ? FontStyle.Bold : FontStyle.Regular),
            Bounds = new Rectangle(x, y, width, height)
        };
        parent.Controls.Add(label);
        return label;
    }

    private void AddRule(int x, int y, int width)
    {
        Controls.Add(new Panel { Bounds = new Rectangle(x, y, width, 1), BackColor = Raised });
    }

    private void AddBullet(Control parent, string text, int y)
    {
        parent.Controls.Add(new Panel { Bounds = new Rectangle(1, y + 7, 6, 6), BackColor = Accent });
        AddLabel(parent, text, 18, y, 510, 24, TextColor);
    }

    private TextBox AddTextBox(Control parent, string name, string text, int y, int height, Color background)
    {
        var box = new TextBox
        {
            AccessibleName = name,
            Text = text,
            ReadOnly = true,
            Multiline = true,
            ScrollBars = ScrollBars.Vertical,
            BackColor = background,
            ForeColor = TextColor,
            Bounds = new Rectangle(0, y, 532, height),
            TabIndex = 0
        };
        parent.Controls.Add(box);
        return box;
    }

    private Button AddButton(string title, int x, int width, Color background, Color foreground, int tabIndex)
    {
        var button = new Button
        {
            Text = title,
            Bounds = new Rectangle(x, 450, width, 36),
            FlatStyle = FlatStyle.Flat,
            BackColor = background,
            ForeColor = foreground,
            UseVisualStyleBackColor = false,
            TabIndex = tabIndex
        };
        button.FlatAppearance.BorderColor = background;
        Controls.Add(button);
        return button;
    }
}
