param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('DEMO', 'REAL')]
    [string]$Entorno
)
$ErrorActionPreference = 'Stop'
$Entorno = $Entorno.ToUpperInvariant()
$keyName = "FUTURASIGNALS_${Entorno}_API_KEY"
$secretName = "FUTURASIGNALS_${Entorno}_API_SECRET"
$saved = @{}
foreach ($name in @('FUTURASIGNALS_ENVIRONMENT', 'FUTURASIGNALS_UI_MODE', $keyName, $secretName)) {
    $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
function Read-PrivateValue([string]$Label) {
    $secure = Read-Host $Label -AsSecureString
    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
        if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        $secure.Dispose()
    }
}
Push-Location $PSScriptRoot
try {
    $portable = Join-Path $PSScriptRoot 'FuturaSignals.exe'
    $usePortable = Test-Path -LiteralPath $portable -PathType Leaf
    if (!$usePortable) {
        if (!(Test-Path '.\node_modules\.bin\electron.cmd') -or !(Test-Path '.\src\node_modules\react-scripts')) {
            throw 'No se encontro FuturaSignals.exe ni las dependencias del codigo fuente. Consulta INICIAR.md.'
        }
        # Build before collecting keys; a portable already includes the interface.
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar la interfaz. Electron no se iniciara.' }
    }
    Write-Host "FuturaSignals - cuenta Binance $Entorno" -ForegroundColor $(if ($Entorno -eq 'REAL') { 'Red' } else { 'Yellow' })
    if ($Entorno -eq 'REAL') { Write-Host 'Los botones de orden usaran fondos reales. El arranque no abre nuevas posiciones.' }
    [Environment]::SetEnvironmentVariable($keyName, (Read-PrivateValue "API Key $Entorno"), 'Process')
    [Environment]::SetEnvironmentVariable($secretName, (Read-PrivateValue "API Secret $Entorno"), 'Process')
    if (![Environment]::GetEnvironmentVariable($keyName, 'Process') -or ![Environment]::GetEnvironmentVariable($secretName, 'Process')) {
        throw 'Faltan credenciales. Electron no se iniciara.'
    }
    $env:FUTURASIGNALS_ENVIRONMENT = $Entorno
    $env:FUTURASIGNALS_UI_MODE = 'BUILT'
    if ($usePortable) {
        # Wait preserves the credential scope for the portable launcher process.
        $appProcess = Start-Process -FilePath $portable -WorkingDirectory $PSScriptRoot -Wait -PassThru
        if ($appProcess.ExitCode -ne 0) { throw 'FuturaSignals termino con un error.' }
    } else {
        & '.\node_modules\.bin\electron.cmd' .
        if ($LASTEXITCODE -ne 0) { throw 'Electron termino con un error.' }
    }
} finally {
    foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
    $saved.Clear()
    Pop-Location
}
