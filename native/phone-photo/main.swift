// Plynth's photo tool: open the iPhone camera through Continuity Camera, save the shot
// as a JPEG, report its path. Public AppKit and ImageIO only. No network, no
// clipboard, no Accessibility, no updater, no log file.
//
// Usage: PlynthPhoto --out DIR [--result FILE] [--timeout SECONDS] [--count N | --one] [--dry-run]
//
// Several photos per run by default: after each one is saved, "Take Photo" is
// fired again. The session ends on Cancel on the phone, on --timeout seconds
// with no new photo (restarts with each photo), or after --count photos.
//
// The app has no terminal, so it reports through --result FILE (default
// <out>/.phone-photo-result),
// one line per event, rewritten after each:
//   "photo <path>"   a saved photo
//   "note <text>"    information (dry run findings, why the session ended)
//   "error <text>"   the session failed or ended without a clean finish
//
// Technique (Apple, "Supporting Continuity Camera in your Mac app"): an
// NSTextView in the key window accepts images. A menu item carrying
// NSMenuItem.importFromDeviceIdentifier is filled in by macOS with the
// "Import from iPhone" items. The photo arrives as an NSTextAttachment.

import AppKit
import ImageIO
import UniformTypeIdentifiers

// MARK: - Options

struct Options {
    var outDir = ""
    var timeout: TimeInterval = 120
    var dryRun = false
    var result: String? = nil
    var count: Int? = nil

    static func parse() -> Options {
        var o = Options()
        var args = Array(CommandLine.arguments.dropFirst())
        while !args.isEmpty {
            let a = args.removeFirst()
            switch a {
            case "--out":
                guard !args.isEmpty else { fatalUsage("--out needs a folder") }
                o.outDir = NSString(string: args.removeFirst()).expandingTildeInPath
            case "--timeout":
                guard !args.isEmpty, let t = Double(args.removeFirst()), t > 0 else {
                    fatalUsage("--timeout needs a number of seconds")
                }
                o.timeout = t
            case "--result":
                guard !args.isEmpty else { fatalUsage("--result needs a file") }
                o.result = NSString(string: args.removeFirst()).expandingTildeInPath
            case "--count":
                guard !args.isEmpty, let n = Int(args.removeFirst()), n > 0 else {
                    fatalUsage("--count needs a positive number")
                }
                o.count = n
            case "--one":
                o.count = 1
            case "--dry-run":
                o.dryRun = true
            default:
                fatalUsage("unknown argument \(a)")
            }
        }
        guard !o.outDir.isEmpty else { fatalUsage("--out DIR is required") }
        return o
    }
}

func fatalUsage(_ message: String) -> Never {
    FileHandle.standardError.write(Data("plynth photo: \(message)\n".utf8))
    exit(2)
}

let options = Options.parse()
let resultPath = options.result ?? options.outDir + "/.phone-photo-result"

// MARK: - Result

var resultLines: [String] = []
var savedPaths: [String] = []

func writeResult() {
    let text = resultLines.joined(separator: "\n") + "\n"
    do {
        try text.write(toFile: resultPath, atomically: true, encoding: .utf8)
    } catch {
        FileHandle.standardError.write(Data("plynth photo: cannot write \(resultPath): \(error.localizedDescription)\n".utf8))
    }
}

func record(_ kind: String, _ text: String) {
    resultLines.append("\(kind) \(text)")
    writeResult()
}

/// End the run. Exit 0 when at least one photo was saved (or a dry run found
/// everything); the reason goes in the result file.
func finish(error: String? = nil, note: String? = nil) -> Never {
    if let note { record("note", note) }
    if let error { record("error", error) }
    exit(error == nil || !savedPaths.isEmpty ? 0 : 1)
}

// MARK: - Views

final class CaptureTextView: NSTextView {
    // Tell the Services machinery this view can take an image back.
    override func validRequestor(forSendType sendType: NSPasteboard.PasteboardType?,
                                 returnType: NSPasteboard.PasteboardType?) -> Any? {
        if let rt = returnType, NSImage.imageTypes.contains(rt.rawValue) { return self }
        return super.validRequestor(forSendType: sendType, returnType: returnType)
    }
}

