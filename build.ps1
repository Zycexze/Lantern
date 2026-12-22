$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Confirm-PackageHash($File,$Expected) {
    if ((Get-FileHash $File -Algorithm SHA256).Hash -ne $Expected) {throw "Package hash mismatch: $File"}
}
if (!(Test-Path bin/ui/xterm.js) -or !(Test-Path bin/ui/addon-fit.js) -or !(Test-Path bin/ui/xterm.css) -or !(Test-Path bin/WebView2Loader.dll) -or !(Test-Path vendor/wv/LICENSE.txt)) {
New-Item -Type Directory -Force vendor,bin,bin/ui | Out-Null
curl.exe -fsSL https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg -o vendor/wv.zip
if($LASTEXITCODE){throw 'nuget'}
Confirm-PackageHash vendor/wv.zip EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74
Expand-Archive vendor/wv.zip vendor/wv -Force
Copy-Item vendor/wv/lib/net462/Microsoft.Web.WebView2.*.dll bin
Copy-Item vendor/wv/runtimes/win-x64/native/WebView2Loader.dll bin
foreach($pkg in 'xterm-5.5.0','addon-fit-0.10.0'){
$name=$pkg -replace '-[0-9].*$',''
curl.exe -fsSL "https://registry.npmjs.org/@xterm/$name/-/$pkg.tgz" -o "vendor/$name.tgz"
if($LASTEXITCODE){throw $name}
if ($name -eq 'xterm') {
    Confirm-PackageHash vendor/xterm.tgz BD954FA721872170188CC5D7E83E88DB3C83C9A18A4E8D24C2783D26491F59D2
} else {
    Confirm-PackageHash vendor/addon-fit.tgz 917AC44972453D5EED52EDC1E50260C76398CE48CF2290C2E60671102BBA0B33
}
New-Item -ItemType Directory -Force "vendor/$name" | Out-Null
tar.exe -xf "vendor/$name.tgz" -C "vendor/$name"
Copy-Item "vendor/$name/package/lib/$name.js" bin/ui
Copy-Item "vendor/$name/package/LICENSE*" "bin/ui/$name-LICENSE.txt"
}
Copy-Item vendor/xterm/package/css/xterm.css bin/ui
Get-ChildItem bin,bin/ui -Name
}
Copy-Item vendor/wv/LICENSE.txt bin/WebView2-LICENSE.txt
Copy-Item vendor/wv/NOTICE.txt bin/WebView2-NOTICE.txt
Copy-Item ui/* bin/ui/ -Force
& "$PSScriptRoot\icon.ps1"
Copy-Item mux.py bin -Force
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize+ /target:exe /platform:x64 /out:bin/Transport.exe Transport.cs
if ($LASTEXITCODE) {throw "Transport build failed"}
. "$PSScriptRoot\runtime-files.ps1"
$manifest=foreach($relative in $runtimeFiles){
    $digest=(Get-FileHash -Algorithm SHA256 -LiteralPath "bin/$relative").Hash
    "$digest $relative"
}
Set-Content bin/runtime.sha256 -Value $manifest -Encoding ascii
$fx="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$meta="$env:WINDIR\System32\WinMetadata"
$winrt=@("/r:$fx\System.Runtime.dll","/r:$fx\System.Runtime.WindowsRuntime.dll","/r:$fx\System.Runtime.InteropServices.WindowsRuntime.dll","/r:$meta\Windows.Foundation.winmd","/r:$meta\Windows.Security.winmd")
& "$fx\csc.exe" /nologo /optimize+ /target:winexe /win32icon:bin\Lantern.ico /platform:x64 /out:bin/Lantern.exe /resource:bin/runtime.sha256,runtime.sha256 /r:System.Web.Extensions.dll /r:System.Security.dll /r:bin/Microsoft.Web.WebView2.Core.dll /r:bin/Microsoft.Web.WebView2.WinForms.dll @winrt Lantern.cs Relay.cs Pty.cs SshConfig.cs Shared.cs Desktop.cs RuntimeFiles.cs Workspace.cs Hello.cs SessionGuard.cs
if ($LASTEXITCODE) {throw "Build failed"}


