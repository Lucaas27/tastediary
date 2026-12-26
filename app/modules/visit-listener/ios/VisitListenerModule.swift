import ExpoModulesCore

@Record
struct ListenerState {
  /// Whether this iPhone can turn UK English into words by itself, now or after a download.
  var canListen: Bool = false
  var needsDownload: Bool = false
}

@Record
struct WordsSoFar {
  var words: String = ""
}

@Record
struct ListeningStopped {
  var why: String = ""
}

@Record
struct DownloadedPart {
  var part: Double = 0
}

/// Apple's own speech recognition, from iOS 26. It runs on the phone, so what is said goes nowhere, and
/// no sound is ever written to a file. See `Listener`.
@ExpoModule("VisitListener")
public final class VisitListenerModule: Module {
  @Event
  var onWords: (WordsSoFar) -> Void

  /// It stopped by itself: a phone call, the app left the screen, a minute went by, or it broke.
  @Event
  var onStopped: (ListeningStopped) -> Void

  @Event
  var onDownload: (DownloadedPart) -> Void

  /// A `Listener`, which older iPhones don't have.
  @MainActor private var kept: Any?

  @available(iOS 26.0, *)
  @MainActor
  private func listener() -> Listener {
    if let kept = kept as? Listener { return kept }
    let made = Listener(
      onWords: { [weak self] in self?.onWords(WordsSoFar(words: $0)) },
      onStopped: { [weak self] in self?.onStopped(ListeningStopped(why: $0.rawValue)) })
    kept = made
    return made
  }

  @JS(.concurrent)
  func stateAsync() async -> ListenerState {
    guard #available(iOS 26.0, *), let engines = await Engines.find() else { return ListenerState() }
    return ListenerState(canListen: true, needsDownload: await !engines.areHere())
  }

  /// Gets Apple's part for UK English. It is shared with every app, and isn't ours to delete.
  @JS(.concurrent)
  func downloadAsync() async throws {
    guard #available(iOS 26.0, *), let engines = await Engines.find() else { return }
    try await engines.install { [weak self] in self?.onDownload(DownloadedPart(part: $0)) }
  }

  /// Asks for the microphone if it has to, then listens. Gives "listening", "denied" when the person
  /// said no to the microphone, now or before, or "cancelled".
  @JS(.concurrent)
  func startAsync(expected: [String]) async throws -> String {
    guard #available(iOS 26.0, *) else { return "cancelled" }
    return try await listener().start(expected: expected)
  }

  /// Stops, and gives everything that was heard: one version from each recogniser.
  @JS(.concurrent)
  func stopAsync() async -> [String] {
    guard #available(iOS 26.0, *) else { return [] }
    return await listener().finish()
  }

  /// Stops, and forgets what was heard.
  @JS(.concurrent)
  func cancelAsync() async {
    guard #available(iOS 26.0, *) else { return }
    await listener().cancel()
  }

  public override func willDestroy() {
    guard #available(iOS 26.0, *) else { return }
    Task { @MainActor in (self.kept as? Listener)?.cancel() }
  }
}
