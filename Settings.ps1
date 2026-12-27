# Rebuild the package on Apply. No helper process is needed while flying.
function Get-FlightDeckSettings {
    param([string]$PackagePath, [switch]$Interactive)

    $settings = [ordered]@{ muteMusic = $true; skipToFreeFlight = $true }
    $file = Join-Path $PackagePath 'html_ui\flight-deck-menu\preferences.js'
    if (Test-Path -LiteralPath $file -PathType Leaf) {
        # Only parse data from an existing installation. Never execute the JS.
        $json = [IO.File]::ReadAllText($file) -replace '^export default ', '' -replace ';\s*$', ''
        $previous = ConvertFrom-Json -InputObject $json
        foreach ($key in @('muteMusic', 'skipToFreeFlight')) {
            if ($previous.$key -is [bool]) { $settings[$key] = $previous.$key }
        }
    }
    if (!$Interactive) { return $settings }

    Add-Type -AssemblyName PresentationFramework
    $dialog = [Windows.Markup.XamlReader]::Parse(@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        Title="FlightDeck MSFS 2024 Menu UI settings" Width="490" SizeToContent="Height" ResizeMode="NoResize"
        WindowStartupLocation="CenterScreen" Background="#101E2B" Foreground="#F4F8FC"
        FontFamily="Segoe UI" FontSize="14">
    <Window.Resources>
        <Style TargetType="CheckBox">
            <Setter Property="Foreground" Value="#F4F8FC"/>
            <Setter Property="FontSize" Value="17"/>
            <Setter Property="FontWeight" Value="SemiBold"/>
            <Setter Property="VerticalContentAlignment" Value="Center"/>
            <Setter Property="Padding" Value="8,0,0,0"/>
            <Setter Property="Margin" Value="0,22,0,4"/>
        </Style>
        <Style TargetType="TextBlock">
            <Setter Property="TextWrapping" Value="Wrap"/>
            <Setter Property="Foreground" Value="#BBCFE1"/>
        </Style>
    </Window.Resources>
    <StackPanel Margin="30,26,30,28">
        <TextBlock Foreground="#71D9FF" FontWeight="Bold" FontSize="12">FREE FLIGHT   /   SETTINGS</TextBlock>
        <TextBlock FontSize="25" Foreground="White" FontWeight="SemiBold" Margin="0,3,0,5">FlightDeck MSFS 2024 Menu UI</TextBlock>
        <TextBlock>Add a searchable aircraft and livery list to Free Flight.</TextBlock>
        <CheckBox Name="Music">No menu music</CheckBox>
        <TextBlock Margin="23,0,0,0">Use an empty music bank. Other music sharing this bank may also be silent. Loading videos are unchanged.</TextBlock>
        <CheckBox Name="Skip">Skip straight to Free Flight</CheckBox>
        <TextBlock Margin="23,0,0,0">Open the map once at startup. Back still takes you to the home screen.</TextBlock>
        <Border Height="1" Background="#354958" Margin="0,25,0,16"/>
        <TextBlock>Close the simulator before applying changes. Run Install.cmd again to change these settings.</TextBlock>
        <StackPanel Orientation="Horizontal" HorizontalAlignment="Right" Margin="0,22,0,0">
            <Button IsCancel="True" Width="86" BorderThickness="0" Background="#26394A" Foreground="White">Cancel</Button>
            <Button Name="Apply" IsDefault="True" Margin="10,0,0,0" Background="#71D9FF" Foreground="#101E2B"
                    BorderThickness="0" FontWeight="SemiBold" Height="38" Width="156">Apply and install</Button>
        </StackPanel>
    </StackPanel>
</Window>
'@)
    $music = $dialog.FindName('Music')
    $skip = $dialog.FindName('Skip')
    $music.IsChecked = $settings.muteMusic
    $skip.IsChecked = $settings.skipToFreeFlight
    $dialog.FindName('Apply').Add_Click({ $dialog.DialogResult = $true })
    if ($dialog.ShowDialog() -ne $true) { return $null }
    $settings.muteMusic = [bool]$music.IsChecked
    $settings.skipToFreeFlight = [bool]$skip.IsChecked
    return $settings
}

function Write-FlightDeckSettings {
    param([string]$PackagePath, $Settings, [string]$BaseUI)
    $file = Join-Path $PackagePath 'html_ui\flight-deck-menu\preferences.js'
    $json = ConvertTo-Json -InputObject $Settings -Compress
    [IO.File]::WriteAllText($file, "export default $json;", [Text.UTF8Encoding]::new($false))
    if (!$Settings.muteMusic) { return }

    # Only the format identifier and version are needed. Never read music data.
    $bank = Join-Path (Split-Path -Parent $BaseUI) 'fs-base-soundbanks\SoundBanks\MUSIC.PC.PCK'
    $version = 1
    if (Test-Path -LiteralPath $bank -PathType Leaf) {
        $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($bank))
        try {
            if ($reader.ReadUInt32() -ne 0x4B504B41) { throw 'Unexpected MSFS music bank format. Turn off No menu music to install without the override.' }
            $null = $reader.ReadUInt32()
            $version = $reader.ReadUInt32()
            if ($version -ne 1) { throw 'Unsupported MSFS music bank version. Turn off No menu music to install without the override.' }
        } finally { $reader.Dispose() }
    } else {
        Write-Warning 'The music bank was not found beside fs-base-ui. The menu music override may have no effect.'
    }

    # Windows AKPK v1. One neutral language (SFX, ID 0) followed by empty
    # sound bank, streamed audio and external file tables. Size excludes 8-byte prefix.
    $dir = [IO.Directory]::CreateDirectory((Join-Path $PackagePath 'SoundBanks'))
    $writer = [IO.BinaryWriter]::new([IO.File]::Create((Join-Path $dir.FullName 'MUSIC.PC.PCK')))
    try {
        foreach ($word in @(0x4B504B41, 52, $version, 20, 4, 4, 4, 1, 12, 0, 0x00660073, 0x00000078, 0, 0, 0)) {
            $writer.Write([uint32]$word)
        }
    } finally { $writer.Dispose() }
}
