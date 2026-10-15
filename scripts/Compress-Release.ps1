param(
    [Parameter(Mandatory = $true)][string]$Source,
    [Parameter(Mandatory = $true)][string]$Destination
)
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $Destination) { throw 'El ZIP de destino ya existe.' }
Compress-Archive -LiteralPath $Source -DestinationPath $Destination -CompressionLevel Optimal