// A borderless window refuses key status unless told otherwise.
final class KeyableWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate {
    var window: NSWindow!
    var textView: CaptureTextView!
    var awaiting = false          // fired, photo not yet arrived
    var fireGen = 0               // bumps on every fire; stale cancel checks lose
    var timeoutGen = 0
    var staleWindows = Set<ObjectIdentifier>()
    let sessionStamp: String = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd-HHmmss"
        return f.string(from: Date())
    }()
    // Between shots the device heading can disappear while Continuity
    // rebuilds the menu. Wait for the named phone, never pick another device.
    var maxAttempts: Int { savedPaths.isEmpty ? 15 : 60 }

    func applicationWillFinishLaunching(_ note: Notification) {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = NSMenu(title: "PlynthPhoto")
        appMenu.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        mainMenu.addItem(appItem)

        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: "File")
        let magic = NSMenuItem(title: "Import from Device", action: nil, keyEquivalent: "")
        magic.identifier = NSMenuItem.importFromDeviceIdentifier
        fileMenu.addItem(magic)
        fileItem.submenu = fileMenu
        mainMenu.addItem(fileItem)
        NSApp.mainMenu = mainMenu
    }

    func applicationDidFinishLaunching(_ note: Notification) {
        // Drop any result left by an earlier run before anything can fail.
        try? FileManager.default.createDirectory(atPath: options.outDir, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(atPath: resultPath)

        if !options.dryRun {
            // Probe the folder before opening the camera, so a denied write
            // cannot lose a photo.
            let probe = options.outDir + "/.phone-photo-probe"
            guard FileManager.default.createFile(atPath: probe, contents: Data()) else {
                finish(error: "cannot write to \(options.outDir)")
            }
            try? FileManager.default.removeItem(atPath: probe)
        }

        NSApp.setActivationPolicy(.accessory)
        NSApp.activate(ignoringOtherApps: true)

        let returnTypes = NSImage.imageTypes.map { NSPasteboard.PasteboardType($0) }
        NSApp.registerServicesMenuSendTypes([], returnTypes: returnTypes)

        // Near-invisible key window holding the text view that accepts images.
        let screen = NSScreen.main?.frame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let rect = NSRect(x: screen.midX - 150, y: screen.midY - 60, width: 300, height: 120)
        window = KeyableWindow(contentRect: rect, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isOpaque = false
        window.backgroundColor = .clear
        window.alphaValue = 0.02
        window.level = .floating

        textView = CaptureTextView(frame: NSRect(x: 0, y: 0, width: 300, height: 120))
        textView.isRichText = true
        textView.isEditable = true
        textView.importsGraphics = true
        textView.allowsImageEditing = false
        window.contentView = textView
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(textView)

        NotificationCenter.default.addObserver(self, selector: #selector(textChanged(_:)),
                                               name: NSTextStorage.didProcessEditingNotification,
                                               object: textView.textStorage)
        // A Mac click can dismiss the panel just like Cancel on the phone.
        // A close alone cannot tell us which happened.
        NotificationCenter.default.addObserver(self, selector: #selector(windowClosed(_:)),
                                               name: NSWindow.willCloseNotification, object: nil)

        armTimeout()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.look(attempt: 1) }
    }

    /// (Re)start the no-new-photo timeout.
    func armTimeout() {
        timeoutGen += 1
        let gen = timeoutGen
        DispatchQueue.main.asyncAfter(deadline: .now() + options.timeout) {
            guard gen == self.timeoutGen else { return }
            if savedPaths.isEmpty {
                finish(error: "timed out: no photo within \(Int(options.timeout)) s")
            }
            finish(error: "no new photo within \(Int(options.timeout)) s")
        }
    }

    // MARK: finding "Take Photo"

    func importSubmenu() -> NSMenu? {
        NSApp.mainMenu?.item(at: 1)?.submenu?.items.first(where: { $0.submenu != nil })?.submenu
    }

    /// Index of an enabled "Take Photo" item whose section (back to the last
    /// separator) has a header naming an iPhone.
    func iPhoneTakePhoto(in sub: NSMenu) -> Int? {
        for (i, item) in sub.items.enumerated() where !item.isSeparatorItem && item.isEnabled && item.title == "Take Photo" {
            var j = i - 1
            while j >= 0, !sub.items[j].isSeparatorItem {
                if sub.items[j].title.localizedCaseInsensitiveContains("iPhone") { return i }
                j -= 1
            }
        }
        return nil
    }

    func describe(_ m: NSMenu) -> String {
        m.items.map { $0.isSeparatorItem ? "---" : "'\($0.title)'\($0.isEnabled ? "" : " (off)")" }.joined(separator: ", ")
    }

    func look(attempt: Int) {
        let sub = importSubmenu()
        sub?.update()
        let idx = sub.flatMap { iPhoneTakePhoto(in: $0) }

        if let sub, let idx {
            if options.dryRun {
                record("note", "import menu: found")
                record("note", "iPhone Take Photo item: found")
                record("note", "items: \(describe(sub))")
                finish(note: "not fired (dry run)")
            }
            staleWindows = Set(NSApp.windows.map { ObjectIdentifier($0) })
            awaiting = true
            fireGen += 1
            armTimeout()
            sub.performActionForItem(at: idx)
            return
        }
        if attempt < maxAttempts {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.look(attempt: attempt + 1) }
            return
        }
        let menuLine = sub.map { "import menu: found; items: \(describe($0))" } ?? "import menu: not found"
        if !savedPaths.isEmpty {
            finish(error: "the iPhone did not reappear after 12 seconds. Start another capture for more photos.")
        }
        record("note", menuLine)
        finish(error: "iPhone Take Photo item not found. Check that the phone is nearby, using the same Apple Account with Wi-Fi and Bluetooth on.")
    }

    // MARK: cancel

    @objc func windowClosed(_ note: Notification) {
        guard awaiting, let w = note.object as? NSWindow, w !== window,
              !staleWindows.contains(ObjectIdentifier(w)) else { return }
        let gen = fireGen
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            guard self.awaiting, gen == self.fireGen else { return }
            if savedPaths.isEmpty {
                finish(error: "capture closed before a photo arrived. Clicking on the Mac can close the request. Try again and finish on the phone.")
            }
            finish(note: "capture closed")
        }
    }

    // MARK: photo arrival

    @objc func textChanged(_ note: Notification) {
        guard awaiting, let storage = textView.textStorage, storage.length > 0 else { return }
        DispatchQueue.main.async { self.extract() }
    }

    func extract() {
        guard awaiting, let storage = textView.textStorage else { return }
        storage.enumerateAttribute(.attachment, in: NSRange(location: 0, length: storage.length)) { value, _, stop in
            guard let att = value as? NSTextAttachment else { return }
            let data = att.fileWrapper?.regularFileContents ?? att.contents
            guard let data, !data.isEmpty else { return }
            save(data)
            stop.pointee = true
        }
    }

    func save(_ data: Data) {
        let jpeg: Data
        if data.starts(with: [0xFF, 0xD8, 0xFF]) {
            jpeg = data
        } else if let converted = convertToJPEG(data) {
            jpeg = converted
        } else {
            finish(error: "the photo arrived in a format that could not be converted to JPEG")
        }

        var n = savedPaths.count + 1
        var path = "\(options.outDir)/photo-\(sessionStamp)-\(n).jpg"
        while FileManager.default.fileExists(atPath: path) { n += 1; path = "\(options.outDir)/photo-\(sessionStamp)-\(n).jpg" }
        do {
            try jpeg.write(to: URL(fileURLWithPath: path), options: .atomic)
        } catch {
            finish(error: "write failed: \(error.localizedDescription)")
        }
        awaiting = false
        savedPaths.append(path)
        record("photo", path)
        // The text view still holds the attachment: empty it for the next shot.
        textView.textStorage?.setAttributedString(NSAttributedString())

        if let c = options.count, savedPaths.count >= c {
            finish(note: "ended: \(c) photo\(c == 1 ? "" : "s") taken")
        }
        armTimeout()
        // Let the capture panel close, then bring the phone camera back.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.look(attempt: 1) }
    }

    /// HEIC (or anything ImageIO reads) to JPEG at quality 0.92, keeping the
    /// image's metadata and orientation.
    func convertToJPEG(_ data: Data) -> Data? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let out = NSMutableData()
        guard let dst = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImageFromSource(dst, src, 0,
            [kCGImageDestinationLossyCompressionQuality: 0.92] as CFDictionary)
        return CGImageDestinationFinalize(dst) ? out as Data : nil
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
