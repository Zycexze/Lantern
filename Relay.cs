using System;
using System.IO;
using System.IO.Compression;

static class Relay {
    // Keep the SSH command well below the Windows process command line limit.
    internal static string Command(string path){
        using(var data=new MemoryStream()){
            using(var deflate=new DeflateStream(data,CompressionMode.Compress,true))
            using(var source=File.OpenRead(path))source.CopyTo(deflate);
            return " \"exec python3 -u -c 'import base64,zlib;exec(zlib.decompress(base64.b64decode(\\\""+
                Convert.ToBase64String(data.ToArray())+"\\\"),-15))'\"";
        }
    }
}
