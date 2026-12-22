$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
& "$PSScriptRoot\build.ps1"
. "$PSScriptRoot\runtime-files.ps1"
$dest='dist/Lantern-1.0.0'
$releaseFiles=@()
New-Item -ItemType Directory -Force "$dest/ui" | Out-Null
foreach($f in @('Lantern.exe')+$runtimeFiles+$licenseFiles){
    Copy-Item -LiteralPath "bin/$f" -Destination "$dest/$f" -Force
    $releaseFiles+=Get-Item -LiteralPath "$dest/$f"
}
$docs=@('README.md','LICENSE','PRIVACY.md')
foreach($doc in $docs){
    Copy-Item -LiteralPath $doc -Destination $dest -Force
    $releaseFiles+=Get-Item -LiteralPath "$dest/$doc"
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipStream=[System.IO.File]::Create("$PSScriptRoot\Lantern-Windows-x64.zip")
$zip=[System.IO.Compression.ZipArchive]::new($zipStream,[System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in $releaseFiles) {
        $entry = 'Lantern/'+[IO.Path]::GetRelativePath((Resolve-Path $dest).Path,$file.FullName).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$entry) | Out-Null
    }
} finally { $zip.Dispose();$zipStream.Dispose() }
$archive=Join-Path $PSScriptRoot 'Lantern-Windows-x64.zip'
$check=[System.IO.Compression.ZipFile]::OpenRead($archive)
try {
    $expected=@('Lantern.exe')+$docs+$runtimeFiles+$licenseFiles
    if(Compare-Object ($expected | ForEach-Object {"Lantern/$_"}) $check.Entries.FullName){
        throw 'Unexpected archive contents'
    }
    foreach($entry in $check.Entries){
        $stream=$entry.Open()
        try{$hash=(Get-FileHash -InputStream $stream -Algorithm SHA256).Hash}
        finally{$stream.Dispose()}
        $relative=$entry.FullName.Substring(8)
        $source=if($relative -in $docs){$relative}else{"bin/$relative"}
        if($hash -ne (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash){throw "Archive mismatch: $relative"}
    }
}finally{$check.Dispose()}
$digest=(Get-FileHash $archive -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content "$archive.sha256" "$digest  Lantern-Windows-x64.zip" -Encoding ascii







