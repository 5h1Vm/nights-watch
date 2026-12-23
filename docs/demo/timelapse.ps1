# timelapse.ps1 - capture one screenshot every N seconds for a demo B-roll.
# Captures ONE monitor. By default the primary monitor; pass -ScreenIndex to pick
# another (use this on a dual-monitor setup to record the secondary display).
# The script prints every detected monitor with its index at start, so you can
# confirm which number is the screen you want. Stitch the frames with ffmpeg
# (command printed at the end).
#
# List monitors, then capture the secondary one (index 1) every 15s for 7 hours,
# writing frames to a fast local folder:
#   powershell -ExecutionPolicy Bypass -File timelapse.ps1 -ScreenIndex 1 -IntervalSec 15 -DurationMin 420 -OutDir C:\nightwatch-frames

param(
  [int]$IntervalSec = 15,
  [int]$DurationMin = 60,
  [string]$OutDir = "$PSScriptRoot\frames",
  [int]$ScreenIndex = -1
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$screens = [System.Windows.Forms.Screen]::AllScreens
Write-Host "Detected monitors:"
for ($s = 0; $s -lt $screens.Count; $s++) {
  $b = $screens[$s].Bounds
  $tag = if ($screens[$s].Primary) { " (primary)" } else { "" }
  Write-Host ("  [{0}] {1}x{2} at ({3},{4}){5}" -f $s, $b.Width, $b.Height, $b.X, $b.Y, $tag)
}

if ($ScreenIndex -ge 0 -and $ScreenIndex -lt $screens.Count) {
  $target = $screens[$ScreenIndex]
} else {
  $target = [System.Windows.Forms.Screen]::PrimaryScreen
}
$bounds = $target.Bounds
Write-Host ("Capturing monitor [{0}]: {1}x{2} at ({3},{4})" -f $ScreenIndex, $bounds.Width, $bounds.Height, $bounds.X, $bounds.Y)

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$end = (Get-Date).AddMinutes($DurationMin)
$i = 0

Write-Host "Capturing a frame every $IntervalSec s for $DurationMin min into $OutDir"
Write-Host "Press Ctrl+C to stop early."

while ((Get-Date) -lt $end) {
  $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  $name = Join-Path $OutDir ("frame_{0:D5}.png" -f $i)
  $bmp.Save($name, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  $i++
  Start-Sleep -Seconds $IntervalSec
}

Write-Host "Captured $i frames."
Write-Host "Stitch them into a time-lapse with ffmpeg:"
Write-Host ("  ffmpeg -framerate 24 -i `"{0}\frame_%05d.png`" -c:v libx264 -pix_fmt yuv420p `"{0}\nightwatch-timelapse.mp4`"" -f $OutDir)
