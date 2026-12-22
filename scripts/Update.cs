// Runs outside app\ and waits for the exact parent process to finish saving.
using System;
using System.IO;
using System.Threading;
using System.Diagnostics;
using System.Security.Cryptography;
using Microsoft.Win32;
using System.Windows.Forms;
using System.Drawing;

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
  if(ticket==null && file==App)info.EnvironmentVariables["VEYLPACK_ROLLBACK"]="1";
  if(ticket!=null)info.EnvironmentVariables["VEYLPACK_UPDATE_TICKET"]=ticket;
  return Process.Start(info);
 }
 // The old Electron process must release its runtime before NSIS starts.
 // Keep a small status window alive through that gap, with no synthetic %.
 static volatile bool restoring;
 static volatile bool launched;
 static string Message(string lang){
  switch(lang){
   case "it":return restoring?"Ripristino della versione precedente…":"Installazione dell’aggiornamento…";
   case "fr":return restoring?"Restauration de la version précédente…":"Installation de la mise à jour…";
   case "de":return restoring?"Vorherige Version wird wiederhergestellt…":"Update wird installiert…";
   case "pt":return restoring?"Restaurando a versão anterior…":"Instalando a atualização…";
   default:return restoring?"Restoring the previous version…":"Installing the update…";
  }
 }
 [STAThread]
 static int Main(string[] args){
  if(args.Length==4)return Install(args); // older launchers
  if(args.Length!=5)return 2;
  Application.EnableVisualStyles();
  using(var form=new Form()){
   form.Text="Veylpack";
   form.FormBorderStyle=FormBorderStyle.None;
   form.StartPosition=FormStartPosition.CenterScreen;
   form.BackColor=Color.FromArgb(32,31,53);
   form.ForeColor=Color.FromArgb(237,232,255);
   form.AutoScaleDimensions=new SizeF(96,96);
   form.AutoScaleMode=AutoScaleMode.Dpi;
   form.ClientSize=new Size(560,260);
   var title=new Label{Text="Veylpack",AutoSize=true,Location=new Point(32,33),Font=new Font("Segoe UI",24,FontStyle.Bold)};
   var note=new Label{Text=Message(args[4]),AutoSize=true,Location=new Point(34,98),Font=new Font("Segoe UI",12)};
   form.Controls.AddRange(new Control[]{title,note,new Panel{BackColor=Color.FromArgb(117,229,221),Bounds=new Rectangle(36,154,488,5)}});
   int result=2;
   var worker=new Thread(delegate(){try{result=Install(args);}catch(Exception){result=2;}});
   using(var timer=new System.Windows.Forms.Timer{Interval=100}){
    timer.Tick+=delegate{
     if(!worker.IsAlive){timer.Stop();form.Close();return;}
     if(launched)form.Hide();
     else{note.Text=Message(args[4]);if(!form.Visible)form.Show();}
    };
    form.FormClosing+=delegate(object sender,FormClosingEventArgs e){if(worker.IsAlive)e.Cancel=true;};
    form.Shown+=delegate{worker.Start();timer.Start();};
    Application.Run(form);
   }
   return result;
  }
 }
 static int Install(string[] args){
  if(!System.Text.RegularExpressions.Regex.IsMatch(args[1],"^[a-f0-9]{64}$")||(args[2]!="portable"&&args[2]!="setup")||!Managed(AppDir)||!String.Equals(Path.GetDirectoryName(typeof(Update).Assembly.Location),Stage,StringComparison.OrdinalIgnoreCase))return 2;
  bool portable=args[2]=="portable";
  string payload=Path.Combine(Stage,portable?"Veylpack.exe":"Veylpack_Setup.exe");
  string launcher=Environment.GetEnvironmentVariable("VEYLPACK_PORTABLE");
  string ticket=Guid.NewGuid().ToString("N");
  string ready=Path.Combine(Stage,ticket+".ready");
  string snapshot=Path.Combine(Stage,"rollback-"+ticket);
  string failed=Path.Combine(Stage,"failed-"+ticket);
  string uninstaller=Path.Combine(Root,"Uninstall.exe");
  string undo=Path.Combine(Stage,ticket+".uninstaller");
  string setupBase=Path.Combine(Stage,"setup.base"),oldBase=Path.Combine(Stage,ticket+".base");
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
    if(!portable&&File.Exists(setupBase))File.Copy(setupBase,oldBase);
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
     if(!setup.WaitForExit(180000)){
      setup.Kill();setup.WaitForExit(10000);throw new IOException("Installer timed out");
     }
     if(setup.ExitCode!=0)throw new Exception("Installer failed");
    }
   }
   if(!Managed(snapshot)||!Managed(AppDir))throw new Exception("Missing rollback copy");
   using(var next=Start(App,"",ticket)){
    launched=true;
    for(int n=0;n<900;n++){
     if(File.Exists(ready)){
      Retire(snapshot);
      try{File.Delete(ready);File.Delete(undo);File.Delete(oldBase);}catch(IOException){}catch(UnauthorizedAccessException){}
      try{File.Delete(payload);if(replaced)File.Delete(backup);}catch(IOException){}catch(UnauthorizedAccessException){}
      return 0;
     }
     if(next.WaitForExit(100))break;
    }
    if(!next.HasExited){next.Kill();next.WaitForExit(10000);}
   }
   throw new Exception("New version failed to start");
  }catch(Exception e){
   restoring=true;launched=false;
   try{
    File.WriteAllText(Path.Combine(Stage,"rejected"),args[1]);
    File.WriteAllText(Path.Combine(Stage,"rollback.log"),DateTime.UtcNow.ToString("o")+" "+e.Message);
   }catch(IOException){}catch(UnauthorizedAccessException){}
   if(replaced)File.Replace(backup,launcher,null);
   if(attempted && Managed(snapshot) && File.ReadAllText(Path.Combine(snapshot,".veylpack-runtime"))==old){
    if(Managed(AppDir))MoveRuntime(AppDir,failed);
    if(!Directory.Exists(AppDir))MoveRuntime(snapshot,AppDir);
    if(File.Exists(undo)){File.Copy(undo,uninstaller,true);File.Delete(undo);}
    Retire(failed);
    if(!portable&&!String.IsNullOrEmpty(oldVersion))Registry.SetValue(@"HKEY_CURRENT_USER\"+RegistryKey,"DisplayVersion",oldVersion);
   }
   if(!attempted)Retire(snapshot);
   if(File.Exists(oldBase)){File.Copy(oldBase,setupBase,true);File.Delete(oldBase);}
   if(!attempted && File.Exists(undo))File.Delete(undo);
   if(Managed(AppDir))Start(App,"",null);
   return 1;
  }
 }
}
