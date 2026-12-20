// Runs outside app\ and waits for the exact parent process to finish saving.
using System;
using System.IO;
using System.Threading;
using System.Diagnostics;
using System.Security.Cryptography;
using Microsoft.Win32;

static class Update {
 static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Veylpack");
 static readonly string Stage=Path.Combine(Root,"updates");
 static readonly string AppDir=Path.Combine(Root,"app");
 static readonly string App=Path.Combine(AppDir,"Veylpack.exe");
 // Keep rollback independent of the incoming installer's staging convention.
 // It must survive even a legacy installer that retires its own .previous.
 static void Snapshot(string source,string target){
  if((File.GetAttributes(source)&FileAttributes.ReparsePoint)!=0)throw new IOException("Unexpected link");
  Directory.CreateDirectory(target);
  foreach(string child in Directory.EnumerateFileSystemEntries(source)){
   var attr=File.GetAttributes(child);
   if((attr&FileAttributes.ReparsePoint)!=0)throw new IOException("Unexpected link");
   string dest=Path.Combine(target,Path.GetFileName(child));
   if((attr&FileAttributes.Directory)!=0)Snapshot(child,dest);
   else File.Copy(child,dest);
  }
 }
 static void Retire(string folder){
  try{
   if(Managed(folder)&&Path.GetDirectoryName(folder)==Stage)Directory.Delete(folder,true);
  }catch(IOException){}catch(UnauthorizedAccessException){}
 }
 static void MoveRuntime(string source,string target){
  for(int n=0;;n++){
   try{Directory.Move(source,target);return;}
   catch(IOException){if(n==24)throw;Thread.Sleep(200);}
   catch(UnauthorizedAccessException){if(n==24)throw;Thread.Sleep(200);}
  }
 }
 const string RegistryKey=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Veylpack";
 static bool Managed(string dir){
  return Directory.Exists(dir) && (File.GetAttributes(dir)&FileAttributes.ReparsePoint)==0 &&
   File.Exists(Path.Combine(dir,".veylpack-runtime")) && File.Exists(Path.Combine(dir,"Veylpack.exe"));
 }
 static string Digest(Stream s){
  using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant();
 }
 static Process Start(string file,string args,string ticket){
  var info=new ProcessStartInfo(file,args);
  info.WorkingDirectory=Path.GetDirectoryName(file);
  info.UseShellExecute=false;
  info.EnvironmentVariables.Remove("VEYLPACK_UPDATE_TICKET");
  if(ticket!=null)info.EnvironmentVariables["VEYLPACK_UPDATE_TICKET"]=ticket;
  return Process.Start(info);
 }
 static int Main(string[] args){
  if(args.Length!=4||!Managed(AppDir)||!String.Equals(Path.GetDirectoryName(typeof(Update).Assembly.Location),Stage,StringComparison.OrdinalIgnoreCase))return 2;
  bool portable=args[2]=="portable";
  string payload=Path.Combine(Stage,portable?"Veylpack.exe":"Veylpack_Setup.exe");
  string launcher=Environment.GetEnvironmentVariable("VEYLPACK_PORTABLE");
  string ticket=Guid.NewGuid().ToString("N");
  string ready=Path.Combine(Stage,ticket+".ready");
  string snapshot=Path.Combine(Stage,"rollback-"+ticket);
  string failed=Path.Combine(Stage,"failed-"+ticket);
  string uninstaller=Path.Combine(Root,"Uninstall.exe");
  string undo=Path.Combine(Stage,ticket+".uninstaller");
  string backup=launcher+"."+ticket+".old";
  bool replaced=false,attempted=false;
  string old=File.ReadAllText(Path.Combine(AppDir,".veylpack-runtime"));
  string oldVersion=Registry.GetValue(@"HKEY_CURRENT_USER\"+RegistryKey,"DisplayVersion","") as string;
  try {
   try {
    using(var parent=Process.GetProcessById(int.Parse(args[0]))){
     if(!parent.WaitForExit(120000))return 3;
    }
   }catch(ArgumentException){}
   Thread.Sleep(650);
   using(var input=File.Open(payload,FileMode.Open,FileAccess.Read,FileShare.Read)){
    if(Digest(input)!=args[1])throw new Exception("Invalid update digest");
    Snapshot(AppDir,snapshot);
    if(!portable&&File.Exists(uninstaller))File.Copy(uninstaller,undo);
    if(portable){
     if(String.IsNullOrEmpty(launcher)||!Path.IsPathRooted(launcher)||launcher.StartsWith(@"\\")||
       Path.GetExtension(launcher).ToLowerInvariant()!=".exe"||launcher.StartsWith(Root+@"\",StringComparison.OrdinalIgnoreCase))
       throw new Exception("Unsupported portable location");
     using(var original=File.OpenRead(launcher))if(Digest(original)!=args[3])throw new Exception("Launcher changed");
     string temp=launcher+"."+ticket+".new";
     File.Copy(payload,temp);
     File.Replace(temp,launcher,backup);
     replaced=true;
    }
    attempted=true;
    using(var setup=Start(payload,"/S /UPDATE",null)){
     setup.WaitForExit();
     if(setup.ExitCode!=0)throw new Exception("Installer failed");
    }
   }
   if(!Managed(snapshot)||!Managed(AppDir))throw new Exception("Missing rollback copy");
   using(var next=Start(App,"",ticket)){
    for(int n=0;n<900;n++){
     if(File.Exists(ready)){
      Retire(snapshot);
      try{File.Delete(ready);File.Delete(undo);}catch(IOException){}
      try{File.Delete(payload);if(replaced)File.Delete(backup);}catch(IOException){}
      return 0;
     }
     if(next.WaitForExit(100))break;
    }
    if(!next.HasExited){next.Kill();next.WaitForExit();}
   }
   throw new Exception("New version failed to start");
  }catch(Exception e){
   File.WriteAllText(Path.Combine(Stage,"rollback.log"),DateTime.UtcNow.ToString("o")+" "+e.Message);
   if(replaced)File.Replace(backup,launcher,null);
   if(attempted && Managed(snapshot) && File.ReadAllText(Path.Combine(snapshot,".veylpack-runtime"))==old){
    if(Managed(AppDir))MoveRuntime(AppDir,failed);
    if(!Directory.Exists(AppDir))MoveRuntime(snapshot,AppDir);
    if(File.Exists(undo)){File.Copy(undo,uninstaller,true);File.Delete(undo);}
    Retire(failed);
    if(!portable&&!String.IsNullOrEmpty(oldVersion))Registry.SetValue(@"HKEY_CURRENT_USER\"+RegistryKey,"DisplayVersion",oldVersion);
   }
   if(!attempted)Retire(snapshot);
   if(attempted)File.WriteAllText(Path.Combine(Stage,"rejected"),args[1]);
   if(Managed(AppDir))Start(App,"",null);
   return 1;
  }
 }
}
