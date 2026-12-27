<p align="center">
  <img src="assets/logo.svg" width="108" height="108" alt="FlightDeck MSFS 2024 Menu UI logo">
</p>

<h1 align="center">FlightDeck MSFS 2024 Menu UI</h1>

<p align="center">
  <strong>Find your aircraft, pick a livery and get back to the map.</strong><br>
  A Free Flight menu for Microsoft Flight Simulator 2024 on Windows.
</p>

<p align="center">
  <a href="https://github.com/patrickklaeren/MSFS2024-FlightDeck/releases/latest"><strong>Download the latest release</strong></a>
  &nbsp; · &nbsp; <a href="#automatic-installation">Automatic installation</a>
  &nbsp; · &nbsp; <a href="#manual-installation">Manual installation</a>
</p>

![Aircraft list with type tabs, a selected A320neo and its livery options](assets/aircraft-list.png)

*Offline preview with sample aircraft and liveries. Open `Preview.html` from the release ZIP to try the controls without installing the add-on.*

## One list for your hangar

Press **Ctrl+Shift+L** on the Free Flight map. Type `172` to find a Skyhawk, search by developer to distinguish two versions of the same aircraft, or pick **Helicopters** to browse just the rotorcraft. Select a row to see its preview, variants and paints alongside the list.

- **Browse by type.** Switch between Airliners, Jets, Turboprops, Pistons, Helicopters, Gliders and Other. **All** groups the full list by type.
- **Change the aircraft and paint together.** Use the variant arrows, filter liveries by name and click a paint to apply it. Engine and wing configurations stay separate when MSFS lists them separately.
- **Use the keyboard or mouse.** Press Enter to choose a single search result. Page with the wheel or arrows. **Back to map** and Escape close the list.
- **Keep the stock picker handy.** Click **Original** on the left edge of the aircraft card for the full MSFS configuration screen.

Changes apply as you make them. Wait for the selection tick before returning to the map.

## Automatic installation

For Windows PC with a Steam or Microsoft Store / Xbox app installation of MSFS 2024. You do not need the SDK, Node.js or a background app to play.

