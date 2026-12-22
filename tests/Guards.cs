using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Collections.Generic;

class Guards {
    static readonly Type app=Assembly.LoadFrom(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Lantern.exe")).GetType("Lantern",true);
    static object Call(string method,params object[] args){
        return app.GetMethod(method,BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,args);
    }
    static string[] Read(string input,int max){
        using(var reader=new StringReader(input))
            return ((IEnumerable<string>)Call("Frames",reader,max)).ToArray();
    }
    static void Main(){
        string block=new string('a',32768);
        if(!Read(block+"\nx\r\ny\n",block.Length).SequenceEqual(new[]{block,"x","y"}))
            throw new Exception("Record boundary");
        foreach(string input in new[]{block+"x\n","incomplete"}){
            try{Read(input,block.Length);throw new Exception("Invalid record accepted");}
            catch(InvalidDataException){}
        }
        foreach(var pair in new Dictionary<string,string>{
            {"notes.md","notes.md"},{"..","download"},{"NUL.txt","_NUL.txt"},
            {"file\u202ename.txt","filename.txt"},{"a/b:c","a_b_c"},{"LPT1.","_LPT1"}}){
            if((string)Call("SuggestedName",pair.Key)!=pair.Value)throw new Exception("Download name");
        }
        Console.WriteLine("PASS bounded relay records, incomplete records, download names");
    }
}
