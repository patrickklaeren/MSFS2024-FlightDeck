# Windows PowerShell 5.1 or PowerShell 7. Run with the simulator closed.
param(
    [string]$BaseUI,
    [string]$Community,
    [switch]$Interactive,
    [bool]$MuteMusic,
    [bool]$SkipToFreeFlight
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Settings.ps1"
$product = 'FlightDeck MSFS 2024 Menu UI'
# Keep the package and web paths stable so upgrades find existing preferences.
$package = 'flight-deck-menu'
$master = 'cookedcomps\{7DA60FBA-EF32-48F2-974D-F8BEA35337A4}'
$utf8 = [Text.UTF8Encoding]::new($false)

function Find-MenuPackage([string]$edition) {
    if ($edition -eq 'Steam') {
        $steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
        if (!$steam) { $steam = "${env:ProgramFiles(x86)}\Steam" }
        $libraries = @($steam)
        $vdf = Join-Path $steam 'steamapps\libraryfolders.vdf'
        if ([IO.File]::Exists($vdf)) {
            foreach ($line in [IO.File]::ReadLines($vdf)) {
                if ($line -match '^\s*"path"\s*"([^"]+)"') { $libraries += $Matches[1].Replace('\\', '\') }
            }
        }
        foreach ($library in $libraries) {
            $manifest = "$library\steamapps\appmanifest_2537590.acf"
            if (![IO.File]::Exists($manifest)) { continue }
            if ([IO.File]::ReadAllText($manifest) -notmatch '"installdir"\s+"([^"]+)"') { continue }
            $ui = "$library\steamapps\common\$($Matches[1])\Packages\fs-base-ui"
            if ([IO.File]::Exists("$ui\$master.html")) { return $ui }
        }
    } else {
        if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
            $app = Get-AppxPackage -Name Microsoft.Limitless -ErrorAction SilentlyContinue
            if ($app.InstallLocation) {
                $ui = Join-Path $app.InstallLocation 'Packages\fs-base-ui'
                if ([IO.File]::Exists("$ui\$master.html")) { return $ui }
            }
        }
        foreach ($drive in Get-PSDrive -PSProvider FileSystem) {
            $games = Get-ChildItem -LiteralPath (Join-Path $drive.Root XboxGames) -Directory -ErrorAction SilentlyContinue
            foreach ($game in $games) {
                $ui = Join-Path $game.FullName 'Content\Packages\fs-base-ui'
                if ([IO.File]::Exists("$ui\$master.html")) { return $ui }
            }
        }
    }
}

if (!$Community -or !$BaseUI) {
    $configs = [ordered]@{
        Steam = "$env:APPDATA\Microsoft Flight Simulator 2024\UserCfg.opt"
        Store = "$env:LOCALAPPDATA\Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalCache\UserCfg.opt"
    }
    foreach ($edition in $configs.Keys) {
        $cfg = $configs[$edition]
        if (![IO.File]::Exists($cfg)) { continue }
        if ([IO.File]::ReadAllText($cfg) -notmatch '(?im)^\s*InstalledPackagesPath\s+"?([^"\r\n]+?)"?\s*$') { continue }
        $root = $Matches[1]
        if (!$BaseUI) { $BaseUI = Find-MenuPackage $edition }
        if (!$BaseUI -and !$Community -and $edition -eq 'Steam' -and [IO.File]::Exists($configs.Store)) { continue }
        if (!$Community) {
            foreach ($name in 'Community2024', 'Community') {
                if ([IO.Directory]::Exists("$root\$name")) { $Community = "$root\$name"; break }
            }
        }
        break
    }
}
if ($Interactive -and !$BaseUI) { $BaseUI = (Read-Host 'Full path to the simulator Packages\fs-base-ui folder').Trim('"') }
if ($Interactive -and !$Community) { $Community = (Read-Host 'Full path to your Community2024 or Community folder').Trim('"') }
if (!$BaseUI -or !$Community) { throw 'MSFS 2024 not found. Specify -BaseUI and -Community or run Install.cmd.' }
$BaseUI = (Get-Item -LiteralPath $BaseUI).FullName.TrimEnd('\')
$Community = (Get-Item -LiteralPath $Community).FullName.TrimEnd('\')
if ((Split-Path $Community -Leaf) -notin 'Community', 'Community2024') { throw 'Choose a Community2024 or Community folder.' }
if ($Community.StartsWith("$BaseUI\", [StringComparison]::OrdinalIgnoreCase)) { throw 'Community must be outside fs-base-ui.' }

# A cooked component ignores script tags. Load our module once from an invisible image.
$html = [IO.File]::ReadAllText("$BaseUI\$master.html")
$end = '</ui-resource-element>'
if (!$html.Trim().StartsWith('<ui-resource-element') -or !$html.Trim().EndsWith($end) -or
    $html -match '<script|data-flight-deck' -or
    [regex]::Matches($html, '<ui-resource-element[\s>]').Count -ne [regex]::Matches($html, $end).Count) {
    throw "The installed menu has changed. $product cannot safely load on this version."
}
$loader = @'
<img data-flight-deck="loader" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none" src="/flight-deck-menu/load.gif" onload="this.onload=null;if(/mainui\.html/i.test(location.href)&&!window.flightDeckLoaded){window.flightDeckLoaded=true;var mod=document.createElement('script');mod.type='module';mod.src='/flight-deck-menu/main.js';document.head.appendChild(mod)}">
'@
$html = $html.Insert($html.LastIndexOf($end), $loader)
$src = Join-Path $PSScriptRoot src
foreach ($asset in 'main.js','navigation.js','picker.js','layout.js','aircraft.js','activation.js','redraw.js','menu.css') {
    if (![IO.File]::Exists("$src\$asset")) { throw "Extract the whole download, including src\$asset." }
}
# Also sort after fs-base-ui and fs-base-soundbanks at equal mount priority.
$target = Join-Path $Community "z-$package"
$musicConflict = $null
foreach ($name in 'Community2024', 'Community') {
    $folder = Join-Path (Split-Path $Community -Parent) $name
    foreach ($mod in Get-ChildItem -LiteralPath $folder -Directory -ErrorAction SilentlyContinue) {
        if ($mod.FullName -eq $target) { continue }
        if ([IO.File]::Exists("$($mod.FullName)\$master.html")) {
            throw "Another mod replaces the main menu. Move $($mod.FullName) out of Community first."
        }
        if ([IO.File]::Exists("$($mod.FullName)\SoundBanks\MUSIC.PC.PCK")) { $musicConflict = $mod.FullName }
    }
}
if (Test-Path -LiteralPath $target) {
    if ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Refusing to replace a link at $target." }
    $previous = [IO.File]::ReadAllText("$target\manifest.json") | ConvertFrom-Json
    # Only a matching title and creator from this release or the legacy installer can be upgraded.
    $ours = $previous.title -is [string] -and $previous.creator -is [string] -and
        $previous.title -cin @($product, 'Flight Deck') -and $previous.creator -ceq $previous.title
    if (!$ours -or ![IO.File]::Exists("$target\html_ui\$package\main.js")) {
        throw "A different package exists at $target. No files changed."
    }
    # An update may remove stale files, but never user additions or linked files.
    $known = ([IO.File]::ReadAllText("$target\layout.json") | ConvertFrom-Json).content.path
    $known = @($known) + 'manifest.json' + 'layout.json'
    foreach ($dir in '', 'cookedcomps', 'html_ui', "html_ui\$package", 'SoundBanks') {
        if (![IO.Directory]::Exists("$target\$dir")) { continue }
        foreach ($entry in Get-ChildItem -LiteralPath "$target\$dir" -Force) {
            $relative = $entry.FullName.Substring($target.Length + 1).Replace('\','/')
            if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
                ($entry.PSIsContainer -and $relative -notin 'cookedcomps','html_ui',"html_ui/$package",'SoundBanks') -or
                (!$entry.PSIsContainer -and $relative -notin $known)) {
                throw "Move the unexpected file or link out of the package before updating: $relative"
            }
        }
    }
}
$settings = Get-FlightDeckSettings -PackagePath $target -Interactive:$Interactive
if ($null -eq $settings) { return }
if ($PSBoundParameters.ContainsKey('MuteMusic')) { $settings.muteMusic = $MuteMusic }
if ($PSBoundParameters.ContainsKey('SkipToFreeFlight')) { $settings.skipToFreeFlight = $SkipToFreeFlight }
if ($settings.muteMusic -and $musicConflict) {
    throw "Another mod replaces the music bank. Turn off No menu music or move $musicConflict out of Community first."
}

# Build completely before replacing an existing package. Keep unrelated files out of the layout.
$stage = "$target.build-$([guid]::NewGuid())"
$backup = "$target.old-$([guid]::NewGuid())"
function Write-PackageJson($name, $object) {
    [IO.File]::WriteAllText("$stage\$name.json", ($object | ConvertTo-Json -Depth 6), $utf8)
}
function Move-FlightDeckPackage([string]$from, [string]$to) {
    # Windows can briefly hold a newly extracted script or a directory being
    # indexed. Retry the same atomic rename without overwriting its destination.
    for ($attempt = 0; ; $attempt++) {
        try { [IO.Directory]::Move($from, $to); return }
        catch [IO.IOException], [UnauthorizedAccessException] {
            if ($attempt -ge 6 -or [IO.Directory]::Exists($to)) { throw }
            Start-Sleep -Milliseconds (100 * ($attempt + 1))
        }
    }
}
function Remove-TemporaryPackage($path) {
    $dir = Get-Item -LiteralPath $path
    if ($dir.Parent.FullName -ne $Community -or $dir.FullName -notin $stage,$backup -or
        ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Unexpected temporary path $path" }
    Remove-Item -LiteralPath $dir.FullName -Recurse -Force
}
try {
    $assets = "$stage\html_ui\$package"
    [void][IO.Directory]::CreateDirectory($assets)
    [void][IO.Directory]::CreateDirectory("$stage\cookedcomps")
    [IO.File]::WriteAllText("$stage\$master.html", $html, $utf8)
    [IO.File]::Copy("$BaseUI\$master.json", "$stage\$master.json")
    [IO.File]::WriteAllBytes("$assets\load.gif", [Convert]::FromBase64String('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='))
    Get-ChildItem -LiteralPath $src -File | Where-Object { $_.Extension -in '.js','.css' } |
        Copy-Item -Destination $assets
    Write-FlightDeckSettings -PackagePath $stage -Settings $settings -BaseUI $BaseUI
    $total = 0L
    $files = foreach ($file in Get-ChildItem -LiteralPath $stage -File -Recurse | Sort-Object FullName) {
        $total += $file.Length
        [ordered]@{
            path = $file.FullName.Substring($stage.Length + 1).Replace('\','/')
            size = $file.Length
            date = $file.LastWriteTimeUtc.ToFileTimeUtc()
        }
    }
    Write-PackageJson 'layout' @{ content = @($files) }
    Write-PackageJson 'manifest' ([ordered]@{
        dependencies = @(); content_type = 'MISC'; title = $product; manufacturer = ''; creator = $product
        package_version = '0.1.4'; minimum_game_version = '1.9.12'; minimum_compatibility_version = '9.12.0.245'
        export_type = 'Community'; builder = 'Microsoft Flight Simulator 2024'; package_order_hint = 'UI_PATCH'
        release_notes = @{ neutral = @{ LastUpdate = ''; OlderHistory = '' } }
        total_package_size = $total.ToString('D20')
    })
    if ([IO.Directory]::Exists($target)) { Move-FlightDeckPackage $target $backup }
    try { Move-FlightDeckPackage $stage $target }
    catch {
        if ([IO.Directory]::Exists($backup)) { Move-FlightDeckPackage $backup $target }
        throw
    }
    if ([IO.Directory]::Exists($backup)) { Remove-TemporaryPackage $backup }
} finally {
    if ([IO.Directory]::Exists($stage)) { Remove-TemporaryPackage $stage }
}
Write-Host "Installed $product 0.1.4 in $target"
Write-Host 'Restart MSFS 2024. Run this installer again after a simulator update.'
