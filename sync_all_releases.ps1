# Universal FlowEngine Ecosystem Release Sync Script
# Automatically syncs ALL signed APKs -> release.json, versions.json, config.json, flowz_ota.json, index.html, vip.html, Desktop, and iQOO folder!
param(
    [switch]$SkipDesktopCopy
)

$ErrorActionPreference = 'Stop'
$bio = $PSScriptRoot
$bt = "$HOME\AppData\Local\Android\Sdk\build-tools\36.0.0"
$aapt = Join-Path $bt 'aapt.exe'
$desk = 'C:\Users\Admin\Desktop'
$iqoo = 'C:\Users\Admin\Desktop\Bo_APK_FlowEngine_iQOO_Neo11'
$today = (Get-Date).ToString('yyyy-MM-dd')

$apkSpecs = @(
    @{ Key='flowz';        File='FlowZ.apk';         IqooPrefix='FlowZ_v';        HasV=$false },
    @{ Key='flowoptimize'; File='FlowOptimize.apk';  IqooPrefix='FlowOptimize_';  HasV=$true  },
    @{ Key='flows';        File='FlowS.apk';         IqooPrefix='FlowS_';         HasV=$true  },
    @{ Key='flowmax';      File='FlowMax.apk';       IqooPrefix='FlowMax_';       HasV=$true  },
    @{ Key='flowspace';    File='FlowSpacePlus.apk'; IqooPrefix='FlowSpacePlus_'; HasV=$true  },
    @{ Key='flowflo';      File='FlowFlo.apk';       IqooPrefix='FlowFlo_';       HasV=$true  },
    @{ Key='flownet';      File='FlowNetVPN.apk';    IqooPrefix='FlowNetVPN_';    HasV=$true  },
    @{ Key='flowdrop';     File='FlowDrop.apk';      IqooPrefix='FlowDrop_';      HasV=$true  },
    @{ Key='flowafk';      File='FlowAFK.apk';       IqooPrefix='FlowAFK_';       HasV=$true  }
)

$relPath = Join-Path $bio 'release.json'
$verPath = Join-Path $bio 'versions.json'
$cfgPath = Join-Path $bio 'config.json'
$otaPath = Join-Path $bio 'flowz_ota.json'
$idxPath = Join-Path $bio 'index.html'
$vipPath = Join-Path $bio 'vip.html'

$rel = Get-Content -LiteralPath $relPath -Raw -Encoding UTF8 | ConvertFrom-Json
$cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
$ota = Get-Content -LiteralPath $otaPath -Raw -Encoding UTF8 | ConvertFrom-Json

