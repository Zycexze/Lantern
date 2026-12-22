# Build and distribution share the same explicit runtime file list.
$runtimeFiles=@(
    'Transport.exe','mux.py','Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'
)
$runtimeFiles+=@(
    'index.html','float.html','app.js','hosts.js','panes.js','ime.js','desktop.js',
    'files.js','preview.js','float.js','diagnostics.js','marked.js','xterm.js',
    'addon-search.js','addon-web-links.js','addon-serialize.js','addon-fit.js',
    'main.css','tools.css','files.css','xterm.css'
) | ForEach-Object { "ui/$_" }
$licenseFiles=@(
    'WebView2-LICENSE.txt','WebView2-NOTICE.txt','ui/marked-LICENSE.md','ui/xterm-LICENSE.txt',
    'ui/addon-search-LICENSE.txt','ui/addon-web-links-LICENSE.txt',
    'ui/addon-serialize-LICENSE.txt','ui/addon-fit-LICENSE.txt'
)
