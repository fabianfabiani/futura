param([string]$RawDirectory = '.voice-female-raw')
$ErrorActionPreference = 'Stop'
$raw = [IO.Path]::GetFullPath($RawDirectory)
New-Item -ItemType Directory -Path $raw -Force | Out-Null
$voice = New-Object -ComObject SAPI.SpVoice
$helena = @($voice.GetVoices() | Where-Object { $_.GetDescription() -like '*Helena*' })
if (!$helena.Count) { throw 'Se necesita Microsoft Helena Desktop para regenerar estos audios.' }
$voice.Voice = $helena[0]
$voice.Rate = 0
$tokens = @('long','short','usdt','closed') + @([char[]]'abcdefghijklmnopqrstuvwxyz0123456789' | ForEach-Object { [string]$_ })
foreach ($token in $tokens) {
 $stream = New-Object -ComObject SAPI.SpFileStream
 $stream.Format.Type = 22
 $stream.Open((Join-Path $raw ($token+'.wav')),3,$false)
 try {
  $voice.AudioOutputStream = $stream
  $spoken = switch ($token) { 'usdt' {'u ese de te'} 'closed' {'cerrado'} default {$token} }
  $voice.Speak($spoken) | Out-Null
 } finally { $stream.Close() }
}
Write-Output "Grabaciones en $raw. Procesar con: python scripts/process-robot-tokens.py INPUT_DIRECTORY src/public/sounds/robot-female"
