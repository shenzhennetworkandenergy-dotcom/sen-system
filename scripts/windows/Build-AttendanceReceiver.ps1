param(
    [Parameter(Mandatory)]
    [string] $WixDirectory,

    [Parameter(Mandatory)]
    [string] $VerifiedNodeDirectory,

    [Parameter(Mandatory)]
    [string] $OutputDirectory
)

$ErrorActionPreference = 'Stop'
$version = '1.0.1'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$source = Join-Path $PSScriptRoot 'attendance-receiver'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$output = New-Item -ItemType Directory -Path $OutputDirectory -Force
$build = New-Item -ItemType Directory -Path (Join-Path $output.FullName 'payload') -Force
$runtime = New-Item -ItemType Directory -Path (Join-Path $build.FullName 'runtime') -Force

Copy-Item -LiteralPath (Join-Path $VerifiedNodeDirectory 'node.exe') -Destination $runtime.FullName
Copy-Item -LiteralPath (Join-Path $VerifiedNodeDirectory 'LICENSE') -Destination $runtime.FullName

$app = Join-Path $build.FullName 'SENAttendanceReceiver.exe'
$compileArgs = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', "/out:$app",
    '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll',
    '/reference:System.ServiceProcess.dll', '/reference:System.Security.dll',
    '/reference:System.Web.Extensions.dll', '/reference:System.Net.Http.dll',
    (Join-Path $source 'Receiver.cs')
)
& $compiler @compileArgs
if ($LASTEXITCODE -ne 0) { throw 'Windows receiver compilation failed.' }

$probe = Start-Process -FilePath $app -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
if ($probe.ExitCode -ne 0) { throw 'Windows receiver self-test failed.' }

$object = Join-Path $build.FullName 'Installer.wixobj'
$wixArgs = @(
    '-nologo', '-arch', 'x64', "-dProductVersion=$version", "-dPayload=$($build.FullName)",
    "-dRepoRoot=$repo", '-out', $object, (Join-Path $source 'Installer.wxs')
)
& (Join-Path $WixDirectory 'candle.exe') @wixArgs
if ($LASTEXITCODE -ne 0) { throw 'Windows Installer compilation failed.' }

$setup = Join-Path $output.FullName "SEN-Attendance-Receiver-$version-x64.msi"
& (Join-Path $WixDirectory 'light.exe') -nologo -sval -out $setup $object
if ($LASTEXITCODE -ne 0) { throw 'Windows Installer linking failed.' }

[pscustomobject]@{
    Path = $setup
    SHA256 = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
    Bytes = (Get-Item -LiteralPath $setup).Length
}
