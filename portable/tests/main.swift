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
