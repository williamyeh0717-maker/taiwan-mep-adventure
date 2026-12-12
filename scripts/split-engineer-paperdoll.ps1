param(
  [Parameter(Mandatory = $true)][string]$NakedPath,
  [Parameter(Mandatory = $true)][string]$EquippedPath,
  [Parameter(Mandatory = $true)][string]$OutDir
)

Add-Type -AssemblyName System.Drawing

$size = 512

function LoadCenterSquare512([string]$path) {
  $raw = [System.Drawing.Bitmap]::FromFile($path)
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  if ($raw.Width -gt $raw.Height) {
    $cropX = [int](($raw.Width - $raw.Height) / 2)
    $srcRect = New-Object System.Drawing.Rectangle($cropX, 0, $raw.Height, $raw.Height)
    $g.DrawImage($raw, (New-Object System.Drawing.Rectangle(0, 0, $size, $size)), $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  } else {
    $g.DrawImage($raw, 0, 0, $size, $size)
  }
  $g.Dispose()
  $raw.Dispose()
  return $bmp
}

function SampleBg([System.Drawing.Bitmap]$bmp) {
  $m = $size - 5
  $pts = @(@(4,4), @($m,4), @(4,$m), @($m,$m))
  $r = 0; $g = 0; $b = 0
  foreach ($pt in $pts) {
    $c = $bmp.GetPixel($pt[0], $pt[1])
    $r += $c.R; $g += $c.G; $b += $c.B
  }
  return @([int]($r/4), [int]($g/4), [int]($b/4))
}

function RemoveOuterBg([System.Drawing.Bitmap]$bmp, [int[]]$bg, [int]$tol = 26) {
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadWrite, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes = [Math]::Abs($data.Stride) * $size
  $px = New-Object byte[] $bytes
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $px, 0, $bytes)

  $visited = New-Object bool[] ($size * $size)
  $q = New-Object System.Collections.Generic.Queue[int]
  $tolSq = $tol * $tol

  for ($x = 0; $x -lt $size; $x++) {
    $q.Enqueue($x); $visited[$x] = $true
    $bot = ($size - 1) * $size + $x
    $q.Enqueue($bot); $visited[$bot] = $true
  }
  for ($y = 1; $y -lt ($size - 1); $y++) {
    $left = $y * $size
    $q.Enqueue($left); $visited[$left] = $true
    $right = $y * $size + ($size - 1)
    $q.Enqueue($right); $visited[$right] = $true
  }

  while ($q.Count -gt 0) {
    $idx = $q.Dequeue()
    $off = $idx * 4
    $dr = $px[$off + 2] - $bg[0]
    $dg = $px[$off + 1] - $bg[1]
    $db = $px[$off] - $bg[2]
    if (($dr * $dr + $dg * $dg + $db * $db) -le $tolSq) {
      $px[$off + 3] = 0
      $x = $idx % $size
      $y = [int](($idx - $x) / $size)
      if ($x -gt 0) { $n = $idx - 1; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
      if ($x -lt $size - 1) { $n = $idx + 1; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
      if ($y -gt 0) { $n = $idx - $size; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
      if ($y -lt $size - 1) { $n = $idx + $size; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
    }
  }

  $alphaCopy = New-Object byte[] ($size * $size)
  for ($i = 0; $i -lt ($size * $size); $i++) { $alphaCopy[$i] = $px[$i * 4 + 3] }
  $softSq = ($tol + 16) * ($tol + 16)
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $i = $y * $size + $x
      if ($alphaCopy[$i] -eq 0) { continue }
      $touchesBg = ($alphaCopy[$i - 1] -eq 0) -or ($alphaCopy[$i + 1] -eq 0) -or ($alphaCopy[$i - $size] -eq 0) -or ($alphaCopy[$i + $size] -eq 0)
      if ($touchesBg) {
        $off = $i * 4
        $dr = $px[$off + 2] - $bg[0]
        $dg = $px[$off + 1] - $bg[1]
        $db = $px[$off] - $bg[2]
        if (($dr * $dr + $dg * $dg + $db * $db) -le $softSq) {
          $px[$off + 3] = 0
        }
      }
    }
  }

  [System.Runtime.InteropServices.Marshal]::Copy($px, 0, $data.Scan0, $bytes)
  $bmp.UnlockBits($data)
}

function FillEnclosedHoles([bool[]]$mask) {
  $ext = New-Object bool[] ($size * $size)
  $q = New-Object System.Collections.Generic.Queue[int]
  for ($x = 0; $x -lt $size; $x++) {
    if (-not $mask[$x]) { $ext[$x] = $true; $q.Enqueue($x) }
    $bot = ($size - 1) * $size + $x
    if (-not $mask[$bot]) { $ext[$bot] = $true; $q.Enqueue($bot) }
  }
  for ($y = 1; $y -lt ($size - 1); $y++) {
    $l = $y * $size; if (-not $mask[$l]) { $ext[$l] = $true; $q.Enqueue($l) }
    $r = $y * $size + ($size - 1); if (-not $mask[$r]) { $ext[$r] = $true; $q.Enqueue($r) }
  }
  while ($q.Count -gt 0) {
    $idx = $q.Dequeue()
    $x = $idx % $size
    $y = [int](($idx - $x) / $size)
    if ($x -gt 0) { $n = $idx - 1; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
    if ($x -lt $size - 1) { $n = $idx + 1; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
    if ($y -gt 0) { $n = $idx - $size; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
    if ($y -lt $size - 1) { $n = $idx + $size; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
  }
  $res = New-Object bool[] ($size * $size)
  for ($i = 0; $i -lt ($size * $size); $i++) {
    $res[$i] = -not $ext[$i]
  }
  return $res
}

function Dilate1([bool[]]$mask, [byte[]]$ePxRef) {
  $res = New-Object bool[] ($size * $size)
  [Array]::Copy($mask, $res, $size * $size)
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $idx = $y * $size + $x
      if ($mask[$idx]) { continue }
      if ($ePxRef[$idx * 4 + 3] -lt 20) { continue }
      if ($mask[$idx - 1] -or $mask[$idx + 1] -or $mask[$idx - $size] -or $mask[$idx + $size]) {
        # Only pull in dark comic outline pixels (avoid grabbing background)
        $r = $ePxRef[$idx * 4 + 2]; $g = $ePxRef[$idx * 4 + 1]; $b = $ePxRef[$idx * 4]
        if (($r + $g + $b) -lt 135) { $res[$idx] = $true }
      }
    }
  }
  return $res
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$nakedBmp = LoadCenterSquare512 $NakedPath
$equipBmp = LoadCenterSquare512 $EquippedPath
$bgNaked = SampleBg $nakedBmp
$bgEquip = SampleBg $equipBmp

# 1. Regenerate engineer/base.png from 圖一 with exact same 512x512 crop (preserving blue lightning aura!)
$baseOut = $nakedBmp.Clone()
RemoveOuterBg $baseOut $bgNaked 24
$basePath = Join-Path $OutDir "base.png"
$baseOut.Save($basePath, [System.Drawing.Imaging.ImageFormat]::Png)
$baseOut.Dispose()

# 2. Clean outer bg of 圖二
$equipFg = $equipBmp.Clone()
RemoveOuterBg $equipFg $bgEquip 22

$rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$nData = $nakedBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$eData = $equipFg.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

$bytes = [Math]::Abs($nData.Stride) * $size
$nPx = New-Object byte[] $bytes
$ePx = New-Object byte[] $bytes
[System.Runtime.InteropServices.Marshal]::Copy($nData.Scan0, $nPx, 0, $bytes)
[System.Runtime.InteropServices.Marshal]::Copy($eData.Scan0, $ePx, 0, $bytes)

function SaveMaskLayer([string]$slotName, [bool[]]$mask) {
  $outPx = New-Object byte[] $bytes
  $kept = 0
  $minX = $size; $maxX = 0; $minY = $size; $maxY = 0
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $idx = $y * $size + $x
      if (-not $mask[$idx]) { continue }
      $off = $idx * 4
      if ($ePx[$off + 3] -lt 20) { continue }
      $nbr = 0
      if ($mask[$idx - 1]) { $nbr++ }
      if ($mask[$idx + 1]) { $nbr++ }
      if ($mask[$idx - $size]) { $nbr++ }
      if ($mask[$idx + $size]) { $nbr++ }
      if ($nbr -lt 2) { continue }
      $outPx[$off]     = $ePx[$off]
      $outPx[$off + 1] = $ePx[$off + 1]
      $outPx[$off + 2] = $ePx[$off + 2]
      $outPx[$off + 3] = $ePx[$off + 3]
      $kept++
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
  $outBmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $oData = $outBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  [System.Runtime.InteropServices.Marshal]::Copy($outPx, 0, $oData.Scan0, $bytes)
  $outBmp.UnlockBits($oData)
  $outFile = Join-Path $OutDir "${slotName}_default.png"
  $outBmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $outBmp.Dispose()
  Write-Output "SLOT $slotName -> $outFile | pixels=$kept | bbox=($minX,$minY)-($maxX,$maxY)"
}

function IsDiff([int]$off, [int]$threshSq) {
  $dr = $ePx[$off + 2] - $nPx[$off + 2]
  $dg = $ePx[$off + 1] - $nPx[$off + 1]
  $db = $ePx[$off] - $nPx[$off]
  return (($dr * $dr + $dg * $dg + $db * $db) -ge $threshSq)
}

function KeepTopComponents([bool[]]$mask, [int]$keepCount) {
  $label = New-Object int[] ($size * $size)
  $sizes = New-Object System.Collections.Generic.List[object]
  $curId = 0
  $q = New-Object System.Collections.Generic.Queue[int]
  for ($i = 0; $i -lt ($size * $size); $i++) {
    if (-not $mask[$i] -or $label[$i] -ne 0) { continue }
    $curId++
    $cnt = 0
    $label[$i] = $curId
    $q.Enqueue($i)
    while ($q.Count -gt 0) {
      $idx = $q.Dequeue()
      $cnt++
      $x = $idx % $size
      $y = [int](($idx - $x) / $size)
      if ($x -gt 0) { $n = $idx - 1; if ($mask[$n] -and $label[$n] -eq 0) { $label[$n] = $curId; $q.Enqueue($n) } }
      if ($x -lt $size - 1) { $n = $idx + 1; if ($mask[$n] -and $label[$n] -eq 0) { $label[$n] = $curId; $q.Enqueue($n) } }
      if ($y -gt 0) { $n = $idx - $size; if ($mask[$n] -and $label[$n] -eq 0) { $label[$n] = $curId; $q.Enqueue($n) } }
      if ($y -lt $size - 1) { $n = $idx + $size; if ($mask[$n] -and $label[$n] -eq 0) { $label[$n] = $curId; $q.Enqueue($n) } }
    }
    $sizes.Add([PSCustomObject]@{ Id = $curId; Count = $cnt })
  }
  $topIds = @($sizes | Sort-Object Count -Descending | Select-Object -First $keepCount | ForEach-Object { $_.Id })
  $topSet = New-Object System.Collections.Generic.HashSet[int]
  foreach ($tid in $topIds) { [void]$topSet.Add($tid) }
  $res = New-Object bool[] ($size * $size)
  for ($i = 0; $i -lt ($size * $size); $i++) {
    if ($label[$i] -ne 0 -and $topSet.Contains($label[$i])) { $res[$i] = $true }
  }
  return $res
}

# === SLOT 1: HEAD (helmet + translucent HUD visor, y=34..214, x=186..344, largest single component!) ===
$headMask = New-Object bool[] ($size * $size)
$headDiffSq = 24 * 24
for ($y = 34; $y -le 214; $y++) {
  for ($x = 186; $x -le 344; $x++) {
    if ($y -ge 190 -and $x -gt 296) { continue }
    if ($y -ge 198 -and ($x -lt 212 -or $x -gt 286)) { continue }
    if ($y -ge 207 -and ($x -lt 220 -or $x -gt 276)) { continue }
    $idx = $y * $size + $x
    $off = $idx * 4
    if ($ePx[$off + 3] -lt 20) { continue }
    if (IsDiff $off $headDiffSq) { $headMask[$idx] = $true }
  }
}
$headFilled = FillEnclosedHoles $headMask
$headFilled = Dilate1 $headFilled $ePx
$headFilled = KeepTopComponents $headFilled 1
SaveMaskLayer "head" $headFilled

# === SLOT 2: BODY (chest cable-reactor harness, y=194..298, zero yellow helmet chin pixels!) ===
$bodyMask = New-Object bool[] ($size * $size)
$bodyDiffSq = 25 * 25
for ($y = 194; $y -le 298; $y++) {
  $xMin = if ($y -ge 270) { 208 } else { 204 }
  $xMax = if ($y -ge 270) { 304 } else { 310 }
  for ($x = $xMin; $x -le $xMax; $x++) {
    if ($y -le 215 -and $x -ge 210 -and $x -le 286) {
      $offCheck = ($y * $size + $x) * 4
      $rC = $ePx[$offCheck + 2]; $gC = $ePx[$offCheck + 1]; $bC = $ePx[$offCheck]
      $isYellowChin = ($rC -gt 165 -and $gC -gt 120 -and $bC -lt 90)
      if ($isYellowChin -or ($x -ge 220 -and $x -le 276)) { continue }
    }
    $idx = $y * $size + $x
    $off = $idx * 4
    if ($ePx[$off + 3] -lt 20) { continue }
    if (IsDiff $off $bodyDiffSq) { $bodyMask[$idx] = $true }
  }
}
$bodyFilled = FillEnclosedHoles $bodyMask
$bodyFilled = Dilate1 $bodyFilled $ePx
$bodyFilled = KeepTopComponents $bodyFilled 1
SaveMaskLayer "body" $bodyFilled

# === SLOT 3: GLOVES (2 largest connected components = spotless left + right gauntlets!) ===
$glovesMask = New-Object bool[] ($size * $size)
$gloveDiffSq = 24 * 24
for ($y = 274; $y -le 358; $y++) {
  for ($x = 148; $x -le 370; $x++) {
    if ($x -gt 206 -and $x -lt 312) { continue }
    $idx = $y * $size + $x
    $off = $idx * 4
    if ($ePx[$off + 3] -lt 20) { continue }
    if (IsDiff $off $gloveDiffSq) { $glovesMask[$idx] = $true }
  }
}
$glovesFilled = FillEnclosedHoles $glovesMask
$glovesFilled = Dilate1 $glovesFilled $ePx
$glovesFilled = KeepTopComponents $glovesFilled 2
SaveMaskLayer "gloves" $glovesFilled

# === SLOT 4: FEET (2 largest connected components = spotless left + right boots, y=403..500!) ===
$feetMask = New-Object bool[] ($size * $size)
$feetDiffSq = 24 * 24
for ($y = 403; $y -le 500; $y++) {
  for ($x = 162; $x -le 348; $x++) {
    $idx = $y * $size + $x
    $off = $idx * 4
    if ($ePx[$off + 3] -lt 20) { continue }
    if (IsDiff $off $feetDiffSq) { $feetMask[$idx] = $true }
  }
}
$feetFilled = FillEnclosedHoles $feetMask
$feetFilled = Dilate1 $feetFilled $ePx
$feetFilled = KeepTopComponents $feetFilled 2
SaveMaskLayer "feet" $feetFilled

$nakedBmp.UnlockBits($nData)
$equipFg.UnlockBits($eData)
$nakedBmp.Dispose()
$equipBmp.Dispose()
$equipFg.Dispose()
