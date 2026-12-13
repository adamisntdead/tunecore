import Foundation
import CTuneCore

/// Own one instance per session. Execute on a serial analysis queue.
public final class TuneCore {
    public enum Failure: Error { case input, engine(Data) }
    private let handle: OpaquePointer
    public init() { handle = tc_new()! }
    deinit { tc_free(handle) }

    public func call(_ op: String, parameters: [String: Any] = [:], payload: Data = Data()) throws -> Data {
        var request = parameters
        request["op"] = op
        let header = try JSONSerialization.data(withJSONObject: request)
        guard header.count + payload.count <= 96 * 1024 * 1024,
              let ptr = tc_input(handle, UInt32(header.count + payload.count)) else { throw Failure.input }
        header.copyBytes(to: ptr, count: header.count)
        if !payload.isEmpty { payload.copyBytes(to: ptr.advanced(by: header.count), count: payload.count) }
        let status = tc_run(handle, UInt32(header.count))
        let result = Data(bytes: tc_output(handle)!, count: Int(tc_len(handle)))
        guard status >= 0 else { throw Failure.engine(result) }
        return result
    }
    public func push(_ mono: [Float]) throws -> Data {
        try mono.withUnsafeBytes { try call("push", payload: Data($0)) }
    }
}
