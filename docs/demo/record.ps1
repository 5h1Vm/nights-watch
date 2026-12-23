param([int]$ScreenIndex=0,[string]$Out="C:\nightwatch-rec\run.mp4",[int]$Fps=15)
Add-Type -AssemblyName System.Windows.Forms
$screens=[System.Windows.Forms.Screen]::AllScreens
Write-Host "Monitors detected:"
for($i=0;$i -lt $screens.Count;$i++){$b=$screens[$i].Bounds;$p=if($screens[$i].Primary){" (primary)"}else{""};Write-Host ("  [{0}] {1}x{2} at ({3},{4}){5}" -f $i,$b.Width,$b.Height,$b.X,$b.Y,$p)}
if($ScreenIndex -lt 0 -or $ScreenIndex -ge $screens.Count){Write-Host "Bad ScreenIndex $ScreenIndex";exit 1}
$b=$screens[$ScreenIndex].Bounds
New-Item -ItemType Directory -Force -Path (Split-Path $Out) | Out-Null
Write-Host ("Recording monitor [{0}] {1}x{2} at ({3},{4}) -> {5}" -f $ScreenIndex,$b.Width,$b.Height,$b.X,$b.Y,$Out)
Write-Host "Press q in THIS window to stop and finalize the mp4 (do not just close it)."
ffmpeg -y -f gdigrab -framerate $Fps -offset_x $b.X -offset_y $b.Y -video_size "$($b.Width)x$($b.Height)" -i desktop -c:v libx264 -preset veryfast -pix_fmt yuv420p "$Out"
