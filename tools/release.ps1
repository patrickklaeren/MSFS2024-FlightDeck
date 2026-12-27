# Build the Windows installer download with Node.js and PowerShell 5.1 or 7.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content -LiteralPath "$root\package.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid package.json version.' }

node "$PSScriptRoot\preview.mjs"
if ($LASTEXITCODE -ne 0) { throw 'Could not build the offline preview.' }
if (![IO.File]::ReadAllText("$root\Install.ps1").Contains("package_version = '$version'")) {
    throw 'Installer version differs from package.json.'
}
foreach ($path in 'src/picker.js', 'Preview.html') {
    if (![IO.File]::ReadAllText("$root\$path").Contains("FlightDeck MSFS 2024 Menu UI $version")) {
        throw "Missing product name or version in $path."
    }
}

# Only these files may ship. The Community package is built on the user's PC.
$files = @(
    'Install.cmd', 'Install.ps1', 'Settings.ps1', 'README.md', 'Preview.html',
    'assets/logo.svg', 'assets/aircraft-list.png', 'assets/settings.png',
    'src/activation.js', 'src/aircraft.js', 'src/layout.js', 'src/main.js',
    'src/menu.css', 'src/navigation.js', 'src/picker.js', 'src/redraw.js'
)
$buffer = [IO.MemoryStream]::new()
try {
    $zip = [IO.Compression.ZipArchive]::new($buffer, [IO.Compression.ZipArchiveMode]::Create, $true)
    try {
        foreach ($path in $files) {
            $entry = $zip.CreateEntry($path, [IO.Compression.CompressionLevel]::Optimal)
            # Keep local checkout timestamps out of the release digest.
            $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
            $bytes = [IO.File]::ReadAllBytes("$root\$path")
            $stream = $entry.Open()
            try { $stream.Write($bytes, 0, $bytes.Length) }
            finally { $stream.Dispose() }
        }
    } finally { $zip.Dispose() }

    $buffer.Position = 0
    $zip = [IO.Compression.ZipArchive]::new($buffer, [IO.Compression.ZipArchiveMode]::Read, $true)
    try {
        if ($zip.Entries.Count -ne $files.Count) { throw 'Unexpected release file count.' }
        foreach ($path in $files) {
            $inputStream = $zip.GetEntry($path).Open()
            try { $hash = (Get-FileHash -InputStream $inputStream -Algorithm SHA256).Hash }
            finally { $inputStream.Dispose() }
            if ($hash -ne (Get-FileHash -LiteralPath "$root\$path" -Algorithm SHA256).Hash) {
                throw "Archive verification failed for $path."
            }
        }
    } finally { $zip.Dispose() }

    $name = "FlightDeck-MSFS2024-Menu-UI-$version.zip"
    $output = Join-Path $root "dist\$name"
    [void][IO.Directory]::CreateDirectory("$root\dist")
    [IO.File]::WriteAllBytes($output, $buffer.ToArray())
} finally { $buffer.Dispose() }

$checksum = (Get-FileHash -LiteralPath $output -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$output.sha256", "$checksum  $name`n", [Text.Encoding]::ASCII)
Get-Item -LiteralPath $output, "$output.sha256"
