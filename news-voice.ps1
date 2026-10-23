$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$voice = New-Object -ComObject SAPI.SpVoice
$token = New-Object -ComObject SAPI.SpObjectToken
$token.SetId('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_esES_PabloM')
$voice.Voice = $token
$voice.Rate = 0
$stream = New-Object -ComObject SAPI.SpFileStream
$stream.Format.Type = 22
try {
 $stream.Open($request.output, 3, $false)
 $voice.AudioOutputStream = $stream
 $voice.Speak($request.text, 16) | Out-Null
} finally { $stream.Close() }
