$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
& "$PSScriptRoot\build.ps1"
$dest='dist/Lantern-0.9.8'
$releaseFiles=@()
New-Item -ItemType Directory -Force "$dest/ui" | Out-Null
foreach($f in 'Lantern.exe','mux.py','Transport.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt'){
    Copy-Item "bin/$f" $dest -Force
    $releaseFiles+=Get-Item -LiteralPath "$dest/$f"
}
foreach($f in 'files.js','preview.js','marked.js','marked-LICENSE.md','files.css','ime.js','desktop.js','panes.js','tools.css','float.html','float.js','addon-search.js','addon-web-links.js','addon-serialize.js','addon-serialize-LICENSE.txt','addon-search-LICENSE.txt','addon-web-links-LICENSE.txt','index.html','app.js','main.css','hosts.js','xterm.js','xterm.css','addon-fit.js','xterm-LICENSE.txt','addon-fit-LICENSE.txt'){
    Copy-Item "bin/ui/$f" "$dest/ui/" -Force
    $releaseFiles+=Get-Item -LiteralPath "$dest/ui/$f"
}
Copy-Item ui/diagnostics.js "$dest/ui" -Force
Copy-Item README.md $dest -Force
$releaseFiles+=Get-Item -LiteralPath "$dest/ui/diagnostics.js","$dest/README.md"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipStream=[System.IO.File]::Create("$PSScriptRoot\Lantern-Windows-x64.zip")
$zip=[System.IO.Compression.ZipArchive]::new($zipStream,[System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in $releaseFiles) {
        $entry = 'Lantern/'+[IO.Path]::GetRelativePath((Resolve-Path $dest).Path,$file.FullName).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$entry) | Out-Null
    }
} finally { $zip.Dispose();$zipStream.Dispose() }