1. Close MSFS 2024. From [Releases](https://github.com/patrickklaeren/MSFS2024-FlightDeck/releases/latest), download **FlightDeck-MSFS2024-Menu-UI-0.1.4.zip** under **Assets**. GitHub also lists source archives for developers.
2. Use **Extract All** to unpack the entire ZIP into a new folder outside Community. Keep `Install.cmd`, `Settings.ps1`, `Install.ps1` and `src` together.
3. Double-click **Install.cmd**. The installer looks for the simulator's menu files and active Community folder. If it asks for either path, use the folder guide below.
4. Choose your options and click **Apply and install**.
5. Start MSFS. On the Free Flight map, click **Aircraft list** on the aircraft card or press **Ctrl+Shift+L**. Check for **FlightDeck MSFS 2024 Menu UI 0.1.4** beside **Back to map**.

The installer builds `z-flight-deck-menu` in Community using a copy of your local MSFS menu template. It leaves the original simulator files and `UserCfg.opt` untouched. Copying the download ZIP or its contents directly into Community skips this build step.

## Manual installation

Use this route for custom library locations or to install without the settings window.

1. Close the simulator and extract the release ZIP outside Community.
2. Locate both folders in the table. Use the actual paths on your PC.
3. Open **PowerShell** in the extracted folder. Replace both example paths in the command below and run it.
4. Check that `z-flight-deck-menu` contains `manifest.json` and `layout.json` inside the chosen Community folder. Start MSFS and open **Aircraft list**.

| Parameter | Folder to select |
| --- | --- |
| `-BaseUI` | The **installed game** folder ending in `Packages\fs-base-ui`. It contains `cookedcomps`. For Steam, browse the game's installed files. For an Xbox app installation, look under the game's `Content\Packages` folder. |
| `-Community` | The **add-on** folder named `Community2024` or `Community` under the simulator's active packages path. Choose the folder itself, without appending the mod name. |

```powershell
.\Install.ps1 -BaseUI 'D:\Games\MSFS 2024\Packages\fs-base-ui' -Community 'D:\MSFS\Community2024' -MuteMusic $true -SkipToFreeFlight $true
```

Change either `$true` to `$false` to disable that option. Omit both switches to reuse installed choices or the first-run defaults.

<details>
<summary>Where can I find the active packages path?</summary>

Open the appropriate file in a text editor and look for `InstalledPackagesPath`. You only need to read it.

| Edition | Configuration file |
| --- | --- |
| Steam | `%APPDATA%\Microsoft Flight Simulator 2024\UserCfg.opt` |
| Microsoft Store / Xbox app | `%LOCALAPPDATA%\Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalCache\UserCfg.opt` |

Open the directory named on that line and look for `Community2024` or `Community`. If you use an add-on manager, you can build into an empty staging folder named `Community` and use the generated `z-flight-deck-menu` folder with your manager. Keep only one active copy.

</details>

## Choose how MSFS starts

<p align="center"><img src="assets/settings.png" alt="Settings panel with both options enabled" width="474"></p>

Both options start enabled. Close MSFS and run **Install.cmd** again whenever you want to change them.

| Option | What it does |
| --- | --- |
| **Skip straight to Free Flight** | Selects Start and Free Flight once, then stops at the map. Manual input cancels the shortcut for that session. Back still returns to Home. |
| **No menu music** | Uses an experimental empty music bank without moving your audio sliders. Loading videos and early startup music can still play. Other screens that share the bank may also go quiet. Disable this option if it affects other audio. |

## Updates and removal

- **Upgrade** by leaving the installed package in place, extracting the new release to a fresh folder and running its installer with MSFS closed. Your choices carry over.
- **After a simulator update**, run the installer again if the picker disappears. It will rebuild the package from the updated menu template.
- **Uninstall** by closing MSFS and moving `z-flight-deck-menu` out of Community.

## Compatibility and feedback

This is an independent add-on for mouse and keyboard. The menu uses undocumented interfaces that can change with simulator updates. Other mods that replace the same main menu or music bank can conflict. Aircraft with limited type information may appear under **Other**.

Version 0.1.4 changes how the picker redraws. Local tests cover simulated input and aircraft data. Live simulator verification of this build is pending. If the rows, preview and selection tick disagree, use **Original** and verify the native map card before flying.

[Report an issue](https://github.com/patrickklaeren/MSFS2024-FlightDeck/issues/new) with the add-on version, MSFS build, screen resolution and steps to reproduce it. For a drawing problem, include a screenshot before moving the pointer and one after.

<details>
<summary>Building and testing from source</summary>

With a current Node.js installation and Windows PowerShell, run these commands from the repository root.

```powershell
npm test
.\tests\install.ps1
npm run preview
.\tools\release.ps1
```

The preview uses sample data. The release script writes an installer ZIP and SHA-256 checksum under `dist`. The optional browser checks in `tests/browser.cjs` require Playwright and its Chromium browser. Installer tests use temporary folders.

</details>

<details>
<summary>Technical references and credits</summary>

The menu integration draws on [Proxi64’s simulator reference](https://github.com/Proxi64/MSFS-UI/blob/main/docs/sim-reference.md) and [Dual Input’s menu experiments](https://github.com/dual-input/dualinput/tree/main/experiments/areas/interface). The [Coherent GT performance guide](https://coherent-labs.com/Documentation/cpp-gt/d9/df1/performance_guide.html) describes the rendering layers used by the picker.

The installer follows the MSFS 2024 [virtual file system](https://docs.flightsimulator.com/msfs2024/retail/devmode/menus/tools_info/virtual-file-system/virtual-file-system-information/) and [package order](https://docs.flightsimulator.com/msfs2024/retail/devmode/editors/project-editor/the-project-inspector/) conventions. It generates the empty [Wwise package](https://docs.flightsimulator.com/msfs2024/retail/sound/sound/) locally. No simulator templates, aircraft assets or recorded music ship in the download.

</details>
