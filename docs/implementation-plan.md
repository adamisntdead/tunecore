# Portable backend implementation plan

Build an offline SDK. The native hosts own microphone consent, decoding, playback and durable storage. The same computation and domain rules should execute locally across all three clients. Keep the existing Python package as the reference and a full analysis option. No accounts, public audio uploads or hosted inference.

1. Compile a versioned offline catalogue and model assets. Validate sizes, data integrity and format at load. Keep third-party catalogue data outside Git.
2. Port PCM recognition to Rust, including tuning, spectral features, network, pulse candidates, transposition, retrieval and reranking. Verify candidate IDs and shifts against the reference.
3. Add incremental session analysis, timed notes, phrase and ornament tools, archive lookup, playback preparation, repertoire and learning operations. Preserve uncertainty and user corrections independently.
4. Expose one protocol to WebAssembly, Swift and Android. Provide executable fixtures, native and browser builds, and cross-platform checks.
5. Freeze API examples, report benchmark and build results, specify product flows, data retention and platform acceptance tests. Treat untested device behavior as a release gate.
