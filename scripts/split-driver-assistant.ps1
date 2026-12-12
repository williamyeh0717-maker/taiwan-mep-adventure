param(
  [Parameter(Mandatory = $true)][string]$DriverNaked,
  [Parameter(Mandatory = $true)][string]$DriverEquipped,
  [Parameter(Mandatory = $true)][string]$AssistantNaked,
  [Parameter(Mandatory = $true)][string]$AssistantEquipped,
  [Parameter(Mandatory = $true)][string]$PaperdollRoot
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
    $left = $y * $size; $q.Enqueue($left); $visited[$left] = $true
    $right = $y * $size + ($size - 1); $q.Enqueue($right); $visited[$right] = $true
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
  $softSq = ($tol + 15) * ($tol + 15)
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

function DilateDarkOutline([bool[]]$mask, [byte[]]$ePxRef) {
  $res = New-Object bool[] ($size * $size)
  [Array]::Copy($mask, $res, $size * $size)
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $idx = $y * $size + $x
      if ($mask[$idx]) { continue }
      if ($ePxRef[$idx * 4 + 3] -lt 20) { continue }
      if ($mask[$idx - 1] -or $mask[$idx + 1] -or $mask[$idx - $size] -or $mask[$idx + $size]) {
        $r = $ePxRef[$idx * 4 + 2]; $g = $ePxRef[$idx * 4 + 1]; $b = $ePxRef[$idx * 4]
        if (($r + $g + $b) -lt 150) { $res[$idx] = $true }
      }
    }
  }
  return $res
}

