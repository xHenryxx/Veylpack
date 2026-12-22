using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using Microsoft.Win32.SafeHandles;

// Enumerate outside Electron. app.asar is a single file, not a virtual directory.
class Storage {
    [StructLayout(LayoutKind.Sequential)]
    struct Counters {
        public ulong reads, writes, other, readBytes, writtenBytes, otherBytes;
    }
    [DllImport("kernel32.dll")]
    static extern bool GetProcessIoCounters(IntPtr process, out Counters counters);
    static void Sample(string[] args) {
        for(int i=1;i<args.Length;i++){
            int pid;
            if(!int.TryParse(args[i],out pid)||pid<=0) continue;
            try {
                using(var p=System.Diagnostics.Process.GetProcessById(pid)){
                    Counters c;
                    if(GetProcessIoCounters(p.Handle, out c))
                        Console.WriteLine("{0}\t{1}\t{2}\t{3}\t{4}",pid,c.reads,c.writes,c.readBytes,c.writtenBytes);
                }
            } catch(ArgumentException) {} catch(InvalidOperationException) {} catch(System.ComponentModel.Win32Exception) {}
        }
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Standard {
        public long allocated, length;
        public uint links;
        public byte pending, directory;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Info {
        public uint attributes;
        public FileTime created, accessed, written;
        public uint volume, sizeHi, sizeLo, links, indexHi, indexLo;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct FileTime { public uint low, high; }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr security,uint mode,uint flags,IntPtr template);
    [DllImport("kernel32.dll")]
    static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int type,out Standard info,int size);
    [DllImport("kernel32.dll")]
    static extern bool GetFileInformationByHandle(SafeFileHandle h,out Info info);
    static readonly HashSet<string> links = new HashSet<string>();
    static int missed;
    static void Count(string path,string relative) {
        try {
            using(var h=CreateFile(path,0,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero)) {
                Standard file;
                if(h.IsInvalid || !GetFileInformationByHandleEx(h,1,out file,Marshal.SizeOf(typeof(Standard)))) {
                    Console.WriteLine("{0}\t-1\t{1}",new FileInfo(path).Length,relative);
                    return;
                }
                if(file.links>1){
                    Info identity;
                    if(GetFileInformationByHandle(h,out identity)){
                        string key=identity.volume+"-"+identity.indexHi+"-"+identity.indexLo;
                        if(!links.Add(key))return;
                    }else missed++;
                }
                Console.WriteLine("{0}\t{1}\t{2}",file.length,file.allocated,relative);
            }
        } catch(IOException){missed++;} catch(UnauthorizedAccessException){missed++;}
    }
    static void Walk(string folder,string prefix) {
        try {
            foreach(var item in new DirectoryInfo(folder).EnumerateFileSystemInfos()) {
                if((item.Attributes&FileAttributes.ReparsePoint)!=0)continue;
                if((item.Attributes&FileAttributes.Directory)!=0) Walk(item.FullName,prefix+item.Name+"/");
                else Count(item.FullName,prefix+item.Name);
            }
        } catch(IOException){missed++;} catch(UnauthorizedAccessException){missed++;}
    }
    static void Main(string[] paths) {
        Console.OutputEncoding=new System.Text.UTF8Encoding(false);
        if(paths.Length>0 && paths[0]=="--io"){Sample(paths);return;}
        for(int i=0;i<paths.Length;i++){
            if(Directory.Exists(paths[i])) Walk(paths[i],i==0?"":"runtime/");
            else if(File.Exists(paths[i])) Count(paths[i],"portable.exe");
            else missed++;
        }
        Console.WriteLine("missed\t"+missed);
    }
}
