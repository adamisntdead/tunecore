import Foundation
let engine = TuneCore()
_ = try engine.call("start", parameters: ["rate": 48000])
_ = try engine.push(Array(repeating: Float(0), count: 48000))
let result = try engine.call("finish")
let json = try JSONSerialization.jsonObject(with: result) as! [String: Any]
let analysis = json["result"] as! [String: Any]
precondition(analysis["samples"] as? Int == 12000)
precondition((analysis["events"] as! [Any]).isEmpty)
do {
    _ = try engine.call("finish")
    fatalError("Expected idle error")
} catch TuneCore.Failure.engine(let data) {
    precondition(String(decoding: data, as: UTF8.self).contains("idle"))
}
if CommandLine.arguments.count == 2 {
    let dir = URL(fileURLWithPath: CommandLine.arguments[1])
    func fixture(_ name: String) throws -> Data {
        try Data(contentsOf: dir.appendingPathComponent(name))
    }
    _ = try engine.call("load", payload: fixture("index.tcd"))
    _ = try engine.call("scores", payload: fixture("index.tcs"))
    let block = try fixture("set.raw").prefix(480000)
    let query = try engine.call("query", payload: block)
    let q = try JSONSerialization.jsonObject(with: query) as! [String: Any]
    let picks = (q["result"] as! [String: Any])["picks"] as! [[String: Any]]
    precondition(picks.first?["tid"] as? String == "2")
    precondition(picks.first?["shift"] as? Int == 3)
    _ = try engine.call("start")
    _ = try engine.call("push", payload: block)
    let finished = try engine.call("finish")
    let doc = try JSONSerialization.jsonObject(with: finished) as! [String: Any]
    let parsed = doc["result"] as! [String: Any]
    precondition(parsed["samples"] as? Int == 120000)
    precondition(!(parsed["events"] as! [Any]).isEmpty)
    print("Swift recognised and transcribed 10 seconds")
}
