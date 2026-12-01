import CoreImage
import Foundation
import ImageIO
import Vision

let arguments = CommandLine.arguments
guard arguments.count == 5, let pointX = Double(arguments[3]), let pointY = Double(arguments[4]) else {
    FileHandle.standardError.write("usage: swift lift-subject.swift <input> <output.png> <x 0-1> <y 0-1>\n".data(using: .utf8)!)
    exit(64)
}

let inputURL = URL(fileURLWithPath: arguments[1])
let outputURL = URL(fileURLWithPath: arguments[2])

guard let source = CGImageSourceCreateWithURL(inputURL as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    FileHandle.standardError.write("cannot read \(inputURL.path)\n".data(using: .utf8)!)
    exit(66)
}

let handler = VNImageRequestHandler(cgImage: image)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])

guard let observation = request.results?.first else {
    FileHandle.standardError.write("no subjects found\n".data(using: .utf8)!)
    exit(65)
}

let mask = observation.instanceMask
CVPixelBufferLockBaseAddress(mask, .readOnly)
let width = CVPixelBufferGetWidth(mask)
let height = CVPixelBufferGetHeight(mask)
let rowBytes = CVPixelBufferGetBytesPerRow(mask)
let base = CVPixelBufferGetBaseAddress(mask)!.assumingMemoryBound(to: UInt8.self)

let labelAt = { (x: Int, y: Int) -> UInt8 in
    guard x >= 0, y >= 0, x < width, y < height else { return 0 }
    return base[y * rowBytes + x]
}

let centerX = Int(pointX * Double(width))
let centerY = Int(pointY * Double(height))
var label: UInt8 = 0
search: for radius in 0..<max(width, height) / 4 {
    for dy in -radius...radius {
        for dx in -radius...radius where abs(dx) == radius || abs(dy) == radius {
            let found = labelAt(centerX + dx, centerY + dy)
            if found != 0 {
                label = found
                break search
            }
        }
    }
}
CVPixelBufferUnlockBaseAddress(mask, .readOnly)

guard label != 0 else {
    FileHandle.standardError.write("no subject near the given point\n".data(using: .utf8)!)
    exit(65)
}

let lifted = try observation.generateMaskedImage(ofInstances: IndexSet(integer: Int(label)), from: handler, croppedToInstancesExtent: true)
let output = CIImage(cvPixelBuffer: lifted)
let context = CIContext()
try context.writePNGRepresentation(of: output, to: outputURL, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)

print("instances: \(observation.allInstances.count), kept: \(label), size: \(Int(output.extent.width))x\(Int(output.extent.height))")