$summary = @{}
foreach ($sp in $apkSpecs) {
    $apkPath = Join-Path $bio $sp.File
    if (-not (Test-Path -LiteralPath $apkPath)) { continue }
    $len = (Get-Item -LiteralPath $apkPath).Length
    $mib = ('{0:N1} MiB' -f ($len / 1048576.0))
    $sha = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLower()
    $badging = (& $aapt dump badging $apkPath | Select-String '^package:').ToString()
    $vc = [int]([regex]::Match($badging, "versionCode='(\d+)'").Groups[1].Value)
    $vn = [regex]::Match($badging, "versionName='([^']+)'").Groups[1].Value
    $sdkMatch = (& $aapt dump badging $apkPath | Select-String "^sdkVersion:'(\d+)'")
    $minSdk = if ($sdkMatch) { [int]([regex]::Match($sdkMatch.ToString(), "'(\d+)'").Groups[1].Value) } else { 24 }

    $summary[$sp.Key] = @{ vc=$vc; vn=$vn; len=$len; mib=$mib; sha=$sha; minSdk=$minSdk; file=$sp.File }
    Write-Host ("SYNC {0,-13} | {1,-8} (vc {2,-3}) | {3,-9} | {4}" -f $sp.Key, $vn, $vc, $mib, $sha.Substring(0, 16))

    # Update release.json entry
    $entry = $rel.PSObject.Properties[$sp.Key].Value
    if ($entry) {
        $entry.versionCode = $vc
        $entry.versionName = $vn
        $entry.version = $vn
        $entry.minSdk = $minSdk
        $entry.bytes = $len
        $entry.size = $mib
        $entry.sha256 = $sha
        $entry.clientBuild = $vc
        $entry.released = $today
        $apkDirectUrl = "https://zslowcuong.github.io/bio/$($sp.File)"
        if ($entry.PSObject.Properties['apk_url']) {
            $entry.apk_url = $apkDirectUrl
        } else {
            $entry | Add-Member -NotePropertyName 'apk_url' -NotePropertyValue $apkDirectUrl
        }
        if (-not $entry.PSObject.Properties['direct_update']) {
            $entry | Add-Member -NotePropertyName 'direct_update' -NotePropertyValue $true
        }
    }

    # Update config.json entry (and flowextra alias for flowmax)
    $cfgKeys = if ($sp.Key -eq 'flowmax') { @('flowmax', 'flowextra') } else { @($sp.Key) }
    foreach ($ck in $cfgKeys) {
        $cProp = $cfg.PSObject.Properties[$ck]
        if ($cProp -and $cProp.Value) {
            $cv = $cProp.Value
            $vDisplay = if ($vn.StartsWith('v')) { $vn } else { "v$vn" }
            $cv.version = $vDisplay
            $cv.version_code = $vc
            if ($cv.PSObject.Properties['release_date']) { $cv.release_date = $today }
            $destUrl = "https://zslowcuong.github.io/bio/$($sp.File)?v=$vc"
            if ($cv.PSObject.Properties['destination_apk']) { $cv.destination_apk = $destUrl }
            if ($cv.PSObject.Properties['link4m']) {
                $cv.link4m = "https://link4m.co/st?api=6ae77b1c1473a714b32b2a3a&url=$([System.Uri]::EscapeDataString($destUrl))"
            }
            if ($sp.Key -eq 'flowspace' -and $cv.PSObject.Properties['download_url']) {
                $cv.download_url = $destUrl
            }
        }
    }

    # Sync Desktop & iQOO copies
    if (-not $SkipDesktopCopy) {
        Copy-Item -LiteralPath $apkPath -Destination (Join-Path $desk $sp.File) -Force
        if (Test-Path -LiteralPath $iqoo) {
            if ($sp.Key -in @('flowz','flowoptimize','flows','flowmax','flowspace','flowdrop','flowafk')) {
                Get-ChildItem -LiteralPath $iqoo -Filter "$($sp.IqooPrefix)*.apk" -ErrorAction SilentlyContinue | Remove-Item -Force
                $verTag = if ($sp.HasV) { $vn } else { $vn.TrimStart('v') }
                $iqooFile = Join-Path $iqoo "$($sp.IqooPrefix)$verTag.apk"
                Copy-Item -LiteralPath $apkPath -Destination $iqooFile -Force
            }
        }
    }
}

# Update flowz_ota.json
if ($summary.ContainsKey('flowz')) {
    $fz = $summary['flowz']
    $ota.updated_at = $today
    $ota.latest_version_code = $fz.vc
    $ota.latest_version_name = $fz.vn
    $ota.sha256 = $fz.sha
}

# Write UTF-8 (no BOM) cleanly for release.json, versions.json (exact mirror of release.json), config.json, flowz_ota.json
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$relJson = $rel | ConvertTo-Json -Depth 10
[System.IO.File]::WriteAllText($relPath, $relJson, $utf8NoBom)
[System.IO.File]::WriteAllText($verPath, $relJson, $utf8NoBom)
[System.IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json -Depth 10), $utf8NoBom)
[System.IO.File]::WriteAllText($otaPath, ($ota | ConvertTo-Json -Depth 10), $utf8NoBom)

