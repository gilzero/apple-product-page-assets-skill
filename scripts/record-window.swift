// @file: record-window.swift
// @desc: record one verified Mac application window
import AVFoundation
import AppKit
import ScreenCaptureKit

struct Failure: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

@available(macOS 15.0, *)
final class Progress: NSObject, SCRecordingOutputDelegate {
  private let lock = NSLock()
  private var finished = false
  var done: Bool { lock.withLock { finished } }

  func recordingOutputDidStartRecording(_ output: SCRecordingOutput) {
    FileHandle.standardOutput.write(Data("Recording started\n".utf8))
  }

  func recordingOutput(_ output: SCRecordingOutput, didFailWithError error: Error) {
    FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
    exit(1)
  }

  func recordingOutputDidFinishRecording(_ output: SCRecordingOutput) {
    print("Captured", output.recordedDuration.seconds, "seconds")
    lock.withLock { finished = true }
  }
}

@main
struct Recorder {
  @MainActor
  static func main() async {
    do {
      guard #available(macOS 15.0, *) else { throw Failure("Requires macOS 15 or later") }
      try await record()
    } catch {
      FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
      exit(1)
    }
  }

  @available(macOS 15.0, *)
  @MainActor
  static func record() async throws {
    let args = CommandLine.arguments
    guard [3, 6].contains(args.count), !args[1].isEmpty, let pid = pid_t(args[2]), pid > 0 else {
      throw Failure("Usage: record-window BUNDLE_ID PID [WINDOW_ID SECONDS new.mov]")
    }
    _ = NSApplication.shared
    _ = CGMainDisplayID()
    guard CGPreflightScreenCaptureAccess() else {
      throw Failure("Screen Recording access is required")
    }
    let content = try await SCShareableContent.excludingDesktopWindows(
      true, onScreenWindowsOnly: true)
    let windows = content.windows.filter {
      $0.owningApplication?.processID == pid && $0.owningApplication?.bundleIdentifier == args[1]
        && $0.windowLayer == 0 && $0.frame.width > 0 && $0.frame.height > 0
    }
    guard !windows.isEmpty else { throw Failure("No visible matching app window") }
    if args.count == 3 {
      for win in windows { print(win.windowID, win.frame) }
      return
    }
    guard let id = CGWindowID(args[3]), let window = windows.first(where: { $0.windowID == id }),
      let duration = Double(args[4]), (1...120).contains(duration)
    else {
      throw Failure("Verify the app window ID and choose a duration between 1 and 120 seconds")
    }
    let file = URL(fileURLWithPath: args[5]).standardizedFileURL
    guard file.pathExtension.lowercased() == "mov",
      !FileManager.default.fileExists(atPath: file.path)
    else {
      throw Failure("Choose an unused MOV path")
    }
    guard abs(window.frame.width / window.frame.height - 16.0 / 9.0) < 0.005 else {
      throw Failure("Resize the window to 16:9, for example 1216 × 684 points")
    }
    let filter = SCContentFilter(desktopIndependentWindow: window)
    let config = SCStreamConfiguration()
    config.width = 1920
    config.height = 1080
    config.minimumFrameInterval = CMTime(value: 1, timescale: 30)
    config.showsCursor = false
    config.capturesAudio = false
    config.captureMicrophone = false
    config.ignoreShadowsSingleWindow = true
    config.includeChildWindows = false
    config.scalesToFit = true
    let stream = SCStream(filter: filter, configuration: config, delegate: nil)
    let output = SCRecordingOutputConfiguration()
    output.videoCodecType = .h264
    output.outputFileType = .mov
    output.outputURL = file
    let handler = Progress()
    let recording = SCRecordingOutput(configuration: output, delegate: handler)
    try stream.addRecordingOutput(recording)
    try await stream.startCapture()
    try await Task.sleep(for: .seconds(duration))
    try await stream.stopCapture()
    for _ in 0..<120 {
      if handler.done { return }
      try await Task.sleep(for: .milliseconds(100))
    }
    throw Failure("Finalization timed out. Inspect the movie before retrying.")
  }
}
