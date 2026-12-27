import Speech

/// Apple's two recognisers for UK English. Each mishears different words, so both listen at once.
@available(iOS 26.0, *)
struct Engines {
  /// The keyboard's own dictation. It can be told which names to expect.
  let dictation: DictationTranscriber
  /// The newer one, which some iPhones don't have.
  let newer: SpeechTranscriber?

  var modules: [any SpeechModule] { newer.map { [dictation, $0] } ?? [dictation] }

  /// Nothing when this iPhone can't do it at all.
  static func find() async -> Engines? {
    guard let locale = british(await DictationTranscriber.supportedLocales) else { return nil }
    // Apple's hint for a heavy accent. On a Mac it uses the same download as without. The newer one
    // has no such hint, so one version is always heard without it.
    let dictation = DictationTranscriber(
      locale: locale, contentHints: [.atypicalSpeech], transcriptionOptions: [.punctuation],
      reportingOptions: [.volatileResults], attributeOptions: [])
    guard await AssetInventory.status(forModules: [dictation]) != .unsupported else { return nil }

    guard SpeechTranscriber.isAvailable,
      let same = british(await SpeechTranscriber.supportedLocales)
    else { return Engines(dictation: dictation, newer: nil) }
    // Its words aren't shown, so only the final ones matter.
    let newer = SpeechTranscriber(locale: same, preset: .transcription)
    let isSupported = await AssetInventory.status(forModules: [newer]) != .unsupported
    return Engines(dictation: dictation, newer: isSupported ? newer : nil)
  }

  private static func british(_ locales: [Locale]) -> Locale? {
    locales.first { $0.identifier(.bcp47) == "en-GB" }
  }

  /// Whether Apple's part for each is on the phone, so that nothing has to be downloaded.
  func areHere() async -> Bool {
    guard await isDictationHere() else { return false }
    return newer == nil ? true : Self.british(await SpeechTranscriber.installedLocales) != nil
  }

  private func isDictationHere() async -> Bool {
    Self.british(await DictationTranscriber.installedLocales) != nil
  }

  func install(onPart: @escaping @Sendable (Double) -> Void) async throws {
    guard let request = try await AssetInventory.assetInstallationRequest(supporting: modules)
    else { return }
    let watching = request.progress.observe(\.fractionCompleted) { progress, _ in
      onPart(progress.fractionCompleted)
    }
    defer { watching.invalidate() }
    try await request.downloadAndInstall()
  }

  /// What can listen now. The app has to ask for a part even when the phone already has it, which then
  /// takes no time. Without the newer one, dictation is enough.
  func ready() async throws -> Engines {
    if await areHere() {
      try await install { _ in }
      return self
    }
    let alone = Engines(dictation: dictation, newer: nil)
    try await alone.install { _ in }
    return alone
  }
}
