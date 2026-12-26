import AVFoundation
import Speech
import UIKit

/// Why it stopped without being asked to.
enum StoppedBecause: String {
  case interrupted, background, time, failed
}

/// What one recogniser has heard. Its latest guess is replaced until it is sure.
private struct Heard {
  var sure = ""
  var guess = ""
  var words: String { (sure + guess).trimmingCharacters(in: .whitespacesAndNewlines) }
}

private struct NoMicrophone: Error {}

/// Listens to one person say one visit. The sound goes from the microphone to Apple's recognisers on
/// this phone, and is never written down.
@available(iOS 26.0, *)
@MainActor
final class Listener {
  private static let longest = Duration.seconds(60)

  private let onWords: (String) -> Void
  private let onStopped: (StoppedBecause) -> Void

  /// Goes up with every start and cancel, so that a start that is still waiting knows it is over.
  private var turn = 0
  private var microphone: Microphone?
  private var analyzer: SpeechAnalyzer?
  private var heard = [Heard(), Heard()]
  private var readers: [Task<Void, Never>] = []
  private var limit: Task<Void, Never>?
  private var ending: Task<Void, Never>?

  init(onWords: @escaping (String) -> Void, onStopped: @escaping (StoppedBecause) -> Void) {
    self.onWords = onWords
    self.onStopped = onStopped
  }

  func start(expected: [String]) async throws -> String {
    cancel()
    let mine = turn
    guard await AVAudioApplication.requestRecordPermission() else { return "denied" }
    guard mine == turn else { return "cancelled" }
    guard let engines = try await Engines.find()?.ready() else { throw NoMicrophone() }
    let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: engines.modules)
    guard mine == turn else { return "cancelled" }
    // Asking for the microphone can take someone out of the app and back.
    guard let format, UIApplication.shared.applicationState != .background else {
      throw NoMicrophone()
    }

    let (sound, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
    let analyzer = SpeechAnalyzer(
      modules: engines.modules, options: .init(priority: .userInitiated, modelRetention: .lingering))
    self.analyzer = analyzer
    read(engines, turn: mine)
    // First, so that no word is lost while the recognisers wake up.
    let microphone = Microphone(format: format, input: input) { [weak self] why in
      self?.stopByItself(why)
    }
    self.microphone = microphone
    do {
      try microphone.open()
      let context = AnalysisContext()
      context.contextualStrings[.general] = Array(expected.prefix(100))
      try await analyzer.setContext(context)
      try await analyzer.start(inputSequence: sound)
    } catch {
      if mine == turn { cancel() }
      throw error
    }
    guard mine == turn else { return "cancelled" }
    limit = Task { [weak self] in
      try? await Task.sleep(for: Self.longest)
      if !Task.isCancelled { self?.stopByItself(.time) }
    }
    return "listening"
  }

  private func read(_ engines: Engines, turn mine: Int) {
    let dictation = engines.dictation
    readers = [
      Task { [weak self] in
        do {
          for try await result in dictation.results {
            self?.note(result.text, isSure: result.isFinal, from: 0, turn: mine)
          }
        } catch {
          // Without dictation there is nothing to show, so it can't go on.
          if self?.turn == mine { self?.stopByItself(.failed) }
        }
      }
    ]
    guard let newer = engines.newer else { return }
    readers.append(
      Task { [weak self] in
        do {
          for try await result in newer.results {
            self?.note(result.text, isSure: result.isFinal, from: 1, turn: mine)
          }
        } catch {
          // Dictation is enough.
        }
      })
  }

  private func note(_ text: AttributedString, isSure: Bool, from index: Int, turn mine: Int) {
    guard mine == turn else { return }
    let words = String(text.characters)
    if isSure {
      heard[index].sure += words
      heard[index].guess = ""
    } else {
      heard[index].guess = words
    }
    if index == 0 { onWords(heard[0].words) }
  }

  private func stopByItself(_ why: StoppedBecause) {
    guard microphone != nil else { return }
    end()
    onStopped(why)
  }

  /// Closes the microphone at once. What was already said is still turned into words.
  private func end() {
    limit?.cancel()
    microphone?.close()
    microphone = nil
    guard ending == nil, let analyzer else { return }
    let readers = readers
    ending = Task {
      do {
        try await analyzer.finalizeAndFinishThroughEndOfInput()
      } catch {
        await analyzer.cancelAndFinishNow()
      }
      for reader in readers { await reader.value }
    }
  }

  func finish() async -> [String] {
    let mine = turn
    end()
    await ending?.value
    guard mine == turn else { return [] }
    let words = heard.map(\.words).filter { !$0.isEmpty }
    forget()
    return words
  }

  func cancel() {
    limit?.cancel()
    microphone?.close()
    microphone = nil
    if let analyzer { Task { await analyzer.cancelAndFinishNow() } }
    forget()
  }

  private func forget() {
    turn += 1
    analyzer = nil
    ending = nil
    for reader in readers { reader.cancel() }
    readers = []
    heard = [Heard(), Heard()]
  }
}