# Update index.html static badges & globalConfig URLs
$idx = [System.IO.File]::ReadAllText($idxPath, $utf8NoBom)
$bentoBadgeMap = @(
    @{ Key='flowspace';    Card='b-flowspace' },
    @{ Key='flowoptimize'; Card='b-flowopt'   },
    @{ Key='flowz';        Card='b-flowz'     },
    @{ Key='flowmax';      Card='b-flowmax'   },
    @{ Key='flows';        Card='b-flows'     },
    @{ Key='flowflo';      Card='b-flowflo'   },
    @{ Key='flownet';      Card='b-flownet'   },
    @{ Key='flowdrop';     Card='b-flowdrop'  },
    @{ Key='flowafk';      Card='b-flowafk'   }
)
foreach ($bm in $bentoBadgeMap) {
    if ($summary.ContainsKey($bm.Key)) {
        $verTxt = $summary[$bm.Key].vn
        $pat = "(?s)(class=""bento-app-card\s+$($bm.Card)"".*?<span\s+class=""bento-ver""[^>]*>)([^<]+)(</span>)"
        $idx = [regex]::Replace($idx, $pat, "`${1}$verTxt`${3}", 1)
    }
}
if ($summary.ContainsKey('flowz')) {
    $idx = [regex]::Replace($idx, '🌠 FlowZ VIP v[0-9.]+', "🌠 FlowZ VIP v$($summary['flowz'].vn)")
    $idx = [regex]::Replace($idx, 'FlowZ\.apk\?v=[A-Za-z0-9_]+', "FlowZ.apk?v=$($summary['flowz'].vc)")
}
if ($summary.ContainsKey('flowoptimize')) {
    $idx = [regex]::Replace($idx, 'FlowOptimize\.apk\?v=[A-Za-z0-9_]+', "FlowOptimize.apk?v=$($summary['flowoptimize'].vc)")
}
if ($summary.ContainsKey('flows')) {
    $idx = [regex]::Replace($idx, 'FlowS\.apk\?v=[A-Za-z0-9_]+', "FlowS.apk?v=$($summary['flows'].vc)")
}
if ($summary.ContainsKey('flowmax')) {
    $idx = [regex]::Replace($idx, 'FlowMax\.apk\?v=[A-Za-z0-9_]+', "FlowMax.apk?v=$($summary['flowmax'].vc)")
}
if ($summary.ContainsKey('flowspace')) {
    $idx = [regex]::Replace($idx, 'FlowSpacePlus\.apk\?v=[A-Za-z0-9_]+', "FlowSpacePlus.apk?v=$($summary['flowspace'].vc)")
}
if ($summary.ContainsKey('flowdrop')) {
    $idx = [regex]::Replace($idx, 'FlowDrop\.apk\?v=[A-Za-z0-9_]+', "FlowDrop.apk?v=$($summary['flowdrop'].vc)")
}
if ($summary.ContainsKey('flowafk')) {
    $idx = [regex]::Replace($idx, 'FlowAFK\.apk\?v=[A-Za-z0-9_]+', "FlowAFK.apk?v=$($summary['flowafk'].vc)")
}
[System.IO.File]::WriteAllText($idxPath, $idx, $utf8NoBom)

# Update vip.html FlowSpace+ header badge & APK query param
$vip = [System.IO.File]::ReadAllText($vipPath, $utf8NoBom)
if ($summary.ContainsKey('flowspace')) {
    $vip = [regex]::Replace($vip, 'App FlowSpace\+ \(v[0-9.]+', "App FlowSpace+ ($($summary['flowspace'].vn)")
    $vip = [regex]::Replace($vip, 'FlowSpacePlus\.apk\?v=[A-Za-z0-9_]+', "FlowSpacePlus.apk?v=$($summary['flowspace'].vc)")
}
[System.IO.File]::WriteAllText($vipPath, $vip, $utf8NoBom)

Write-Host "ALL RELEASE MANIFESTS, VIP PORTAL, FLOWSPACE+ FEED, OTA & DESKTOP COPIES SYNCED 100%!"
