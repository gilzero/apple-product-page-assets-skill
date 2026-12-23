// @file: compose.swift
// @desc: compose screenshots and gallery proofs
import AppKit
import ImageIO
import UniformTypeIdentifiers

struct Frame: Decodable {
  let path, type: String
  let source, title, accent: String?
  let width, height: Int?
}
struct Plan: Decodable {
  let platform: String
  let files: [Frame]
  let background, gallery: String?
  let theme: Theme?
}
struct Theme: Decodable {
  enum Layout: String, Decodable { case top, bottom, left, full }
  let layout: Layout?
  let backgroundColor, titleColor, accentColor, fontName: String?
  let margin, cornerRadius, titleScale: CGFloat?
  let shadow: Bool?
}
func color(_ value: String?, fallback: NSColor) throws -> NSColor {
  guard let value else { return fallback }
  guard value.count == 7, value.first == "#", let rgb = UInt32(value.dropFirst(), radix: 16) else {
    throw Issue("Colors must use #RRGGBB")
  }
  return NSColor(
    srgbRed: CGFloat(rgb >> 16) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
    blue: CGFloat(rgb & 255) / 255, alpha: 1)
}
struct Issue: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let manager = FileManager.default
func read(_ url: URL) throws -> CGImage {
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else {
    throw Issue("Cannot decode \(url.path)")
  }
  return image
}
func canvas(_ width: Int, _ height: Int) throws -> CGContext {
  guard (1...16384).contains(width), (1...16384).contains(height),
    width * height <= 48_000_000,
    let ctx = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8,
      bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
  else { throw Issue("Unsupported canvas \(width) × \(height)") }
  ctx.interpolationQuality = .high
  ctx.setFillColor(CGColor(srgbRed: 0.035, green: 0.082, blue: 0.16, alpha: 1))
  ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
  return ctx
}
func write(_ ctx: CGContext, to url: URL, type: UTType) throws {
  let data = NSMutableData()
  guard let dest = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil),
    let image = ctx.makeImage()
  else { throw Issue("Cannot encode \(url.path)") }
  CGImageDestinationAddImage(
    dest, image, [kCGImageDestinationLossyCompressionQuality: 0.94] as CFDictionary)
  guard CGImageDestinationFinalize(dest) else { throw Issue("Cannot export \(url.path)") }
  try manager.createDirectory(
    at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  try (data as Data).write(to: url, options: .withoutOverwriting)
  print(url.path)
}
func fit(_ image: CGImage, in rect: CGRect, fill: Bool = false) -> CGRect {
  let w = CGFloat(image.width)
  let h = CGFloat(image.height)
  let factor = fill ? max(rect.width / w, rect.height / h) : min(rect.width / w, rect.height / h)
  return CGRect(
    x: rect.midX - w * factor / 2, y: rect.midY - h * factor / 2,
    width: w * factor, height: h * factor
  ).integral
}
func render(
  _ shot: CGImage, _ frame: Frame, _ background: CGImage?, theme: Theme?, mac: Bool, to file: URL
) throws {
  let layout = theme?.layout ?? .top
  let title = frame.title ?? ""
  guard layout == .full || !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
    file.pathExtension.lowercased() == "png",
    (frame.width == nil) == (frame.height == nil)
  else {
    throw Issue("Use a title, a PNG destination and either both canvas dimensions or neither")
  }
  let ctx = try canvas(frame.width ?? shot.width, frame.height ?? shot.height)
  let w = CGFloat(ctx.width)
  let h = CGFloat(ctx.height)
  if let hex = theme?.backgroundColor {
    ctx.setFillColor(try color(hex, fallback: .black).cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  }
  if let background {
    ctx.draw(
      background, in: fit(background, in: CGRect(x: 0, y: 0, width: w, height: h), fill: true))
  }
  let phone = w / h < 0.60
  let side = layout == .left
  let full = layout == .full
  let margin = theme?.margin ?? (full ? 0 : 0.04)
  let rounding = theme?.cornerRadius ?? (full ? 0 : mac ? 0.021 : phone ? 0.108 : 0.04)
  let scale = theme?.titleScale ?? 1
  guard (0...0.15).contains(margin), (0...0.2).contains(rounding), (0.6...1.3).contains(scale)
  else {
    throw Issue("Check theme margin, cornerRadius and titleScale")
  }
  let top = h * (phone ? 0.18 : mac ? 0.12 : 0.15)
  var box = CGRect(x: 0, y: 0, width: w, height: h).insetBy(dx: w * margin, dy: h * margin)
  switch layout {
  case .top: box.size.height = h * (1 - margin) - top
  case .bottom:
    box.origin.y = top
    box.size.height = h * (1 - margin) - top
  case .left:
    box.origin.x = w * 0.4
    box.size.width = w * (0.6 - margin)
  case .full: break
  }
  let rect = fit(shot, in: box)
  let radius = min(rect.width, rect.height) * rounding
  let edge = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
  ctx.saveGState()
  if theme?.shadow ?? !full {
    ctx.setShadow(
      offset: CGSize(width: 0, height: -h * 0.006), blur: h * 0.024,
      color: NSColor.black.withAlphaComponent(0.6).cgColor)
    ctx.addPath(edge)
    ctx.fillPath()
  }
  ctx.restoreGState()
  ctx.saveGState()
  ctx.addPath(edge)
  ctx.clip()
  ctx.draw(shot, in: rect)
  ctx.restoreGState()

  if full {
    try write(ctx, to: file, type: .png)
    return
  }
  let accent = frame.accent ?? ""
  let wrap = (side || phone) && !accent.isEmpty
  let primary = try color(theme?.titleColor, fallback: .white)
  let ice = try color(
    theme?.accentColor, fallback: NSColor(srgbRed: 0.54, green: 0.85, blue: 1, alpha: 1))
  if let font = theme?.fontName, NSFont(name: font, size: 16) == nil {
    throw Issue("Unknown font: \(font)")
  }
  func lines(_ size: CGFloat) -> [NSAttributedString] {
    func words(_ s: String, _ color: NSColor) -> NSAttributedString {
      NSAttributedString(
        string: s,
        attributes: [
          .font: theme?.fontName.flatMap { NSFont(name: $0, size: size) }
            ?? NSFont.systemFont(ofSize: size, weight: .bold),
          .foregroundColor: color, .kern: -0.022 * size,
        ])
    }
    let a = NSMutableAttributedString(attributedString: words(title, primary))
    if wrap { return [a, words(accent, ice)] }
    if !accent.isEmpty { a.append(words(" " + accent, ice)) }
    return [a]
  }
  let base = (side ? min(w * 0.053, h * 0.1) : min(w * 0.095, top * (wrap ? 0.29 : 0.55))) * scale
  let measure = lines(base).map { $0.size().width }.max() ?? w
  let size = base * min(1, w * (side ? 0.325 : 0.9) / max(1, measure))
  guard size >= base * 0.62 else {
    throw Issue("Shorten the caption for \(file.lastPathComponent)")
  }
  NSGraphicsContext.saveGraphicsState()
  defer { NSGraphicsContext.restoreGraphicsState() }
  NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
  for (i, line) in lines(size).enumerated() {
    let center = side ? h / 2 : layout == .bottom ? rect.minY / 2 : (h + rect.maxY) / 2
    let y = center + (wrap ? (0.5 - CGFloat(i)) * size * 1.04 : 0)
    let x = side ? w * 0.045 : (w - line.size().width) / 2
    line.draw(at: CGPoint(x: x, y: y - line.size().height / 2))
  }
  try write(ctx, to: file, type: .png)
}
func run() throws {
  guard CommandLine.arguments.count == 2 else {
    throw Issue("Usage: swift compose.swift PLAN.json")
  }
  let url = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
  let plan = try JSONDecoder().decode(Plan.self, from: Data(contentsOf: url))
  func path(_ s: String) -> URL {
    URL(fileURLWithPath: s, relativeTo: url.deletingLastPathComponent()).standardizedFileURL
  }
  let background = try plan.background.map { try read(path($0)) }
  let images = plan.files.filter { $0.type != "APP_PREVIEW" }
  var targets = images.filter { $0.source != nil }.map { path($0.path) }
  if let gallery = plan.gallery {
    guard !images.isEmpty, ["jpg", "jpeg"].contains(path(gallery).pathExtension.lowercased()) else {
      throw Issue("A gallery needs still images and a JPEG destination")
    }
    targets.append(path(gallery))
  }
  guard !targets.isEmpty, Set(targets).count == targets.count else {
    throw Issue("Missing or repeated output path")
  }
  for target in targets where manager.fileExists(atPath: target.path) {
    throw Issue("Output exists. Choose a new path for \(target.path)")
  }
  for frame in images {
    guard let source = frame.source else { continue }
    guard frame.type == "APP_SCREENSHOT" else {
      throw Issue("Only screenshots accept source captures")
    }
    try autoreleasepool {
      try render(
        read(path(source)), frame, background, theme: plan.theme, mac: plan.platform == "MAC_OS",
        to: path(frame.path))
    }
  }
  if let gallery = plan.gallery {
    let columns = min(images.count, plan.platform == "MAC_OS" ? 2 : 4)
    let rows = (images.count + columns - 1) / columns
    let cellWidth = plan.platform == "MAC_OS" ? 900 : 540
    let cellHeight = plan.platform == "MAC_OS" ? 560 : 850
    let ctx = try canvas(columns * cellWidth, rows * cellHeight)
    for (i, frame) in images.enumerated() {
      try autoreleasepool {
        let image = try read(path(frame.path))
        let tile = CGRect(
          x: (i % columns) * cellWidth, y: (rows - 1 - i / columns) * cellHeight,
          width: cellWidth, height: cellHeight
        ).insetBy(dx: 12, dy: 12)
        ctx.draw(image, in: fit(image, in: tile))
      }
    }
    try write(ctx, to: path(gallery), type: .jpeg)
  }
}
do { try run() } catch {
  FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
  exit(1)
}
