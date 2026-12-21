# timelapse.ps1 - capture one screenshot every N seconds for a demo B-roll.
# Run it in PowerShell while a night run is going, with the screen showing
# the SonarQube issues page or the run terminal. Stitch the frames with ffmpeg
# (command printed at the end).
#
# Example:
#   powershell -ExecutionPolicy Bypass -File docs\demo\timelapse.ps1 -IntervalSec 15 -DurationMin 60

param(
  [int]$IntervalSec = 15,
  [int]$DurationMin = 60,
  [string]$OutDir = "$PSScriptRoot\frames"
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$end = (Get-Date).AddMinutes($DurationMin)
$i = 0

Write-Host "Capturing a frame every $IntervalSec s for $DurationMin min into $OutDir"
Write-Host "Press Ctrl+C to stop early."

while ((Get-Date) -lt $end) {
  $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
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
Write-Host "  ffmpeg -framerate 12 -i `"$OutDir\frame_%05d.png`" -c:v libx264 -pix_fmt yuv420p docs\demo\timelapse.mp4"
