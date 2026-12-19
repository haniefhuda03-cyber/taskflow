// Local Windows dialog. Only the Node parent reads the private child pipe.
// The key never enters the command line, PowerShell history or a browser.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
const shell = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
function dialog(script) {
  const result = spawnSync(shell, ["-NoProfile","-NonInteractive","-STA","-Command",
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; " +
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); " + script],
    {windowsHide:false, encoding:"utf8", stdio:["ignore","pipe","ignore"]});
  if(result.status !== 0) throw new Error("Windows dialog unavailable");
  return result.stdout.trim();
}

export function credentials() {
  const response = dialog(`
    [Windows.Forms.Application]::EnableVisualStyles()
    $form = New-Object Windows.Forms.Form
    $form.Text = 'TaskFlow - Hubungkan Resend'
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.MaximizeBox = $false
    $form.AutoScaleMode = 'Dpi'
    $form.ClientSize = New-Object Drawing.Size(510,342)
    $form.Font = New-Object Drawing.Font('Segoe UI',10)
    $form.TopMost = $true
    function Add-SetupField($type,$text,$top,$height) {
      $control = New-Object ("Windows.Forms." + $type)
      $control.SetBounds(24,$top,462,$height)
      $control.Text=$text
      $form.Controls.Add($control)
      return $control
    }
    $null=Add-SetupField Label 'Mode gratis tanpa domain. Gunakan alamat akun Resend Anda.' 18 30
    $null=Add-SetupField Label 'Email akun Resend' 56 23
    $email=Add-SetupField TextBox 'haniefhuda03@gmail.com' 81 30
    $email.MaxLength=254
    $null=Add-SetupField Label 'API key lengkap dari resend.com/api-keys (Ctrl + V)' 122 25
    $key=Add-SetupField TextBox '' 149 30
    $key.UseSystemPasswordChar=$true
    $key.MaxLength=240
    $null=Add-SetupField Label 'Kunci hanya dipakai untuk Resend. Jika uji berhasil, TaskFlow menyimpan kunci di .env.live dan memuat ulang API lokal. Pengiriman hanya untuk alamat akun di atas.' 191 76
    $apply=Add-SetupField Button 'Kirim satu email uji dan aktifkan' 275 43
    $apply.DialogResult='OK'
    $form.Add_Shown({ $form.Activate(); $key.Select() })
    try {
      if ($form.ShowDialog() -eq 'OK') {
        [Console]::Out.Write((@{email=$email.Text;key=$key.Text} | ConvertTo-Json -Compress))
      }
    } finally { $key.Clear(); $form.Dispose() }
  `);
  return response ? JSON.parse(response) : null;
}

export function notice(text, retry = false) {
  return dialog("[Windows.Forms.MessageBox]::Show('" + text.replaceAll("'","''") +
    "','TaskFlow - Resend','" + (retry ? "RetryCancel','Warning" : "OK','Information") +
    "')") === "Retry";
}