function KeepTopComponents([bool[]]$mask, [int]$keepCount, [int]$minSize = 60) {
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
    if ($cnt -ge $minSize) {
      $sizes.Add([PSCustomObject]@{ Id = $curId; Count = $cnt })
    }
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

function SaveLayer([string]$outDir, [string]$slotName, [bool[]]$mask, [byte[]]$ePxRef, [int]$bytes) {
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $outPx = New-Object byte[] $bytes
  $kept = 0
  $minX = $size; $maxX = 0; $minY = $size; $maxY = 0
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $idx = $y * $size + $x
      if (-not $mask[$idx]) { continue }
      $off = $idx * 4
      if ($ePxRef[$off + 3] -lt 20) { continue }
      $outPx[$off]     = $ePxRef[$off]
      $outPx[$off + 1] = $ePxRef[$off + 1]
      $outPx[$off + 2] = $ePxRef[$off + 2]
      $outPx[$off + 3] = $ePxRef[$off + 3]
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
  $outFile = Join-Path $outDir "${slotName}_default.png"
  $outBmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $outBmp.Dispose()
  Write-Output "$(Split-Path -Leaf $outDir)/${slotName}_default.png | pixels=$kept | bbox=($minX,$minY)-($maxX,$maxY)"
}

function IsDiffPx([byte[]]$nPxRef, [byte[]]$ePxRef, [int]$off, [int]$threshSq) {
  $dr = $ePxRef[$off + 2] - $nPxRef[$off + 2]
  $dg = $ePxRef[$off + 1] - $nPxRef[$off + 1]
  $db = $ePxRef[$off] - $nPxRef[$off]
  return (($dr * $dr + $dg * $dg + $db * $db) -ge $threshSq)
}

# ==========================================================
# PART 1: DRIVER (司機)
# ==========================================================
$drvDir = Join-Path $PaperdollRoot "driver"
New-Item -ItemType Directory -Force -Path $drvDir | Out-Null
$dNaked = LoadCenterSquare512 $DriverNaked
$dEquip = LoadCenterSquare512 $DriverEquipped
$dBgN = SampleBg $dNaked; $dBgE = SampleBg $dEquip

$dBase = $dNaked.Clone(); RemoveOuterBg $dBase $dBgN 25
$dBase.Save((Join-Path $drvDir "base.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$dBase.Dispose()

$dFg = $dEquip.Clone(); RemoveOuterBg $dFg $dBgE 24
$rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$dnData = $dNaked.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$deData = $dFg.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bytes = [Math]::Abs($dnData.Stride) * $size
$dnPx = New-Object byte[] $bytes; $dePx = New-Object byte[] $bytes
[System.Runtime.InteropServices.Marshal]::Copy($dnData.Scan0, $dnPx, 0, $bytes)
[System.Runtime.InteropServices.Marshal]::Copy($deData.Scan0, $dePx, 0, $bytes)

# Driver HEAD (open-face red-gold flame helmet, y=28..196, x=174..344)
$mHead = New-Object bool[] ($size * $size)
for ($y = 28; $y -le 196; $y++) {
  for ($x = 174; $x -le 344; $x++) {
    $idx = $y * $size + $x; $off = $idx * 4
    if ($dePx[$off + 3] -lt 20) { continue }
    if (IsDiffPx $dnPx $dePx $off (24*24)) { $mHead[$idx] = $true }
  }
}
$mHead = DilateDarkOutline $mHead $dePx
$mHead = KeepTopComponents $mHead 2 100
SaveLayer $drvDir "head" $mHead $dePx $bytes

# Driver BODY (blue-orange safety harness + waist belt + silver carabiners + leg straps, y=194..376, x=181..324)
$mBody = New-Object bool[] ($size * $size)
for ($y = 194; $y -le 376; $y++) {
  for ($x = 181; $x -le 324; $x++) {
    if ($y -le 203 -and $x -ge 222 -and $x -le 276) { continue }
    $idx = $y * $size + $x; $off = $idx * 4
    if ($dePx[$off + 3] -lt 20) { continue }
    if (IsDiffPx $dnPx $dePx $off (24*24)) { $mBody[$idx] = $true }
  }
}
$mBody = DilateDarkOutline $mBody $dePx
$mBody = KeepTopComponents $mBody 3 80
SaveLayer $drvDir "body" $mBody $dePx $bytes

# Driver GLOVES (left & right gold-trimmed braided flex-hose bracers + steel hand guards, y=276..358, zero carabiner bleed!)
$mGloves = New-Object bool[] ($size * $size)
for ($y = 276; $y -le 358; $y++) {
  for ($x = 138; $x -le 378; $x++) {
    if ($x -gt 180 -and $x -lt 324) { continue }
    $idx = $y * $size + $x; $off = $idx * 4
    if ($dePx[$off + 3] -lt 20) { continue }
    if (IsDiffPx $dnPx $dePx $off (22*22)) { $mGloves[$idx] = $true }
  }
}
$mGloves = DilateDarkOutline $mGloves $dePx
$mGloves = KeepTopComponents $mGloves 2 80
SaveLayer $drvDir "gloves" $mGloves $dePx $bytes

# Driver FEET (100% solid black-silver rubber-joint combat boots, y=421..498, x=160..354)
$mFeet = New-Object bool[] ($size * $size)
for ($y = 421; $y -le 498; $y++) {
  for ($x = 160; $x -le 354; $x++) {
    $idx = $y * $size + $x; $off = $idx * 4
    if ($dePx[$off + 3] -ge 20) { $mFeet[$idx] = $true }
  }
}
$mFeet = KeepTopComponents $mFeet 2 200
SaveLayer $drvDir "feet" $mFeet $dePx $bytes

$dNaked.UnlockBits($dnData); $dFg.UnlockBits($deData)
$dNaked.Dispose(); $dEquip.Dispose(); $dFg.Dispose()

# ==========================================================
# PART 2: ASSISTANT (行政助理)
# ==========================================================
$astDir = Join-Path $PaperdollRoot "assistant"
New-Item -ItemType Directory -Force -Path $astDir | Out-Null
$aNaked = LoadCenterSquare512 $AssistantNaked
$aEquip = LoadCenterSquare512 $AssistantEquipped
$aBgN = SampleBg $aNaked; $aBgE = SampleBg $aEquip

$aBase = $aNaked.Clone(); RemoveOuterBg $aBase $aBgN 25
$aBase.Save((Join-Path $astDir "base.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$aBase.Dispose()

$aFg = $aEquip.Clone(); RemoveOuterBg $aFg $aBgE 24
$anData = $aNaked.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$aeData = $aFg.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$anPx = New-Object byte[] $bytes; $aePx = New-Object byte[] $bytes
[System.Runtime.InteropServices.Marshal]::Copy($anData.Scan0, $anPx, 0, $bytes)
[System.Runtime.InteropServices.Marshal]::Copy($aeData.Scan0, $aePx, 0, $bytes)

# Assistant HEAD (red-gold rune helmet + purple flower accent, y=28..180, x=174..330)
$aHead = New-Object bool[] ($size * $size)
for ($y = 28; $y -le 180; $y++) {
  for ($x = 174; $x -le 330; $x++) {
    $idx = $y * $size + $x; $off = $idx * 4
    if ($aePx[$off + 3] -lt 20) { continue }
    if (IsDiffPx $anPx $aePx $off (24*24)) { $aHead[$idx] = $true }
  }
}
$aHead = DilateDarkOutline $aHead $aePx
$aHead = KeepTopComponents $aHead 2 100
SaveLayer $astDir "head" $aHead $aePx $bytes

# Assistant BODY (blue-orange safety harness + carabiners + leg straps over purple dress, y=181..336, x=204..309)
$aBody = New-Object bool[] ($size * $size)
for ($y = 181; $y -le 336; $y++) {
  for ($x = 204; $x -le 309; $x++) {
    $idx = $y * $size + $x; $off = $idx * 4
    if ($aePx[$off + 3] -lt 20) { continue }
    if (IsDiffPx $anPx $aePx $off (24*24)) { $aBody[$idx] = $true }
  }
}
$aBody = DilateDarkOutline $aBody $aePx
$aBody = KeepTopComponents $aBody 3 60
SaveLayer $astDir "body" $aBody $aePx $bytes

# Assistant GLOVES (left & right gold-trimmed silver braided arm bracers, y=246..304, zero carabiner bleed!)
$aGloves = New-Object bool[] ($size * $size)
for ($y = 246; $y -le 304; $y++) {
  for ($x = 170; $x -le 342; $x++) {
    if ($x -gt 206 -and $x -lt 308) { continue }
    $idx = $y * $size + $x; $off = $idx * 4
    if ($aePx[$off + 3] -lt 20) { continue }
    if (IsDiffPx $anPx $aePx $off (22*22)) { $aGloves[$idx] = $true }
  }
}
$aGloves = DilateDarkOutline $aGloves $aePx
$aGloves = KeepTopComponents $aGloves 2 80
SaveLayer $astDir "gloves" $aGloves $aePx $bytes

# Assistant FEET (100% solid black-silver rubber-joint combat boots, y=402..482, x=212..320)
$aFeet = New-Object bool[] ($size * $size)
for ($y = 402; $y -le 482; $y++) {
  for ($x = 212; $x -le 320; $x++) {
    $idx = $y * $size + $x; $off = $idx * 4
    if ($aePx[$off + 3] -ge 20) { $aFeet[$idx] = $true }
  }
}
$aFeet = KeepTopComponents $aFeet 2 200
SaveLayer $astDir "feet" $aFeet $aePx $bytes

$aNaked.UnlockBits($anData); $aFg.UnlockBits($aeData)
$aNaked.Dispose(); $aEquip.Dispose(); $aFg.Dispose()
