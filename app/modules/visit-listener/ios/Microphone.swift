import AVFoundation
import Speech
import UIKit

private struct NoSound: Error {}

/// The phone's microphone, from `open` to `close`. Music stops meanwhile, and carries on afterwards.
@available(iOS 26.0, *)
@MainActor
final class Microphone {
  private let engine = AVAudioEngine()
  private let format: AVAudioFormat
  private let input: AsyncStream<AnalyzerInput>.Continuation
  private let onEnd: (StoppedBecause) -> Void
  private var watching: [any NSObjectProtocol] = []
  private var before: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?

  init(
    format: AVAudioFormat, input: AsyncStream<AnalyzerInput>.Continuation,
    onEnd: @escaping (StoppedBecause) -> Void
  ) {
    self.format = format
    self.input = input
    self.onEnd = onEnd
  }

  func open() throws {
    let session = AVAudioSession.sharedInstance()
    before = (session.category, session.mode, session.categoryOptions)
    try session.setCategory(.record, mode: .default)
    try session.setActive(true)
    // Or the screen could lock while someone speaks without touching it.
    UIApplication.shared.isIdleTimerDisabled = true
    watch()
    try connect()
  }

  private func connect() throws {
    let node = engine.inputNode
    node.removeTap(onBus: 0)
    let natural = node.outputFormat(forBus: 0)
    guard natural.sampleRate > 0, natural.channelCount > 0,
      let converter = AVAudioConverter(from: natural, to: format)
    else { throw NoSound() }
    Self.tap(node, natural, converter, to: format, into: input)
    engine.prepare()
    try engine.start()
  }

  /// Runs away from the main thread, for each tenth of a second of sound.
  private nonisolated static func tap(
    _ node: AVAudioInputNode, _ natural: AVAudioFormat, _ converter: AVAudioConverter,
    to format: AVAudioFormat, into input: AsyncStream<AnalyzerInput>.Continuation
  ) {
    let ratio = format.sampleRate / natural.sampleRate
    node.installTap(onBus: 0, bufferSize: 4096, format: natural) { sound, _ in
      let room = AVAudioFrameCount(Double(sound.frameLength) * ratio) + 1024
      guard let changed = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: room) else { return }
      var isGiven = false
      var problem: NSError?
      converter.convert(to: changed, error: &problem) { _, status in
        status.pointee = isGiven ? .noDataNow : .haveData
        defer { isGiven = true }
        return isGiven ? nil : sound
      }
      if problem == nil, changed.frameLength > 0 { input.yield(AnalyzerInput(buffer: changed)) }
    }
  }

  private func watch() {
    let centre = NotificationCenter.default
    watching.append(
      centre.addObserver(
        forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
      ) { [weak self] _ in MainActor.assumeIsolated { self?.onEnd(.background) } })
    // A phone call, Siri or an alarm.
    watching.append(
      centre.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
      ) { [weak self] note in
        let kind = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        guard kind == AVAudioSession.InterruptionType.began.rawValue else { return }
        MainActor.assumeIsolated { self?.onEnd(.interrupted) }
      })
    // Headphones came or went, which stops the engine.
    watching.append(
      centre.addObserver(
        forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
      ) { [weak self] _ in
        MainActor.assumeIsolated {
          guard let self, !self.engine.isRunning else { return }
          do { try self.connect() } catch { self.onEnd(.interrupted) }
        }
      })
    watching.append(
      centre.addObserver(
        forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main
      ) { [weak self] _ in MainActor.assumeIsolated { self?.onEnd(.interrupted) } })
  }

  func close() {
    for one in watching { NotificationCenter.default.removeObserver(one) }
    watching = []
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    input.finish()
    UIApplication.shared.isIdleTimerDisabled = false
    let session = AVAudioSession.sharedInstance()
    // This is what lets music carry on.
    try? session.setActive(false, options: .notifyOthersOnDeactivation)
    if let (category, mode, options) = before {
      try? session.setCategory(category, mode: mode, options: options)
    }
    before = nil
  }
}
