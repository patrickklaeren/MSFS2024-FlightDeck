# Run in Windows PowerShell 5.1 or PowerShell 7. No simulator installation required.
$ErrorActionPreference = 'Stop'
$installer = Join-Path (Split-Path $PSScriptRoot -Parent) 'Install.ps1'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'Settings.ps1')
$temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
$root = Join-Path $temp "flight-deck-test-$([guid]::NewGuid())"
$ui = "$root\Packages\fs-base-ui"
$community = "$root\Packages\Community2024"
$out = "$community\z-flight-deck-menu"
$product = 'FlightDeck MSFS 2024 Menu UI'
$master = 'cookedcomps\{7DA60FBA-EF32-48F2-974D-F8BEA35337A4}'
$music = 'SoundBanks\MUSIC.PC.PCK'
$html = '<ui-resource-element><ui-resource-element name="Menu"></ui-resource-element></ui-resource-element>'

function Assert-Test($condition, $message) { if (!$condition) { throw $message } }
function Assert-InstallRejected($reason) {
    try { & $installer -BaseUI $ui -Community $community }
    catch { if ($_.Exception.Message -like "*$reason*") { return }; throw }
    throw "Expected rejection for $reason"
}
function Test-Manifest {
    $manifest = [IO.File]::ReadAllText("$out\manifest.json") | ConvertFrom-Json
    $files = ([IO.File]::ReadAllText("$out\layout.json") | ConvertFrom-Json).content
    $total = 0L
    foreach ($entry in $files) {
        $file = Get-Item -LiteralPath "$out\$($entry.path)"
        Assert-Test ($entry.size -eq $file.Length) 'Wrong file size'
        Assert-Test ($entry.date -eq $file.LastWriteTimeUtc.ToFileTimeUtc()) 'Wrong FILETIME'
        Assert-Test (!$entry.path.Contains('\')) 'Layout paths must use forward slashes'
        $total += $entry.size
    }
    Assert-Test ($files.Count + 2 -eq @(Get-ChildItem -LiteralPath $out -Recurse -File).Count) 'Unexpected package files'
    Assert-Test ($manifest.total_package_size -eq $total.ToString('D20')) 'Wrong total size'
    Assert-Test ($manifest.title -ceq $product -and $manifest.creator -ceq $product) 'Wrong product identity'
    $version = (Get-Content -LiteralPath (Join-Path (Split-Path $PSScriptRoot -Parent) 'package.json') -Raw | ConvertFrom-Json).version
    Assert-Test ($manifest.package_version -eq $version) 'Wrong version in generated manifest'
    Assert-Test ([IO.File]::ReadAllText("$out\html_ui\flight-deck-menu\picker.js").Contains("$product $version")) 'Wrong version in footer'
}

try {
    [void][IO.Directory]::CreateDirectory("$ui\cookedcomps")
    [void][IO.Directory]::CreateDirectory("$root\Packages\fs-base-soundbanks\SoundBanks")
    [void][IO.Directory]::CreateDirectory($community)
    [IO.File]::WriteAllText("$ui\$master.html", $html)
    [IO.File]::WriteAllText("$ui\$master.json", '{"id":1}')
    $original = [byte[]](65,75,80,75,52,0,0,0,1,0,0,0)
    [IO.File]::WriteAllBytes("$root\Packages\fs-base-soundbanks\$music", $original)
    # Simulate a Steam installation with a custom location in UserCfg.opt.
    $savedAppData = $env:APPDATA
    try {
        $env:APPDATA = $root
        $cfg = [IO.Directory]::CreateDirectory("$root\Microsoft Flight Simulator 2024").FullName
        [IO.File]::WriteAllText("$cfg\UserCfg.opt", ('InstalledPackagesPath "{0}\Packages"' -f $root))
        & $installer -BaseUI $ui
    } finally { $env:APPDATA = $savedAppData }
    Test-Manifest
    $result = [IO.File]::ReadAllText("$out\$master.html")
    Assert-Test ($result.StartsWith($html.Substring(0, $html.LastIndexOf('</')))) 'Loader inserted inside a child'
    Assert-Test ($result.Contains('/flight-deck-menu/main.js')) 'Loader missing'
    Assert-Test ([IO.File]::Exists("$out\html_ui\flight-deck-menu\main.js")) 'Module missing'
    Assert-Test ([IO.File]::ReadAllText("$out\$master.json") -eq '{"id":1}') 'Component metadata changed'
    $bank = [IO.File]::ReadAllBytes("$out\$music")
    Assert-Test ($bank.Length -eq [BitConverter]::ToUInt32($bank,4) + 8 -and $bank[8] -eq 1) 'Music bank header mismatch'
    $prefs = Get-FlightDeckSettings -PackagePath $out
    Assert-Test ($prefs.muteMusic -and $prefs.skipToFreeFlight) 'Defaults should both be on'

    & $installer -BaseUI "$ui\" -Community "$community\" -MuteMusic $false -SkipToFreeFlight $false
    & $installer -BaseUI $ui -Community $community
    Test-Manifest
    Assert-Test (![IO.File]::Exists("$out\$music")) 'An old music override survived an update'
    $prefs = Get-FlightDeckSettings -PackagePath $out
    Assert-Test (!$prefs.muteMusic -and !$prefs.skipToFreeFlight) 'Choices should survive an update'

    # A different mod at this path must never be replaced, even if one identity field matches.
    $manifestPath = "$out\manifest.json"
    $previous = [IO.File]::ReadAllText($manifestPath) | ConvertFrom-Json
    foreach ($other in 'Another package', 'Flight Deck') {
        $previous.creator = $other
        $foreign = $previous | ConvertTo-Json -Depth 6
        [IO.File]::WriteAllText($manifestPath, $foreign)
        Assert-InstallRejected 'A different package exists'
        Assert-Test ([IO.File]::ReadAllText($manifestPath) -ceq $foreign) 'Replaced an unrelated package'
    }

    # Simulate the matching identity written by the previous installer.
    $previous.title = $previous.creator = 'Flight Deck'
    $previous.package_version = '0.1.3'
    [IO.File]::WriteAllText($manifestPath, ($previous | ConvertTo-Json -Depth 6))
    & $installer -BaseUI $ui -Community $community
    Test-Manifest
    $prefs = Get-FlightDeckSettings -PackagePath $out
    Assert-Test (!$prefs.muteMusic -and !$prefs.skipToFreeFlight) 'Legacy upgrade reset choices'
    Assert-Test (![IO.File]::Exists("$out\$music")) 'Legacy upgrade reinstated a disabled music override'
    Assert-Test ([IO.File]::ReadAllText("$ui\$master.html") -ceq $html) 'Original menu changed'
    Assert-Test (([IO.File]::ReadAllBytes("$root\Packages\fs-base-soundbanks\$music") -join ',') -eq ($original -join ',')) 'Original bank changed'

    # A failure during staging must leave the installed version intact.
    [IO.File]::WriteAllText("$root\Packages\fs-base-soundbanks\$music", 'invalid')
    $failed = $false
    try { & $installer -BaseUI $ui -Community $community -MuteMusic $true }
    catch { if ($_.Exception.Message -notlike '*music bank format*') { throw }; $failed = $true }
    Assert-Test ($failed -and !(Get-FlightDeckSettings -PackagePath $out).muteMusic) 'A failed update replaced settings'
    Assert-Test (@(Get-ChildItem -LiteralPath $community -Directory).Count -eq 1) 'Staging files left behind'

    [IO.File]::WriteAllText("$ui\$master.html", '<ui-resource-element>')
    Assert-InstallRejected 'installed menu has changed'
    [IO.File]::WriteAllText("$ui\$master.html", $html)
    [IO.File]::WriteAllText("$out\extra.txt", 'user data')
    Assert-InstallRejected 'unexpected file'
    Assert-Test ([IO.File]::Exists("$out\extra.txt")) 'Deleted user data'
    [void][IO.Directory]::CreateDirectory("$root\Packages\Community\another-mod\cookedcomps")
    [IO.File]::WriteAllText("$root\Packages\Community\another-mod\$master.html", 'competing mod')
    Assert-InstallRejected 'Another mod'
    Assert-Test ([IO.File]::ReadAllText("$out\$master.html") -ceq $result) 'Failed install changed working package'
    Write-Host 'Installer tests passed.'
} finally {
    $dir = Get-Item -LiteralPath $root
    if ($dir.Parent.FullName -eq $temp -and $dir.Name -match '^flight-deck-test-[a-f0-9-]{36}$' -and
        !($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $dir.FullName -Recurse -Force
    }
}
