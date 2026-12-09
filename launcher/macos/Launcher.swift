import Foundation

// Give Finder launches an app process that macOS can associate with folder access.
let script = Bundle.main.resourceURL!.appendingPathComponent("launch-inkwell")
let launcher = Process()
launcher.executableURL = URL(fileURLWithPath: "/bin/zsh")
launcher.arguments = [script.path]
do {
    try launcher.run()
    launcher.waitUntilExit()
    exit(launcher.terminationStatus)
} catch {
    fputs("Could not run the inkwell launcher: \(error)\n", stderr)
    exit(1)
}
