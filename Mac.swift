import AppKit
import WebKit
typealias Message = [String:Any]
let resources = Bundle.main.resourceURL!
let directory = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("LuauPad")
let session = directory.appendingPathComponent("session.json")
class Host: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var web: WKWebView!
    var window: NSWindow!
    var jobs = [String:Process]()
    var stdinPipe: Pipe?
    func applicationDidFinishLaunching(_ notification: Notification) {
        try? FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
        let menu=NSMenu()
        NSApp.mainMenu=menu
        for (name,items) in [("LuauPad",[("About LuauPad","orderFrontStandardAboutPanel:",""),("Hide LuauPad","hide:","h"),("Quit LuauPad","terminate:","q")]),("Edit",[("Undo","undo:","z"),("Redo","redo:","Z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")]),("Window",[("Minimize","performMiniaturize:","m"),("Zoom","performZoom:","")])] {
            let sub=NSMenu(title:name)
            menu.addItem(withTitle:name,action:nil,keyEquivalent:"").submenu=sub
            for (label,selector,key) in items {sub.addItem(withTitle:label,action:NSSelectorFromString(selector),keyEquivalent:key)}
        }
        let config=WKWebViewConfiguration()
        config.userContentController.add(self,name:"host")
        web=WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate=self
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:1100,height:730),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title="LuauPad"
        window.minSize=NSSize(width:680,height:440)
        window.center()
        window.setFrameAutosaveName("LuauPadWindow")
        window.contentView=web
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        web.loadFileURL(resources.appendingPathComponent("index.html"),allowingReadAccessTo:resources)
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url?.lastPathComponent=="index.html" && action.request.url?.isFileURL==true ? .allow : .cancel)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){
        for p in jobs.values where p.isRunning {p.terminate()}
    }
    func emit(_ msg:Message){
        guard let data=try? JSONSerialization.data(withJSONObject:msg) else{return}
        web.evaluateJavaScript("window.receive("+String(decoding:data,as:UTF8.self)+")")
    }
    func start(_ kind:String,_ m:Message) throws {
        if let old=jobs[kind],old.isRunning {old.terminate()}
        let proc=Process(),input=Pipe(),output=Pipe()
        let format=kind=="format"
        proc.executableURL=Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent(format ? "stylua":"runner")
        proc.currentDirectoryURL=resources
        if format {proc.arguments=["--syntax","Luau","--indent-type","Spaces","--indent-width",String(m["indent"] as? Int ?? 4),"-"];proc.standardError=output}
        proc.standardInput=input
        proc.standardOutput=output
        let data=format ? Data((m["code"] as! String).utf8) : try JSONSerialization.data(withJSONObject:m)+Data([10])
        try proc.run()
        jobs[kind]=proc
        if kind=="run" {stdinPipe=input}
        DispatchQueue.global().async {
            try? input.fileHandleForWriting.write(contentsOf:data)
            if kind != "run" {try? input.fileHandleForWriting.close()}
        }
        let id=m["id"] as? Int ?? 0
        DispatchQueue.global().async {
            let reader=output.fileHandleForReading
            while true {
                let bytes=reader.availableData
                if bytes.isEmpty {break}
                DispatchQueue.main.async {
                    if self.jobs[kind]===proc {self.emit(["event":"data","kind":kind,"id":id,"bytes":bytes.base64EncodedString()])}
                }
            }
            proc.waitUntilExit()
            DispatchQueue.main.async {
                if self.jobs[kind]===proc {
                    self.jobs[kind]=nil
                    if kind=="run" {self.stdinPipe=nil}
                    self.emit(["event":"exit","kind":kind,"id":id,"status":Int(proc.terminationStatus)])
                }
            }
        }
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
        guard let m=message.body as? Message,let op=m["op"] as? String else{return}
        do {
            switch op {
            case "init":
                emit(["event":"restore","session":(try? String(contentsOf:session,encoding:.utf8)) ?? ""])
            case "persist":
                try (m["session"] as! String).write(to:session,atomically:true,encoding:.utf8)
            case "open":
                let panel=NSOpenPanel()
                panel.allowedFileTypes=["luau","lua","txt"]
                if panel.runModal() == .OK,let url=panel.url {
                    emit(["event":"open","path":url.path,"code":try String(contentsOf:url,encoding:.utf8)])
                }
            case "save":
                var path=m["path"] as? String ?? ""
                if path.isEmpty {
                    let panel=NSSavePanel()
                    panel.nameFieldStringValue=m["name"] as! String
                    guard panel.runModal() == .OK,let url=panel.url else {emit(["event":"cancel"]);return}
                    path=url.path
                }
                try (m["code"] as! String).write(toFile:path,atomically:true,encoding:.utf8)
                emit(["event":"saved","id":m["id"]!,"path":path,"code":m["code"]!])
            case "docs":
                if let topic=m["topic"] as? String, ["syntax","types","library"].contains(topic), let url=URL(string:"https://luau.org/"+topic+"/") {NSWorkspace.shared.open(url)}
            case "run","check","format","lookup":try start(op,m)
            case "reply":
                try stdinPipe?.fileHandleForWriting.write(contentsOf:Data(((m["text"] as! String)+"\n").utf8))
            case "stop":
                if let p=jobs["run"],p.isRunning {p.terminate()}
            default:break
            }
        } catch {emit(["event":"failure","kind":op,"text":error.localizedDescription])}
    }
}
signal(SIGPIPE,SIG_IGN)
let app=NSApplication.shared
let host=Host()
app.delegate=host
app.setActivationPolicy(.regular)
app.run()
